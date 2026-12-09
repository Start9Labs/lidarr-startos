import { T } from '@start9labs/start-sdk'
import {
  ArrApi,
  downloadClientAddressFields,
  reconcileArrDownloadClient,
} from 'nzbget-startos/startos/utils'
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

const local = `http://127.0.0.1:${uiPort}`

export function lidarrRequest(apiKey: string, signal?: AbortSignal): ArrApi {
  return async (path, method = 'GET', body) => {
    const res = await fetch(`${local}/api/v1${path}`, {
      method,
      headers: { 'X-Api-Key': apiKey, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: signal && AbortSignal.any([signal, AbortSignal.timeout(60_000)]),
    })
    const text = await res.text()
    if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${text}`)
    return JSON.parse(text || 'null')
  }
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
) {
  const request = lidarrRequest(apiKey)
  if (adminPassword && !(await canLogIn(adminPassword))) {
    const host = await request<object>('/config/host')
    await request('/config/host', 'PUT', {
      ...host,
      authenticationMethod: 'forms',
      authenticationRequired: 'enabled',
      username: adminUsername,
      password: adminPassword,
      passwordConfirmation: adminPassword,
    })
  }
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
}
