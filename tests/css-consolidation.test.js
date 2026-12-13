import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const styleCss = readFileSync(resolve(ROOT, 'style.css'), 'utf8');
const apartmentCss = readFileSync(resolve(ROOT, 'src/apartment/apartment.css'), 'utf8');

/**
 * Strip CSS block comments so assertions inspect live rules only.
 */
function stripComments(css) {
    return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/**
 * Extract balanced top-level blocks matching a header regex (e.g. `@media (...)`).
 */
function extractAtRuleBlocks(css, headerRegex) {
    const clean = stripComments(css);
    const blocks = [];
    const re = new RegExp(
        headerRegex.source,
        headerRegex.flags.includes('g') ? headerRegex.flags : `${headerRegex.flags}g`
    );
    let match;
    while ((match = re.exec(clean)) !== null) {
        const openIdx = clean.indexOf('{', match.index);
        if (openIdx === -1) break;
        let depth = 0;
        let endIdx = openIdx;
        for (let i = openIdx; i < clean.length; i += 1) {
            if (clean[i] === '{') depth += 1;
            else if (clean[i] === '}') {
                depth -= 1;
                if (depth === 0) {
                    endIdx = i;
                    break;
                }
            }
        }
        blocks.push({
            header: clean.slice(match.index, openIdx).trim(),
            body: clean.slice(openIdx + 1, endIdx),
            full: clean.slice(match.index, endIdx + 1)
        });
        re.lastIndex = endIdx + 1;
    }
    return blocks;
}

/**
 * Extract all rule blocks `{ ... }` inside a stylesheet chunk and verify that
 * every declaration block containing `backdrop-filter:` also pairs `-webkit-backdrop-filter:`
 * with the same value.
 */
function findUnpairedBackdropFilters(css) {
    const clean = stripComments(css);
    const unpaired = [];
    const declBlockRe = /([^{};]+)\{([^{}]+)\}/g;
    let match;
    while ((match = declBlockRe.exec(clean)) !== null) {
        const selector = match[1].trim();
        const body = match[2];
        const stdMatch = body.match(/(?:^|[;\s])backdrop-filter\s*:\s*([^;]+);/);
        if (!stdMatch) continue;
        const webkitMatch = body.match(/-webkit-backdrop-filter\s*:\s*([^;]+);/);
        if (!webkitMatch || webkitMatch[1].trim() !== stdMatch[1].trim()) {
            unpaired.push({
                selector,
                std: stdMatch[1].trim(),
                webkit: webkitMatch?.[1]?.trim() ?? null
            });
        }
    }
    return unpaired;
}

describe('Wave 3 CSS Consolidation — style.css invariants', () => {
    const cleanStyle = stripComments(styleCss);

    it('guards :hover selectors with :not(.active):not([aria-pressed="true"]):not(:disabled) on stateful controls', () => {
        const hoverBlocks = extractAtRuleBlocks(
            styleCss,
            /@media\s*\(hover:\s*hover\)\s*and\s*\(pointer:\s*fine\)/
        );
        expect(hoverBlocks.length).toBeGreaterThanOrEqual(1);
        const hoverCss = hoverBlocks.map((b) => b.body).join('\n');

        const statefulSelectors = [
            '.ab-btn',
            '.harmony-btn',
            '.light-select-btn',
            '.model-card',
            '.lock-icon-btn',
            '.lock-toggle-btn'
        ];

        for (const cls of statefulSelectors) {
            const escaped = cls.replace('.', '\\.');
            // Must not appear as an unguarded `.foo:hover` or `.foo:not(:disabled):hover`
            expect(
                hoverCss,
                `${cls} should be guarded against active/pressed/disabled`
            ).not.toMatch(new RegExp(`${escaped}(?::not\\(:disabled\\))?:hover\\b`));
            // Must include :not(.active), :not([aria-pressed="true"]), and :not(:disabled)
            const selectorMatch = hoverCss.match(new RegExp(`${escaped}[^,{]*:hover`));
            expect(selectorMatch, `Missing guarded hover selector for ${cls}`).not.toBeNull();
            expect(selectorMatch[0]).toContain(':not(.active)');
            expect(selectorMatch[0]).toContain(':not([aria-pressed="true"])');
            expect(selectorMatch[0]).toContain(':not(:disabled)');
        }

        // .ab-btn also protects brass .has-snapshot state
        const abHover = hoverCss.match(/\.ab-btn[^,{]*:hover/)?.[0] || '';
        expect(abHover).toContain(':not(.has-snapshot)');
    });

    it('pairs every backdrop-filter with matching -webkit-backdrop-filter and reduces mobile blur <= 960px', () => {
        expect(findUnpairedBackdropFilters(styleCss)).toEqual([]);

        // Desktop panels aligned to 16px blur (matching DESIGN.md and apartment.css)
        expect(cleanStyle).toMatch(/\.teach-panel\s*\{[^}]*backdrop-filter:\s*blur\(16px\);/s);
        expect(cleanStyle).toMatch(/\.controls-panel\s*\{[^}]*backdrop-filter:\s*blur\(16px\);/s);
        expect(cleanStyle).not.toMatch(/blur\(20px\)/);

        const mobileBlocks = extractAtRuleBlocks(
            styleCss,
            /@media\s*\(max-width:\s*960px\)\s*(?=\{)/
        );
        expect(mobileBlocks.length).toBeGreaterThanOrEqual(1);
        const mobileBody = mobileBlocks.map((b) => b.body).join('\n');

        // Strip blur on .app-header, .mobile-tab-btn, and closed drawers :not(.mobile-open)
        expect(mobileBody).toMatch(/\.app-header\s*\{[^}]*backdrop-filter:\s*none;/s);
        expect(mobileBody).toMatch(/\.app-header\s*\{[^}]*-webkit-backdrop-filter:\s*none;/s);
        expect(mobileBody).toMatch(
            /\.app-header\s*\{[^}]*rgba\(\s*14,\s*17,\s*27,\s*0\.9[2-9]\s*\)/s
        );

        expect(mobileBody).toMatch(/\.mobile-tab-btn\s*\{[^}]*backdrop-filter:\s*none;/s);
        expect(mobileBody).toMatch(/\.mobile-tab-btn\s*\{[^}]*-webkit-backdrop-filter:\s*none;/s);
        expect(mobileBody).toMatch(
            /\.mobile-tab-btn\s*\{[^}]*rgba\(\s*14,\s*17,\s*27,\s*0\.9[2-9]\s*\)/s
        );

        expect(mobileBody).toMatch(
            /\.teach-panel:not\(\.mobile-open\)[\s\S]*?\.controls-panel:not\(\.mobile-open\)[\s\S]*?backdrop-filter:\s*none;[\s\S]*?-webkit-backdrop-filter:\s*none;/
        );
    });

    it('consolidates touch-target rules via @media (pointer: coarse), (max-width: 960px) and removes duplicate slider track blocks', () => {
        const combinedBlocks = extractAtRuleBlocks(
            styleCss,
            /@media\s*\(pointer:\s*coarse\),\s*\(max-width:\s*960px\)/
        );
        expect(combinedBlocks).toHaveLength(1);
        const combinedBody = combinedBlocks[0].body;

        // .lesson-dot and .control-slider meet >= 44px at <= 960px too
        expect(combinedBody).toMatch(/\.lesson-dot[\s\S]*?min-height:\s*44px;/);
        expect(combinedBody).toMatch(/\.control-slider\s*\{[^}]*height:\s*44px;/s);
        expect(combinedBody).toMatch(
            /\.control-slider::-webkit-slider-thumb\s*\{[^}]*width:\s*24px;/s
        );
        expect(combinedBody).toMatch(/\.control-slider::-moz-range-thumb\s*\{[^}]*width:\s*24px;/s);

        // No duplicate .hue-slider track gradient inside media queries
        expect(combinedBody).not.toContain('hue-slider');
        expect(combinedBody).not.toContain('slider-runnable-track');
        expect(combinedBody).not.toContain('-moz-range-track');

        // Only 1 .lesson-dot declaration inside the combined block
        const lessonDotMatches = combinedBody.match(/\.lesson-dot\b/g) || [];
        expect(lessonDotMatches).toHaveLength(1);
    });

    it('removes dead emoji font rules, obsolete .modal-header h1, and the 5 unused :root tokens', () => {
        for (const deadToken of [
            '--brand-dark',
            '--accent-emerald',
            '--bg-void',
            '--bg-overlay',
            '--shadow-sm'
        ]) {
            expect(cleanStyle, `Dead token ${deadToken} must be removed`).not.toContain(deadToken);
        }

        expect(cleanStyle).not.toMatch(/\.modal-header\s+h1\b/);

        const appIconRule = cleanStyle.match(/\.app-icon\s*\{[^}]*\}/)?.[0] || '';
        expect(appIconRule).not.toContain('font-size');

        const iconBtnRule = cleanStyle.match(/\.icon-button\s*\{[^}]*\}/)?.[0] || '';
        expect(iconBtnRule).not.toContain('font-size');
        expect(iconBtnRule).not.toContain('font-weight');

        const logoIconRule = cleanStyle.match(/\.logo-icon\s*\{[^}]*\}/)?.[0] || '';
        expect(logoIconRule).not.toContain('font-size');

        const featureIconRule = cleanStyle.match(/\.feature-icon\s*\{[^}]*\}/)?.[0] || '';
        expect(featureIconRule).not.toContain('font-size');
    });

    it('sets color-scheme: dark, brass ::selection, caret-color, universal prefers-reduced-motion, and unified system-first font stack', () => {
        const htmlRule = cleanStyle.match(/\bhtml\s*\{[^}]*\}/)?.[0] || '';
        expect(htmlRule).toMatch(/color-scheme:\s*dark;/);

        const selectionRule = cleanStyle.match(/::selection\s*\{[^}]*\}/)?.[0] || '';
        expect(selectionRule).toMatch(/var\(--accent-brass\)/);

        const bodyRule = cleanStyle.match(/\bbody\s*\{[^}]*\}/)?.[0] || '';
        expect(bodyRule).toMatch(/caret-color:\s*var\(--accent-brass\);/);

        // Universal reduced-motion reset
        const rmBlocks = extractAtRuleBlocks(
            styleCss,
            /@media\s*\(prefers-reduced-motion:\s*reduce\)/
        );
        expect(rmBlocks).toHaveLength(1);
        expect(rmBlocks[0].body).toMatch(
            /\*,\s*\*::before,\s*\*::after\s*\{[^}]*animation-duration:\s*0\.01ms\s*!important;[^}]*transition-duration:\s*0\.01ms\s*!important;/s
        );
    });
});

describe('Wave 3 CSS Consolidation — src/apartment/apartment.css invariants', () => {
    const cleanApt = stripComments(apartmentCss);

    it('guards :hover selectors with :not(.active):not([aria-pressed="true"]):not(:disabled)', () => {
        const hoverBlocks = extractAtRuleBlocks(
            apartmentCss,
            /@media\s*\(hover:\s*hover\)\s*and\s*\(pointer:\s*fine\)/
        );
        expect(hoverBlocks.length).toBeGreaterThanOrEqual(1);
        const hoverCss = hoverBlocks.map((b) => b.body).join('\n');

        for (const cls of [
            '.apt-icon-btn',
            '.apt-pill-btn',
            '.apt-secondary-btn',
            '.apt-warmth-btn'
        ]) {
            const escaped = cls.replace('.', '\\.');
            expect(hoverCss, `${cls} should be guarded`).not.toMatch(
                new RegExp(`${escaped}:hover\\b`)
            );
            const selectorMatch = hoverCss.match(new RegExp(`${escaped}[^,{]*:hover`));
            expect(selectorMatch, `Missing guarded hover selector for ${cls}`).not.toBeNull();
            expect(selectorMatch[0]).toContain(':not(.active)');
            expect(selectorMatch[0]).toContain(':not([aria-pressed="true"])');
            expect(selectorMatch[0]).toContain(':not(:disabled)');
        }
    });

    it('uses universal *, *::before, *::after 0.01ms !important prefers-reduced-motion reset and disables .apt-spinner', () => {
        const rmBlocks = extractAtRuleBlocks(
            apartmentCss,
            /@media\s*\(prefers-reduced-motion:\s*reduce\)/
        );
        expect(rmBlocks).toHaveLength(1);
        const body = rmBlocks[0].body;
        expect(body).toMatch(
            /\*,\s*\*::before,\s*\*::after\s*\{[^}]*animation-duration:\s*0\.01ms\s*!important;[^}]*animation-iteration-count:\s*1\s*!important;[^}]*transition-duration:\s*0\.01ms\s*!important;[^}]*scroll-behavior:\s*auto\s*!important;/s
        );
        expect(body).toMatch(/\.apt-spinner\s*\{[^}]*animation:\s*none\s*!important;/s);
        expect(body).not.toContain('0.18s');
    });

    it('pairs every backdrop-filter with -webkit-backdrop-filter and strips blur on .apt-prompt and .apt-help on mobile', () => {
        expect(findUnpairedBackdropFilters(apartmentCss)).toEqual([]);

        const mobileBlocks = extractAtRuleBlocks(
            apartmentCss,
            /@media\s*\(max-width:\s*960px\)\s*(?=\{)/
        );
        expect(mobileBlocks).toHaveLength(1);
        const mobileBody = mobileBlocks[0].body;

        const blurStripMatch = mobileBody.match(
            /([^{}]+)\{[^}]*backdrop-filter:\s*none;[^}]*-webkit-backdrop-filter:\s*none;[^}]*\}/
        );
        expect(blurStripMatch).not.toBeNull();
        expect(blurStripMatch[1]).toContain('.apt-prompt');
        expect(blurStripMatch[1]).toContain('.apt-help');
    });

    it('consolidates split @media (pointer: coarse) blocks and touch targets via @media (pointer: coarse), (max-width: 960px)', () => {
        const coarseOnlyBlocks = extractAtRuleBlocks(
            apartmentCss,
            /@media\s*\(pointer:\s*coarse\)\s*(?=\{)/
        );
        expect(coarseOnlyBlocks).toHaveLength(1);

        const combinedBlocks = extractAtRuleBlocks(
            apartmentCss,
            /@media\s*\(pointer:\s*coarse\),\s*\(max-width:\s*960px\)/
        );
        expect(combinedBlocks).toHaveLength(1);
        const combinedBody = combinedBlocks[0].body;

        expect(combinedBody).toMatch(/:root\s*\{[^}]*--apt-target:\s*44px;/s);
        expect(combinedBody).toMatch(/\.apt-range\s*\{[^}]*min-height:\s*44px;/s);
        expect(combinedBody).toMatch(
            /\.apt-kelvin-range::-webkit-slider-thumb\s*\{[^}]*margin-top:\s*-8px;/s
        );

        // No duplicate .apt-icon-btn / .apt-lang-btn target blocks inside @media (max-width: 960px)
        const mobileBlocks = extractAtRuleBlocks(
            apartmentCss,
            /@media\s*\(max-width:\s*960px\)\s*(?=\{)/
        );
        const mobileBody = mobileBlocks[0].body;
        expect(mobileBody).not.toMatch(/\.apt-lesson-dot\s*\{/);
        expect(mobileBody).not.toMatch(/\.apt-color-input\s*\{/);
    });

    it('adds inset focus outline on .apt-sheet-handle, 44px .apt-skip-link, hex fallbacks before oklch(), and removes dead .apt-icon-btn font-size', () => {
        expect(cleanApt).toMatch(
            /\.apt-sheet-handle:focus-visible\s*\{[^}]*outline-offset:\s*-2px;/s
        );

        const skipRule = cleanApt.match(/\.apt-skip-link\s*\{[^}]*\}/)?.[0] || '';
        expect(skipRule).toMatch(/display:\s*inline-flex;/);
        expect(skipRule).toMatch(/align-items:\s*center;/);
        expect(skipRule).toMatch(/min-height:\s*44px;/);

        const rootRule = cleanApt.match(/:root\s*\{[^}]*\}/)?.[0] || '';
        expect(rootRule).toMatch(/--apt-accent:\s*#[0-9a-f]{6};\s*--apt-accent:\s*oklch\(/i);
        expect(rootRule).toMatch(/--apt-warm:\s*#[0-9a-f]{6};\s*--apt-warm:\s*oklch\(/i);
        expect(rootRule).toMatch(/--apt-green:\s*#[0-9a-f]{6};\s*--apt-green:\s*oklch\(/i);

        const iconBtnRule = cleanApt.match(/\.apt-icon-btn\s*\{[^}]*\}/)?.[0] || '';
        expect(iconBtnRule).not.toContain('font-size');
    });

    it('unifies the exact system-first font-family stack across style.css and src/apartment/apartment.css', () => {
        const normalizeFont = (css) => {
            const match = stripComments(css).match(/font-family:\s*([^;]+);/);
            expect(match, 'Expected body font-family declaration').not.toBeNull();
            return match[1].replace(/\s+/g, ' ').trim();
        };

        const expectedStack =
            'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
        expect(normalizeFont(styleCss)).toBe(expectedStack);
        expect(normalizeFont(apartmentCss)).toBe(expectedStack);
    });
});
