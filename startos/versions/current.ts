import { IMPOSSIBLE, VersionInfo } from '@start9labs/start-sdk'

export const current = VersionInfo.of({
  version: '3.1.6.5079:4',
  releaseNotes: {
    en_US:
      "Lidarr can now keep your music library on StartOS shared volumes. Every volume you give Lidarr access to is mounted at /mnt/volumes under its name, the same path qBittorrent uses, so finished downloads on that volume are imported without copying. If you rename a volume in StartOS, Lidarr's root folders and artists follow it. Requires StartOS 0.4.3 or later.",
    es_ES:
      'Lidarr ahora puede guardar su biblioteca musical en volúmenes compartidos de StartOS. Cada volumen al que dé acceso a Lidarr se monta en /mnt/volumes con su nombre, la misma ruta que usa qBittorrent, de modo que las descargas terminadas en ese volumen se importan sin copiarse. Si cambia el nombre de un volumen en StartOS, las carpetas raíz y los artistas de Lidarr lo siguen. Requiere StartOS 0.4.3 o posterior.',
    de_DE:
      'Lidarr kann Ihre Musikbibliothek jetzt auf geteilten StartOS-Volumes ablegen. Jedes Volume, auf das Sie Lidarr Zugriff geben, wird unter /mnt/volumes mit seinem Namen eingebunden, demselben Pfad, den qBittorrent verwendet, sodass fertige Downloads auf diesem Volume ohne Kopieren importiert werden. Wenn Sie ein Volume in StartOS umbenennen, folgen ihm die Stammordner und Interpreten von Lidarr. Erfordert StartOS 0.4.3 oder neuer.',
    pl_PL:
      'Lidarr może teraz przechowywać bibliotekę muzyczną na woluminach współdzielonych StartOS. Każdy wolumin, do którego przyznasz Lidarr dostęp, jest montowany w /mnt/volumes pod swoją nazwą, tą samą ścieżką, której używa qBittorrent, więc ukończone pobrania na tym woluminie są importowane bez kopiowania. Jeśli zmienisz nazwę woluminu w StartOS, foldery główne i wykonawcy w Lidarr podążą za nią. Wymaga StartOS 0.4.3 lub nowszego.',
    fr_FR:
      'Lidarr peut désormais conserver votre bibliothèque musicale sur des volumes partagés StartOS. Chaque volume auquel vous donnez accès à Lidarr est monté sous /mnt/volumes avec son nom, le même chemin que celui utilisé par qBittorrent, de sorte que les téléchargements terminés sur ce volume sont importés sans copie. Si vous renommez un volume dans StartOS, les dossiers racine et les artistes de Lidarr le suivent. Nécessite StartOS 0.4.3 ou ultérieur.',
  },
  migrations: { up: async () => {}, down: IMPOSSIBLE },
})
