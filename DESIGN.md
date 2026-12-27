---
name: ChromaLab & Apartamento 4A
description: Dark architectural studio design system combining Apple HIG spatial deference with Microsoft Fluent 2 4px precision rails over full-bleed 3D Experience viewports.
design_system:
  primary: "Apple Human Interface Guidelines (Pro Darkroom & Spatial Instrument)"
  complement: "Microsoft Fluent 2 (4px spacing ramp & explicit 6-state control matrix)"
  adaptive_reference: "Google Material Design 3 Window Size Classes (Compact / Medium / Expanded / Large)"
  telemetry_reference: "IBM Carbon Productive tabular-nums discipline"
  rationale: "ChromaLab is a content-first 3D optical/color laboratory in Vanilla JS + Vite + Three.js + pure CSS where a full-bleed WebGL canvas must remain chromatically unbiased while floating precision rails serve both desktop classrooms and mobile touch walkthroughs."
colors:
  studio-void: "#05070f"
  studio-base: "#0f0f12"
  studio-elevated: "#18181f"
  panel-glass: "rgba(14, 17, 27, 0.88)"
  panel-solid-mobile: "rgba(14, 17, 27, 0.94)"
  surface-subtle: "rgba(255, 255, 255, 0.06)"
  surface-hover: "rgba(255, 255, 255, 0.12)"
  surface-active: "rgba(255, 255, 255, 0.16)"
  border-hairline: "rgba(255, 255, 255, 0.12)"
  border-strong: "rgba(255, 255, 255, 0.22)"
  border-control: "rgba(255, 255, 255, 0.40)"
  text-primary: "#eef0f6"
  text-secondary: "#b8bfd1"
  text-muted: "#98a0b6"
  amber-brass: "oklch(0.80 0.11 72)"
  amber-brass-fallback: "#e5b978"
  crimson-accent: "oklch(0.58 0.21 25)"
  crimson-accent-fallback: "#c41e3a"
  emerald-active: "oklch(0.78 0.17 150)"
  emerald-active-fallback: "#4ade80"
  idle-slate: "#64748b"
  kelvin-candle: "#ff7e00"
  kelvin-warm: "#ffa757"
  kelvin-neutral: "#ffcea6"
  kelvin-daylight: "#fffefa"
  kelvin-sky: "#cadaff"
typography:
  font-sans: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
  font-mono: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace"
  floor-px: 11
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
  title:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 600
    lineHeight: 1.3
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
  micro-telemetry:
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.6875rem"
    fontWeight: 600
    lineHeight: 1.3
    letterSpacing: "0.04em"
spacing:
  base-unit: "4px"
  2xs: "2px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
grid:
  canvas: "100vw x 100dvh full-bleed fixed viewport"
  desktop-shell: "3-column top bar + dual 312px-320px dockable rails (~60% clear central stage)"
  tablet-shell: "Compact top bar + slide-up drawers (Studio <= 62dvh) / gesture bottom sheets (4A 78dvh)"
  mobile-shell: "Full-width top bar + bottom switcher / swipeable bottom sheets + safe-area insets"
  inner-control-grid: "2-column (6px-8px gap) for presets, moods, viewpoints, CVD modes"
rounded:
  xs: "6px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  sheet: "18px 18px 0 0"
  xl: "22px"
  pill: "999px"
shadows:
  none: "none"
  md: "0 8px 24px rgba(0, 0, 0, 0.35)"
  lg: "0 18px 48px rgba(0, 0, 0, 0.55)"
  apt-lg: "0 18px 42px rgba(0, 0, 0, 0.45)"
  pwa: "0 14px 36px rgba(0, 0, 0, 0.48)"
component_sizes:
  header-height-studio: "64px"
  header-height-apartment: "56px"
  panel-width-studio: "320px"
  panel-width-apartment: "312px"
  control-height-desktop: "30px-36px"
  touch-target-min: "44px"
  icon-sm: "16px"
  icon-md: "18px-20px"
  slider-thumb-desktop: "16px"
  slider-thumb-coarse: "24px"
breakpoints:
  narrow-phone-max: "480px"
  mobile-compact-max: "600px"
  tablet-medium-max: "960px"
  desktop-expanded-min: "961px"
  desktop-large-min: "1280px"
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

## 1. Design System Selection & Product Fit

**Creative North Star: "The Nocturnal Light Instrument"**

ChromaLab is an open, offline-first 3D laboratory for color theory, OKLCH perceptual harmony, CVD accessibility, and architectural lighting built on **Vanilla ES Modules + Vite 7 + Three.js 0.182 + pure CSS custom properties** (zero external UI library, zero font CDN). Its users — visual arts, cinematography, photography, lighting students, educators, and self-directed practitioners — operate it across desktop studio displays, classroom projectors, and `390px` touch viewports.

### Evaluation of the 4 Official Standards

| Standard                                         | Verdict for ChromaLab             | Specific Adoption / Rejection                                                                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------ | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **01 \| Apple Human Interface Guidelines (HIG)** | **Primary Authority**             | **Adopted:** Content-first spatial deference over a full-bleed 3D stage; translucent floating functional layer (`backdrop-filter: blur(16px)`) restricted strictly to chrome (never content); generous central whitespace (`~60%` unobstructed viewport); concentric corner radii; `44px` minimum touch targets; physical sheet detents (`collapsed / half / expanded`); stillness at rest. |
| **02 \| Google Material Design 3 (M3)**          | **Adaptive Breakpoint Reference** | **Adopted:** Window-size-class responsiveness (`Compact <= 600px`, `Medium 601–960px`, `Expanded 961–1279px`, `Large >= 1280px`) and strict semantic contrast pairing (`>= 4.5:1`). **Rejected:** High-chroma dynamic surface tinting (violates the Neutral Surround Rule) and floating action buttons / ripple chrome.                                                                     |
| **03 \| Microsoft Fluent 2**                     | **Bounded Structural Complement** | **Adopted:** Strict **4px spacing ramp** (`4 / 8 / 12 / 16 / 24 / 32px` with `2px/6px` micro-steps), 3-tier token discipline (Global → Semantic → Component), explicit **6-state control contract** (Rest, fine-pointer Hover, Pressed, Selected, Disabled, `2px` Focus-Visible), and compact `30–36px` desktop utility rails.                                                              |
| **04 \| IBM Carbon Design System**               | **Numeric Telemetry Reference**   | **Adopted:** Productive precision on numeric readouts (`font-variant-numeric: tabular-nums` on Kelvin, percentages, ratios, lesson counters) and accessible CVD/high-contrast discipline. **Rejected:** Rigid opaque 16-column enterprise page grid and dense table chrome.                                                                                                                 |

---

## 2. Unified Design Tokens (8 Categories)

Every token below maps directly to CSS custom properties in [src/apartment/apartment.css](src/apartment/apartment.css) (Apartamento 4A, default view at `index.html`), [style.css](style.css) (Estudio 3D at `studio.html`), and [src/pwa.css](src/pwa.css) / [src/pwa.js](src/pwa.js) (PWA UI). Legacy `apartment.html` serves a strict-CSP zero-flash redirect to `./`.

### 2.1 Colors

Low-chroma structural surfaces ensure illuminated 3D models and architectural walls remain the sole chromatic reference.

| Role                            | Token (`style.css`)                                | Token (`apartment.css`)                                       | Value                                                                                                  | Usage                                                                      |
| ------------------------------- | -------------------------------------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Canvas Void                     | `--bg`                                             | `--apt-bg`                                                    | `#0f0f12` / `#05070f`                                                                                  | Full-bleed viewport & loading backdrop                                     |
| Elevated Base                   | `--bg-elevated`                                    | —                                                             | `#18181f`                                                                                              | Modal/card deep backing                                                    |
| Panel Glass (Desktop)           | `--bg-panel`                                       | `--apt-panel`                                                 | `rgba(14, 17, 27, 0.88)`                                                                               | Floating HUD rails & desktop top bar                                       |
| Panel Solid (Mobile)            | `--bg-panel-solid` (`rgba(14, 17, 27, 0.94)`)      | `--apt-panel-solid` (`rgba(14, 17, 27, 0.92)`)                | `0.92–0.94` alpha                                                                                      | Mobile chrome with `backdrop-filter: none`                                 |
| Surface Subtle / Hover / Active | `--surface`, `--surface-hover`, `--surface-active` | `--apt-surface`, `--apt-surface-hover`                        | `white @ 6% / 12% / 16%`                                                                               | Cards, chips, interactive state steps                                      |
| Borders                         | `--border`, `--border-strong`, `--border-control`  | `--apt-border`, `--apt-border-strong`, `--apt-border-control` | `white @ 12% / 22% / 40%`                                                                              | Hairlines, focused frames, control edges & slider tracks (`>= 3:1`)        |
| Text Hierarchy                  | `--text`, `--text-secondary`, `--text-muted`       | `--apt-text`, `--apt-text-muted`, `--apt-text-dim`            | `#eef0f6` / `#b8bfd1` / `#98a0b6`                                                                      | Primary, secondary, muted (`>= 4.5:1` AA)                                  |
| Warm Studio Brass               | `--accent-brass`                                   | `--apt-warm`                                                  | `#e5b978` / `oklch(0.80 0.11 72)`                                                                      | Focus rings, active moods/viewpoints, readouts                             |
| Lab Crimson & Hover             | `--brand`, `--brand-hover`                         | `--apt-accent`                                                | `#c41e3a` / `oklch(0.58 0.21 25)` (`--brand-hover` darkened for `>= 4.5:1` with `#fff`)                | Primary active states, CTA hover, switches, active lesson                  |
| Active Render Emerald           | —                                                  | `--apt-green`                                                 | `#4ade80` / `oklch(0.78 0.17 150)`                                                                     | Active WebGL render dot & online toast (`--apt-idle-slate` `#64748b` idle) |
| Kelvin Blackbody Ramp (D65)     | Physical scale                                     | `--apt-kelvin-1800`..`--apt-kelvin-10000`                     | `#ff7e00` (1800K) → `#ffa757` (2700K) → `#ffcea6` (4000K) → `#fffefa` (6500K D65) → `#cadaff` (10000K) | Continuous Kelvin slider & warmth swatches                                 |

**The Neutral Surround Rule.** Structural surfaces never carry high saturation; chromatic accents are reserved for active control states, focus outlines, and physical Kelvin swatches so the UI never biases simultaneous contrast judgment.

### 2.2 Typography

- **Unified Stack (`style.css` & `apartment.css`):** `Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`.
- **Offline-First Zero-CDN Font Invariant:** Strict CSP `font-src 'self'` with zero Google Fonts or external `.woff2` fetches. Renders cleanly on system sans-serif when local `Inter` is absent.

| Tier              | Size                 | Weight    | Line Height | Tracking  | Usage                                                  |
| ----------------- | -------------------- | --------- | ----------- | --------- | ------------------------------------------------------ |
| Display           | `23px` (`1.4375rem`) | `700`     | `1.15`      | `0.08em`  | Room badge (`4A`) & primary hero titles                |
| Headline          | `18px` (`1.125rem`)  | `600–700` | `1.25`      | `-0.01em` | Active lesson titles, modal headers                    |
| Title             | `15px–16px`          | `600`     | `1.30`      | `-0.01em` | App title, panel headers                               |
| Body              | `13px–14px`          | `400`     | `1.45–1.50` | `0em`     | Pedagogy copy, observation lists, tasks                |
| Label             | `12px` (`0.75rem`)   | `600`     | `1.30`      | `0.04em`  | Section headers, control labels, chips                 |
| Micro / Telemetry | `11px` (`0.6875rem`) | `600`     | `1.30`      | `0.04em`  | Compact badges, Kelvin/ratio readouts (`tabular-nums`) |

**The 11px Floor Rule.** Every functional label, badge, readout, and interactive control maintains a minimum computed font size of `11px` (`>= 11px`).

### 2.3 Spacing (Fluent 2 4px Ramp)

| Token         | Value  | Role                                            |
| ------------- | ------ | ----------------------------------------------- |
| `--space-2xs` | `2px`  | Hairline micro-offset, badge stroke gap         |
| `--space-xs`  | `4px`  | Tight icon-to-label gap, micro pill spacing     |
| `--space-sm`  | `8px`  | Inner button grid gaps, compact control spacing |
| `--space-md`  | `12px` | Card padding, header grid gutter, panel insets  |
| `--space-lg`  | `16px` | Outer desktop margins, drawer header padding    |
| `--space-xl`  | `24px` | Section separation, modal internal spacing      |
| `--space-2xl` | `32px` | Major viewport clearance / modal outer padding  |

### 2.4 Grid & Adaptive Layout

- **Full-Bleed 3D Canvas:** `#scene-canvas` and `#apartment-canvas` occupy `100vw × 100dvh` (`position: fixed; inset: 0`).
- **Desktop Operate Rails (`>= 961px`):** 3-column translucent top bar (`64px` Studio / `56px` Apartamento 4A) framing two dockable side rails (`320px` Studio / `312px` 4A), preserving `~60%` central stage width at `1440px`. Both surfaces apply **progressive disclosure**: secondary tools collapse into native `<details>` accordions (5 `.apt-accordion` drawers in Apartamento 4A; 5 `.studio-accordion` drawers in Estudio 3D) defaulting closed so primary controls — Leica meter, 2×2 moods, Space Lighting, Rig, and 3 practical zones in 4A; Objective + Practice on the left and Harmony + Selected Light + all 7 3D model thumbnails on the right in Studio — stay above the fold. Studio's 3-cue onboarding card fits Desktop, Tablet, and Mobile with zero internal scrolling.
- **Tablet (`601px–960px`):** Single-layer compact top bar (`62px` 4A / `<= 112px` Studio, `backdrop-filter: none`, opaque slate `>= 0.92`); side panels collapse into bottom drawers (`max-height: 66dvh` in Studio with 2-tab `#mobile-panel-bar`) or swipeable bottom sheets (`78dvh`, `collapsed` `--apt-sheet-collapsed-h: 86px` / `half` / `expanded` detents in 4A).
- **Mobile (`<= 600px` & Narrow `<= 480px`):** Safe-area-aware edges (`env(safe-area-inset-*)`), single-row compact scrollable CVD strip (keeping mobile header height `<= 112px`), single-row 9-dot Studio lesson strip (`44px` hitboxes via `::before` expansion) / `3×3` Apartamento 4A lesson grid (zero orphan rows), compact `24px` non-interactive render status indicator (4A), abbreviated back link / hidden secondary badges to prevent horizontal overflow, and dual virtual touch pads (`#apt-joy-move`, `#apt-touch-look`) cleared above the `86px` collapsed sheet.

### 2.5 Border Radius (Concentric Scale)

| Token            | Value           | Application                                         |
| ---------------- | --------------- | --------------------------------------------------- |
| `--radius-xs`    | `6px`           | Compact tags, micro toggles, nested chips           |
| `--radius-sm`    | `8px`           | Standard panel buttons, inputs, swatches            |
| `--radius-md`    | `12px`          | Inner cards, zone cards, toasts, mobile tab buttons |
| `--radius-lg`    | `16px`          | Desktop floating panels/drawers, PWA update banner  |
| `--radius-sheet` | `18px 18px 0 0` | Mobile swipeable bottom sheets (Apartamento 4A)     |
| `--radius-xl`    | `22px`          | Studio modal dialogs & onboarding overlays          |
| `--radius-pill`  | `999px`         | Top-bar capsules, status pills, 3D switch prompt    |

### 2.6 Elevation, Shadows & Blur Budget

| Level             | Token          | Value                                                                    | Application                                                        |
| ----------------- | -------------- | ------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Flat (Layer 0–1)  | `none`         | `none` + `1px solid var(--border)`                                       | Nested cards inside drawers (zero drop shadow)                     |
| Raised (Layer 2)  | `--shadow-md`  | `0 8px 24px rgba(0, 0, 0, 0.35)`                                         | Floating mobile tabs, compact popovers                             |
| Overlay (Layer 3) | `--shadow-lg`  | `0 18px 48px rgba(0, 0, 0, 0.55)` (`0 18px 42px rgba(0,0,0,0.45)` in 4A) | Floating HUD drawers, modals, bottom sheets                        |
| Notification      | `--shadow-pwa` | `0 14px 36px rgba(0, 0, 0, 0.48)`                                        | Top-centered below-header PWA stack (`--pwa-top`, `z-index: 1200`) |

- **Paired Prefix Rule:** Every `backdrop-filter` declaration MUST pair with an identical `-webkit-backdrop-filter`. Desktop rails and `.app-header` use `blur(16px)`.
- **The Mobile Blur Budget Rule (`<= 960px`):** Maintain `<= 1` active `backdrop-filter` layer over live WebGL on tablet/mobile viewports; top bars, HUD pills, touch pads, `dialog.modal::backdrop`, and closed drawers set `backdrop-filter: none` and raise opacity to `>= 0.92`.
- **The Idle Stillness Rule:** Zero infinite CSS `@keyframes` animations run in steady-state HUD chrome. Spinners halt (`animation: none`) once `#loading` / `#apt-loading` receives `.hidden`.

### 2.7 Component Sizes

| Component                 | Desktop (`pointer: fine`)           | Tablet / Mobile (`<= 960px` or `pointer: coarse`)                                                       |
| ------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Top Bar Height            | `64px` (Studio) / `56px` min (4A)   | Auto-compact (`<= 112px` Studio 2-row / `56px` 4A)                                                      |
| Side Rail Width           | `320px` (Studio) / `312px` (4A)     | `100%` minus safe-area insets (bottom drawer/sheet)                                                     |
| Interactive Controls      | `30px–36px` height                  | **`>= 44px`** min height (and `>= 44px` width for icon buttons; `40px` emergency floor only `<= 384px`) |
| Inline SVG Icons          | `16px–20px` (`stroke-width="1.75"`) | `16px–20px` inside `44px` hit box                                                                       |
| Range Sliders             | `16px` thumb                        | `44px` hit track + `24px` thumb                                                                         |
| Crosshair / Switch Prompt | `6px` dot / compact pill            | Tappable `<button>` pill (`>= 44px` height)                                                             |

### 2.8 Responsive Breakpoints

| Breakpoint       | Range                                 | M3 Size Class Equivalent | Primary Structural Shift                                                                                                      |
| ---------------- | ------------------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Narrow Phone     | `<= 480px` (`<= 384px` ultra-compact) | Compact (Small)          | Icon-only back button (4A), hidden app icon & tighter header gap (Studio)                                                     |
| Mobile Compact   | `<= 600px`                            | Compact                  | Single-row compact scrollable Studio CVD strip (keeping header `<= 112px`), `3×3` 4A lesson pills, compact onboarding spacing |
| Tablet Medium    | `601px – 960px`                       | Medium                   | Bottom drawer/sheet mode, `backdrop-filter` stripped from chrome, `44px` touch targets active                                 |
| Desktop Expanded | `961px – 1279px`                      | Expanded                 | Docked left/right floating rails + 3-column translucent header                                                                |
| Desktop Large    | `>= 1280px`                           | Large                    | Full spacious stage (`~60%+` unobstructed central 3D canvas)                                                                  |

---

## 3. Component States & Accessibility Contract

- **6 Explicit States:** Rest (`--surface`), Hover (strictly guarded inside `@media (hover: hover) and (pointer: fine)` with `:not(.active):not([aria-pressed="true"]):not(:disabled)`), Active/Pressed (`scale(0.96)`), Selected (brass/crimson tint + `aria-pressed="true"`), Disabled (`opacity: 0.45`, non-interactive), Focus-Visible (`2px solid` brass outline with `2px` or inset `-2px` offset).
- **Motion Respect:** Universal `@media (prefers-reduced-motion: reduce)` reduces all durations to `0.01ms !important` and halts spinners.
- **Vision & CVD Parity:** 5-mode linear-light (`color-interpolation-filters="linearRGB"`) simulation (`Normal`, `Protanopia`, `Deuteranopia`, `Tritanopia`, `Mono`) applied to the 3D canvas only while keeping HUD chrome readable.
- **Bilingual Parity:** Spanish (`es`) and English (`en`) strings must fit without clipping or breaking alignment at all breakpoints.

---

## 4. Do's and Don'ts

### Do:

- **Do** read this `DESIGN.md` before modifying any view, component, or stylesheet.
- **Do** use crisp inline SVGs (`stroke="currentColor"`, `stroke-width="1.75"`) for all UI icons.
- **Do** enforce `min-height: 44px` (and `min-width: 44px` for square/circular controls) on `(pointer: coarse)` and `<= 960px` viewports.
- **Do** keep `tabular-nums` on all Kelvin, percentage, ratio, and lesson counter readouts.
- **Do** verify every UI change visually in a real browser across Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`) using `node .agents/skills/frontend-design-systems/scripts/visual-audit.mjs`.

### Don't:

- **Don't** use emoji or Unicode symbols as substitutes for an icon system.
- **Don't** render functional UI text below `11px`.
- **Don't** add infinite CSS `@keyframes` pulses, shimmers, or spinners to steady-state HUD elements.
- **Don't** introduce raw un-tokenized hex colors, off-grid spacing, or unpaired `backdrop-filter` rules.
- **Don't** hardcode institutional or proprietary exclusivity strings anywhere in the design system.
