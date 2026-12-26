/**
 * Instant backward-compatible redirect from legacy `/apartment.html` to `./`
 * while preserving query string and hash fragment under strict CSP (no inline script).
 */
export function buildRedirectTarget(loc = typeof window !== 'undefined' ? window.location : null) {
    const search = typeof loc?.search === 'string' ? loc.search : '';
    const hash = typeof loc?.hash === 'string' ? loc.hash : '';
    return `./${search}${hash}`;
}

export function runApartmentRedirect(loc = typeof window !== 'undefined' ? window.location : null) {
    const target = buildRedirectTarget(loc);
    if (loc && typeof loc.replace === 'function') {
        loc.replace(target);
    }
    return target;
}

if (typeof document !== 'undefined' && document.documentElement?.dataset?.aptRedirect === 'true') {
    runApartmentRedirect(window.location);
}
