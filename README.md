<p align="center">
  <img src="icon.png" alt="Lidarr Logo" width="21%">
</p>

# Lidarr on StartOS

> Everything not listed in this document should behave the same as upstream
> Lidarr. If a feature, setting, or behavior is not mentioned here, the upstream
> documentation is accurate and fully applicable — see the Documentation section
> of `instructions.md` for links.

[Lidarr](https://github.com/Lidarr/Lidarr) manages a music collection by monitoring artists, acquiring releases through download clients, and importing tracks.

- **Wrapper repo:** <https://github.com/Start9Labs/lidarr-startos>

---

## Table of Contents

- [Image and Container Runtime](#image-and-container-runtime)
- [Volume and Data Layout](#volume-and-data-layout)
- [File Models](#file-models)
- [Dependencies](#dependencies)
- [Network Access and Interfaces](#network-access-and-interfaces)
- [Installation and First-Run Flow](#installation-and-first-run-flow)
- [Actions](#actions)
- [Tasks](#tasks)
- [Health Checks](#health-checks)
- [Backups and Restore](#backups-and-restore)
- [Limitations and Differences](#limitations-and-differences)
- [Quick Reference for AI Consumers](#quick-reference-for-ai-consumers)

---

## Image and Container Runtime

The unmodified `lscr.io/linuxserver/lidarr` image runs its `/init` entrypoint as PID 1 (`runAsInit`), with `PUID=1000`, `PGID=1000`, and `TZ=Etc/UTC`. It supports x86_64 and aarch64. The primary daemon's subcontainer is `lidarr-sub`.

The image's init owns `/config` as uid 1000. Its Docker update mechanism disables in-app updates. The `reconcile` oneshot runs after daemon readiness on every start, calling the local API to apply the stored admin login and reconcile the optional qBittorrent and NZBGet clients through `reconcileArrDownloadClient`, imported from `nzbget-startos`. A separate `prowlarr` oneshot manages Lidarr's application record in Prowlarr (see [Dependencies](#dependencies)).

## Volume and Data Layout

Lidarr owns three volumes. Media files live on shared volumes granted to Lidarr and on selected file-manager volumes.

| Volume                     | Mount point                    | Contents                                                                                                        |
| -------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `main`                     | `/config`                      | `config.xml`, `lidarr.db`, `logs.db`, `MediaCover/`, logs, application backups, and other upstream app data     |
| `startos`                  | Not mounted                    | `store.json`                                                                                                    |
| `public`                   | Not mounted                    | `api-key`, for dependents to mount read-only                                                                    |
| FileBrowser Quantum `data` | `/mnt/filebrowser`             | Shared media and completed downloads, while selected and installed                                              |
| NextExplorer `data`        | `/mnt/nextexplorer`            | Shared media and completed downloads, one folder per location, while selected and installed                     |
| Shared volumes             | `/mnt/volumes/<name>`          | Shared media and completed downloads; every shared volume granted to Lidarr, read-write or read-only as granted |
| qBittorrent `public`       | `/mnt/qbittorrent` (read-only) | Its Web API key, while connected and installed                                                                  |
| NZBGet `public`            | `/mnt/nzbget` (read-only)      | Restricted integration credentials, while connected and installed                                               |
| Prowlarr `public`          | `/mnt/prowlarr` (read-only)    | Its API key, while installed and the connection is on, undecided, or awaiting removal                           |

The media mount points match qBittorrent, NZBGet and Jellyfin. Download paths reported by either downloader therefore need no remote path mapping. A download and library directory on the same mount can share hardlinks; different file managers cannot.

Shared volumes follow the same contract by name. Every shared volume granted to Lidarr is mounted at `/mnt/volumes/<volume name>`. qBittorrent and NZBGet releases with shared-volume support use the same path. Grants do not pass through a dependency: Lidarr and the downloader each need access to the volume for an import. An unavailable volume leaves an inaccessible read-only placeholder at its mount point and fails the Shared Volumes check; Lidarr runs, and root folders on it show as missing until it is back.

Renaming a shared volume changes its mount point, and the start that follows a rename moves Lidarr's saved paths with it. `store.json` records, by volume id, the name Lidarr's paths use. When a mounted volume's name differs from it, the package also mounts that volume read-only at its old path and the reconcile oneshot does the following through Lidarr's API:

1. Queues one Move Artist command from the old volume path to the new one. Lidarr rewrites every track-file record under the old path, unmapped files included, but only while the old path exists; the read-only alias mount provides it. This runs first: once a root folder or artist is registered at the new path, a scan there records the same files again, and Lidarr rejects a second record for a path. A rename whose targets already have records stops here and is logged.
2. Checks that no track-file record is left under the old path. The command reports success even when its update fails.
3. Adds each root folder at the new path, with the old one's settings, and updates each artist path, import list root folder, remote path mapping and recycle bin path under the old path, without moving files.
4. Deletes the old root folders. Deleting a root folder deletes the track-file records under it, so this runs last.

Nothing on disk moves. The recorded name changes only after every step succeeds, so a failed or interrupted rename is retried from the start on the next start, and each step is safe to repeat. A volume that is offline keeps its old name until it is back. When renames chain, each runs only after the one that frees its target name, and none moves onto a name that an offline or unfollowed volume's paths still use. Two volumes that swap names while Lidarr is stopped form a cycle that is not followed: their paths keep the old names, which now point at the other volume, and the log says so.

## File Models

Three models separate package state, upstream configuration, and the API-key sharing contract.

| File                 | Format | Ownership                                                                                                                                                                                                                                                                                                                                                 |
| -------------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `startos/store.json` | JSON   | Install seeds `apiKey`; actions set `adminPassword`, `mediaSources`, `qbittorrentConnected`, `nzbgetConnected`, `prowlarrConnected` and `prowlarrRemovalPending`, and the oneshot clears `prowlarrLegacyPending`; reconciliation records each managed client id, `prowlarrAppId`, and `sharedVolumeNames`, the name each granted volume's saved paths use |
| `main/config.xml`    | XML    | Install disables analytics; every start merges the managed keys below, preserving other keys                                                                                                                                                                                                                                                              |
| `public/api-key`     | Text   | Init publishes the stored API key, without a newline                                                                                                                                                                                                                                                                                                      |

The stored admin password is plaintext on the unmounted `startos` volume because Lidarr's API requires the original value to reconcile its hashed credential. It is never placed in `config.xml` or written directly into the database.

On every start, the package enforces `ApiKey`, Forms authentication, authentication required for every address, an empty `AllowedHosts` list (accept any host), disabled in-container SSL, bind address `*`, HTTP port 8686, empty `UrlBase`, and `TrustedNetworks` set to the OS bridge address. Trusting that proxy allows HTTPS redirects to retain their scheme. Authentication cannot exempt local addresses because proxied clients arrive from the local bridge.

`AnalyticsEnabled=False` is seeded only on installation; subsequent changes belong to the user. Other upstream configuration survives package merges. An API key regenerated in the UI is restored from the store at the next start.

## Dependencies

All five dependencies are optional integrations, activated by the stored selection.

| Dependency     | Requirement while selected      | Purpose                                         |
| -------------- | ------------------------------- | ----------------------------------------------- |
| `filebrowser`  | Installed (`exists`)            | Read-write `data` mount for media               |
| `nextexplorer` | Installed (`exists`)            | Read-write `data` mount for media               |
| `qbittorrent`  | Running, health check `primary` | Download API and read-only key share            |
| `nzbget`       | Running, health check `primary` | Usenet API and read-only restricted credentials |
| `prowlarr`     | Running, health check `primary` | Indexer sync and read-only API key share        |

Both file managers use uid 1000, matching Lidarr. Selection remains stored when a dependency is uninstalled, but the missing volume is not mounted. Lidarr can still start; its missing root folders cannot be scanned or imported into. Reinstalling the dependency re-evaluates the mounts.

qBittorrent's bridge address comes from its exported host id and internal port, imported from its package. The address and shared API key are watched reactively; changes restart Lidarr and update the managed client. While qBittorrent is absent, its existing client record is left untouched.

NZBGet is resolved through its exported binding in the same way. Only the username and password from its `public/credentials.json` are watched reactively; changing NZBGet's published download path does not restart Lidarr. Startup reconciles the separate restricted username/password into Lidarr's database. Missing addresses or credentials leave the existing managed record untouched; it heals when the dependency returns. Credentials are not copied into this package's own file models, though Lidarr's database retains its configured client credential.

Prowlarr is resolved through its exported binding as well, and its API key read from `/mnt/prowlarr/api-key`; a change to either restarts Lidarr. The `prowlarr` oneshot calls `reconcileProwlarrApplication`, imported from `prowlarr-startos`: connected, it creates or updates the application `Lidarr (StartOS)` in Prowlarr with Lidarr's own bridge address and API key and sync level **Full Sync**, adopting a record by its stored id, that name, or the owned id Prowlarr's migration hands off; a record named plainly `Lidarr` is never adopted by name; disconnected, it deletes that record. It does not require `primary` and retries until Prowlarr answers. While Prowlarr is absent nothing of it is mounted, and a pending removal is dropped. Prowlarr deletes the record itself when Lidarr is uninstalled.

An upgrade from a release without **Connect Prowlarr** starts with `prowlarrConnected` set to `null` and `prowlarrLegacyPending` set to `true`. Until the handoff completes, Lidarr reads `/mnt/prowlarr/legacy-applications.json` (shape `legacyApplicationsShape`, imported from `prowlarr-startos`) and waits until Prowlarr publishes it. Its entry carries the old Connect Apps selection and owned record id. That id identifies the legacy record even after an explicit Connect or Disconnect. The legacy selection resolves only an undecided connection; an action's explicit choice takes precedence. Without an entry, an undecided connection adopts an existing `Lidarr (StartOS)` record and otherwise records `false`. Successful reconciliation clears `prowlarrLegacyPending`. Fresh installs seed both fields as `false` and never import a legacy selection or id.

A completed reconciliation never overwrites a later action's choice. Disconnecting records `prowlarrRemovalPending` until deletion succeeds or Prowlarr is absent; absence also clears the legacy handoff. A missing stored id does not prove that no record exists.

## Network Access and Interfaces

One interface serves the browser UI and authenticated API over the same HTTP listener.

| Id   | Host id    | Type | Internal port | Purpose        |
| ---- | ---------- | ---- | ------------- | -------------- |
| `ui` | `ui-multi` | `ui` | 8686          | Web UI and API |

`uiHostId` and `uiPort` are exported from `startos/utils.ts` for dependents, which mount the `public` volume read-only; `api-key` at its root is all that volume holds. Lidarr hands Prowlarr its address and key itself.

## Installation and First-Run Flow

Install generates the API key, seeds analytics off, and raises critical prompts for an admin password and media storage. Both must be completed before Lidarr starts; granting Lidarr a shared volume clears the media storage prompt without running it.

Before the first daemon launch, Forms authentication is enforced without an existing user. This closes upstream's claim-the-instance first-run screen: the UI requires login until `reconcile` creates the admin through the authenticated API. Restore retains the generated credentials and selections.

## Actions

Five actions write package state; changes read by `main` restart the service and apply on the next start if it was stopped.

### Set Admin Password / Reset Admin Password

Run for initial access or credential recovery. It replaces `adminPassword` with a generated password, returned masked and copyable alongside username `admin`. Repeated runs intentionally rotate the credential. Reconciliation verifies the stored login and applies it through the host-config API when necessary; login changes made in Lidarr's UI are reverted on the next start. Applying the change takes seconds plus a restart.

### Media Storage

Run when selecting or changing file-manager storage. It changes `mediaSources` and the read-write mounts; files are never moved or deleted. Repeating the same selection is safe. Removing a source makes its existing root folders unavailable until selected again. A changed selection costs a restart. Shared volumes are not chosen here, and the selection may be left empty once Lidarr has access to one.

### Connect qBittorrent / Disconnect qBittorrent

Run to toggle the local download-client integration. It changes `qbittorrentConnected`; reconciliation creates, updates, or deletes the client named `qBittorrent (StartOS)`. The client is tracked by id, with its case-insensitive unique name recovering an interrupted initial create.

The package owns that client's name, enabled state, host, port, SSL flag, API key, username, and password. Other fields, including its music category, remain user-controlled. Other manually added clients are untouched unless they use the reserved name. Creating the client disabled and then enabling it with `forceSave` avoids testing a dependency that may still be starting. Repeated reconciliation reuses the record rather than duplicating it. Toggling costs a restart.

### Connect NZBGet / Disconnect NZBGet

Run to toggle the Usenet download-client integration, independently of qBittorrent. It changes `nzbgetConnected`; reconciliation creates, updates, or deletes the client named `NZBGet (StartOS)`, tracked and recovered like the qBittorrent client. Imports need NZBGet's file manager selected in Media Storage.

The package owns that client's name, enabled state, host, port, SSL flag, username, and password; the credentials are NZBGet's restricted integration login, not its admin password. A new client gets category `lidarr`, which NZBGet defines; after that the category and other fields remain user-controlled. Other manually added clients are untouched unless they use the reserved name. Repeated reconciliation reuses the record rather than duplicating it. Repeating the action reverses the selection. Toggling costs a restart.

### Connect Prowlarr / Disconnect Prowlarr

Run once Prowlarr is installed so it syncs its indexers into Lidarr; run again to disconnect. It changes `prowlarrConnected`, which declares the dependency and has the `prowlarr` oneshot create or delete `Lidarr (StartOS)` in Prowlarr's **Settings → Apps**. Name, URLs, API key and sync level are reapplied on every start; sync categories and tags remain user-controlled. Disconnecting stops the sync, but indexers Prowlarr already added (named `<indexer> (Prowlarr)`) stay in Lidarr until deleted there. Toggling costs a restart.

## Tasks

Two critical prompts block startup while essential setup is incomplete.

| Action             | Raised when                                             | Cleared by                                                       |
| ------------------ | ------------------------------------------------------- | ---------------------------------------------------------------- |
| Set Admin Password | `adminPassword` is unset                                | Generating the password                                          |
| Media Storage      | `mediaSources` is empty and no shared volume is granted | Selecting at least one file manager, or granting a shared volume |

Init rechecks these conditions reactively, so clearing the stored values can raise the prompts again.

## Health Checks

The `primary` daemon's Web Interface check requests `/ping` on local port 8686 using the SDK's default grace period. It establishes web-listener availability, not metadata-provider or download-client availability.

A prolonged failure means startup, a database migration, or a crash needs investigation in the service log. The `reconcile` oneshot has no separate health check; API errors appear in the log as reconciliation failures. A ready listener alone does not establish successful reconciliation.

While any shared volume is granted, a second check, Shared Volumes (`shared-volumes`), reports once per start which volumes mounted, and fails naming any that is offline.

## Backups and Restore

StartOS stops Lidarr and copies the `startos` and `main` volumes. The SQLite database is quiescent; no separate database daemon or dump is needed. The `public` volume is not backed up; init rewrites `api-key` from `store.json`.

Excluded paths are `MediaCover/` (downloadable artwork), `logs/`, `logs.db*`, and `Backups/` (redundant application database backups). All remaining app data, package settings, credentials, and the API key are captured. Restore reuses them, and the next start reconciles each managed download client with its downloader's live address and credentials.

Mounted dependency volumes and shared volumes are outside this backup. Their data must be restored separately; otherwise the restored database references unavailable music. A shared volume is its own item in a StartOS backup, and a restored one is a new volume that has to be granted to Lidarr again.

## Limitations and Differences

The package deliberately owns access control and networking while leaving music-management choices in Lidarr.

1. The admin username, password, authentication method, listener settings, allowed hosts, proxy trust, and API key are package-managed; conflicting UI edits are reverted on restart.
2. There is no package-local music library or access to qBittorrent-local downloads. Media must be on a granted shared volume or a selected file-manager volume.
3. Prowlarr indexer sync covers Prowlarr on this server only, connected with Connect Prowlarr.
4. No downloader, player, or private metadata server is bundled. Metadata availability remains an external requirement.
5. Upstream handles database upgrades on startup; downgrades are not declared safe. Restore an older backup instead.
6. No riscv64 image is available.
7. **System → Status** can show “Mount containing an artist path is mounted read-only” for a writable shared volume. Lidarr reads the read-only placeholder beneath the volume's data mount. The grant in StartOS governs write access.

---

## Quick Reference for AI Consumers

This summary lists the package's operating surface without duplicating version pins.

```yaml
package_id: lidarr
image: lscr.io/linuxserver/lidarr
architectures: [x86_64, aarch64]
subcontainers: [lidarr-sub]
volumes:
  main: /config
  startos: store.json (not mounted)
  public: api-key (not mounted)
shared_volumes: /mnt/volumes/<name>, every granted one, read-write or read-only as granted
file_models:
  - startos/store.json
  - main/config.xml
  - public/api-key
startos_managed_env_vars: [PUID, PGID, TZ]
dependencies: [filebrowser, nextexplorer, qbittorrent, nzbget, prowlarr]
interfaces:
  ui: { host_id: ui-multi, type: ui, port: 8686, protocol: http }
actions:
  [
    set-admin-password,
    media-storage,
    connect-qbittorrent,
    connect-nzbget,
    connect-prowlarr,
  ]
tasks:
  - { action: set-admin-password, severity: critical }
  - { action: media-storage, severity: critical }
health_checks: [primary, shared-volumes]
oneshots: [reconcile, prowlarr]
```
