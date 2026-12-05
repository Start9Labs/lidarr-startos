import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '3.1.6.5079:4',
  releaseNotes: {
    en_US:
      'Lidarr can now keep your music library on StartOS shared volumes. Lidarr and qBittorrent mount each volume they can both access at the same path under /mnt/volumes, so downloads on that volume need no remote path mapping. Keep the volume name unchanged while Lidarr uses it. Requires StartOS 0.4.3 or later.',
    es_ES:
      'Lidarr ahora puede guardar su biblioteca musical en volúmenes compartidos de StartOS. Lidarr y qBittorrent montan cada volumen al que ambos tienen acceso en la misma ruta bajo /mnt/volumes. Las descargas de ese volumen no necesitan una asignación de rutas remotas. No cambie el nombre del volumen mientras Lidarr lo use. Requiere StartOS 0.4.3 o posterior.',
    de_DE:
      'Lidarr kann Ihre Musikbibliothek jetzt auf geteilten StartOS-Volumes ablegen. Lidarr und qBittorrent binden jedes Volume, auf das beide Zugriff haben, unter demselben Pfad in /mnt/volumes ein. Downloads auf diesem Volume brauchen keine Zuordnung entfernter Pfade. Ändern Sie den Namen des Volumes nicht, solange Lidarr es verwendet. Erfordert StartOS 0.4.3 oder neuer.',
    pl_PL:
      'Lidarr może teraz przechowywać bibliotekę muzyczną na woluminach współdzielonych StartOS. Lidarr i qBittorrent montują każdy wolumin, do którego oba mają dostęp, pod tą samą ścieżką w /mnt/volumes. Pobrania na tym woluminie nie wymagają mapowania ścieżek zdalnych. Nie zmieniaj nazwy woluminu, dopóki Lidarr z niego korzysta. Wymaga StartOS 0.4.3 lub nowszego.',
    fr_FR:
      'Lidarr peut désormais conserver votre bibliothèque musicale sur des volumes partagés StartOS. Lidarr et qBittorrent montent chaque volume auquel ils ont tous deux accès au même chemin sous /mnt/volumes. Les téléchargements sur ce volume ne nécessitent aucune correspondance de chemins distants. Ne changez pas le nom du volume tant que Lidarr l’utilise. Nécessite StartOS 0.4.3 ou ultérieur.',
  },
  migrations: { up: async () => {}, down: IMPOSSIBLE },
})
