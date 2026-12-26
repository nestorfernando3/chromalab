# ChromaLab Agent Instructions

## Frontend Design & Visual Verification Gate

Before creating or modifying any page, view, component, or stylesheet (`index.html`, `studio.html`, `apartment.html`, `style.css`, `src/apartment/apartment.css`, `src/pwa.js`, `src/ui/*`):

1. Read [DESIGN.md](DESIGN.md) completely (Apple HIG primary + Microsoft Fluent 2 4px spacing & 6-state complement; Neutral Surround, 11px Floor, Mobile Blur Budget, Idle Stillness invariants).
2. Load the `frontend-design-systems` skill (`.agents/skills/frontend-design-systems/SKILL.md`).
3. Bind all colors, spacing, radii, shadows, component sizes, and breakpoints to unified Design Tokens — never raw un-tokenized hex/px values.
4. After edits, run `npm test && npm run build`, serve `vite preview`, and verify rendered screenshots + DOM geometry across Desktop (`1440×900`), Tablet (`768×1024`), and Mobile (`390×844`) with:
   ```bash
   node .agents/skills/frontend-design-systems/scripts/visual-audit.mjs --url http://127.0.0.1:4173/chromalab/ --name apartment --out-dir /tmp/chromalab-audit --state "tablet,mobile:sheet-open:#apt-teach-snap-btn" --state "tablet,mobile:controls-open:[data-switch-sheet='controls-panel']"
   node .agents/skills/frontend-design-systems/scripts/visual-audit.mjs --url http://127.0.0.1:4173/chromalab/studio.html --name studio --out-dir /tmp/chromalab-audit --dismiss "#btn-start" --state "tablet,mobile:teach-open:#mobile-btn-teach" --state "tablet,mobile:controls-open:#mobile-btn-controls"
   ```
5. Inspect every captured PNG directly; fix any misalignment, overflow, whitespace, hierarchy, or touch-target defect at the token/rule level and re-verify before declaring done.
