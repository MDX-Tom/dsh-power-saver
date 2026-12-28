### What the plugin does

**dsh-power-saver** reduces the GPU process, renderer compositor and macOS `WindowServer` load that DeepSeek Harness (DSH) causes while a task runs in the foreground:

- **Four running-state render sources**:
  1. **20 FPS APNG CSS `mask` (whale tail icon)**: replaced by DSH's built-in static SVG.
  2. **32 FPS dual-DOM `mask-image` sweep (`TextShimmer`)**: disabled, or throttled to 5 fps.
  3. **120 Hz multi-bead `mask: exclude` border glow (`SessionPanelToggle`)**: disabled.
  4. **120 Hz three-layer spinner (`StateDot`) + 40px backdrop blur + macOS vibrancy**: spinner throttled to 8 fps or frozen, `--dsw-menu-backdrop-filter` set to `none` with opaque menu surfaces, sidebar vibrancy optionally flattened.
- **No overhead of its own**: no `setInterval`, no `MutationObserver`, no `requestAnimationFrame`; one `<style>` tag plus a passive SSE channel.
- **Hash-independent selectors**: semantic `data-*` attributes and theme tokens; re-checked against DSH desktop 0.4.0-rc.1, with a little DOM structure still relied on, so a major UI redesign may need an update.
- **Reliable saving**: writes are serialized and committed only after reaching disk; a failed save rolls the UI back, and a corrupt config file is backed up as `.corrupt-<timestamp>` and logged.

---

### Presets

| Preset | Behavior |
| :--- | :--- |
| **`eco` (default)** | Static whale, no shimmer, no border glow, no 40px blur; `StateDot` at 8 fps; sidebar vibrancy kept. |
| **`ultra`** | Every running-state animation frozen, sidebar vibrancy flattened, secondary pulses stopped. |
| **`off`** | All overrides removed so you can compare power draw in Activity Monitor. |

Boolean options mean "optimization on": `backdropBlur: true` disables the blur, `sidebarVibrancy: true` flattens the sidebar, `extraAnimations: true` stops secondary animations.

---

### Commands and settings

- **Settings → Plugins → 前台节能降耗 (Power Saver)** row configuration: switch presets or individual options; saving updates the style layer without restart. Use **Verify current page** to count only optimizations whose computed style currently matches (rules without a mounted target show as pending, not verified).
- **Slash commands** (`/eco` is an exact alias of `/power`):
  - `/power status` · `/power eco` · `/power ultra` · `/power off`
  - `/power toggle <whale|shimmer|glow|dot|blur|vibrancy|extra>`
