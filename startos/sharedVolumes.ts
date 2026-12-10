import { mkdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import type { T } from '@start9labs/start-sdk'
import type { ArrApi } from 'nzbget-startos/startos/utils'
import { sharedVolumePath } from 'qbittorrent-startos/startos/utils'
import { storeJson, type StoreType } from './fileModels/store.json'
import { sdk } from './sdk'

type SavedPaths = StoreType['sharedVolumePaths']
type SavedPath = SavedPaths[string]
type Rename = { id: string; saved: SavedPath; target: string }
type Mounts = Pick<
  ReturnType<typeof sdk.SubContainer.of>,
  'tryMountSharedVolume' | 'subpath'
>

function pathOwners(paths: SavedPaths) {
  const owners = new Map<string, string>()
  for (const [id, { name, target }] of Object.entries(paths)) {
    owners.set(name, id)
    if (target !== undefined) owners.set(target, id)
  }
  return owners
}

function sameCommittedNames(left: SavedPaths | null, right: SavedPaths | null) {
  if (!left || !right) return left === right
  return (
    Object.keys(left).length === Object.keys(right).length &&
    Object.entries(left).every(([id, { name }]) => right[id]?.name === name)
  )
}

function unambiguousName(name: string, names: ReadonlySet<string>) {
  // Lidarr uses case-insensitive LIKE without escaping the path prefix.
  return (
    !/[%_\\]/.test(name) &&
    ![...names].some(
      (other) => other !== name && other.toLowerCase() === name.toLowerCase(),
    )
  )
}

export async function mountSharedVolumes(effects: T.Effects, sub: Mounts) {
  const grants = await sdk.getSharedVolumes(effects).const()
  if (grants.length)
    await storeJson.update(effects, (store) => {
      if (!store) return null
      const paths = { ...store.sharedVolumePaths }
      const owners = pathOwners(paths)
      for (const { id, name } of grants)
        if (!paths[id] && !owners.has(name)) paths[id] = { name }
      return { ...store, sharedVolumePaths: paths }
    })

  const paths =
    (await storeJson
      .read((s) => s.sharedVolumePaths, sameCommittedNames)
      .const(effects)) ?? {}
  const owners = pathOwners(paths)
  const grantOwners = new Map(grants.map(({ id, name }) => [name, id]))
  const names = new Set([...owners.keys(), ...grantOwners.keys()])
  const available: string[] = []
  const unavailable: string[] = []
  const renames: Rename[] = []

  for (const { id, name, readonly } of grants) {
    const saved = paths[id]
    const canMount = (at: string) =>
      (owners.get(at) ?? id) === id && (grantOwners.get(at) ?? id) === id
    const mount = async (at: string, readonly: boolean) =>
      (
        await sub.tryMountSharedVolume({
          id,
          mountpoint: sharedVolumePath(at),
          readonly,
        })
      ).kind === 'mounted'

    if (!saved) {
      console.warn(
        `Not mounting shared volume ${name}: its path still belongs to another volume`,
      )
      unavailable.push(name)
      continue
    }

    const target = saved.target ?? name
    if (target === saved.name) {
      const mounted = canMount(name) && (await mount(name, readonly))
      const status = mounted ? available : unavailable
      status.push(name)
      continue
    }

    unavailable.push(name)
    if (
      !readonly &&
      unambiguousName(saved.name, names) &&
      unambiguousName(target, names) &&
      canMount(target)
    ) {
      if (await mount(target, false)) {
        // MoveArtist needs the source directory; scans must not see its files.
        await mkdir(await sub.subpath(sharedVolumePath(saved.name)), {
          recursive: true,
          mode: 0o555,
        })
        renames.push({ id, saved, target })
      }
      continue
    }
    console.warn(
      `Shared volume rename pending: ${saved.name} -> ${target}; needs a writable volume, unambiguous paths, and a target name no other volume holds`,
    )
  }
  return { available, unavailable, renames }
}

async function savePath(
  effects: T.Effects,
  id: string,
  from: SavedPath,
  to: SavedPath,
  signal: AbortSignal,
) {
  await storeJson.update(
    effects,
    (store) => {
      signal.throwIfAborted()
      const current = store?.sharedVolumePaths[id]
      if (
        !store ||
        !current ||
        current.name !== from.name ||
        current.target !== from.target
      )
        throw new Error(`Stale shared volume name for ${id}`)
      const owner = pathOwners(store.sharedVolumePaths).get(
        to.target ?? to.name,
      )
      if (owner && owner !== id)
        throw new Error('Shared volume path still in use')
      return {
        ...store,
        sharedVolumePaths: {
          ...store.sharedVolumePaths,
          [id]: { ...current, ...to },
        },
      }
    },
    { allowWriteAfterConst: true },
  )
}

export async function followRenamedVolumes(
  effects: T.Effects,
  request: ArrApi,
  renames: readonly Rename[],
  signal: AbortSignal,
) {
  for (const { id, saved, target } of renames) {
    try {
      const apply = await prepareLibraryMove(
        request,
        sharedVolumePath(saved.name),
        sharedVolumePath(target),
      )
      const pending = { ...saved, target }
      if (saved.target === undefined)
        await savePath(effects, id, saved, pending, signal)
      await apply(signal)
      // The committed name restarts Lidarr with fresh root folder watchers.
      await savePath(
        effects,
        id,
        pending,
        { name: target, target: undefined },
        signal,
      )
      console.info(`Followed shared volume rename: ${saved.name} -> ${target}`)
      return
    } catch (e) {
      if (signal.aborted) return
      console.error(
        `Following shared volume rename ${saved.name} -> ${target}:`,
        e,
      )
    }
  }
}

type Located = { id: number } & Record<string, unknown>
type TrackFile = { id: number; path: string }
type Repoint = (path: unknown) => string | null

function* pathChanges(
  resources: readonly Located[],
  field: string,
  repoint: Repoint,
) {
  for (const resource of resources) {
    const path = repoint(resource[field])
    if (path !== null) yield { resource, path }
  }
}

async function getTrackFilesById(request: ArrApi, ids: readonly number[]) {
  const files: TrackFile[] = []
  for (let i = 0; i < ids.length; i += 100) {
    const params = ids
      .slice(i, i + 100)
      .map((id) => `trackFileIds=${id}`)
      .join('&')
    files.push(...(await request<TrackFile[]>(`/trackfile?${params}`)))
  }
  return files
}

async function getTrackFiles(request: ArrApi) {
  const albums = await request<{ releases: { id: number }[] }[]>('/album')
  const ids = new Set<number>()
  // Track files can still be linked to tracks on unmonitored releases.
  for (const { releases } of albums)
    for (const { id } of releases)
      for (const { trackFileId } of await request<{ trackFileId: number }[]>(
        `/track?albumReleaseId=${id}`,
      ))
        if (trackFileId > 0) ids.add(trackFileId)
  return [
    ...(await request<TrackFile[]>('/trackfile?unmapped=true')),
    ...(await getTrackFilesById(request, [...ids])),
  ]
}

const inFlight = (status: string) => status === 'queued' || status === 'started'

async function awaitCommand(request: ArrApi, id: number, signal: AbortSignal) {
  const deadline = Date.now() + 10 * 60_000
  while (Date.now() < deadline) {
    const { status } = await request<{ status: string }>(`/command/${id}`)
    if (!inFlight(status)) return status
    await delay(1000, undefined, { signal })
  }
  throw new Error(`Lidarr command ${id} timed out`)
}

async function moveTrackFiles(
  request: ArrApi,
  from: string,
  to: string,
  artistId: number,
  expected: ReadonlyMap<number, string>,
  signal: AbortSignal,
) {
  const { id } = await request<{ id: number }>('/command', 'POST', {
    name: 'MoveArtist',
    artistId,
    sourcePath: from,
    destinationPath: to,
    moveFiles: false,
  })
  const status = await awaitCommand(request, id, signal)
  if (status !== 'completed') throw new Error(`MoveArtist: command ${status}`)

  // The command reports completion even when the track-file update fails.
  const files = await getTrackFilesById(request, [...expected.keys()])
  const actual = new Map(files.map(({ id, path }) => [id, path]))
  for (const [id, path] of expected)
    if (actual.get(id) !== path)
      throw new Error(`Track file ${id} did not move to ${path}`)
}

async function drainArtistMoves(
  request: ArrApi,
  repoint: Repoint,
  signal: AbortSignal,
) {
  const commands = await request<
    {
      id: number
      name: string
      status: string
      body?: { sourcePath?: string }
    }[]
  >('/command')
  for (const { id, name, status, body } of commands)
    if (name === 'MoveArtist' && inFlight(status) && repoint(body?.sourcePath))
      await awaitCommand(request, id, signal)
}

const trimPath = (path: string) => path.replace(/\/+$/, '')

async function prepareLibraryMove(request: ArrApi, from: string, to: string) {
  const repoint: Repoint = (path) => {
    if (typeof path !== 'string') return null
    const p = trimPath(path)
    return p === from || p.startsWith(`${from}/`)
      ? to + p.slice(from.length)
      : null
  }
  const roots = await request<Located[]>('/rootfolder')
  const rootPaths = new Set(roots.map((root) => trimPath(String(root.path))))
  const rootChanges = [...pathChanges(roots, 'path', repoint)]
  for (const { path } of rootChanges)
    if (rootPaths.has(path))
      throw new Error(`Root folder already exists at ${path}`)

  const artists = await request<Located[]>('/artist')
  const files = await getTrackFiles(request)
  const occupied = new Set(files.map((f) => f.path))
  const expected = new Map<number, string>()
  const foldedSource = `${from}/`.toLowerCase()
  const targetPrefix = `${to}/`
  const foldedTarget = targetPrefix.toLowerCase()
  for (const { id, path } of files) {
    const target = repoint(path)
    if (target === null) {
      const foldedPath = path.toLowerCase()
      if (
        foldedPath.startsWith(foldedSource) ||
        (foldedPath.startsWith(foldedTarget) && !path.startsWith(targetPrefix))
      )
        throw new Error(`Lidarr would match an unrelated path: ${path}`)
      continue
    }
    if (occupied.has(target))
      throw new Error(`Track file already exists at ${target}`)
    expected.set(id, target)
  }
  const commandArtist = artists.at(0)
  if (expected.size && !commandArtist)
    throw new Error('Lidarr cannot repoint track files without an artist')

  return async (signal: AbortSignal) => {
    if (expected.size && commandArtist)
      await moveTrackFiles(
        request,
        from,
        to,
        commandArtist.id,
        expected,
        signal,
      )

    // Lidarr 3.1.6 accepts a path change by id without a rescan or deletion.
    for (const { resource: root, path } of rootChanges) {
      const updated = await request<Located>(`/rootfolder/${root.id}`, 'PUT', {
        ...root,
        path,
      })
      if (updated.path !== path)
        throw new Error(`Root folder did not move to ${path}`)
    }
    for (const { resource: artist, path } of pathChanges(
      artists,
      'path',
      repoint,
    ))
      await request(`/artist/${artist.id}?moveFiles=false`, 'PUT', {
        ...artist,
        path,
        rootFolderPath: undefined,
      })

    const lists = await request<Located[]>('/importlist')
    for (const { resource: list, path } of pathChanges(
      lists,
      'rootFolderPath',
      repoint,
    ))
      await request(`/importlist/${list.id}`, 'PUT', {
        ...list,
        rootFolderPath: path,
      })
    const mappings = await request<Located[]>('/remotepathmapping')
    for (const { resource: mapping, path } of pathChanges(
      mappings,
      'localPath',
      repoint,
    ))
      await request(`/remotepathmapping/${mapping.id}`, 'PUT', {
        ...mapping,
        localPath: `${path}/`,
      })

    const media = await request<Record<string, unknown>>(
      '/config/mediamanagement',
    )
    const recycleBin = repoint(media.recycleBin)
    if (recycleBin !== null)
      await request('/config/mediamanagement', 'PUT', { ...media, recycleBin })

    // A queued artist edit survives restart and still references the old path.
    await drainArtistMoves(request, repoint, signal)
  }
}
