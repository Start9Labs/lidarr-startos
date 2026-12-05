import { storeJson, type StoreType } from '../fileModels/store.json'
import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { hasConfiguredMediaStorage } from '../utils'

const { InputSpec, Value } = sdk

const inputSpec = InputSpec.of({
  mediaSources: Value.multiselect({
    name: i18n('Media Storage'),
    description: i18n(
      '- FileBrowser Quantum: mounted at /mnt/filebrowser\n- NextExplorer: mounted at /mnt/nextexplorer, one folder per location, such as /mnt/nextexplorer/Files',
    ),
    values: {
      filebrowser: i18n('FileBrowser Quantum'),
      nextexplorer: i18n('NextExplorer'),
    } satisfies Record<StoreType['mediaSources'][number], string>,
    default: [],
  }),
})

export const mediaStorage = sdk.Action.withInput(
  'media-storage',

  async () => ({
    name: i18n('Media Storage'),
    description: i18n(
      'Choose which file managers Lidarr stores your music library in and reads finished downloads from. Each one is mounted read-write, and changing the selection restarts Lidarr. Shared volumes are not chosen here: give Lidarr access to one in StartOS and it is mounted at /mnt/volumes/<volume name>.',
    ),
    warning: null,
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),

  inputSpec,

  async () => ({
    mediaSources: (await storeJson.read((s) => s.mediaSources).once()) ?? [],
  }),

  async ({ effects, input }) => {
    const volumes = await sdk.getSharedVolumes(effects).once()
    if (!hasConfiguredMediaStorage(input.mediaSources, volumes)) {
      throw new Error(
        i18n(
          'Select a file manager or grant Lidarr access to a shared volume.',
        ),
      )
    }
    await storeJson.merge(effects, { mediaSources: input.mediaSources })
  },
)
