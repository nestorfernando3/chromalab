# DESIGN.md Unified Template

Use this structure when creating or upgrading a project's `DESIGN.md`. Every token defined here MUST map 1-to-1 to CSS custom properties (or theme config) in the codebase.

```markdown
---
name: <Project Name>
description: <One-line visual and functional positioning>
design_system:
  primary: "<Apple HIG | Material Design 3 | Microsoft Fluent 2 | IBM Carbon>"
  complement: "<Optional bounded complement or 'None'>"
  rationale: "<1-2 sentences tying choice to product positioning, target users, and stack>"
colors:
  bg-canvas: "<hex or oklch>"
  bg-surface: "<hex, rgba, or oklch>"
  surface-subtle: "<value>"
  surface-hover: "<value>"
  surface-active: "<value>"
  border-subtle: "<value>"
  border-strong: "<value>"
  text-primary: "<value>"
  text-secondary: "<value>"
  text-muted: "<value>"
  accent-primary: "<value>"
  accent-secondary: "<value>"
  status-success: "<value>"
  status-warning: "<value>"
  status-danger: "<value>"
typography:
  font-sans: "<font stack>"
  font-mono: "<mono stack>"
  display: { fontSize: "...", fontWeight: 700, lineHeight: 1.15, letterSpacing: "..." }
  headline: { fontSize: "...", fontWeight: 600, lineHeight: 1.25, letterSpacing: "..." }
  title: { fontSize: "...", fontWeight: 600, lineHeight: 1.3, letterSpacing: "..." }
  body: { fontSize: "...", fontWeight: 400, lineHeight: 1.45, letterSpacing: "0em" }
  label: { fontSize: "...", fontWeight: 600, lineHeight: 1.3, letterSpacing: "0.04em" }
  floor-px: 11
spacing:
  base-unit: "4px"
  2xs: "2px"
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "24px"
  2xl: "32px"
  3xl: "48px"
grid:
  desktop-columns: 12
  tablet-columns: 8
  mobile-columns: 4
  gutter: "16px"
  margin-desktop: "24px"
  margin-mobile: "12px"
rounded:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "22px"
  pill: "999px"
shadows:
  none: "none"
  sm: "0 2px 8px rgba(0, 0, 0, 0.18)"
  md: "0 8px 24px rgba(0, 0, 0, 0.35)"
  lg: "0 18px 48px rgba(0, 0, 0, 0.55)"
component_sizes:
  header-height: "56px"
  sidebar-width: "320px"
  control-height-desktop: "32px"
  touch-target-min: "44px"
  icon-sm: "16px"
  icon-md: "20px"
breakpoints:
  mobile-max: "600px"
  tablet-max: "960px"
  desktop-min: "961px"
  wide-min: "1280px"
---

# Design System: <Project Name>

## 1. System Selection & Product Fit

- **Product Positioning:** ...
- **Target Users & Contexts:** ...
- **Tech Stack:** ...
- **Chosen Primary Standard:** ... (why it fits)
- **Bounded Complement (if any):** ... (exact scope)
- **Rejected Traits (Non-Goals):** ... (what is intentionally excluded from the other 3 systems)

## 2. Unified Design Tokens

Document the 8 token categories and their exact CSS custom property bindings (`--color-*`, `--space-*`, `--radius-*`, `--shadow-*`, `--font-*`, `--size-*`, `--bp-*`):

1. Colors (surfaces, text, borders, semantic accents, interactive states)
2. Typography (scale, weights, line heights, tabular numerals, minimum floor)
3. Spacing (base ramp & density rules)
4. Grid & Layout (desktop, tablet, mobile structural geometry)
5. Border Radius (concentric nesting rules)
6. Elevation & Shadows (blur budgets, layering rules)
7. Component Sizes (headers, rails, inputs, buttons, touch targets)
8. Responsive Breakpoints (exact media-query boundaries and layout transitions)

## 3. Component States & Accessibility Contract

- Explicit states: Rest, Hover (`@media (hover: hover) and (pointer: fine)`), Active/Pressed, Selected (`aria-pressed` / `.active`), Disabled, Focus-Visible (`>= 2px` outline).
- WCAG AA contrast (`>= 4.5:1` body, `>= 3:1` large text/UI icons), `prefers-reduced-motion` support, keyboard navigation.

## 4. Named Project Invariants & Do's / Don'ts

List hard project-specific rules that visual audits must verify on every change.
```
