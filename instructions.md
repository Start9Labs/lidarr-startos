# Lidarr

## Documentation

- [Lidarr Quick Start Guide](https://github.com/Servarr/Wiki/blob/master/lidarr/quick-start-guide.md) — first setup and adding artists
- [Lidarr Settings](https://github.com/Servarr/Wiki/blob/master/lidarr/settings.md) — configuring quality, imports, indexers, and download clients
- [Importing an Existing Library](https://github.com/Servarr/Wiki/blob/master/lidarr/importing-existing-library.md) — bringing your own music into Lidarr
- [Lidarr Troubleshooting](https://github.com/Servarr/Wiki/blob/master/lidarr/troubleshooting.md) — diagnosing search and import problems

## What you get on StartOS

You get an authenticated Web UI, a generated admin login, shared music storage on a StartOS shared volume or in FileBrowser Quantum or NextExplorer, and optional connections to qBittorrent, NZBGet and Prowlarr on this server. You can play the resulting music through a separate music or media server that reads the same folder.

## Getting set up

1. Run **Set Admin Password** and save the credentials it shows.
2. Choose storage:
   - **StartOS shared volume:** [Give Lidarr access to the volume](#keeping-your-library-on-a-shared-volume).
   - **File manager:** Use FileBrowser Quantum or NextExplorer, then run **Media Storage** and select the file manager.
3. If you use qBittorrent or NZBGet, run **Set Download Location** in the downloader and choose the same storage. For a shared volume, give the downloader **Read/write** access first. If **Shared volume** is not offered, update the downloader or use a file manager for downloads and select it in Lidarr's **Media Storage**. Then run Lidarr's **Connect qBittorrent**, **Connect NZBGet**, or both. Configure your news server in NZBGet when using Usenet.
4. Start Lidarr, open its **Web UI**, and sign in.
5. Create a `music` folder on your chosen storage, separate from your download folder. To create folders in a managed local shared volume, give FileBrowser Quantum or NextExplorer **Read/write** access to that volume and open it there. In Lidarr, open **Settings → Media Management → Root Folders** and add the folder:
   - Shared volume: `/mnt/volumes/<volume name>/music`
   - FileBrowser Quantum's own storage: `/mnt/filebrowser/music`
   - NextExplorer's own storage: `/mnt/nextexplorer/<location>/music`, where `<location>` is a location such as `Files`.
6. Add indexers in Lidarr's **Settings → Indexers**. If you use Prowlarr on this server, run **Connect Prowlarr**. Indexers configured in Prowlarr then sync to Lidarr without copying API keys.
7. Choose your quality and metadata profiles, then add an artist with **Library → Add New**. Follow the upstream quick-start guide for monitoring and searching.

Keep downloads and the music library in separate folders on the same volume for hardlinks where the filesystem supports them. Lidarr cannot import downloads saved only inside qBittorrent's local storage.

For existing music, follow **Importing an Existing Library** before adding its root folder; scanning, renaming, and tag-writing settings can change your files.

## Keeping your library on a shared volume

A shared volume is a folder StartOS manages outside any one service — on your server's drive, an external drive, or a network share — so several services, and other devices, can use the same files. You can use one in place of a file manager:

1. In StartOS, open **System → Shared Volumes** and create a volume, or pick one you already have.
2. Give Lidarr **Read/write** access to it, either there or on Lidarr's **Shared Volumes** tab. There is nothing to choose in **Media Storage**.

Things to know:

- **Each service needs its own access.** Lidarr only imports downloads from a volume it has been given itself.
- **Lidarr can follow a volume rename.** On restart it updates its saved paths without moving audio files or discarding manual matches. For best results, give Lidarr **Read/write** access and choose an unused name. Avoid names containing `%`, `_`, or `\`, and changes that only alter capitalization.
- **If a rename stalls**, check **Shared Volumes** and the Lidarr log for the reason. If Lidarr hasn't started changing its saved paths, you can give the volume its previous name back. Otherwise Lidarr must finish the pending rename first. Don't delete a root folder to retry; that removes Lidarr's track-file records.
- **Changing a volume's name or grant restarts Lidarr.** Following a rename may take longer for a large library.
- **If a volume is offline** — an unplugged drive, a network share that is down — Lidarr keeps running, and the **Shared Volumes** health check names what is missing.
- **Lidarr can show a “mounted read-only” warning** under **System → Status** even with read-write access. Check the grant in StartOS; a read-only grant still prevents Lidarr from writing to that volume.
- **Back the volume up separately.** A backup of Lidarr does not include the files on a shared volume; select the volume itself when you create a StartOS backup.

## Using Lidarr

- **Reset Admin Password** generates a replacement password and restarts Lidarr. Use this action rather than changing the login in Lidarr's settings.
- **Media Storage** changes the file managers Lidarr can access and restarts it. Existing files stay where they are; removing a file manager makes its folders unavailable to Lidarr. Shared volumes are not chosen there.
- **Connect qBittorrent** / **Disconnect qBittorrent** adds or removes the `qBittorrent (StartOS)` download client. Its address and API key follow qBittorrent automatically; you do not need to reconnect after changing qBittorrent's password.
- **Connect NZBGet** / **Disconnect NZBGet** manages only `NZBGet (StartOS)` and restarts Lidarr. It uses category `lidarr` initially; keep that category in NZBGet, or change it consistently in both applications. The restricted connection credentials follow NZBGet automatically and remain valid when its admin password is reset. Existing qBittorrent and manually named clients remain untouched.
- **Connect Prowlarr** / **Disconnect Prowlarr** adds Lidarr to Prowlarr's **Settings → Apps** as `Lidarr (StartOS)`, so Prowlarr syncs its indexers here, or removes it, and restarts Lidarr. Disconnecting leaves the indexers already synced; delete the ones ending in **(Prowlarr)** under **Settings → Indexers**.
- You can configure another download client manually in Lidarr. Its completed files must be accessible through a shared volume Lidarr has access to or one of your selected file managers.

Back up your shared volume or selected file manager as well as Lidarr: Lidarr's backup covers its settings and library database, not your music files.

## Important limitations

Artist and album lookups require Lidarr's hosted metadata service. If searches or imports cannot retrieve metadata, check upstream's metadata-service status before changing your package settings. This package does not include a private metadata server.

If you publish the Web UI through a tunnel to keep your home IP private, send Lidarr's outbound traffic through that tunnel too; metadata providers and indexers otherwise see your normal outbound address. A tunnel used only to reach an otherwise inaccessible port needs no such change.
