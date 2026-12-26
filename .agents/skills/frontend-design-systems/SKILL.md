---
name: frontend-design-systems
description: Use when starting a frontend project, designing or modifying pages, components, layouts, or CSS tokens, fixing visual alignment, overflow, whitespace, or responsive issues across desktop, tablet, and mobile, or choosing among Apple HIG, Material Design 3, Fluent 2, and Carbon.
---

# Frontend Design Systems

Anchor every UI in one primary official design system, unify all visual primitives as `DESIGN.md` tokens, and verify every UI change through real multi-viewport rendering and visual inspection.

**Violating the letter of these gates violates their spirit.** Reading code never substitutes for inspecting rendered pixels.

## Closed-Loop Workflow

1. **Pre-Edit Gate — Read or author `DESIGN.md` first.**
   - Read the repo's `DESIGN.md` completely before editing HTML, CSS, or UI code.
   - If absent or incomplete, evaluate product positioning, target users, and tech stack against [references/design-systems.md](references/design-systems.md), select one primary system (plus at most one bounded structural complement), and write `DESIGN.md` using [references/design-md-template.md](references/design-md-template.md).
   - Required tokens: typography, colors, spacing, grid, border radius, elevation/shadows, component sizes, and breakpoints.

2. **Token-Driven Implementation.**
   - Bind every visual property to tokens; avoid hardcoded hex colors, off-grid spacing, or ad-hoc breakpoints.
   - Guard `:hover` with `@media (hover: hover) and (pointer: fine)` while protecting active, pressed, and disabled states.
   - Enforce touch targets (`>= 44px` HIG / `>= 48px` M3) on coarse pointers and mobile viewports.

3. **Post-Edit Gate — Render across Desktop, Tablet, and Mobile.**
   - Serve the live app locally and run:
     ```bash
     node scripts/visual-audit.mjs --url http://localhost:4173/ --out-dir ./audit-shots
     ```
   - Captures **Desktop (`1440×900`)**, **Tablet (`768×1024`)**, **Mobile (`390×844`)**, plus `--state` variants (open drawers, sheets, modals) and writes `audit-report.json`.
   - If `agent-browser` is unavailable, execute the same 3 viewports via Chrome DevTools MCP or Playwright.

4. **Visual & Structural Review.**
   - Open every PNG screenshot directly and audit against [references/visual-review-checklist.md](references/visual-review-checklist.md) plus `audit-report.json`.
   - Catch: misalignment, overflow/clipping, cramped or dead whitespace, weak visual hierarchy, text under font floor, undersized mobile targets, and overlapping chrome.

5. **Proactive Fix & Re-Verify.**
   - Fix root causes at the token or layout-rule level, re-run tests/build, and re-capture affected viewports until zero blocking defects remain.

## Design System Quick Selection

Full specs live in [references/design-systems.md](references/design-systems.md).

| System                 | Core Strength                                                                        | Primary Fit                                                            |
| ---------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| **Apple HIG**          | Visual hierarchy, whitespace, content deference, translucent chrome, 8pt/44pt rhythm | Creative/3D studios, media canvases, spatial tools, Apple-caliber apps |
| **Material Design 3**  | 5 Window Size Classes, HCT color roles, tonal elevation, 48dp adaptive layouts       | Cross-device consumer apps, mobile-first PWAs, multi-screen feeds      |
| **Microsoft Fluent 2** | 4px spacing ramp, 3-tier tokens, 6-state control matrix, compact utility rails       | Productivity suites, SaaS workspaces, settings-heavy desktop web tools |
| **IBM Carbon**         | 2x 16-col grid, `$layer-01..03` model, Productive/Expressive type, accessible charts | Enterprise dashboards, analytics, observability, high-density tables   |

## Rationalizations to Reject

| Excuse                                                            | Reality                                                                                             |
| ----------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| "Deadline is tight; I'll hardcode hex/px now and tokenize later." | Hardcoded styles drift immediately from `DESIGN.md`. Reusing tokens is faster than inventing hexes. |
| "I added `flex-wrap` and a `768px` query, so responsive is fine." | Defensive CSS still clips labels, creates orphan header rows, and misses `44px` targets. Render it. |
| "Browser screenshots take too long for a small tweak."            | `node scripts/visual-audit.mjs` checks 3 viewports in seconds. Unrendered UI ships bugs to users.   |
| "Desktop looks clean, so tablet and mobile should be fine."       | Tablet (`768px`) exposes most wrapping and density defects. Inspect all three viewports.            |

## Red Flags — STOP

- Raw hex/px styles written before reading `DESIGN.md`
- Declaring UI work done without opening Desktop, Tablet, and Mobile PNGs
- Mixing conflicting metaphors (e.g., high-chroma dynamic tints inside a neutral-surround studio)
