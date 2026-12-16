# Changelog

All notable changes to **dsh-power-saver** are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.1.3] - 2026-12-16

### Fixed
- A failed save no longer leaves the UI on a change the host never persisted: optimistic updates in the settings page and the `/power` picker roll back and re-read the host state, and the picker shows an error card.
- Config writes are serialized and committed only after reaching disk; a failed write leaves memory, disk and subscribers unchanged. Temporary files use unique names and are removed on failure.
- A corrupt `power-saver.json` is moved aside to `power-saver.json.corrupt-<timestamp>` and reported through the logger instead of being silently replaced.
- Commands and web routes follow the lifetime of the `commands` / `webServer` services, so routes come back after the web server restarts.
- `/power` and `/eco` report save failures as errors instead of throwing.
- Web routes: writes require `content-type: application/json` (415 otherwise), invalid JSON returns 400 and storage failures 500; hosts that pass no peer only accept loopback callers.
- The blank-session fallback only uses the Hero composer when it belongs to the same session (when the DOM says so).

### Changed
- `lib/client.js` embeds a generated copy of `lib/config.js` + `lib/css.js` (`npm run sync:client`); tests and CI fail when it is stale. `nextValueForOption` moved into `lib/config.js`.
- `/eco` is documented and registered as an exact alias of `/power` (same hint and arguments).
- Documentation: clarified boolean option semantics, compatibility scope (developed on DSH desktop 0.3.0-rc.1), and that the profiling numbers are single-machine observations. Added `docs/DETAIL.en.md`, this changelog and CI.

## [0.1.2] - 2026-12-16
### Fixed
- Menu surfaces stay opaque when `backdropBlur` is disabled.

## [0.1.1] - 2026-12-16
### Fixed
- `/power` and `/eco` work in blank new conversations, with a popup picker and Hero feedback overlay.

## [0.1.0] - 2026-12-16
- Initial release.

[Unreleased]: https://github.com/MDX-Tom/dsh-power-saver/compare/v0.1.3...HEAD
[0.1.3]: https://github.com/MDX-Tom/dsh-power-saver/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/MDX-Tom/dsh-power-saver/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/MDX-Tom/dsh-power-saver/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/MDX-Tom/dsh-power-saver/releases/tag/v0.1.0
