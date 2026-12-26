# Visual Review & Auto-Fix Checklist

Inspect every rendered PNG screenshot (**Desktop `1440×900`**, **Tablet `768×1024`**, **Mobile `390×844`**) alongside `audit-report.json`. Never approve a page from code inspection alone.

## 1. Layout, Alignment & Geometry

- **Zero horizontal overflow:** `documentElement.scrollWidth <= window.innerWidth` at every viewport.
- **No clipped or off-screen controls:** Every visible button, input, tab, and badge sits fully inside its container and the viewport (`left >= 0`, `right <= innerWidth`).
- **Row & baseline alignment:** Sibling controls in headers, toolbars, and action rows share a clean vertical center (`<= 4px` drift) and intentional alignment axis.
- **No unintended overlap:** Floating HUD rails, toasts, bottom bars, and drawers never collide with active controls or obscure primary interactive triggers.

## 2. Whitespace & Spatial Rhythm

- **Breathing room around primary content:** On canvas/studio layouts, floating chrome leaves the focal content generous and unobstructed; on document/dashboard layouts, margins and gutters step strictly along the token spacing ramp (`4px` / `8px`).
- **No dead voids or cramped stacks:** Avoid orphan single buttons on a wrapped second header row, awkward unbalanced gaps on Tablet (`768px`), or cards hugging viewport edges without safe-area padding.
- **Consistent internal padding:** Cards, panels, and buttons follow concentric radius + padding relationships (`outerRadius ≈ innerRadius + padding`).

## 3. Visual Hierarchy & Typography

- **Immediate focal point:** Within 1 second of opening the screenshot, the eye distinguishes Primary Content / Heading → Active Controls → Secondary Metadata.
- **Scale separation:** Display > Headline > Body > Label with clear weight and contrast progression; numeric readouts use `font-variant-numeric: tabular-nums`.
- **Legibility floor:** Zero functional text below the project's minimum font floor (`11px` compact HUD / `12px` general UI).
- **Line-wrap hygiene:** No awkward 1-word orphans in narrow headers, clipped button text without ellipsis/wrap, or truncated primary actions.

## 4. Responsive Adaptation (Desktop → Tablet → Mobile)

- **Desktop (`1440×900`):** Full multi-pane / rail ergonomics, comfortable line lengths, fine-pointer hover affordances.
- **Tablet (`768×1024`):** Clean transition — no squished desktop sidebars competing with content, no broken 2-row header wrapping, balanced drawer/rail proportions.
- **Mobile (`390×844`):** Safe-area-aware top/bottom chrome, unobstructed primary content when panels are collapsed, full-width readable drawers/sheets when opened, and **`>= 44px`** (`48px` for M3) hit targets on every interactive element.

## 5. Interactive States, Color & Runtime Health

- **Token fidelity:** Surfaces, borders, accents, and text match `DESIGN.md` with WCAG AA contrast (`>= 4.5:1` body, `>= 3:1` UI controls).
- **Zero runtime errors:** Zero console errors, uncaught page exceptions, or broken `<img>` assets (`naturalWidth === 0`).

## Auto-Fix Protocol

When ANY defect is found:

1. Classify root cause: **Token mismatch**, **Grid/Flex wrap bug**, **Breakpoint gap**, **Touch-target deficit**, or **Layering/Z-index collision**.
2. Fix at the systemic token or stylesheet rule level (avoid fragile inline overrides).
3. Re-run project tests and build.
4. Re-run `node scripts/visual-audit.mjs` on all modified pages/viewports and visually inspect the new screenshots before marking the defect resolved.
