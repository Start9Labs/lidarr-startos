import { mediaStorage } from '../actions/mediaStorage'
import { setAdminPassword } from '../actions/setAdminPassword'
import { mediaSourceShape, storeJson } from '../fileModels/store.json'
import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { hasConfiguredMediaStorage } from '../utils'

export const tasks = sdk.setupOnInit(async (effects) => {
  const store = await storeJson.read().const(effects)
  if (!store?.adminPassword) {
    await sdk.action.createOwnTask(effects, setAdminPassword, 'critical', {
      reason: i18n('Set the admin password before signing in'),
    })
  }
  const volumes = await sdk.getSharedVolumes(effects).const()
  if (hasConfiguredMediaStorage(store?.mediaSources ?? [], volumes)) {
    await sdk.action.clearTask(effects, `${sdk.manifest.id}:${mediaStorage.id}`)
  } else {
    // Revoking the last grant can raise this task during submission.
    await sdk.action.createOwnTask(effects, mediaStorage, 'critical', {
      reason: i18n(
        'Choose where Lidarr stores your music library, or give it access to a shared volume',
      ),
      when: { condition: 'input-not-matches', once: true },
      input: {
        kind: 'partial',
        accept: mediaSourceShape.options.map((source) => ({
          mediaSources: [source],
        })),
        set: {},
      },
    })
  }
})
