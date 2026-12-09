import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

const nullableString = z.string().nullable().catch(null)

export const mediaSourceShape = z.enum(['filebrowser', 'nextexplorer'])

const shape = z.looseObject({
  apiKey: z.string(),
  adminPassword: nullableString,
  mediaSources: z.array(mediaSourceShape).catch([]),
  qbittorrentConnected: z.boolean().catch(false),
  qbittorrentClientId: z.number().nullable().catch(null),
  nzbgetConnected: z.boolean().catch(false),
  nzbgetClientId: z.number().nullable().catch(null),
  // Reconciliation may resolve null; explicit choices belong to the action.
  prowlarrConnected: z.boolean().nullable().catch(null),
  prowlarrAppId: z.number().nullable().catch(null),
  // Legacy ownership transfers once, independently of explicit connection choices.
  prowlarrLegacyPending: z.boolean().catch(true),
  // A disconnect stays pending until reconciled, even without a stored id.
  prowlarrRemovalPending: z.boolean().catch(false),
  // Both names remain reserved for the volume until the rename commits.
  sharedVolumePaths: z
    .record(
      z.string(),
      z.looseObject({ name: z.string(), target: z.string().optional() }),
    )
    .catch({}),
})

export const storeJson = FileHelper.json(
  { base: sdk.volumes.startos, subpath: '/store.json' },
  shape,
)

export type StoreType = z.infer<typeof shape>
