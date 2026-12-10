import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '3.1.6.5079:5',
  releaseNotes: {
    en_US:
      'Lidarr can follow shared-volume renames without moving audio files or discarding manual matches. The Shared Volumes check names volumes when a rename cannot finish.',
    es_ES:
      'Lidarr puede seguir los cambios de nombre de volúmenes compartidos sin mover archivos de audio ni descartar coincidencias manuales. La comprobación de volúmenes compartidos indica qué volúmenes tienen cambios pendientes.',
    de_DE:
      'Lidarr kann Umbenennungen geteilter Volumes nachvollziehen, ohne Audiodateien zu verschieben oder manuelle Zuordnungen zu verwerfen. Die Prüfung für geteilte Volumes meldet Volumes mit ausstehenden Umbenennungen.',
    pl_PL:
      'Lidarr może śledzić zmiany nazw woluminów współdzielonych bez przenoszenia plików audio ani utraty ręcznych dopasowań. Kontrola woluminów współdzielonych wskazuje woluminy z niedokończoną zmianą nazwy.',
    fr_FR:
      'Lidarr peut suivre les changements de nom des volumes partagés sans déplacer les fichiers audio ni perdre les correspondances manuelles. Le contrôle des volumes partagés indique les volumes dont le renommage reste en attente.',
  },
  migrations: { up: async () => {}, down: IMPOSSIBLE },
})
