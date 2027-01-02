# Changelog

All notable changes to **dsh-power-saver** are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [0.3.1] - 2027-01-02

### Fixed — hidden WAAPI and Eco / Ultra completeness
- Added a scoped WAAPI guard for `SessionPanelToggle`: DSH 0.4 keeps four
  infinite bead `Animation` objects `running` in `document.getAnimations()`
  even after the glow track becomes `display:none`. The guard pauses only
  animations targeting the hidden glow track while `sessionGlow` is `off`,
  blocks the controller's later `play()` calls, resumes them when switched back
  to `native`, and restores the native `Element.prototype.animate` /
  `Animation.prototype.play` functions on plugin disposal or failure.
- `freezeAllAnimations` verification and the `sessionGlow` probe now treat any
  `running`/`pending` animation as a miss, including hidden targets, so a
  verified Ultra state also guarantees the hidden glow WAAPI is paused.
- `eco` now enables `extraAnimations`; untouched legacy eco configs without
  `freezeAllAnimations` are migrated to the new eco defaults, so existing eco
  users also stop DSH 0.4 secondary pulses and the home canvas after reload.
- Added hidden-WAAPI guard and probe regression tests (34 tests total).

## [0.3.0] - 2027-01-02

### Fixed — foreground GPU drain on DSH 0.4.0-rc.2
- Added the `freezeAllAnimations` catch-all option and enabled it in the `ultra`
  preset. It freezes every remaining CSS animation/transition with a
  low-specificity `:where()` rule, hides the DSH 0.4 `[data-home-whale]` canvas,
  and keeps an `aria-busy="true"` marker visible after its pulse is removed.
- Covered the new DSH 0.4.0-rc.2 foreground-only loops that survived the old
  Ultra rules: the turn-rail `dsh-turn-mark-busy` infinite opacity pulse
  (`[aria-busy="true"]::before`), hero title fish hover animation, home whale
  canvas rAF decoration, input pending/sending dots/spinner, and other
  connection/loading loops via the catch-all.
- `extraAnimations` now also disables `[aria-busy="true"]::before`,
  `[data-sending]`, `[data-sending] *` and the home canvas for non-Ultra custom
  configurations.
- `backdropBlur` now strips `backdrop-filter` / `-webkit-backdrop-filter` from
  all elements and pseudo-elements, covering new hard-coded 0.4 blurs and
  third-party panels in addition to the shared DSH tokens.
- `sidebarVibrancy` now also makes `html`/`body`, the frame background and
  `[data-shell-bottom]` opaque and flattens the DSH 0.4 sidebar tint/wash/glass
  tokens, in addition to the existing sidebar column override.

### Changed — DSH 0.4.0-rc.2 compatibility and reliability
- Raised `engines.dsh` to `^0.4.0-rc.2` after verifying the running DSH version
  and the current `plugins.row.config`, `commandUi`, `commands`,
  `command/executed` and owner-peer route contracts.
- The value probe now also checks every element's computed `backdropFilter` and
  verifies `freezeAllAnimations` against `document.getAnimations()` plus the
  home canvas visibility.
- Fixed SSE sync dying permanently after three errors: the client now closes
  the failed stream and reconnects with exponential backoff (1s, 2s, 4s, … up
  to 30s), resets the backoff on `open`, resyncs the config after reconnect,
  and clears the reconnect timer on plugin disposal.
- Legacy `preset: "ultra"` config files without `freezeAllAnimations` are
  migrated on normalization to `freezeAllAnimations: true`; `off` keeps it
  false and `eco` keeps it false. The option is toggleable via settings UI,
  `/power`, the popup picker and `/power toggle freeze`.
- Replaced hard-coded “7 items” UI/copy with `OPTION_KEYS.length` so the new
  option is reflected consistently; settings summary now reports 8 items.
- Added tests for legacy Ultra migration, global backdrop/freeze CSS,
  freeze-all probe behavior, 8-item counts and SSE reconnection after more
  than three errors (31 tests total).

## [0.2.0] - 2026-12-28

### Changed — DSH 0.4 compatibility
- Settings page registers into the DSH 0.4 `plugins.row.config` slot under
  `dsh-power-saver#power-saver`; the removed `settings.plugins.tab` slot is no
  longer used. The component renders a concise summary string for `summary`
  and the full page for `view: 'page'`.
- Declared `engines.dsh: ^0.4.0-rc.1` for the current DSH runtime.
- Copies of the main DSH 0.4 DOM anchors were checked statically against the
  installed source: `data-chat-running` + `RunningWhaleTail`, `TextShimmer`
  inert decoration, `SessionPanelToggle` glow track, `StateDot` ongoing
  rotor/arcs, backdrop-blur tokens and the macOS `AppFrame` sidebar structure.
  Runtime visual/computed-style verification is still pending a GUI check.
- `extraAnimations` now covers the DSH 0.4 timeline progress sweep
  (`.timeline-progress:not([data-segmented])[data-status="active"] > span::after`);
  legacy/third-party hooks remain best-effort.
- Added client-side `probePowerSaver`: it counts configured rules separately
  from verified rules (matching DOM + computed style), exposes pending-target,
  unverified, and not-applicable states, and only marks options as verified
  after a real page check. UI wording now says "configured/verified" instead
  of claiming every saved option is already effective.
- Saving clears stale success notices, older in-flight GET/SSE snapshots can
  no longer overwrite a newer saved config, and SSE error handling/resync is
  bounded instead of retrying forever.
- `plugins.row.config` summary view returns a concise description instead of
  an empty node.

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

[Unreleased]: https://github.com/MDX-Tom/dsh-power-saver/compare/v0.3.1...HEAD
[0.3.1]: https://github.com/MDX-Tom/dsh-power-saver/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/MDX-Tom/dsh-power-saver/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/MDX-Tom/dsh-power-saver/compare/v0.1.3...v0.2.0
[0.1.3]: https://github.com/MDX-Tom/dsh-power-saver/compare/v0.1.2...v0.1.3
[0.1.2]: https://github.com/MDX-Tom/dsh-power-saver/compare/v0.1.1...v0.1.2
[0.1.1]: https://github.com/MDX-Tom/dsh-power-saver/compare/v0.1.0...v0.1.1
[0.1.0]: https://github.com/MDX-Tom/dsh-power-saver/releases/tag/v0.1.0
