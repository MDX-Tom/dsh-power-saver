/**
 * Deterministic, hash-independent CSS generator for DeepSeek Harness (DSH).
 *
 * Targets stable semantic `data-*` attributes and structural DOM relationships
 * rather than hashed CSS Module class names so rules survive DSH rebuilds and
 * minor upgrades without breaking.
 * @module dsh-power-saver/lib/css
 */

import { normalizeConfig } from './config.js'

/**
 * Generate the stylesheet text corresponding to a power-saver configuration.
 * Returns an empty string when all options are in native/off state.
 * @param rawConfig - partial or normalized configuration.
 * @returns CSS stylesheet string.
 */
export function buildPowerSaverCss(rawConfig) {
  const config = normalizeConfig(rawConfig)
  const blocks = []

  // 1. RunningWhaleTail: replace 20 FPS 60-frame APNG CSS mask with DSH's built-in static SVG fallback.
  // Eliminates per-50ms Blink paint invalidation, 8x raster-worker tile repaints, and zero-copy IOSurface churn.
  if (config.runningWhale === 'static') {
    blocks.push(
      '/* [1] RunningWhaleTail: disable 20fps APNG mask, show built-in static SVG fallback */\n'
      + '[data-chat-running] span[aria-hidden="true"]:has(> svg) > span:first-child {\n'
      + '  display: none !important;\n'
      + '  mask: none !important;\n'
      + '  -webkit-mask: none !important;\n'
      + '  will-change: auto !important;\n'
      + '}\n'
      + '[data-chat-running] span[aria-hidden="true"]:has(> svg) > svg {\n'
      + '  display: initial !important;\n'
      + '}',
    )
  }

  // 2. TextShimmer: disable or throttle 32 FPS dual-DOM mask-image sweep render passes.
  if (config.textShimmer === 'off') {
    blocks.push(
      '/* [2] TextShimmer: disable 32fps mask-image overlay */\n'
      + '[data-shimmer] > span[aria-hidden="true"][inert] {\n'
      + '  display: none !important;\n'
      + '}\n'
      + '[data-shimmer] > span[aria-hidden="true"][inert] * {\n'
      + '  animation: none !important;\n'
      + '}',
    )
  } else if (config.textShimmer === 'low-fps') {
    blocks.push(
      '/* [2] TextShimmer: throttle 32fps sweep down to 5fps */\n'
      + '[data-shimmer] > span[aria-hidden="true"][inert] > span,\n'
      + '[data-shimmer] > span[aria-hidden="true"][inert] > span > span {\n'
      + '  animation-duration: 2.4s !important;\n'
      + '  animation-timing-function: steps(12, end) !important;\n'
      + '}',
    )
  }

  // 3. SessionPanelToggle: hide the masked ring track running multi-bead 120Hz Web Animations.
  if (config.sessionGlow === 'off') {
    blocks.push(
      '/* [3] SessionPanelToggle: disable 120Hz multi-bead mask-exclude border glow */\n'
      + '[data-session-panel-toggle] span[aria-hidden="true"] > span[data-active] {\n'
      + '  display: none !important;\n'
      + '  mask: none !important;\n'
      + '  -webkit-mask: none !important;\n'
      + '  animation: none !important;\n'
      + '}',
    )
  }

  // 4. StateDot (OngoingLoader): throttle 3x 120Hz spinner layers to 8 FPS, or freeze completely.
  if (config.stateDot === 'off') {
    blocks.push(
      '/* [4] StateDot: freeze ongoing spinner and release promoted transform layers */\n'
      + '[data-state="ongoing"][aria-hidden="true"] > span:has(> [data-side="left"]),\n'
      + '[data-state="ongoing"][aria-hidden="true"] [data-side="left"] > span,\n'
      + '[data-state="ongoing"][aria-hidden="true"] [data-side="right"] > span {\n'
      + '  animation: none !important;\n'
      + '  will-change: auto !important;\n'
      + '}',
    )
  } else if (config.stateDot === 'low-fps') {
    blocks.push(
      '/* [4] StateDot: throttle 120Hz spinner to 8fps while preserving phase period */\n'
      + '[data-state="ongoing"][aria-hidden="true"] > span:has(> [data-side="left"]),\n'
      + '[data-state="ongoing"][aria-hidden="true"] [data-side="left"] > span,\n'
      + '[data-state="ongoing"][aria-hidden="true"] [data-side="right"] > span {\n'
      + '  animation-timing-function: steps(12, end) !important;\n'
      + '}',
    )
  }

  // 5. Backdrop Blur: override DSH's shared blur(40px) saturate(150%) theme tokens
  // and raise menu surface opacity so menus remain solid & legible without backdrop blur.
  if (config.backdropBlur) {
    blocks.push(
      '/* [5] Backdrop blur: disable 40px GPU Gaussian blur and make menu surfaces opaque */\n'
      + ':root,\n'
      + 'html body {\n'
      + '  --dsw-menu-backdrop-filter: none !important;\n'
      + '  --dsw-mask-blur: none !important;\n'
      + '  --dsw-menu-surface-fill: rgb(250, 251, 252) !important;\n'
      + '  --dsw-specific-menu: rgb(250, 251, 252) !important;\n'
      + '  --dsw-alias-menu-group-header-fill: rgb(250, 251, 252) !important;\n'
      + '}\n'
      + 'html body[data-ds-dark-theme] {\n'
      + '  --dsw-menu-surface-fill: rgb(42, 43, 48) !important;\n'
      + '  --dsw-specific-menu: rgb(42, 43, 48) !important;\n'
      + '  --dsw-alias-menu-group-header-fill: rgb(42, 43, 48) !important;\n'
      + '}\n'
      + '/* Also cover hard-coded blurs in newer DSH chrome and third-party panels. */\n'
      + 'html body *,\n'
      + 'html body *::before,\n'
      + 'html body *::after {\n'
      + '  -webkit-backdrop-filter: none !important;\n'
      + '  backdrop-filter: none !important;\n'
      + '}',
    )
  }

  // 6. macOS Sidebar Vibrancy: fill transparent window/sidebar backing with opaque theme surface.
  if (config.sidebarVibrancy) {
    blocks.push(
      '/* [6] macOS vibrancy: flatten translucent window/sidebar surface to opaque theme fill */\n'
      + 'html[data-platform="darwin"],\n'
      + 'html[data-platform="darwin"] body {\n'
      + '  background: var(--dsw-alias-bg-base) !important;\n'
      + '}\n'
      + 'html[data-platform="darwin"] body {\n'
      + '  --dsw-specific-sidebar-tint: var(--dsw-specific-sidebar-fill) !important;\n'
      + '  --dsw-specific-sidebar-wash-top: transparent !important;\n'
      + '  --dsw-specific-sidebar-wash-top-clear: transparent !important;\n'
      + '  --dsw-specific-sidebar-wash-bottom: transparent !important;\n'
      + '  --dsw-specific-sidebar-wash-bottom-clear: transparent !important;\n'
      + '  --dsw-specific-sidebar-glass-fill: var(--dsw-specific-sidebar-fill) !important;\n'
      + '  --dsw-specific-sidebar-glass-collapsed-fill: var(--dsw-specific-sidebar-fill) !important;\n'
      + '}\n'
      + 'html[data-platform="darwin"] :has(> [data-shell-bottom]) {\n'
      + '  background: var(--dsw-alias-bg-base) !important;\n'
      + '}\n'
      + 'html[data-platform="darwin"] :has(> [data-shell-bottom]):not([data-sidebar-drawer]) > div:first-of-type {\n'
      + '  --dsh-sidebar-fullscreen-fill: var(--dsw-specific-sidebar-fill) !important;\n'
      + '  background: var(--dsw-specific-sidebar-fill) !important;\n'
      + '  transition: none !important;\n'
      + '}\n'
      + 'html[data-platform="darwin"] [data-shell-bottom] {\n'
      + '  background: var(--dsw-alias-bg-base) !important;\n'
      + '}',
    )
  }

  // 7. Extra secondary infinite animations (progress flow, sending spinner, third-party box-shadow pulses).
  if (config.extraAnimations) {
    blocks.push(
      '/* [7] Extra animations: disable DSH 0.4 timeline progress flow, sending spinner and\n'
      + '   historical/third-party hooks (best effort) */\n'
      + '.timeline-progress:not([data-segmented])[data-status="active"] > span::after,\n'
      + '[data-status="active"]::after,\n'
      + '[data-flow="true"]::after,\n'
      + '[aria-busy="true"]::before,\n'
      + '[data-sending],\n'
      + '[data-sending] svg,\n'
      + '[data-sending] *,\n'
      + '.rt-live-dot,\n'
      + '.dshp-skel {\n'
      + '  animation: none !important;\n'
      + '}\n'
      + '/* DSH 0.4 home frame decoration starts a canvas rAF loop on click. */\n'
      + '[data-home-whale] {\n'
      + '  display: none !important;\n'
      + '}',
    )
  }

  // 8. Catch-all freeze for Ultra (and any custom config opting in).
  // DSH 0.4 added new foreground-only loops (turn rail busy mark, hero fish,
  // connection dots, input pending dot) and more may arrive in later builds.
  // Low-specificity :where rules stop every CSS animation/transition;
  // explicit overrides such as the busy-marker opacity below still apply.
  if (config.freezeAllAnimations) {
    blocks.push(
      '/* [8] Freeze all: catch-all for current/future CSS motion and 0.4 home canvas */\n'
      + '[data-home-whale] {\n'
      + '  display: none !important;\n'
      + '}\n'
      + ':where(html body *, html body *::before, html body *::after) {\n'
      + '  animation: none !important;\n'
      + '  transition: none !important;\n'
      + '  scroll-behavior: auto !important;\n'
      + '}\n'
      + '/* Keep a busy marker visible after its pulse animation is removed. */\n'
      + '[aria-busy="true"]::before {\n'
      + '  opacity: 1 !important;\n'
      + '}',
    )
  }

  return blocks.join('\n\n')
}
