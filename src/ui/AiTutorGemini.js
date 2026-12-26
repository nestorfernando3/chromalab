/**
 * Online-only Gemini Interactions API client for the optional BYOK AI Tutor.
 * Dynamically imported by `AiTutor.js` only when the user requests live AI feedback
 * so Vite splits this module (and `@google/genai`) cleanly outside the offline SW precache.
 */
import { DEFAULT_LANGUAGE, normalizeLanguage } from '../runtime.js';

export const TUTOR_MODEL = 'gemini-4-hydrogen';
export const TUTOR_REQUEST_TIMEOUT_MS = 20000;

export function createAbortError(message, code = 'ABORT_ERR') {
    const err = new Error(message);
    err.name = 'AbortError';
    err.code = code;
    return err;
}

export async function executeGeminiTutorRequest({
    apiKey,
    system_instruction,
    input,
    lang = DEFAULT_LANGUAGE,
    clientFactory = null,
    signal = null,
    timeoutMs = TUTOR_REQUEST_TIMEOUT_MS,
    extractText
} = {}) {
    const normalizedLang = normalizeLanguage(lang);
    const trimmedKey = String(apiKey || '').trim();

    const controller = new AbortController();
    let timedOut = false;
    let timeoutId = null;

    const onExternalAbort = () => {
        if (!controller.signal.aborted) {
            controller.abort(
                signal?.reason instanceof Error
                    ? signal.reason
                    : createAbortError(
                          normalizedLang === 'es'
                              ? 'Consulta cancelada.'
                              : 'Gemini request cancelled.'
                      )
            );
        }
    };

    if (signal) {
        if (signal.aborted) {
            onExternalAbort();
            throw controller.signal.reason || createAbortError('Request aborted.');
        }
        signal.addEventListener('abort', onExternalAbort, { once: true });
    }

    if (Number.isFinite(timeoutMs) && timeoutMs > 0) {
        timeoutId = setTimeout(() => {
            timedOut = true;
            controller.abort(
                createAbortError(
                    normalizedLang === 'es'
                        ? 'La consulta a Gemini excedió el tiempo límite.'
                        : 'Gemini request timed out.',
                    'TIMEOUT'
                )
            );
        }, timeoutMs);
    }

    const abortPromise = new Promise((_resolve, reject) => {
        const rejectOnAbort = () => {
            const reason = controller.signal.reason;
            if (reason instanceof Error) {
                if (reason.name !== 'AbortError') reason.name = 'AbortError';
                if (timedOut && !reason.code) reason.code = 'TIMEOUT';
                reject(reason);
            } else {
                reject(
                    createAbortError(
                        timedOut ? 'Gemini request timed out.' : 'Gemini request aborted.',
                        timedOut ? 'TIMEOUT' : 'ABORT_ERR'
                    )
                );
            }
        };
        if (controller.signal.aborted) {
            rejectOnAbort();
        } else {
            controller.signal.addEventListener('abort', rejectOnAbort, { once: true });
        }
    });

    abortPromise.catch(() => {});

    try {
        let ai;
        if (typeof clientFactory === 'function') {
            const clientPromise = Promise.resolve(clientFactory(trimmedKey));
            clientPromise.catch(() => {});
            ai = await Promise.race([clientPromise, abortPromise]);
        } else {
            const importPromise = import('@google/genai');
            importPromise.catch(() => {});
            const { GoogleGenAI } = await Promise.race([importPromise, abortPromise]);
            ai = new GoogleGenAI({ apiKey: trimmedKey });
        }

        const createPromise = Promise.resolve(
            ai.interactions.create(
                {
                    model: TUTOR_MODEL,
                    input,
                    system_instruction,
                    store: false
                },
                { signal: controller.signal }
            )
        );
        createPromise.catch(() => {});

        const interaction = await Promise.race([createPromise, abortPromise]);
        const text = typeof extractText === 'function' ? extractText(interaction) : '';
        return {
            mode: 'gemini',
            model: TUTOR_MODEL,
            text:
                text ||
                (normalizedLang === 'es'
                    ? 'El tutor no devolvió texto. Revisa tu clave o usa el diagnóstico local.'
                    : 'The tutor returned an empty response. Check your key or use the offline critique.')
        };
    } finally {
        if (timeoutId !== null) clearTimeout(timeoutId);
        if (signal) signal.removeEventListener('abort', onExternalAbort);
    }
}
