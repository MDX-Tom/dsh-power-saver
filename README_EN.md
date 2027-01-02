<h1 align="center">🔋 dsh-power-saver</h1>

<p align="center">
  Foreground GPU & Battery Power Saver for DeepSeek Harness (DSH)
</p>

<p align="center">
  <img alt="DSH Plugin" src="https://img.shields.io/badge/DSH-Plugin-4c6ef5?style=flat-square" />
  <img alt="Node.js 22+" src="https://img.shields.io/badge/Node.js-22%2B-339933?style=flat-square&logo=node.js&logoColor=white" />
  <img alt="Cordis" src="https://img.shields.io/badge/Cordis-Ready-blueviolet?style=flat-square" />
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/License-MIT-yellow?style=flat-square" /></a>
</p>

<p align="center">
  <a href="README.md">简体中文</a> · <strong>English</strong>
</p>

> [!IMPORTANT]
> **Eliminates high foreground GPU, Raster-Worker, and `WindowServer` power drain while DeepSeek Harness runs tasks — without touching system-wide macOS Accessibility settings or patching the app bundle.**
>
> Built with zero background polling, zero `MutationObserver`s, and hash-independent semantic CSS selectors.

---

## Why This Plugin Exists

On macOS (especially 120Hz ProMotion Liquid Retina XDR displays), DeepSeek Harness Desktop exhibits severe battery drain when kept in the foreground during an active task, while dropping to near-zero power as soon as it is backgrounded or the task completes.

Live process profiling (`ps -M` / `sample`) on the author's Apple Silicon machine with a 120Hz ProMotion display shows (single-machine observations; numbers vary with hardware, DSH version and workload) the task host (`dsh-desktop-host`) uses under **0.5% CPU**, while the Electron GPU process (**25%–31% CPU**), Renderer `Compositor` (**10%+ CPU**), 8 Raster Worker threads, and `WindowServer` stay continuously hot due to **four running-state UI effects combined with full-window macOS vibrancy**:

1. **20 FPS APNG CSS `mask` (`RunningWhaleTail`)**: a 60-frame, 50ms/frame APNG (`running-whale@2x.png`) used as an alpha mask triggers main-thread invalidation every 50ms → raster-worker repaints into zero-copy `IOSurface` buffers → continuous `CA::Transaction::commit()` and Display P3 ColorSync profile validation.
2. **32 FPS dual-DOM `mask-image` sweep (`TextShimmer`)**: forces 32 GPU masked render passes per second across the running status row and active tool/reasoning rows.
3. **120Hz multi-bead `mask: exclude` border glow (`SessionPanelToggle`)**: animates overlapping radial-gradient beads via Web Animations at full display refresh rate inside a composite ring mask.
4. **120Hz 3-layer `StateDot` spinners + macOS `vibrancy: "sidebar"` + `blur(40px)` floating docks**: continuous 120Hz commits over translucent window surfaces keep both the GPU and `WindowServer` awake.
5. **New foreground loops in DSH 0.4**: the active multi-turn rail uses an infinite `dsh-turn-mark-busy` opacity pulse on `aria-busy="true"`, and the home view adds a hover-animated title fish plus a click-triggered `[data-home-whale]` canvas `requestAnimationFrame` loop. Input pending/sending and connection indicators add more loops outside the original seven selectors, so Ultra could still submit compositor frames until the window was backgrounded.

---

## Preview

<table>
  <thead>
    <tr>
      <th align="center">🎛️ Interactive Quick Picker (<code>/power</code>)</th>
      <th align="center">📊 Live Switch &amp; Status Readout (DSH 0.4 UI)</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="center" width="50%">
        <img src="https://raw.githubusercontent.com/MDX-Tom/dsh-power-saver/main/assets/power-popup-demo.png" width="100%" alt="/power native popupSelect picker in DeepSeek Harness" />
      </td>
      <td align="center" width="50%">
        <img src="https://raw.githubusercontent.com/MDX-Tom/dsh-power-saver/main/assets/power-command-demo.jpg" width="100%" alt="/power slash command output in DeepSeek Harness" />
      </td>
    </tr>
    <tr>
      <td align="center">
        <sub><b>Works in both blank new chats and active chats</b>: Press Enter on <code>/power</code> to open DSH's native picker for presets and all 8 toggles, with solid opaque menu surfaces even when backdrop blur is off</sub>
      </td>
      <td align="center">
        <sub><b>Zero-restart style-layer updates</b>: Run <code>/power status | eco | ultra | off | toggle &lt;option&gt;</code> to switch presets or inspect the 8 configured optimizations; the settings page verifies which effects actually match the current page</sub>
      </td>
    </tr>
  </tbody>
</table>

---

## Presets & Granular Controls

| Preset | Behavior |
| :--- | :--- |
| **`eco` (Default)** | Replaces APNG whale mask with built-in static SVG, disables `TextShimmer`, pauses the hidden `SessionPanelToggle` glow Web Animations, disables all backdrop blur and the new DSH 0.4 secondary pulses; throttles `StateDot` spinners from 120Hz down to 8fps (`steps(12, end)`); keeps macOS sidebar vibrancy intact. |
| **`ultra`** | Freezes all known running-state animations and adds a catch-all CSS animation/transition freeze, hides the 0.4 home whale canvas, flattens macOS sidebar vibrancy and all backdrop filters to opaque fills for maximum battery life. |
| **`off`** | Removes all style overrides immediately so you can A/B compare power consumption in Activity Monitor. |

| Option | Values | Notes |
| :--- | :--- | :--- |
| `runningWhale` | `static` / `native` | static SVG instead of the 20fps APNG mask |
| `textShimmer` | `off` / `low-fps` (5fps) / `native` | |
| `sessionGlow` | `off` / `native` | |
| `stateDot` | `off` / `low-fps` (8fps) / `native` | |
| `backdropBlur` | `true` = blur **disabled** / `false` | boolean options mean "optimization on"; key names kept for config compatibility |
| `sidebarVibrancy` | `true` = sidebar **flattened** / `false` | |
| `extraAnimations` | `true` = secondary animations **stopped** / `false` | |
| `freezeAllAnimations` | `true` = catch-all CSS animation/transition freeze + home canvas hidden / `false` | takes precedence when combined manually with low-fps modes |

**Compatibility**: adaptation and verification target is DSH desktop `0.4.0-rc.2` (`engines.dsh: ^0.4.0-rc.2`). The host layer keeps the Cordis 4 root and owner-only route compatibility handling; earlier DSH releases are excluded by `engines.dsh` and are not regression-tested. The 0.4.0-rc.2 DOM anchors were checked against the installed source and verified with the runtime probe on a live page: `StateDot`, all-element backdrop blur removal, macOS sidebar flattening and the catch-all animation freeze matched, with zero `getAnimations()` entries reported while the page was idle. The settings page includes a **Verify current page** action that counts only options whose computed style actually matches; runtime behavior still depends on a little DOM structure (`:has()`, `span:first-child`).

**Consistency**: `lib/config.js` + `lib/css.js` are the single implementation; `lib/client.js` embeds a generated copy (`npm run sync:client`) that tests and CI verify. Config writes are serialized and committed only after they reach disk; a failed save rolls the UI back. A corrupt config file is moved to `power-saver.json.corrupt-<timestamp>` and logged. Routes require the owner peer (loopback only on hosts that pass none) and JSON content type for writes.

**Hidden WAAPI guard**: with `sessionGlow=off`, the plugin not only hides the DSH 0.4 glow track with CSS but also pauses the four infinite Web Animations the controller keeps `running` inside that hidden track, blocking later `play()` calls. Switching back to `native` resumes them; plugin disposal restores the original `Element.prototype.animate` and `Animation.prototype.play`.

---

## Installation

### From npm

```bash
dsh plugin add dsh-power-saver
# or
pnpm add dsh-power-saver
```

### From Git URL

```bash
dsh plugin --profile desktop add https://github.com/MDX-Tom/dsh-power-saver.git
```

### Local Development Link

```bash
cd ~/.dsh/profiles/desktop
pnpm add "link:/path/to/dsh-power-saver"
# Add "dsh-power-saver" to dsh.profile.bundles in package.json, then restart DSH.
```

---

## Usage

- **Settings UI**: Open **Settings → Plugins → 前台节能降耗 (Power Saver)** and its configure entry (DSH 0.4 row configuration) to switch presets or toggle each of the 8 optimizations live with zero restart.
- **Slash Commands (works in both blank new conversations and active chats)**: Type `/power` (or its exact alias `/eco`, same arguments) in any chat composer:
  - Bare `/power` (or picking `/power` from the `/` menu): opens DSH's native `popupSelect` picker right above the composer
  - `/power status` (automatically shows a dismissible overlay card above the Hero composer in blank new conversations)
  - `/power eco`
  - `/power ultra`
  - `/power off`
  - `/power toggle <whale|shimmer|glow|dot|blur|vibrancy|extra|freeze>` (`freeze` = catch-all animation freeze)

---

## Testing

```bash
cd dsh-power-saver
npm test
# after editing lib/config.js or lib/css.js:
npm run sync:client
```

See [CHANGELOG.md](CHANGELOG.md) for release notes.

---

## License

[MIT](LICENSE)
