import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '3.1.6.5079:5',
  releaseNotes: {
    en_US:
      "Renaming a shared volume no longer breaks Lidarr's library. When Lidarr restarts after a rename, its root folders, artists and track files follow the new name, and manual matches are kept. Nothing on disk is moved.",
    es_ES:
      'Cambiar el nombre de un volumen compartido ya no rompe la biblioteca de Lidarr. Cuando Lidarr se reinicia tras el cambio, sus carpetas raíz, artistas y archivos de pistas siguen el nuevo nombre y se conservan las coincidencias manuales. No se mueve nada en el disco.',
    de_DE:
      'Das Umbenennen eines geteilten Volumes beschädigt die Bibliothek von Lidarr nicht mehr. Wenn Lidarr nach der Umbenennung neu startet, folgen Stammordner, Interpreten und Titeldateien dem neuen Namen, und manuelle Zuordnungen bleiben erhalten. Auf dem Datenträger wird nichts verschoben.',
    pl_PL:
      'Zmiana nazwy woluminu współdzielonego nie psuje już biblioteki Lidarr. Gdy Lidarr uruchomi się ponownie po zmianie nazwy, jego foldery główne, wykonawcy i pliki utworów podążą za nową nazwą, a ręczne dopasowania zostaną zachowane. Nic na dysku nie jest przenoszone.',
    fr_FR:
      'Renommer un volume partagé ne casse plus la bibliothèque de Lidarr. Au redémarrage de Lidarr après le renommage, ses dossiers racine, ses artistes et ses fichiers de pistes suivent le nouveau nom, et les correspondances manuelles sont conservées. Rien n’est déplacé sur le disque.',
  },
  migrations: { up: async () => {}, down: IMPOSSIBLE },
})
