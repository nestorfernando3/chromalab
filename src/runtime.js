export const DEFAULT_LANGUAGE = 'es';
export const LANG_STORAGE_KEY = 'chromaLab.language';

export function normalizeLanguage(value) {
    const lang = String(value || '')
        .trim()
        .toLowerCase();
    if (lang.startsWith('en')) return 'en';
    return 'es';
}

/**
 * Resolve a bilingual `{ es, en }` object or scalar value for the given language.
 * @param {*} value
 * @param {string} [lang=DEFAULT_LANGUAGE]
 * @param {{ fallback?: *, preserveUnknown?: boolean }} [options]
 * @returns {*}
 */
export function localizeValue(
    value,
    lang = DEFAULT_LANGUAGE,
    { fallback = '', preserveUnknown = false } = {}
) {
    const normalized = normalizeLanguage(lang);
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const resolved = value[normalized] || value[DEFAULT_LANGUAGE] || value.en || value.es;
        if (resolved !== undefined && resolved !== null && resolved !== '') {
            return resolved;
        }
        return preserveUnknown ? value : fallback;
    }
    if (value === null || value === undefined || value === '') {
        return preserveUnknown ? value : fallback;
    }
    return value;
}

function safeStorageGet(key) {
    try {
        if (typeof localStorage === 'undefined' || !localStorage) return null;
        return localStorage.getItem(key);
    } catch {
        return null;
    }
}

function safeStorageSet(key, value) {
    try {
        if (typeof localStorage === 'undefined' || !localStorage) return false;
        localStorage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
}

export function parseRuntimeConfig(
    search = typeof window !== 'undefined' ? window.location.search : ''
) {
    const params = new URLSearchParams(search);
    const storedLanguage = safeStorageGet(LANG_STORAGE_KEY);

    const requestedLanguage = params.get('lang') || storedLanguage || DEFAULT_LANGUAGE;
    const embedValue = String(params.get('embed') || '').toLowerCase();

    return {
        language: normalizeLanguage(requestedLanguage),
        lessonId: params.get('lesson')?.trim() || null,
        embed: ['1', 'true', 'yes', 'on'].includes(embedValue)
    };
}

export function storeLanguage(lang) {
    return safeStorageSet(LANG_STORAGE_KEY, normalizeLanguage(lang));
}

/**
 * Update the `?lang=` query parameter via `history.replaceState` while preserving
 * existing parameters (`lesson`, `embed`, etc.) and hash fragments.
 * @param {string} lang
 * @param {Window|Object} [win]
 * @returns {string|null} Updated relative URL, or null when unavailable
 */
export function syncLanguageUrl(lang, win = globalThis.window) {
    const normalized = normalizeLanguage(lang);
    if (!win?.location || typeof win.history?.replaceState !== 'function') {
        return null;
    }

    try {
        let pathname = '';
        let search = '';
        let hash = '';

        if (typeof win.location.href === 'string' && win.location.href) {
            const url = new URL(win.location.href, 'http://localhost');
            pathname = url.pathname;
            search = url.search;
            hash = url.hash;
        } else {
            pathname = win.location.pathname || '';
            search = win.location.search || '';
            hash = win.location.hash || '';
        }

        const params = new URLSearchParams(search);
        params.set('lang', normalized);
        const query = params.toString();
        const nextUrl = `${pathname}${query ? `?${query}` : ''}${hash}`;
        win.history.replaceState(win.history.state ?? null, '', nextUrl);
        return nextUrl;
    } catch {
        return null;
    }
}

/**
 * Resolve an app-relative URL against Vite's BASE_URL (or an explicit baseUrl).
 * Passes through `http(s)://`, `//`, `data:`, and `blob:` URLs untouched; normalizes
 * null/undefined/empty bases to `'./'`; strips leading `./` and `/`; and guarantees a
 * single trailing `/` on the resolved base.
 * @param {string} relativePath
 * @param {string|null} [baseUrl]
 * @returns {string}
 */
export function resolveAppUrl(relativePath, baseUrl) {
    if (relativePath === null || relativePath === undefined) {
        return relativePath;
    }
    if (typeof relativePath !== 'string') {
        return relativePath;
    }

    const trimmedPath = relativePath.trim();
    if (/^(?:https?:\/\/|\/\/[^/])/i.test(trimmedPath) || /^(?:data|blob):/i.test(trimmedPath)) {
        return trimmedPath;
    }

    const candidateBase =
        baseUrl !== undefined
            ? baseUrl
            : typeof window !== 'undefined' && typeof import.meta.env?.BASE_URL === 'string'
              ? import.meta.env.BASE_URL
              : '';
    const trimmedBase = typeof candidateBase === 'string' ? candidateBase.trim() : '';
    const rawBase = trimmedBase.length > 0 ? trimmedBase : './';
    const normalizedBase = `${rawBase.replace(/\/+$/, '')}/`;
    const cleanPath = trimmedPath.replace(/^(?:\.\/|\/)+/, '');
    return `${normalizedBase}${cleanPath}`;
}

/**
 * Build a localized cross-page link (`index.html` <-> `apartment.html`) with `?lang=`,
 * preserving relative paths, existing query parameters, and hash fragments.
 * When `{ baseUrl }` is provided, anchors relative path segments via `resolveAppUrl()`.
 * When `{ embed }` is provided, appends `embed` after `lang` (or removes it when falsy).
 * @param {string} baseHref
 * @param {string} lang
 * @param {{ baseUrl?: string|null, embed?: boolean|string|number|null }} [options]
 * @returns {string}
 */
export function buildLocalizedPageHref(baseHref = './', lang = DEFAULT_LANGUAGE, options = {}) {
    const normalized = normalizeLanguage(lang);
    const raw = String(baseHref || './').trim() || './';
    const hashIdx = raw.indexOf('#');
    const beforeHash = hashIdx >= 0 ? raw.slice(0, hashIdx) : raw;
    const hash = hashIdx >= 0 ? raw.slice(hashIdx) : '';
    const queryIdx = beforeHash.indexOf('?');
    const rawPathPart = queryIdx >= 0 ? beforeHash.slice(0, queryIdx) : beforeHash;
    const queryPart = queryIdx >= 0 ? beforeHash.slice(queryIdx + 1) : '';

    const opts = options && typeof options === 'object' ? options : {};
    const hasBaseOption = Object.prototype.hasOwnProperty.call(opts, 'baseUrl');
    const pathPart = hasBaseOption ? resolveAppUrl(rawPathPart, opts.baseUrl) : rawPathPart;

    const params = new URLSearchParams(queryPart);
    const hasEmbedOption = Object.prototype.hasOwnProperty.call(opts, 'embed');
    const embedVal =
        opts.embed === true || opts.embed === 1
            ? '1'
            : typeof opts.embed === 'string' && opts.embed.trim().length > 0
              ? opts.embed.trim()
              : null;

    if (hasEmbedOption) {
        params.delete('embed');
    }
    params.set('lang', normalized);
    if (embedVal !== null) {
        params.set('embed', embedVal);
    }
    return `${pathPart}?${params.toString()}${hash}`;
}
