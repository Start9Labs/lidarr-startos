# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

- Keep `parseTagValue: false` on the `config.xml` model: numeric-looking API keys must remain strings.
- Apply passwords through `PUT /api/v1/config/host`, never a hand-written database hash. Lidarr uses the API's `v1` prefix independently of its application version.
- Never change `sharedVolumePath`: qBittorrent mounts each shared volume at the same path, and Lidarr imports by the path qBittorrent reports.
- Keep `sharedVolumeNames` keyed by volume id and replaced whole, never merged: a name left behind by a revoked volume would be mistaken for a rename of whichever volume takes that name next.
