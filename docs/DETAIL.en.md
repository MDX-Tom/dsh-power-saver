### What the plugin does

**dsh-power-saver** reduces the GPU process, renderer compositor and macOS `WindowServer` load that DeepSeek Harness (DSH) causes while a task runs in the foreground:

- **Known running-state render sources plus a catch-all for newer DSH builds**:
  1. **20 FPS APNG CSS `mask` (whale tail icon)**: replaced by DSH's built-in static SVG.
  2. **32 FPS dual-DOM `mask-image` sweep (`TextShimmer`)**: disabled, or throttled to 5 fps.
  3. **120 Hz multi-bead `mask: exclude` border glow (`SessionPanelToggle`)**: disabled.
  4. **120 Hz three-layer spinner (`StateDot`) + 40px backdrop blur + macOS vibrancy**: spinner throttled to 8 fps or frozen, `--dsw-menu-backdrop-filter` set to `none` with opaque menu surfaces, sidebar vibrancy optionally flattened.
  5. **New DSH 0.4 motion**: the infinite `dsh-turn-mark-busy` pulse on `aria-busy="true"` turn-rail marks, the hover-animated title fish and click-triggered `[data-home-whale]` canvas rAF loop, plus pending/sending and connection indicators. `extraAnimations` covers the known hooks; Ultra also turns on `freezeAllAnimations`, a zero-specificity `:where()` catch-all that freezes every CSS animation/transition, hides the home whale canvas, and forces `backdrop-filter: none` on all elements so future CSS motion cannot keep the GPU awake.
- **No polling overhead of its own**: no `setInterval`, no `MutationObserver`, no `requestAnimationFrame`; one `<style>` tag plus a passive SSE channel. A `setTimeout` reconnect exists only while disconnected and uses bounded exponential backoff (1s up to 30s, reset on open) instead of permanently stopping after three errors.
- **Actually pause the hidden WAAPI beads**: in DSH 0.4, `SessionPanelToggle` keeps four infinite Web Animations `running` in `document.getAnimations()` even after the glow track is hidden with `display:none`. With `sessionGlow=off` in Eco/Ultra, a guard limited to that hidden track pauses them through `Element.prototype.animate` / `Animation.prototype.play` and blocks later controller `play()` calls; switching back to `native` resumes them and plugin disposal restores the native prototype methods.
- **Hash-independent selectors**: semantic `data-*` attributes and theme tokens; re-checked against DSH desktop 0.4.0-rc.2 and verified in a live page, with a little DOM structure still relied on, so a major UI redesign may need an update.
- **Reliable saving**: writes are serialized and committed only after reaching disk; a failed save rolls the UI back, and a corrupt config file is backed up as `.corrupt-<timestamp>` and logged.

---

### Presets

| Preset | Behavior |
| :--- | :--- |
| **`eco` (default)** | Static whale, no shimmer, hidden glow with its infinite WAAPI paused, no backdrop blur and no DSH 0.4 secondary pulses/canvas; `StateDot` at 8 fps; sidebar vibrancy kept. |
| **`ultra`** | Every known running-state animation frozen, catch-all CSS motion freeze, home whale canvas hidden, all backdrop blur removed, sidebar vibrancy flattened, secondary pulses stopped. |
| **`off`** | All overrides removed so you can compare power draw in Activity Monitor. |

Boolean options mean "optimization on": `backdropBlur: true` disables blur, `sidebarVibrancy: true` flattens the sidebar, `extraAnimations: true` stops known secondary animations, `freezeAllAnimations: true` freezes all CSS animations/transitions and hides the home whale canvas. A legacy config labelled `preset: "ultra"` without the new field is normalized to `true`; if combined manually, the full freeze takes precedence over low-fps modes.

---

### Commands and settings

- **Settings → Plugins → 前台节能降耗 (Power Saver)** row configuration: switch presets or individual options; saving updates the style layer without restart. Use **Verify current page** to count only optimizations whose computed style currently matches (rules without a mounted target show as pending, not verified).
- **Slash commands** (`/eco` is an exact alias of `/power`):
  - `/power status` · `/power eco` · `/power ultra` · `/power off`
  - `/power toggle <whale|shimmer|glow|dot|blur|vibrancy|extra|freeze>` (`freeze` = `freezeAllAnimations`)
