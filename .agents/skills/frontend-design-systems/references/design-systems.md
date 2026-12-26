# Official Design Systems Reference (4 Standards)

Consult this file when choosing a primary design system for a project, defining unified tokens in `DESIGN.md`, or resolving layout, color, elevation, typography, and component-state decisions.

---

## 01 | Apple Human Interface Guidelines (HIG)

**Official reference:** `https://developer.apple.com/design/human-interface-guidelines`

### Core Philosophy

- **Hierarchy, Harmony, Consistency (Clarity, Deference, Depth):** The interface defers to content. Controls float on a distinct functional layer so the primary artifact (canvas, document, media, 3D scene) owns visual focus.
- **Generous Whitespace & Optical Alignment:** Grouping is communicated through proximity and alignment before reaching for heavy boxes or dividers. Indentation encodes sub-hierarchy.
- **Calm, Physical Motion:** Transitions mirror direct manipulation (interruptible springs, sheet detents) with stillness at rest.

### Quantitative Spec

- **Grid & Spacing:** Point-based (`pt`), built on **8pt / 16pt** layout rhythm; standard bezel control padding ~`12pt`, borderless interactive separation ~`24pt`, outer margins `16pt` (compact) to `20–24pt` (regular).
- **Typography:** System-native **SF Pro** (`-apple-system, BlinkMacSystemFont, system-ui, sans-serif`) with Dynamic Type optical sizing. Default body `17pt` (iOS/visionOS) / `13–14pt` (macOS desktop tools); Large Title `34pt`; Headline `17pt` Semibold; Footnote `13pt`; Caption `11–12pt`. Prefer Regular, Medium, Semibold, Bold; avoid Ultralight/Thin at small sizes.
- **Colors:** Semantic adaptive system tokens (`label`, `secondaryLabel`, `systemBackground`, `secondarySystemBackground`, `separator`, single focused `tint`/accent color). Dark mode is curated (dimmer base surfaces + elevated tonal separation + preserved contrast), never naive color inversion.
- **Materials & Elevation (Liquid Glass):** Translucent materials (`backdrop-filter: blur`) belong strictly to the **functional navigation/control layer** (toolbars, floating rails, sheets), never to the underlying content layer. Minimize stacked blur layers over GPU-heavy viewports.
- **Corner Radii:** Concentric rounding (`outerRadius = innerRadius + padding`) — pills (`999px`) for floating toolbar capsules, `12–16px` for panels/cards, `18–22px` for sheets and dialogs.
- **Touch Targets & Sizing:** Minimum **`44 × 44pt`** hit area on touch devices; `60pt` center-to-center in spatial UI; compact `28–36px` desktop controls acceptable only on `(pointer: fine)`.
- **Breakpoints:** Driven by Horizontal/Vertical Size Classes (**Compact** mobile/split-view vs **Regular** tablet landscape/desktop) rather than device-specific hacks.

### Best Fit

Creative/3D studio instruments, media/photo/video editors, spatial canvases, consumer/pro desktop & mobile web apps where content immersion and uncluttered whitespace matter most.

---

## 02 | Google Material Design 3 (M3)

**Official reference:** `https://m3.material.io/foundations/layout/understanding-layout/overview`

### Core Philosophy

- **Adaptive Cross-Device Ergonomics:** Every layout adapts systematically across five Window Size Classes using canonical patterns (List-Detail, Feed, Supporting Pane) and responsive navigation (Bottom Bar → Navigation Rail → Navigation Drawer).
- **Perceptual Role-Based Color (HCT):** Colors derive from Hue, Chroma, Tone (HCT) into paired semantic roles (`primary` / `on-primary`, `primary-container` / `on-primary-container`, `surface`, `surface-container-*`, `outline`, `outline-variant`) guaranteeing programmatic contrast across light and dark schemes.

### Quantitative Spec

- **Window Size Classes (Breakpoints):**
  - **Compact:** `< 600dp` (Portrait phones — 4 columns, `16dp` margins, Bottom Navigation Bar)
  - **Medium:** `600dp – 839dp` (Portrait tablets / foldables — 8 columns, `24dp` margins, Navigation Rail)
  - **Expanded:** `840dp – 1199dp` (Landscape tablets / small desktop — 12 columns, `24dp` margins, Rail or Drawer)
  - **Large:** `1200dp – 1599dp` (Desktop — 12 columns, multi-pane canonical layout)
  - **Extra-Large:** `>= 1600dp` (Ultra-wide — max content width or expanded multi-pane)
- **Spacing Scale:** **8dp** baseline unit (`space100 = 8dp`; `4dp` half-step for tight icon/text gaps; `16dp / 24dp` pane spacers).
- **Typography Scale:** 5 semantic roles × 3 sizes (Large / Medium / Small):
  - Display (`57 / 45 / 36px`), Headline (`32 / 28 / 24px`), Title (`22 / 16 / 14px`), Body (`16 / 14 / 12px`), Label (`14 / 12 / 11px`).
- **Tonal Elevation:** Levels `0` to `5` (`0dp, 1dp, 3dp, 6dp, 8dp, 12dp`). Surface containers (`surface-container-lowest` → `highest`) communicate depth primarily via tonal tinting rather than heavy shadows, keeping shadows crisp and restrained.
- **Shape Scale:** None (`0`), Extra Small (`4px`), Small (`8px`), Medium (`12px`), Large (`16px`), Extra Large (`28px`), Full (`9999px`).
- **Touch Targets & State Layers:** Minimum **`48 × 48dp`** interactive hit target with `>= 8dp` gap between adjacent targets. State layers use translucent ink overlays (`hover 8%`, `focus 10%`, `pressed 10%`, `dragged 16%`).

### Best Fit

Cross-device consumer applications, mobile-first PWAs, multi-screen productivity/content apps, expressive brand themes, and responsive web apps needing crystal-clear tablet/foldable breakpoints.

---

## 03 | Microsoft Fluent 2

**Official reference:** `https://fluent2.microsoft.design/layout`

### Core Philosophy

- **Structured Utility & Multi-Platform Precision:** Built for focus, scannable information organization, and predictable interaction states across dense desktop workspaces and responsive web apps.
- **Strict 3-Tier Design Token Architecture:**
  1. **Global Tokens (Primitives):** Raw hex colors, numeric spacing, radii, type sizes.
  2. **Alias Tokens (Semantic):** Functional slots (`colorNeutralBackground1..6`, `colorBrandBackground`, `spacingHorizontalM`, `borderRadiusMedium`).
  3. **Component Tokens:** Explicit control bindings for consistent theming across Light, Dark, and High-Contrast modes.

### Quantitative Spec

- **Grid & 4px Spacing Ramp:** Strict **4px** base unit (`4, 8, 12, 16, 20, 24, 32, 40, 48px`) plus deliberate micro-steps (`2px, 6px, 10px`) for hairline icon/badge optical alignment.
- **Typography Ramp:** System-native (`Segoe UI Variable`, `Inter`, `-apple-system, sans-serif`):
  - Caption 2 (`10/14px` — use `>= 11px` if enforcing strict accessibility floor), Caption 1 (`12/16px`), Body 1 (`14/20px`), Body 2 (`16/22px`), Subtitle 2 (`16/22px` Semibold), Subtitle 1 (`20/28px`), Title 3 (`24/32px`), Title 2 (`28/36px`), Title 1 (`32/40px`), Display (`68/92px`).
- **Elevation & Dual-Layer Shadows:** Combines directional **Key Shadow** (crisp edge definition) + diffused **Ambient Shadow** (perceived height):
  - `Shadow 2` (subtle cards), `Shadow 4` (raised cards), `Shadow 8` (toolbars/popovers), `Shadow 16` (flyouts/menus), `Shadow 28` (drawers/sheets), `Shadow 64` (modal dialogs).
- **Corner Radius Ramp:** Crisp and understated — `2px` (micro controls `< 32px`), `4px` (default inputs/buttons), `6px` (medium controls), `8px` (cards/menus), `12px` (dialogs/panels), `9999px` (pills/avatars).
- **Component States:** Every interactive control explicitly defines 6 states: **Rest**, **Hover** (fine pointer), **Pressed**, **Selected / Checked**, **Disabled**, and **Focus-Visible** (`2px solid` high-contrast focus ring with offset).
- **Component Density:** Standard desktop control height `32px` (compact `24px`, large `40px`), expanding to `>= 44px` on touch devices.

### Best Fit

Cross-platform SaaS workspaces, desktop-grade web tools, inspector rails, form-heavy settings panels, collaborative productivity suites, and hybrid toolbars.

---

## 04 | IBM Carbon Design System (v11)

**Official reference:** `https://carbondesignsystem.com/building-blocks/grid/overview`

### Core Philosophy

- **Architectural Precision for High Information Density:** Engineered for complex enterprise workflows, analytical dashboards, multi-pane monitoring, and accessible data visualization where every pixel must earn its place.
- **Zero Ambiguity via Layering & Type Sets:** Depth comes from alternating neutral surface layers rather than decorative blur or drop shadows.

### Quantitative Spec

- **2x Grid & 5 Breakpoints:** Built on an **8px mini-unit** and **16-column** maximum grid:
  - `sm`: `320px` (4 cols, `16px` margin)
  - `md`: `672px` (8 cols, `16px` margin)
  - `lg`: `1056px` (16 cols, `16px` margin)
  - `xlg`: `1312px` (16 cols, `16px` margin)
  - `max`: `1584px` (16 cols, `24px` margin)
- **Spacing Scale (`$spacing-01` .. `$spacing-13`):** `2, 4, 8, 12, 16, 24, 32, 40, 48, 64, 80, 96, 160px`.
- **Themes & Layer Model:** 4 native themes (**White**, **Gray 10**, **Gray 90**, **Gray 100**). Nested containers step through `$background` → `$layer-01` → `$layer-02` → `$layer-03` (alternating in light themes, stepping incrementally lighter in dark themes) paired with `$border-subtle` / `$border-strong`.
- **Typography (IBM Plex Sans / Mono):** Two explicit sets:
  - **Productive (`-01`):** Compact, efficient, scannable for tools/tables/forms (`body-compact-01`: `14/18px`, `label-01`: `12/16px`, `heading-compact-01`: `14/18px` Semibold, `heading-03`: `20/28px`).
  - **Expressive (`-02`):** Larger editorial hierarchy for landing pages, storytelling, and onboarding (`heading-05`: `32/40px`, `display-01`: `42/50px`).
  - Always apply `tabular-nums` / monospace on aligned numeric columns and telemetry.
- **Corner Radii & Elevation:** Sharp `0px` default (`2px–4px` max in select controls); crisp 1px borders + tonal layers instead of drop shadows.
- **Data Visualization & Enterprise Components:** Categorical & sequential accessible palettes (colorblind-safe + pattern/shape redundancy), structured legends, dense data tables (`24 / 32 / 40 / 48px` row heights), inline notifications, and keyboard-first navigation.

### Best Fit

Enterprise web applications, BI/analytics platforms, observability consoles, scientific/financial data workbenches, and multi-column dense operational interfaces.

---

## System Selection Decision Matrix

Score the current project across three dimensions — **Product Positioning**, **Target Users**, and **Tech Stack**:

| Dimension               | Apple HIG                                      | Material Design 3                          | Microsoft Fluent 2                        | IBM Carbon                                          |
| ----------------------- | ---------------------------------------------- | ------------------------------------------ | ----------------------------------------- | --------------------------------------------------- |
| **Primary Artifact**    | Canvas, 3D scene, media, creative output       | Multi-screen consumer content, feeds       | Workspaces, docs, settings, toolbars      | Tables, charts, telemetry, complex forms            |
| **Information Density** | Low to Medium (generous whitespace)            | Medium (adaptive cards & panes)            | Medium to High (structured rails)         | High to Ultra-High (dense analytical grids)         |
| **Surface Strategy**    | Darkroom/translucent chrome over content       | Tonal elevation (HCT surface containers)   | Clean layered panels + dual shadows       | Flat opaque `$layer-01..03` + 1px hairlines         |
| **Color Philosophy**    | Neutral surround + restrained semantic tint    | Dynamic/expressive HCT color roles         | Neutral base + brand/status alias tokens  | Monochrome gray scale + semantic status + viz ramps |
| **Stack Affinity**      | Vanilla CSS, Swift/Web, Three.js, creative web | Mobile-first PWA, Angular/React/Flutter/M3 | React/Web Components, cross-platform SaaS | Enterprise React/Vue/Web, BI & data apps            |

### Hybrid / Complement Rule

Choose **one primary system** as the visual authority. You may adopt **at most one bounded structural complement** (e.g., _Apple HIG primary + Fluent 2 4px spacing & state-token discipline_, or _Fluent 2 primary + Carbon tabular telemetry_), provided you document **explicit non-goals** explaining which conflicting traits of the other systems are rejected.
