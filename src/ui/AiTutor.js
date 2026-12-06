import {
    computeLightRigAngles,
    contrastRatio,
    hexToOklch,
    hueTemperature
} from '../utils/color.js';
import { formatPracticeLightRows } from './PracticeExporter.js';
import { DEFAULT_LANGUAGE, normalizeLanguage } from '../runtime.js';
import { localizePreset } from '../presets.js';
import { clearChildren } from '../utils/dom.js';

export const TUTOR_MODEL = 'gemini-4-hydrogen';
export const SESSION_KEY_STORAGE = 'chromalab_gemini_api_key_session';
export const DEVICE_KEY_STORAGE = 'chromalab_gemini_api_key_device';

function safeStorageGet(storage, key) {
    try {
        return storage ? storage.getItem(key) || '' : '';
    } catch {
        return '';
    }
}

function safeStorageSet(storage, key, value) {
    try {
        if (storage) storage.setItem(key, value);
        return true;
    } catch {
        return false;
    }
}

function safeStorageRemove(storage, key) {
    try {
        if (storage) storage.removeItem(key);
        return true;
    } catch {
        return false;
    }
}

function resolveStorages(overrides = {}) {
    const win = typeof window !== 'undefined' ? window : {};
    return {
        session: overrides.sessionStorage ?? win.sessionStorage ?? null,
        local: overrides.localStorage ?? win.localStorage ?? null
    };
}

export function getStoredTutorKey(storages = {}) {
    const { session, local } = resolveStorages(storages);
    const sessionKey = safeStorageGet(session, SESSION_KEY_STORAGE).trim();
    if (sessionKey) return sessionKey;
    return safeStorageGet(local, DEVICE_KEY_STORAGE).trim();
}

export function isTutorKeyRemembered(storages = {}) {
    const { local } = resolveStorages(storages);
    return Boolean(safeStorageGet(local, DEVICE_KEY_STORAGE).trim());
}

export function saveTutorKey(apiKey, { remember = false, ...storages } = {}) {
    const trimmed = String(apiKey || '').trim();
    const { session, local } = resolveStorages(storages);
    if (!trimmed) {
        clearTutorKey(storages);
        return '';
    }
    safeStorageSet(session, SESSION_KEY_STORAGE, trimmed);
    if (remember) {
        safeStorageSet(local, DEVICE_KEY_STORAGE, trimmed);
    } else {
        safeStorageRemove(local, DEVICE_KEY_STORAGE);
    }
    return trimmed;
}

export function clearTutorKey(storages = {}) {
    const { session, local } = resolveStorages(storages);
    safeStorageRemove(session, SESSION_KEY_STORAGE);
    safeStorageRemove(local, DEVICE_KEY_STORAGE);
}

export function hasTutorKey(storages = {}) {
    return Boolean(getStoredTutorKey(storages));
}

function angularDeltaDeg(a, b) {
    const diff = Math.abs((((a - b) % 360) + 360) % 360);
    return diff > 180 ? 360 - diff : diff;
}

export function buildTutorContext({
    preset = {},
    lights = null,
    lang = DEFAULT_LANGUAGE,
    cvdMode = 'normal',
    backdropColor = '#080810',
    hypothesis = ''
} = {}) {
    const normalizedLang = normalizeLanguage(lang);
    const localized = preset && preset.id ? localizePreset(preset, normalizedLang) : preset || {};
    const sourceLights = Array.isArray(lights) ? lights : localized.lights || [];
    const rows = formatPracticeLightRows(sourceLights, normalizedLang);
    const rigAngles = computeLightRigAngles(sourceLights);

    const enrichedLights = rows.map((row, index) => {
        const rig = rigAngles[index] || { angleDeg: 0, radiusNorm: 0 };
        const tempBucket = row.oklch.C < 0.03 ? 'neutral' : hueTemperature(row.hsl.h);
        return {
            ...row,
            angleDeg: Math.round(rig.angleDeg),
            radiusNorm: Number((rig.radiusNorm || 0).toFixed(2)),
            temperature: tempBucket,
            backdropContrast: Number(contrastRatio(row.hex, backdropColor || '#080810').toFixed(2))
        };
    });

    const activeLights = enrichedLights.filter((l) => l.enabled !== false);
    const keyLight = activeLights.find((l) => l.type === 'key') || activeLights[0] || null;
    const fillLight = activeLights.find((l) => l.type === 'fill') || activeLights[1] || null;
    const keyToFillRatio =
        keyLight && fillLight && fillLight.intensity > 0
            ? Number((keyLight.intensity / fillLight.intensity).toFixed(2))
            : null;

    const lValues = activeLights.map((l) => l.oklch.L);
    const cValues = activeLights.map((l) => l.oklch.C);
    const lightnessSpread =
        lValues.length > 1 ? Number((Math.max(...lValues) - Math.min(...lValues)).toFixed(3)) : 0;
    const avgChroma =
        cValues.length > 0
            ? Number((cValues.reduce((sum, c) => sum + c, 0) / cValues.length).toFixed(3))
            : 0;

    let warmCount = 0;
    let coolCount = 0;
    let neutralCount = 0;
    for (const light of activeLights) {
        if (light.temperature === 'warm' || light.temperature === 'neutral-warm') {
            warmCount++;
        } else if (light.temperature === 'cool' || light.temperature === 'neutral-cool') {
            coolCount++;
        } else {
            neutralCount++;
        }
    }

    const keyFillAngleSep =
        keyLight && fillLight
            ? Math.round(angularDeltaDeg(keyLight.angleDeg, fillLight.angleDeg))
            : null;

    const maxBackdropContrast = activeLights.reduce(
        (max, l) => Math.max(max, l.backdropContrast),
        1
    );

    const backdropOklch = hexToOklch(backdropColor || '#080810');

    return {
        lang: normalizedLang,
        presetId: localized.id || 'studio',
        lessonTitle: typeof localized.name === 'string' ? localized.name : 'ChromaLab Study',
        lessonCategory: typeof localized.category === 'string' ? localized.category : '',
        lessonGoal: typeof localized.goal === 'string' ? localized.goal : '',
        harmonyType: localized.harmonyType || 'custom',
        baseHue: typeof localized.baseHue === 'number' ? Math.round(localized.baseHue) : 0,
        capsuleSummary: localized.capsule?.summary || '',
        perceptualNote: localized.capsule?.perceptualNote || '',
        culturalReferences: localized.culturalReferences || null,
        cvdMode: cvdMode || 'normal',
        backdropColor: (backdropColor || '#080810').toUpperCase(),
        backdropLightness: Number(backdropOklch.L.toFixed(3)),
        lights: enrichedLights,
        metrics: {
            enabledCount: activeLights.length,
            keyToFillRatio,
            keyFillAngleSep,
            maxBackdropContrast: Number(maxBackdropContrast.toFixed(2)),
            avgChroma,
            lightnessSpread,
            warmCount,
            coolCount,
            neutralCount
        },
        hypothesis: String(hypothesis || '').trim()
    };
}

export function buildOfflineSelfCritique(input = {}) {
    const ctx =
        input && input.metrics && Array.isArray(input.lights) ? input : buildTutorContext(input);
    const isEs = ctx.lang === 'es';
    const m = ctx.metrics;

    const observations = [];
    const questions = [];

    if (m.enabledCount === 0) {
        observations.push(
            isEs
                ? 'No hay ninguna luz activa en escena; activa al menos una fuente para modelar volumen.'
                : 'No active light is enabled in the scene; turn on at least one source to sculpt volume.'
        );
    } else if (m.keyToFillRatio !== null) {
        if (m.keyToFillRatio < 1.6) {
            observations.push(
                isEs
                    ? `Razón Key/Fill baja (${m.keyToFillRatio}:1): el relleno compite con la luz principal y aplana el relieve facial.`
                    : `Low Key-to-Fill ratio (${m.keyToFillRatio}:1): the fill light competes with the key and flattens facial relief.`
            );
            questions.push(
                isEs
                    ? '¿Qué pasa si bajas el relleno a la mitad o lo desplazas hacia un costado?'
                    : 'What changes if you cut the fill intensity in half or swing it further to the side?'
            );
        } else if (m.keyToFillRatio > 5.0) {
            observations.push(
                isEs
                    ? `Razón Key/Fill marcada (${m.keyToFillRatio}:1): contraste dramático cercano al claroscuro con sombras profundas.`
                    : `High Key-to-Fill ratio (${m.keyToFillRatio}:1): dramatic chiaroscuro contrast with deep shadows.`
            );
        } else {
            observations.push(
                isEs
                    ? `Razón Key/Fill equilibrada (${m.keyToFillRatio}:1): la luz principal guía el volumen mientras el relleno conserva detalle.`
                    : `Balanced Key-to-Fill ratio (${m.keyToFillRatio}:1): the key leads form while fill preserves shadow detail.`
            );
        }
    }

    if (m.keyFillAngleSep !== null) {
        if (m.keyFillAngleSep < 35) {
            observations.push(
                isEs
                    ? `Separación angular reducida entre principal y relleno (${m.keyFillAngleSep}°): ambas fuentes atacan casi el mismo plano.`
                    : `Narrow angle between key and fill (${m.keyFillAngleSep}°): both lamps strike nearly the same plane.`
            );
            questions.push(
                isEs
                    ? 'En la vista superior de la rueda, ¿cómo cambiaría el contorno si abres ese ángulo por encima de 75°?'
                    : 'In the top-down rig view, how would facial modeling shift if you widen that angle past 75°?'
            );
        } else {
            observations.push(
                isEs
                    ? `Separación angular saludable en el rig (${m.keyFillAngleSep}° entre principal y relleno).`
                    : `Clear angular separation on the rig (${m.keyFillAngleSep}° between key and fill).`
            );
        }
    }

    if (m.warmCount > 0 && m.coolCount > 0) {
        observations.push(
            isEs
                ? `Tensión cálido-fría activa (${m.warmCount} cálida/s frente a ${m.coolCount} fría/s), útil para separar primer plano y atmósfera.`
                : `Active warm-cool polarity (${m.warmCount} warm vs. ${m.coolCount} cool), effective for separating foreground from atmosphere.`
        );
    } else if (m.enabledCount > 1) {
        observations.push(
            isEs
                ? 'Temperatura uniforme entre tus luces: el peso expresivo recae ahora en la dirección y en la diferencia de luminosidad OKLCH.'
                : 'Uniform temperature across lamps: expressive weight now relies on light angle and OKLCH lightness differences.'
        );
    }

    if (m.maxBackdropContrast < 2.2) {
        observations.push(
            isEs
                ? `Contraste moderado frente al fondo ${ctx.backdropColor} (máx. ${m.maxBackdropContrast}:1); revisa si el borde separa la silueta.`
                : `Moderate contrast against backdrop ${ctx.backdropColor} (max ${m.maxBackdropContrast}:1); check whether a rim light separates the silhouette.`
        );
    }

    if (ctx.cvdMode === 'normal') {
        questions.push(
            isEs
                ? '¿Tu jerarquía principal sigue leyendo con claridad si activas Mono o Deuteranopia arriba en la barra?'
                : 'Does your focal hierarchy still read clearly if you toggle Mono or Deuteranopia in the top bar?'
        );
    } else {
        observations.push(
            isEs
                ? `Estás inspeccionando bajo simulación ${ctx.cvdMode}: excelente hábito para verificar lectura más allá del matiz puro.`
                : `You are inspecting under ${ctx.cvdMode} simulation: solid habit for checking readability beyond pure hue.`
        );
    }

    if (!ctx.hypothesis) {
        questions.push(
            isEs
                ? '¿Qué emoción, atmósfera de cine o referente visual concreto quieres sostener con esta mezcla de ángulos y croma?'
                : 'Which concrete emotion, film reference, or cultural mood are you aiming to support with these angles and chroma?'
        );
    } else {
        questions.push(
            isEs
                ? `Tu hipótesis menciona "${ctx.hypothesis.slice(0, 90)}${ctx.hypothesis.length > 90 ? '…' : ''}". ¿Qué luz concreta de la lista está sosteniendo esa idea y cuál sobra o compite?`
                : `Your hypothesis states "${ctx.hypothesis.slice(0, 90)}${ctx.hypothesis.length > 90 ? '…' : ''}". Which specific lamp carries that intent, and which one competes with it?`
        );
    }

    const summary = isEs
        ? `Diagnóstico local sin clave API para "${ctx.lessonTitle}" (${m.enabledCount} luces activas, croma OKLCH medio ${m.avgChroma}, fondo ${ctx.backdropColor}).`
        : `Offline keyless critique for "${ctx.lessonTitle}" (${m.enabledCount} active lights, mean OKLCH chroma ${m.avgChroma}, backdrop ${ctx.backdropColor}).`;

    const nextStep = isEs
        ? 'Prueba ajustar una sola variable (ángulo, intensidad del relleno o fondo) y comprueba el cambio en modo Mono antes de exportar tu ficha.'
        : 'Adjust one variable at a time (rig angle, fill intensity, or backdrop) and check Mono mode before exporting your practice sheet.';

    return {
        mode: 'offline',
        summary,
        observations,
        questions,
        nextStep
    };
}

export function extractInteractionText(interaction) {
    if (!interaction) return '';
    if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
        return interaction.output_text.trim();
    }
    const sources = Array.isArray(interaction.steps)
        ? interaction.steps
        : Array.isArray(interaction.outputs)
          ? interaction.outputs
          : [];
    const chunks = [];
    for (const item of sources) {
        if (typeof item?.text === 'string') chunks.push(item.text);
        if (Array.isArray(item?.content)) {
            for (const part of item.content) {
                if (typeof part?.text === 'string') chunks.push(part.text);
            }
        }
    }
    return chunks.join('\n').trim();
}

function buildGeminiPromptPayload(context) {
    const isEs = context.lang === 'es';
    const system_instruction = isEs
        ? 'Eres un tutor socrático de teoría del color, percepción OKLCH e iluminación 3D en ChromaLab. Responde en español claro, directo y sin clichés ni moralina. Nunca asignes una nota numérica ni des una respuesta cerrada de una palabra. Analiza los datos reales del montaje (valores HEX/OKLCH, razón Key/Fill, ángulos del rig, fondo y simulación visual), valora qué acierta la decisión del estudiante respecto a su hipótesis y formula exactamente dos preguntas perceptuales concretas para afinar su criterio antes de exportar su ficha.'
        : 'You are a Socratic tutor for color theory, perceptual OKLCH harmony, and 3D lighting in ChromaLab. Reply in crisp, grounded English without clichés. Never give a numerical grade or one-word verdict. Examine the actual scene readouts (HEX/OKLCH values, Key/Fill ratio, rig angles, backdrop, and vision simulation), note what works relative to the learner hypothesis, and ask two sharp perceptual questions to refine their setup before exporting.';

    const lightLines = context.lights
        .map(
            (l) =>
                `- ${l.name} [${l.type}] | ${l.hex} | ${l.oklchCss} | I=${l.intensity} | pos=(${l.position.x}, ${l.position.y}, ${l.position.z}) | rig=${l.angleDeg}deg | enabled=${l.enabled}`
        )
        .join('\n');

    const input = [
        `Lesson: ${context.lessonTitle} (${context.lessonCategory}) [${context.presetId}]`,
        `Goal: ${context.lessonGoal}`,
        `Harmony: ${context.harmonyType} (baseHue=${context.baseHue}deg)`,
        `Backdrop: ${context.backdropColor} (OKLCH L=${context.backdropLightness})`,
        `Vision simulation: ${context.cvdMode}`,
        `Rig metrics: enabled=${context.metrics.enabledCount}, keyToFillRatio=${context.metrics.keyToFillRatio ?? 'n/a'}, keyFillAngleSep=${context.metrics.keyFillAngleSep ?? 'n/a'}deg, maxBackdropContrast=${context.metrics.maxBackdropContrast}:1, avgChroma=${context.metrics.avgChroma}`,
        `Lights:\n${lightLines || '(none)'}`,
        `Learner semiotic/chromatic hypothesis: ${context.hypothesis || '(none provided yet)'}`
    ].join('\n');

    return { system_instruction, input };
}

export async function requestGeminiTutorFeedback({
    apiKey,
    context,
    lang = DEFAULT_LANGUAGE,
    clientFactory = null
} = {}) {
    const trimmedKey = String(apiKey || '').trim();
    if (!trimmedKey) {
        const err = new Error(
            normalizeLanguage(lang) === 'es'
                ? 'Ingresa una clave API de Gemini para solicitar retroalimentación en vivo, o usa la autocrítica local sin clave.'
                : 'Enter a Gemini API key to request live AI feedback, or use the keyless local self-critique.'
        );
        err.code = 'MISSING_API_KEY';
        throw err;
    }

    const normalizedContext =
        context && context.metrics ? context : buildTutorContext({ ...(context || {}), lang });
    const { system_instruction, input } = buildGeminiPromptPayload(normalizedContext);

    let ai;
    if (typeof clientFactory === 'function') {
        ai = await clientFactory(trimmedKey);
    } else {
        const { GoogleGenAI } = await import('@google/genai');
        ai = new GoogleGenAI({ apiKey: trimmedKey });
    }

    const interaction = await ai.interactions.create({
        model: TUTOR_MODEL,
        input,
        system_instruction,
        store: false
    });

    const text = extractInteractionText(interaction);
    return {
        mode: 'gemini',
        model: TUTOR_MODEL,
        text:
            text ||
            (normalizedContext.lang === 'es'
                ? 'El tutor no devolvió texto. Revisa tu clave o usa el diagnóstico local.'
                : 'The tutor returned an empty response. Check your key or use the offline critique.')
    };
}

export class AiTutor {
    constructor({
        getPreset = () => null,
        getLights = () => [],
        getLang = () => DEFAULT_LANGUAGE,
        getCvdMode = () => 'normal',
        getBackdropColor = () => '#080810'
    } = {}) {
        this.getPreset = getPreset;
        this.getLights = getLights;
        this.getLang = getLang;
        this.getCvdMode = getCvdMode;
        this.getBackdropColor = getBackdropColor;

        this.dialog = null;
        this._bound = false;
        this.lastAiResponse = '';
        this.lastError = '';
        this.isLoading = false;
    }

    mount() {
        if (typeof document === 'undefined' || this._bound) return;
        this.dialog = document.getElementById('tutor-modal');
        const openBtn = document.getElementById('btn-tutor');
        const closeBtn = document.getElementById('tutor-modal-close');
        const form = document.getElementById('tutor-form');
        const offlineBtn = document.getElementById('btn-tutor-offline');
        const clearKeyBtn = document.getElementById('btn-tutor-clear-key');
        const keyInput = document.getElementById('tutor-api-key');
        const rememberInput = document.getElementById('tutor-remember-key');

        if (!this.dialog) return;
        this._bound = true;

        openBtn?.addEventListener('click', () => this.open());
        closeBtn?.addEventListener('click', () => this.close());

        // Fallback light-dismiss for browsers without <dialog closedby="any">
        if (
            typeof HTMLDialogElement !== 'undefined' &&
            !('closedBy' in HTMLDialogElement.prototype)
        ) {
            let pressedOutside = false;
            const isOutside = (e) => {
                const r = this.dialog.getBoundingClientRect();
                return (
                    e.clientX < r.left ||
                    e.clientX > r.right ||
                    e.clientY < r.top ||
                    e.clientY > r.bottom
                );
            };
            this.dialog.addEventListener('pointerdown', (e) => {
                pressedOutside = isOutside(e);
            });
            this.dialog.addEventListener('pointerup', (e) => {
                if (pressedOutside && isOutside(e)) this.close();
            });
        }

        clearKeyBtn?.addEventListener('click', () => {
            clearTutorKey();
            if (keyInput) keyInput.value = '';
            if (rememberInput) rememberInput.checked = false;
            this.lastAiResponse = '';
            this.lastError = '';
            this.renderSnapshot();
        });

        offlineBtn?.addEventListener('click', () => {
            this.lastError = '';
            this.renderSnapshot();
        });

        form?.addEventListener('submit', async (e) => {
            e.preventDefault();
            await this.submitLiveCritique();
        });
    }

    open() {
        this.mount();
        if (!this.dialog) return;

        const keyInput = document.getElementById('tutor-api-key');
        const rememberInput = document.getElementById('tutor-remember-key');
        const storedKey = getStoredTutorKey();
        if (keyInput && storedKey) {
            keyInput.value = storedKey;
        }
        if (rememberInput) {
            rememberInput.checked = isTutorKeyRemembered();
        }

        this.lastError = '';
        this.renderSnapshot();

        if (typeof this.dialog.showModal === 'function') {
            this.dialog.showModal();
        } else {
            this.dialog.setAttribute('open', '');
        }
    }

    close() {
        if (!this.dialog) return;
        if (typeof this.dialog.close === 'function') {
            this.dialog.close();
        } else {
            this.dialog.removeAttribute('open');
        }
    }

    _currentContext() {
        const hypothesisEl =
            typeof document !== 'undefined' ? document.getElementById('tutor-hypothesis') : null;
        return buildTutorContext({
            preset: this.getPreset(),
            lights: this.getLights(),
            lang: this.getLang(),
            cvdMode: this.getCvdMode(),
            backdropColor: this.getBackdropColor(),
            hypothesis: hypothesisEl?.value || ''
        });
    }

    renderSnapshot() {
        if (typeof document === 'undefined') return;
        const ctx = this._currentContext();
        const isEs = ctx.lang === 'es';

        const summaryEl = document.getElementById('tutor-context-summary');
        if (summaryEl) {
            clearChildren(summaryEl);
            const title = document.createElement('div');
            title.className = 'tutor-context-title';
            title.textContent = `${ctx.lessonTitle} · ${ctx.harmonyType.toUpperCase()} · ${ctx.backdropColor}`;
            summaryEl.appendChild(title);

            const chips = document.createElement('div');
            chips.className = 'tutor-light-chips';
            ctx.lights.forEach((light) => {
                const chip = document.createElement('span');
                chip.className = 'tutor-light-chip';
                const dot = document.createElement('span');
                dot.className = 'tutor-chip-dot';
                dot.style.backgroundColor = light.hex;
                const txt = document.createElement('span');
                txt.textContent = `${light.name} ${light.hex} · ${light.oklchCss}`;
                chip.append(dot, txt);
                chips.appendChild(chip);
            });
            summaryEl.appendChild(chips);
        }

        const outputEl = document.getElementById('tutor-feedback-output');
        if (!outputEl) return;
        clearChildren(outputEl);

        if (this.isLoading) {
            const p = document.createElement('p');
            p.className = 'tutor-status-msg';
            p.textContent = isEs
                ? 'Consultando a Gemini sobre tu montaje…'
                : 'Asking Gemini to critique your lighting rig…';
            outputEl.appendChild(p);
            return;
        }

        if (this.lastError) {
            const errEl = document.createElement('p');
            errEl.className = 'tutor-error-msg';
            errEl.textContent = this.lastError;
            outputEl.appendChild(errEl);
        }

        if (this.lastAiResponse) {
            const badge = document.createElement('span');
            badge.className = 'tutor-mode-badge live';
            badge.textContent = `Gemini (${TUTOR_MODEL})`;
            const body = document.createElement('div');
            body.className = 'tutor-ai-text';
            this.lastAiResponse
                .split(/\n{2,}/)
                .filter(Boolean)
                .forEach((para) => {
                    const p = document.createElement('p');
                    p.textContent = para.trim();
                    body.appendChild(p);
                });
            outputEl.append(badge, body);
            return;
        }

        const offline = buildOfflineSelfCritique(ctx);
        const badge = document.createElement('span');
        badge.className = 'tutor-mode-badge offline';
        badge.textContent = isEs
            ? 'Autocrítica local (sin clave API)'
            : 'Offline Self-Critique (Keyless)';

        const lead = document.createElement('p');
        lead.className = 'tutor-offline-summary';
        lead.textContent = offline.summary;

        const obsTitle = document.createElement('h3');
        obsTitle.className = 'tutor-subhead';
        obsTitle.textContent = isEs ? 'Lectura del montaje' : 'Rig Readings';

        const obsList = document.createElement('ul');
        obsList.className = 'tutor-checklist';
        offline.observations.forEach((item) => {
            const li = document.createElement('li');
            li.textContent = item;
            obsList.appendChild(li);
        });

        const qTitle = document.createElement('h3');
        qTitle.className = 'tutor-subhead';
        qTitle.textContent = isEs
            ? 'Preguntas para afinar el ojo'
            : 'Questions to Sharpen Perception';

        const qList = document.createElement('ul');
        qList.className = 'tutor-checklist';
        offline.questions.forEach((item) => {
            const li = document.createElement('li');
            li.textContent = item;
            qList.appendChild(li);
        });

        const nextP = document.createElement('p');
        nextP.className = 'tutor-next-step';
        nextP.textContent = offline.nextStep;

        outputEl.append(badge, lead, obsTitle, obsList, qTitle, qList, nextP);
    }

    async submitLiveCritique() {
        const keyInput = document.getElementById('tutor-api-key');
        const rememberInput = document.getElementById('tutor-remember-key');
        const submitBtn = document.getElementById('btn-tutor-ask');
        const rawKey = keyInput?.value?.trim() || getStoredTutorKey();
        const remember = Boolean(rememberInput?.checked);

        if (!rawKey) {
            this.lastAiResponse = '';
            const isEs = normalizeLanguage(this.getLang()) === 'es';
            this.lastError = isEs
                ? 'Sin clave API: usando la autocrítica local. Pega tu clave de Gemini AI Studio si quieres retroalimentación generativa.'
                : 'No API key provided: showing offline self-critique. Paste your Gemini AI Studio key for live generative feedback.';
            this.renderSnapshot();
            return;
        }

        saveTutorKey(rawKey, { remember });
        this.isLoading = true;
        this.lastError = '';
        if (submitBtn) submitBtn.disabled = true;
        this.renderSnapshot();

        try {
            const context = this._currentContext();
            const res = await requestGeminiTutorFeedback({
                apiKey: rawKey,
                context,
                lang: context.lang
            });
            this.lastAiResponse = res.text;
        } catch (err) {
            const isEs = normalizeLanguage(this.getLang()) === 'es';
            this.lastError =
                err?.message ||
                (isEs
                    ? 'No fue posible conectar con Gemini. Verifica tu clave o usa la autocrítica local.'
                    : 'Could not reach Gemini. Verify your API key or use the offline self-critique.');
        } finally {
            this.isLoading = false;
            if (submitBtn) submitBtn.disabled = false;
            this.renderSnapshot();
        }
    }
}
