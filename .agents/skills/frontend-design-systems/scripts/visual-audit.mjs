#!/usr/bin/env node
/**
 * Multi-Viewport Visual Render, Screenshot & DOM Geometry Audit Script
 * Part of the `frontend-design-systems` skill.
 *
 * Uses `agent-browser` in an isolated named session to render one or more URLs
 * across Desktop (1440x900), Tablet (768x1024), and Mobile (390x844), capture
 * screenshots, and inspect real DOM geometry (overflow, clipping, misalignment,
 * overlap, font-size floor, touch targets, visual hierarchy, console/page errors).
 *
 * Usage:
 *   node scripts/visual-audit.mjs --url http://localhost:4173/ --out-dir ./audit-shots
 *   node scripts/visual-audit.mjs \
 *     --url http://localhost:4173/ \
 *     --name studio \
 *     --out-dir ./audit-shots \
 *     --min-font 11 \
 *     --min-target 44 \
 *     --wait-ms 1200 \
 *     --state "tablet,mobile:teach-open:#mobile-teach-btn"
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';

const DEFAULT_VIEWPORTS = [
    { name: 'desktop', width: 1440, height: 900, checkTouchTargets: false },
    { name: 'tablet', width: 768, height: 1024, checkTouchTargets: true },
    { name: 'mobile', width: 390, height: 844, checkTouchTargets: true }
];

function parseArgs(argv) {
    const opts = {
        url: '',
        name: 'page',
        outDir: './visual-audit-output',
        waitMs: 1200,
        minFont: 11,
        minTarget: 44,
        colorScheme: 'dark',
        dismissSelector: '',
        states: [],
        viewports: DEFAULT_VIEWPORTS
    };

    for (let i = 0; i < argv.length; i += 1) {
        const arg = argv[i];
        if (arg === '--url') opts.url = argv[++i] || '';
        else if (arg === '--name') opts.name = argv[++i] || 'page';
        else if (arg === '--out-dir') opts.outDir = argv[++i] || opts.outDir;
        else if (arg === '--wait-ms') opts.waitMs = Number(argv[++i] || 1200);
        else if (arg === '--min-font') opts.minFont = Number(argv[++i] || 11);
        else if (arg === '--min-target') opts.minTarget = Number(argv[++i] || 44);
        else if (arg === '--color-scheme') opts.colorScheme = argv[++i] || 'dark';
        else if (arg === '--dismiss') opts.dismissSelector = argv[++i] || '';
        else if (arg === '--state') {
            // Format: "viewport1,viewport2:stateName:cssSelector"
            const raw = argv[++i] || '';
            const parts = raw.split(':');
            if (parts.length >= 3) {
                opts.states.push({
                    viewports: parts[0].split(',').map((s) => s.trim()),
                    label: parts[1].trim(),
                    selector: parts.slice(2).join(':').trim()
                });
            }
        } else if (arg === '--help' || arg === '-h') {
            console.log(`Usage: node scripts/visual-audit.mjs --url <URL> [options]

Options:
  --url <url>                Target URL to render (required)
  --name <prefix>            Filename prefix (default: page)
  --out-dir <dir>            Output directory for PNGs + audit-report.json
  --wait-ms <ms>             Settle wait after load/resize (default: 1200)
  --min-font <px>            Minimum computed font-size floor (default: 11)
  --min-target <px>          Minimum interactive height on tablet/mobile (default: 44)
  --color-scheme <dark|light> Emulated color scheme (default: dark)
  --dismiss <css-selector>   Optional modal/onboarding close selector clicked before audit
  --state <vps:label:sel>    Optional extra state to click & capture (repeatable)
`);
            process.exit(0);
        }
    }

    if (!opts.url) {
        console.error('Error: --url is required. Run with --help for usage.');
        process.exit(2);
    }
    return opts;
}

function runAB(args, session, allowFail = false) {
    const env = { ...process.env, AGENT_BROWSER_SESSION: session };
    try {
        return execFileSync('agent-browser', args, {
            env,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'pipe'],
            timeout: 45000
        }).trim();
    } catch (err) {
        if (allowFail) return '';
        const stderr = err.stderr ? String(err.stderr).trim() : err.message;
        throw new Error(`agent-browser ${args.join(' ')} failed: ${stderr}`);
    }
}

function buildAuditScript({ minFont, minTarget, checkTouchTargets }) {
    return `(() => {
  const minFont = ${JSON.stringify(minFont)};
  const minTarget = ${JSON.stringify(minTarget)};
  const checkTouchTargets = ${JSON.stringify(checkTouchTargets)};
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const docEl = document.documentElement;
  const body = document.body;

  const isVisible = (el) => {
    if (!el || !(el instanceof Element)) return false;
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    // Skip elements parked off-screen intentionally via skip-link or sr-only
    if (el.classList.contains('sr-only') || el.classList.contains('skip-link') || el.classList.contains('apt-skip-link')) return false;
    return true;
  };

  const describeEl = (el) => {
    const tag = el.tagName.toLowerCase();
    const id = el.id ? '#' + el.id : '';
    const cls = typeof el.className === 'string' && el.className.trim()
      ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.')
      : '';
    const txt = (el.textContent || el.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 32);
    return tag + id + cls + (txt ? ' ("' + txt + '")' : '');
  };

  // 1. Horizontal overflow
  const horizontalOverflowPx = Math.max(0, Math.round(docEl.scrollWidth - vw));

  // 2. Interactive controls: clipping, off-screen, touch targets
  const interactiveSel = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="switch"], [role="slider"]';
  const interactiveEls = Array.from(document.querySelectorAll(interactiveSel)).filter(isVisible);

  const clippedControls = [];
  const smallTouchTargets = [];
  const visibleControlRects = [];

  for (const el of interactiveEls) {
    const rect = el.getBoundingClientRect();
    visibleControlRects.push({ el, rect });

    // Viewport clipping check (horizontal on all visible controls; vertical on non-scrolled controls)
    const inScrollContainer = Boolean(
      el.closest('.panel-scroll, .controls-content, .apt-panel-body, .modal, .onboarding-card')
    );
    if (
      rect.left < -2 ||
      rect.right > vw + 2 ||
      (!inScrollContainer && (rect.top < -2 || rect.bottom > vh + 2))
    ) {
      clippedControls.push({
        element: describeEl(el),
        top: Math.round(rect.top),
        bottom: Math.round(rect.bottom),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
        viewportWidth: vw,
        viewportHeight: vh
      });
    }

    // Overflowing label text inside single-line button
    if ((el.tagName === 'BUTTON' || el.tagName === 'A') && el.scrollWidth > el.clientWidth + 4) {
      const style = getComputedStyle(el);
      if (style.overflowX === 'hidden' || style.textOverflow === 'ellipsis' || style.whiteSpace === 'nowrap') {
        clippedControls.push({
          element: describeEl(el),
          reason: 'text-truncated-or-overflowing',
          scrollWidth: Math.round(el.scrollWidth),
          clientWidth: Math.round(el.clientWidth)
        });
      }
    }

    if (checkTouchTargets) {
      let targetW = rect.width;
      let targetH = rect.height;

      // Checkboxes/radios wrapped in a <label> inherit the label's hit box
      if (el.tagName === 'INPUT' && (el.type === 'checkbox' || el.type === 'radio')) {
        const enclosingLabel = el.closest('label');
        if (enclosingLabel && isVisible(enclosingLabel)) {
          const lr = enclosingLabel.getBoundingClientRect();
          targetW = Math.max(targetW, lr.width);
          targetH = Math.max(targetH, lr.height);
        }
      }

      // Account for ::before hit-area expansion (e.g. negative top/bottom inset)
      const beforeStyle = getComputedStyle(el, '::before');
      if (beforeStyle && beforeStyle.content && beforeStyle.content !== 'none') {
        const bTop = parseFloat(beforeStyle.top);
        const bBottom = parseFloat(beforeStyle.bottom);
        const bLeft = parseFloat(beforeStyle.left);
        const bRight = parseFloat(beforeStyle.right);
        if (Number.isFinite(bTop) && bTop < 0) targetH += Math.abs(bTop);
        if (Number.isFinite(bBottom) && bBottom < 0) targetH += Math.abs(bBottom);
        if (Number.isFinite(bLeft) && bLeft < 0) targetW += Math.abs(bLeft);
        if (Number.isFinite(bRight) && bRight < 0) targetW += Math.abs(bRight);
      }

      const h = Math.round(targetH);
      const w = Math.round(targetW);
      if (h < minTarget - 1 || (w < minTarget - 1 && h <= minTarget + 4)) {
        smallTouchTargets.push({
          element: describeEl(el),
          width: w,
          height: h,
          minRequired: minTarget
        });
      }
    }
  }

  // 3. Header / topbar geometry & row alignment check
  const headerEl = document.querySelector('header, .app-header, .apt-topbar');
  let headerMetrics = null;
  if (headerEl && isVisible(headerEl)) {
    const hRect = headerEl.getBoundingClientRect();
    const headerControls = Array.from(headerEl.querySelectorAll('button, a[href], .apt-render-status'))
      .filter(isVisible)
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          element: describeEl(el),
          top: Math.round(r.top),
          bottom: Math.round(r.bottom),
          left: Math.round(r.left),
          right: Math.round(r.right),
          height: Math.round(r.height),
          centerY: Math.round(r.top + r.height / 2)
        };
      });

    // Detect pairwise overlaps inside header
    const headerOverlaps = [];
    for (let i = 0; i < headerControls.length; i += 1) {
      for (let j = i + 1; j < headerControls.length; j += 1) {
        const a = headerControls[i];
        const b = headerControls[j];
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > 2 && overlapY > 2) {
          headerOverlaps.push({ a: a.element, b: b.element, overlapX, overlapY });
        }
      }
    }

    headerMetrics = {
      height: Math.round(hRect.height),
      heightPctOfViewport: Number(((hRect.height / vh) * 100).toFixed(1)),
      overflowX: Math.max(0, Math.round(headerEl.scrollWidth - headerEl.clientWidth)),
      controlCount: headerControls.length,
      overlaps: headerOverlaps
    };
  }

  // 4. Font-size floor check across visible text-bearing elements
  const smallFonts = [];
  const textCandidates = Array.from(document.querySelectorAll('h1,h2,h3,h4,p,span,label,button,a,li,dt,dd,summary,small'));
  for (const el of textCandidates) {
    if (!isVisible(el)) continue;
    const directText = Array.from(el.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent.trim())
      .join('');
    if (!directText) continue;
    const fs = parseFloat(getComputedStyle(el).fontSize);
    if (fs > 0 && fs < minFont - 0.1) {
      smallFonts.push({
        element: describeEl(el),
        fontSizePx: Number(fs.toFixed(1)),
        minRequired: minFont
      });
    }
  }

  // 5. Typography hierarchy snapshot
  const h1 = Array.from(document.querySelectorAll('h1')).find(isVisible);
  const h2 = Array.from(document.querySelectorAll('h2')).find(isVisible);
  const bodyFs = parseFloat(getComputedStyle(body).fontSize);
  const hierarchy = {
    h1Px: h1 ? Number(parseFloat(getComputedStyle(h1).fontSize).toFixed(1)) : null,
    h2Px: h2 ? Number(parseFloat(getComputedStyle(h2).fontSize).toFixed(1)) : null,
    bodyPx: Number(bodyFs.toFixed(1))
  };

  // 6. Broken images
  const brokenImages = Array.from(document.querySelectorAll('img'))
    .filter((img) => isVisible(img) && (!img.complete || img.naturalWidth === 0))
    .map((img) => img.getAttribute('src') || describeEl(img));

  // 7. Visible floating panels overlap check (e.g. teach-panel vs controls-panel vs header)
  const panels = Array.from(document.querySelectorAll('.teach-panel, .controls-panel, .apt-panel, .mobile-panel-bar'))
    .filter(isVisible)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        element: describeEl(el),
        top: Math.round(r.top),
        right: Math.round(r.right),
        bottom: Math.round(r.bottom),
        left: Math.round(r.left),
        width: Math.round(r.width),
        height: Math.round(r.height)
      };
    });

  const panelOverlaps = [];
  for (let i = 0; i < panels.length; i += 1) {
    for (let j = i + 1; j < panels.length; j += 1) {
      const a = panels[i];
      const b = panels[j];
      const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (overlapX > 4 && overlapY > 4) {
        panelOverlaps.push({ a: a.element, b: b.element, overlapX, overlapY });
      }
    }
  }

  // Check if any visible panel overlaps the header
  if (headerEl && isVisible(headerEl)) {
    const hr = headerEl.getBoundingClientRect();
    for (const p of panels) {
      if (p.top < Math.round(hr.bottom) - 2 && p.bottom > Math.round(hr.top) + 2) {
        const overlapX = Math.min(p.right, Math.round(hr.right)) - Math.max(p.left, Math.round(hr.left));
        if (overlapX > 4) {
          panelOverlaps.push({
            a: 'header',
            b: p.element,
            overlapY: Math.round(hr.bottom) - p.top
          });
        }
      }
    }
  }

  return {
    viewport: { width: vw, height: vh },
    horizontalOverflowPx,
    headerMetrics,
    hierarchy,
    panels,
    panelOverlaps,
    clippedControlsCount: clippedControls.length,
    clippedControls: clippedControls.slice(0, 15),
    smallTouchTargetsCount: smallTouchTargets.length,
    smallTouchTargets: smallTouchTargets.slice(0, 15),
    smallFontsCount: smallFonts.length,
    smallFonts: smallFonts.slice(0, 15),
    brokenImages
  };
})()`;
}

function parseEvalJson(raw) {
    if (!raw) return null;
    try {
        const first = JSON.parse(raw);
        return typeof first === 'string' ? JSON.parse(first) : first;
    } catch {
        const idx = raw.indexOf('{');
        if (idx >= 0) {
            return JSON.parse(raw.slice(idx));
        }
        return { raw };
    }
}

function main() {
    const opts = parseArgs(process.argv.slice(2));
    const outDir = resolve(opts.outDir);
    mkdirSync(outDir, { recursive: true });

    const session = `fds-audit-${Date.now()}-${Math.floor(Math.random() * 10000)}`;
    const results = {
        url: opts.url,
        name: opts.name,
        capturedAt: new Date().toISOString(),
        viewports: [],
        pageErrors: []
    };

    try {
        // Open initial page with color scheme
        runAB(['--color-scheme', opts.colorScheme, 'open', opts.url], session);
        runAB(['wait', String(opts.waitMs)], session);

        if (opts.dismissSelector) {
            runAB(['click', opts.dismissSelector], session, true);
            runAB(['wait', '400'], session, true);
        }

        for (const vp of opts.viewports) {
            runAB(['set', 'viewport', String(vp.width), String(vp.height)], session);
            runAB(['wait', String(Math.min(opts.waitMs, 700))], session);

            const shotPath = resolve(outDir, `${opts.name}-${vp.name}.png`);
            runAB(['screenshot', shotPath], session);

            const evalRaw = runAB(
                [
                    'eval',
                    buildAuditScript({
                        minFont: opts.minFont,
                        minTarget: opts.minTarget,
                        checkTouchTargets: vp.checkTouchTargets
                    })
                ],
                session
            );
            const metrics = parseEvalJson(evalRaw);

            const entry = {
                viewport: vp.name,
                screenshot: shotPath,
                metrics,
                states: []
            };

            // Optional interactive states for this viewport
            for (const st of opts.states) {
                if (!st.viewports.includes(vp.name)) continue;
                runAB(['click', st.selector], session, true);
                runAB(['wait', '500'], session);
                const stateShot = resolve(outDir, `${opts.name}-${vp.name}-${st.label}.png`);
                runAB(['screenshot', stateShot], session);
                const stateEvalRaw = runAB(
                    [
                        'eval',
                        buildAuditScript({
                            minFont: opts.minFont,
                            minTarget: opts.minTarget,
                            checkTouchTargets: vp.checkTouchTargets
                        })
                    ],
                    session
                );
                entry.states.push({
                    label: st.label,
                    selector: st.selector,
                    screenshot: stateShot,
                    metrics: parseEvalJson(stateEvalRaw)
                });
                // Toggle back cleanly
                runAB(['click', st.selector], session, true);
                runAB(['wait', '350'], session, true);
            }

            results.viewports.push(entry);
        }

        const errorsRaw = runAB(['errors'], session, true);
        if (errorsRaw && !/no (page )?errors/i.test(errorsRaw)) {
            results.pageErrors = errorsRaw.split('\n').filter(Boolean);
        }
    } finally {
        // Always shut down the isolated daemon cleanly so zero Chromium processes leak
        runAB(['close'], session, true);
    }

    const reportPath = resolve(outDir, `${opts.name}-audit-report.json`);
    writeFileSync(reportPath, `${JSON.stringify(results, null, 2)}\n`, 'utf8');

    // Print concise summary
    let failures = 0;
    console.log(`\n=== Visual Audit Summary: ${opts.name} (${opts.url}) ===`);
    for (const v of results.viewports) {
        const m = v.metrics || {};
        const issues = [];
        if (m.horizontalOverflowPx > 0) issues.push(`overflowX=${m.horizontalOverflowPx}px`);
        if (m.clippedControlsCount > 0) issues.push(`clipped=${m.clippedControlsCount}`);
        if (m.smallTouchTargetsCount > 0) issues.push(`smallTargets=${m.smallTouchTargetsCount}`);
        if (m.smallFontsCount > 0) issues.push(`smallFonts=${m.smallFontsCount}`);
        if (m.panelOverlaps?.length > 0) issues.push(`panelOverlaps=${m.panelOverlaps.length}`);
        if (m.headerMetrics?.overlaps?.length > 0)
            issues.push(`headerOverlaps=${m.headerMetrics.overlaps.length}`);
        if (m.headerMetrics?.heightPctOfViewport > 18)
            issues.push(`tallHeader=${m.headerMetrics.heightPctOfViewport}%`);
        if (m.hierarchy?.h1Px && m.hierarchy?.bodyPx && m.hierarchy.h1Px < m.hierarchy.bodyPx) {
            issues.push(`invertedH1=${m.hierarchy.h1Px}px<body${m.hierarchy.bodyPx}px`);
        }
        if (m.brokenImages?.length > 0) issues.push(`brokenImgs=${m.brokenImages.length}`);
        if (issues.length > 0) failures += issues.length;
        console.log(
            `- ${v.viewport} (${m.viewport?.width}x${m.viewport?.height}): ` +
                `${issues.length === 0 ? 'PASS' : 'ISSUES: ' + issues.join(', ')} | header=${m.headerMetrics?.height ?? 'n/a'}px (${m.headerMetrics?.heightPctOfViewport ?? 'n/a'}%)`
        );
        for (const st of v.states) {
            const sm = st.metrics || {};
            const sIssues = [];
            if (sm.horizontalOverflowPx > 0) sIssues.push(`overflowX=${sm.horizontalOverflowPx}px`);
            if (sm.clippedControlsCount > 0) sIssues.push(`clipped=${sm.clippedControlsCount}`);
            if (sm.smallTouchTargetsCount > 0)
                sIssues.push(`smallTargets=${sm.smallTouchTargetsCount}`);
            if (sm.smallFontsCount > 0) sIssues.push(`smallFonts=${sm.smallFontsCount}`);
            if (sm.panelOverlaps?.length > 0)
                sIssues.push(`panelOverlaps=${sm.panelOverlaps.length}`);
            if (sIssues.length > 0) failures += sIssues.length;
            console.log(
                `  └─ state:${st.label}: ${sIssues.length === 0 ? 'PASS' : 'ISSUES: ' + sIssues.join(', ')}`
            );
        }
    }
    console.log(`Report: ${reportPath}`);
    if (results.pageErrors.length > 0) {
        console.log(`Page errors: ${results.pageErrors.length}`);
    }
    process.exit(failures > 0 ? 1 : 0);
}

main();
