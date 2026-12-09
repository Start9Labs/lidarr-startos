import { T } from '@start9labs/start-sdk'
import {
  ArrApi,
  downloadClientAddressFields,
  reconcileArrDownloadClient,
} from 'nzbget-startos/startos/utils'
import { sharedVolumePath } from 'qbittorrent-startos/startos/utils'
import { storeJson, type StoreType } from './fileModels/store.json'

export const uiPort = 8686
export const uiHostId = 'ui-multi'
export const adminUsername = 'admin'
// Shared media paths must match qBittorrent, NZBGet and Jellyfin.
export const filebrowserMountpoint = '/mnt/filebrowser'
export const nextexplorerMountpoint = '/mnt/nextexplorer'
export const qbittorrentMountpoint = '/mnt/qbittorrent'
export const nzbgetMountpoint = '/mnt/nzbget'
export const prowlarrMountpoint = '/mnt/prowlarr'

// Offline grants count as configured storage.
export function hasConfiguredMediaStorage(
  mediaSources: Readonly<StoreType['mediaSources']>,
  sharedVolumes: readonly T.GrantedSharedVolume[],
) {
  return mediaSources.length > 0 || sharedVolumes.length > 0
}

export type SharedVolume = { id: string; name: string; mounted: boolean }

export type VolumeRename = { id: string; from: string; to: string }

/**
 * Mounted volumes whose saved paths in Lidarr still use an earlier name, in an
 * order where no rename's target is a later rename's source. Renames that form
 * a cycle are left out.
 */
export function pendingRenames(
  known: Readonly<Record<string, string>>,
  volumes: readonly SharedVolume[],
): VolumeRename[] {
  let pending = volumes
    .filter((v) => v.mounted && known[v.id] && known[v.id] !== v.name)
    .map((v) => ({ id: v.id, from: known[v.id], to: v.name }))
  const ordered: VolumeRename[] = []
  for (;;) {
    const next = pending.find((r) => !pending.some((o) => o.from === r.to))
    if (!next) break
    ordered.push(next)
    pending = pending.filter((r) => r !== next)
  }
  return ordered
}

const local = `http://127.0.0.1:${uiPort}`

async function api<A>(
  apiKey: string,
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<A> {
  const res = await fetch(`${local}/api/v1${path}`, {
    method,
    headers: { 'X-Api-Key': apiKey, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`)
  return JSON.parse(text || 'null')
}

async function canLogIn(password: string) {
  const res = await fetch(`${local}/login`, {
    method: 'POST',
    body: new URLSearchParams({ username: adminUsername, password }),
    redirect: 'manual',
  })
  return (
    res.status === 302 && !res.headers.get('location')?.includes('loginFailed')
  )
}

type Located = { id: number } & Record<string, unknown>

const trimPath = (path: string) => path.replace(/\/+$/, '')

/**
 * Runs a Lidarr command to completion. A command Lidarr folds into an
 * identical one queued earlier is posted again once that one finishes.
 */
async function runCommand(
  request: ArrApi,
  body: { name: string } & Record<string, unknown>,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const posted = Date.now()
    const { id, queued } = await request<{ id: number; queued: string }>(
      '/command',
      'POST',
      body,
    )
    const deadline = posted + 10 * 60_000
    for (;;) {
      const { status } = await request<{ status: string }>(`/command/${id}`)
      if (status === 'completed') break
      if (status !== 'queued' && status !== 'started')
        throw new Error(`${body.name}: command ${status}`)
      if (Date.now() > deadline) throw new Error(`${body.name}: timed out`)
      await new Promise((resolve) => setTimeout(resolve, 1000))
    }
    // Lidarr reports whole seconds.
    if (Date.parse(queued) >= Math.floor(posted / 1000) * 1000) return
  }
  throw new Error(`${body.name}: kept joining earlier commands`)
}

/**
 * Re-points Lidarr's saved paths from one volume path to another. Nothing on
 * disk moves. The caller must keep a folder at the source path until it
 * returns: Lidarr rewrites track-file records only when the source exists.
 * Safe to repeat after a failure.
 */
async function moveLibraryPaths(request: ArrApi, from: string, to: string) {
  const moved = (path: unknown) => {
    if (typeof path !== 'string') return null
    const p = trimPath(path)
    return p === from || p.startsWith(`${from}/`)
      ? to + p.slice(from.length)
      : null
  }
  const artists = await request<Located[]>('/artist')
  const trackFilePaths = async () =>
    (
      await Promise.all(
        [
          ...artists.map(({ id }) => `/trackfile?artistId=${id}`),
          '/trackfile?unmapped=true',
        ].map((path) => request<{ path: string }[]>(path)),
      )
    ).flatMap((files) => files.map((f) => f.path))

  // Runs before anything registers the target path: a scan there would record
  // the same files again, and Lidarr rejects a second record for a path.
  const before = await trackFilePaths()
  const targets = new Set(before.map(moved).filter((p) => p !== null))
  const taken = before.filter((p) => targets.has(p))
  if (taken.length)
    throw new Error(
      `Lidarr already has track files at ${taken.slice(0, 3).join(', ')}`,
    )
  if (targets.size && artists.length) {
    // One volume-wide move rewrites every track-file record under the source,
    // unmapped files included. Lidarr requires an artist to attach it to.
    await runCommand(request, {
      name: 'MoveArtist',
      artistId: artists[0].id,
      sourcePath: from,
      destinationPath: to,
      moveFiles: false,
    })
    // The command completes even when its track-file update fails.
    if ((await trackFilePaths()).some((p) => moved(p)))
      throw new Error(`Track files are still recorded under ${from}`)
  }

  const roots = await request<Located[]>('/rootfolder')
  for (const { id, ...root } of roots) {
    const path = moved(root.path)
    if (path && !roots.some((r) => trimPath(String(r.path)) === path))
      await request('/rootfolder', 'POST', { ...root, path })
  }
  for (const artist of artists) {
    const path = moved(artist.path)
    if (path)
      await request(`/artist/${artist.id}?moveFiles=false`, 'PUT', {
        ...artist,
        path,
        rootFolderPath: undefined,
      })
  }
  for (const list of await request<Located[]>('/importlist')) {
    const rootFolderPath = moved(list.rootFolderPath)
    if (rootFolderPath)
      await request(`/importlist/${list.id}`, 'PUT', {
        ...list,
        rootFolderPath,
      })
  }
  for (const mapping of await request<Located[]>('/remotepathmapping')) {
    const localPath = moved(mapping.localPath)
    if (localPath)
      await request(`/remotepathmapping/${mapping.id}`, 'PUT', {
        ...mapping,
        localPath: `${localPath}/`,
      })
  }
  const media = await request<Record<string, unknown>>(
    '/config/mediamanagement',
  )
  const recycleBin = moved(media.recycleBin)
  if (recycleBin)
    await request('/config/mediamanagement', 'PUT', { ...media, recycleBin })

  // Deleting a root folder deletes the track-file records under it.
  for (const root of roots)
    if (moved(root.path)) await request(`/rootfolder/${root.id}`, 'DELETE')
}

/**
 * Follows each pending rename, then records the name Lidarr's paths use for
 * every granted volume. A rename that fails stays pending for the next start.
 */
async function followRenamedVolumes(
  effects: T.Effects,
  request: ArrApi,
  volumes: readonly SharedVolume[],
  renames: readonly VolumeRename[],
) {
  const known = (await storeJson.read((s) => s.sharedVolumeNames).once()) ?? {}
  const names = Object.fromEntries(
    volumes.map((v) => [v.id, known[v.id] ?? v.name]),
  )
  // Old names still in Lidarr's paths: offline volumes, and renames in a cycle.
  const unfollowed = new Set<string>()
  for (const v of volumes) {
    if (names[v.id] === v.name || renames.some((r) => r.id === v.id)) continue
    unfollowed.add(names[v.id])
    if (v.mounted)
      console.error(
        `Not following shared volume rename ${names[v.id]} -> ${v.name}: it swaps names with another volume`,
      )
  }
  let followed = false
  for (const { id, from, to } of renames) {
    if (unfollowed.has(to)) {
      console.error(
        `Not following shared volume rename ${from} -> ${to}: Lidarr's paths still use ${to} for another volume`,
      )
      unfollowed.add(from)
      continue
    }
    try {
      await moveLibraryPaths(
        request,
        sharedVolumePath(from),
        sharedVolumePath(to),
      )
      names[id] = to
      followed = true
      console.info(`Followed shared volume rename: ${from} -> ${to}`)
    } catch (e) {
      console.error(`Following shared volume rename ${from} -> ${to}:`, e)
      unfollowed.add(from)
    }
  }
  if (JSON.stringify(names) !== JSON.stringify(known))
    await storeJson.update(effects, (store) =>
      store ? { ...store, sharedVolumeNames: names } : null,
    )
  // Health checks run before a move judge the read-only old path.
  if (followed)
    await runCommand(request, { name: 'CheckHealth' }).catch((e) =>
      console.error('Rechecking health after a shared volume rename:', e),
    )
}

export async function reconcile(
  effects: T.Effects,
  apiKey: string,
  adminPassword: string | null,
  qbittorrent: {
    connected: boolean
    apiKey: string | null
    address: string | null
  },
  nzbget: {
    connected: boolean
    credentials: { username: string; password: string } | null
    address: string | null
  },
  sharedVolumes: {
    volumes: readonly SharedVolume[]
    renames: readonly VolumeRename[]
  },
) {
  if (adminPassword && !(await canLogIn(adminPassword))) {
    const host = await api<object>(apiKey, '/config/host')
    await api(apiKey, '/config/host', 'PUT', {
      ...host,
      authenticationMethod: 'forms',
      authenticationRequired: 'enabled',
      username: adminUsername,
      password: adminPassword,
      passwordConfirmation: adminPassword,
    })
  }
  const request: ArrApi = (path, method, body) =>
    api(apiKey, path, method, body)
  const store = await storeJson.read().once()
  const qbittorrentClientId = await reconcileArrDownloadClient(request, {
    storedId: store?.qbittorrentClientId ?? null,
    name: 'qBittorrent (StartOS)',
    implementation: 'QBittorrent',
    connected: qbittorrent.connected,
    values:
      qbittorrent.address && qbittorrent.apiKey
        ? {
            ...downloadClientAddressFields(qbittorrent.address),
            apiKey: qbittorrent.apiKey,
            username: '',
            password: '',
          }
        : null,
  })
  const nzbgetClientId = await reconcileArrDownloadClient(request, {
    storedId: store?.nzbgetClientId ?? null,
    name: 'NZBGet (StartOS)',
    implementation: 'Nzbget',
    connected: nzbget.connected,
    values:
      nzbget.address && nzbget.credentials
        ? {
            ...downloadClientAddressFields(nzbget.address),
            username: nzbget.credentials.username,
            password: nzbget.credentials.password,
          }
        : null,
    // Must name a category seeded by NZBGet.
    defaults: { musicCategory: 'lidarr' },
  })
  if (
    qbittorrentClientId !== (store?.qbittorrentClientId ?? null) ||
    nzbgetClientId !== (store?.nzbgetClientId ?? null)
  )
    await storeJson.merge(effects, { qbittorrentClientId, nzbgetClientId })
  await followRenamedVolumes(
    effects,
    request,
    sharedVolumes.volumes,
    sharedVolumes.renames,
  )
}
