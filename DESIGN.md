---
name: ChromaLab & Apartamento 4A
description: Dark architectural studio design system combining precision Operate toolbars with full-bleed 3D Experience viewports.
colors:
  studio-void: "#05070f"
  studio-base: "#0f0f12"
  panel-glass: "rgba(14, 17, 27, 0.88)"
  surface-subtle: "rgba(255, 255, 255, 0.06)"
  surface-hover: "rgba(255, 255, 255, 0.12)"
  border-hairline: "rgba(255, 255, 255, 0.12)"
  border-strong: "rgba(255, 255, 255, 0.22)"
  text-primary: "#eef0f6"
  text-secondary: "#b8bfd1"
  amber-brass: "oklch(0.80 0.11 72)"
  crimson-accent: "oklch(0.58 0.21 25)"
  emerald-active: "oklch(0.78 0.17 150)"
  kelvin-candle: "#ff9e42"
  kelvin-warm: "#ffc98a"
  kelvin-neutral: "#fff1e0"
  kelvin-cool: "#c9e0ff"
  kelvin-sky: "#a6c8ff"
typography:
  display:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.4375rem"
    fontWeight: 700
    lineHeight: 1.15
    letterSpacing: "0.08em"
  headline:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 600
    lineHeight: 1.25
    letterSpacing: "-0.01em"
  body:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.45
    letterSpacing: "0em"
  label:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.04em"
rounded:
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "22px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
components:
  button-pill:
    backgroundColor: "{colors.panel-glass}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
  button-chip:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.text-secondary}"
    rounded: "{rounded.sm}"
    padding: "6px 10px"
  panel-card:
    backgroundColor: "{colors.surface-subtle}"
    textColor: "{colors.text-primary}"
    rounded: "{rounded.md}"
    padding: "10px 12px"
---

# Design System: ChromaLab & Apartamento 4A

## Overview

**Creative North Star: "The Nocturnal Light Instrument"**

ChromaLab treats the browser viewport as a calibrated darkroom where 3D light and chromatic harmony are the primary artifact (**Experience** mode) and floating HUD rails serve as precision laboratory instruments (**Operate** mode). Everything in the interface recedes behind dark obsidian transparency so subtle shifts between 2700K tungsten amber, 4000K neutral gallery white, and 6500K skylight remain perceptually readable without UI color cast.

Because the tool serves both focused task execution (toggling practical lamps, dialing Kelvin values, jumping between architectural viewpoints) and immersive spatial observation, chrome stays restrained, flat by default, and completely still at rest. Zero decorative infinite animations run in steady-state HUD panels so both the user's attention and the GPU remain undisturbed (`0%` idle GPU).

**Key Characteristics:**

- Dark nocturnal canvas (`#05070f` / `#0f0f12`) engineered to minimize surround glare on color perception.
- Dual-accent hierarchy pairing warm studio brass (`oklch(0.80 0.11 72)`) for spatial focus/Kelvin readouts with lab crimson (`oklch(0.58 0.21 25)`) for primary active states.
- Precision tabular numerals (`font-variant-numeric: tabular-nums`) on all percentage intensities, lesson counters, and Kelvin readouts.
- Crisp stroke-consistent inline SVG iconography (`16px–20px`) across every control, with zero emoji placeholders.

## Colors

The palette is intentionally low-chroma in all structural surfaces so illuminated 3D models and architectural walls remain the chromatic reference.

### Primary

- **Warm Studio Brass** (`oklch(0.80 0.11 72)`): Focus outlines, active viewpoint/mood accents, numerical readouts, and touch-look indicators.
- **Lab Crimson** (`oklch(0.58 0.21 25)`): Active switches, selected lesson step pills, and primary studio rig states.

### Secondary

- **Active Render Emerald** (`oklch(0.78 0.17 150)`): Used exclusively in the live render status dot when WebGL frames are actively computing; switches to muted slate (`#64748b`) when idle.
- **Kelvin Calibration Ramp & Swatches** (`#ff9e42` at 1800K, `#ffc98a` at 2700K, `#fff1e0` at 4000K, `#c9e0ff` at 6500K, `#a6c8ff` at 10000K): Represent physical blackbody light temperatures across the continuous `1800K–10000K` slider and quick warmth pills inside zone controls.

### Neutral

- **Obsidian Void** (`#05070f` / `#0f0f12`): Full-bleed viewport background and loading backdrop.
- **Translucent Panel Slate** (`rgba(14, 17, 27, 0.88)`): Floating side drawers and mobile bottom sheets with hairline borders (`rgba(255, 255, 255, 0.12)`).
- **Lab Chalk & Muted Slate** (`#eef0f6` / `#b8bfd1`): High-contrast primary and secondary copy meeting WCAG AA (`>= 4.5:1`) against dark translucent panels.

### Named Rules

**The Neutral Surround Rule.** Structural surfaces never carry high saturation; chromatic accents are reserved for active control states, focus indicators, and physical Kelvin swatches so the UI never biases simultaneous contrast judgment.

## Typography

**Display & UI Font:** `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif` (unified across both `style.css` and `src/apartment/apartment.css`).

**Offline-First Zero-CDN Font Invariant:** Both `index.html` and `apartment.html` enforce strict CSP `font-src 'self'` with zero third-party font CDNs (no Google Fonts) and zero bundled `.woff2` font files. `Inter` is optional/local-only; when absent, the interface renders cleanly on the platform's native system UI sans-serif with zero layout shift or external network calls.

**Character:** Compact, tabular, and utilitarian. A single sans-serif family with disciplined weight and uppercase micro-label tracking keeps dense dual-panel controls scannable without visual noise.

### Hierarchy

- **Display** (`700`, `23px`, `1.15` line-height, `0.08em` tracking): Room identifier (`4A`) in the top bar.
- **Headline** (`600–700`, `18px`, `1.25` line-height): Active lesson title and drawer titles.
- **Body** (`400`, `13px–14px`, `1.45` line-height): Lesson goals, observation bullets, spatial practice tasks, and pedagogical capsule copy.
- **Label & Telemetry** (`600`, `11px–12px`, `0.04em` tracking, `tabular-nums`): Section headers, Kelvin readouts, percentage intensities, and keyboard hints.

### Named Rules

**The 11px Floor Rule.** Every functional label, badge, readout, and interactive control maintains a minimum computed font size of `11px` (`>= 11px`).

## Layout

- **Full-Bleed Experience Canvas:** `#scene-canvas` (Main Studio) and `#apartment-canvas` (Apartamento 4A) occupy `100vw × 100dvh` (`position: fixed; inset: 0`).
- **Desktop Operate Rails (`> 960px`):** A 3-column translucent top bar (`--header-h: 64px` in Main Studio `style.css`; `min-height: 56px` `.apt-topbar` in Apartamento 4A `apartment.css`) frames two dockable `312px–320px` side drawers (`#teach-panel` left, `#controls-panel` right) leaving the central `~60%` viewport open for 3D exploration.
- **Mobile Layouts (`<= 960px`):**
  - **Main Studio (`index.html` / `style.css`):** A fixed 2-tab `#mobile-panel-bar` at the bottom toggles `#teach-panel` and `#controls-panel` as slide-up bottom drawers (`max-height: 62dvh`, closed by default).
  - **Apartamento 4A (`apartment.html` / `apartment.css`):** Side drawers collapse into full-width swipeable bottom sheets (`78dvh` height) with drag-handle snap states (`collapsed`, `half`, `expanded`) and dual virtual touch pads (`#apt-joy-move`, `#apt-touch-look`) cleared cleanly above the sheet bar.

## Elevation & Depth

Panels use translucent dark backing (`backdrop-filter: blur(16px)` paired with `-webkit-backdrop-filter`) with `1px solid` hairline borders (`rgba(255, 255, 255, 0.12)`) and a single ambient drop shadow (`--shadow-lg: 0 18px 48px rgba(0, 0, 0, 0.55)` in Main Studio; `0 18px 42px rgba(0, 0, 0, 0.45)` in Apartamento 4A). Nested cards inside panels remain flat (`rgba(255, 255, 255, 0.06)` fill + `1px` border) with zero drop shadows.

**The Mobile Blur Budget Rule (`<= 960px`).** Maintain `<= 1` active `backdrop-filter` layer over live WebGL on mobile viewports: top bars, stacked HUD pills, touch controls, and closed/inactive drawers disable `backdrop-filter: none` and raise surface opacity (`>= 0.92`) on both surfaces.

**The Idle Stillness Rule.** Steady-state HUD components never run infinite CSS `@keyframes` animations. Loading spinners stop animating (`animation: none`) and hide once the first WebGL frame settles (`#loading.hidden .loading-spinner` in Main Studio and `#apt-loading.hidden .apt-spinner` in Apartamento 4A).

## Shapes

- **Top-bar pills & status chips:** Full pill (`999px` radius) to float cleanly above the 3D scene without hard corners.
- **Drawers, Modals & Bottom Sheets:** Generous architectural rounding (`16px` `--radius-lg` desktop drawers and PWA update banner, `22px` `--radius-xl` Studio dialogs, `18px 18px 0 0` Apartamento 4A mobile bottom sheets).
- **Inner Cards, Toasts & Interactive Chips:** `12px` (`--radius-md`) card and toast radii paired with `6px–8px` (`--radius-sm` / compact `6px`) control radii so interactive chips nest visually inside cards.

## Components

### Buttons & Action Pills

- **Shape:** Pill (`999px`) in the top bar; compact radius (`6px–8px`) inside panels.
- **States:** Default subtle fill (`rgba(255, 255, 255, 0.06)`), hover lift only on `(hover: hover) and (pointer: fine)`, `2px solid` brass `:focus-visible` ring, `scale(0.96)` active press, and `44px` minimum tap height/width on `(pointer: coarse)` or mobile viewports.

### Practical Zone Cards, Continuous Kelvin Slider & Warmth Pills

- **Style:** `12px` rounded container (`rgba(255, 255, 255, 0.06)` with `1px` border), dimming to `0.7` opacity when the zone switch is off.
- **Controls:** Power toggle switch (`role="switch"`), intensity range slider with `tabular-nums` percentage readout, continuous `1800K–10000K` (`step="100"`) `.apt-kelvin-range` blackbody gradient slider (`#ff9e42` 0%, `#ffc98a` 11%, `#fff1e0` 27%, `#c9e0ff` 57%, `#a6c8ff` 100%) with `tabular-nums` Kelvin readout, three quick warmth preset buttons (`2700K` / `4000K` / `6500K`), and a native color picker synced bidirectionally with 3D wall switches.

### Vision / CVD & Mono Selectors (Both Surfaces)

- **Style:** 5-mode linear-light (`color-interpolation-filters="linearRGB"`) selector exposing `Normal`, `Protanopia`, `Deuteranopia`, `Tritanopia`, and `Mono`. Rendered as a segmented top-bar selector in Main Studio (`index.html`) and a responsive button grid (`#apt-vision-grid`) inside `#controls-panel` in Apartamento 4A (`apartment.html`, filtering `#apartment-canvas` only so HUD chrome remains unaffected and idle GPU stays at `0%`).

### A/B Lighting Compare Controls (Both Surfaces)

- **Style:** Paired snapshot action buttons (`Store A` / `Compare A/B` with active state and `aria-pressed`) in both Main Studio (`index.html`) and Apartamento 4A (`#apt-ab-store`, `#apt-ab-compare` in `apartment.html`), swapping two lighting states instantaneously (`durationMs: 0`) while keeping camera framing locked.

### PWA Update Banner & Status Toasts (`src/pwa.js`)

- **Style:** Fixed bottom-right safe-area stack (`z-index: 1200`, `max-width: 380px`) using `DESIGN.md` tokens (`rgba(14, 17, 27, 0.94)` panel slate backdrop, `#eef0f6` primary text, `#b8bfd1` secondary copy, `rgba(255, 255, 255, 0.12)` hairline border, `16px` update banner radius, `12px` toast radius, `#e5b978` brass primary action button with `44px` minimum tap target) for prompted service-worker updates (`registerType: 'prompt'`) and offline/online status toasts.

### Viewpoint & Mood Selectors

- **Style:** 2-column responsive button grids (`gap: 6px`) inside `#controls-panel` with active brass/crimson tinting and `aria-pressed` state sync.

### Crosshair & 3D Switch Prompt

- **Style:** Centered `6px` crosshair dot visible only during desktop pointer lock; `#apt-switch-prompt` is a tappable `<button type="button">` pill (`>= 44px` tap target on coarse pointers) appearing above the bottom bar when aiming within `3.2m` under pointer lock or within `4.0m` for unlocked pointer click/tap, adapting its prompt label between desktop (`E` / click) and touch (`Tap to toggle`).

## Do's and Don'ts

### Do:

- **Do** use crisp inline SVGs (`stroke="currentColor"`, `stroke-width="1.75"`) for all UI icons.
- **Do** enforce `min-height: 44px` (and `min-width: 44px` for square/circular controls) on `(pointer: coarse)` devices.
- **Do** keep `tabular-nums` on all Kelvin, percentage, and lesson counter readouts.
- **Do** stop all CSS animations (`animation: none`) when `#loading` (`style.css`) or `#apt-loading` (`apartment.css`) transitions to `.hidden`.

### Don't:

- **Don't** use emoji or Unicode symbols as substitutes for an icon system.
- **Don't** render functional UI text below `11px`.
- **Don't** add infinite CSS `@keyframes` pulses, shimmers, or spinners to steady-state HUD elements.
- **Don't** hardcode institutional or proprietary exclusivity strings anywhere in the design system.
