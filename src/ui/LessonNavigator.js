/**
 * LessonNavigator — handles lesson progression, dots, progress bar,
 * header updates, goal/observe sections and keyboard shortcuts.
 */
import { clearChildren, isEditableOrDialogTarget, setText } from '../utils/dom.js';
import { appEvents } from '../utils/events.js';
import { getPreset, localizePreset } from '../presets.js';
import { getAppCopy } from '../localization.js';
import { DEFAULT_LANGUAGE, normalizeLanguage } from '../runtime.js';
import { isOnboardingOpen } from '../onboarding.js';

function isTypingOrModalTarget(target, event = null) {
    return isOnboardingOpen() || isEditableOrDialogTarget(target, event);
}

function isSliderRoleTarget(target) {
    return typeof target?.closest === 'function' && Boolean(target.closest('[role="slider"]'));
}

export class LessonNavigator {
    /**
     * @param {string[]} presetNames
     * @param {Function} onLessonLoad - async callback(index)
     * @param {Function} [getLanguage] - returns current UI language ('es' | 'en')
     */
    constructor(presetNames, onLessonLoad, getLanguage = () => DEFAULT_LANGUAGE) {
        this.presetNames = presetNames;
        this.onLessonLoad = onLessonLoad;
        this.getLanguage = typeof getLanguage === 'function' ? getLanguage : () => DEFAULT_LANGUAGE;
        this.currentIndex = 0;
        this._abortController = new AbortController();

        this._createLessonDots();
        this._setupNavigation();
        this._setupKeyboardShortcuts();
    }

    destroy() {
        this._abortController?.abort();
    }

    updateProgress(index) {
        const total = Math.max(1, this.presetNames.length);
        const step = Math.min(total, Math.max(1, index + 1));
        const fill = document.getElementById('progress-fill');
        if (fill) {
            fill.style.width = `${(step / total) * 100}%`;
        }
        const bar = document.getElementById('progress-bar');
        if (bar) {
            const isEn = normalizeLanguage(this.getLanguage()) === 'en';
            bar.setAttribute('aria-valuemin', '1');
            bar.setAttribute('aria-valuemax', String(total));
            bar.setAttribute('aria-valuenow', String(step));
            bar.setAttribute(
                'aria-valuetext',
                isEn ? `Lesson ${step} of ${total}` : `Lección ${step} de ${total}`
            );
        }
    }

    updateLessonHeader(preset, index) {
        setText('lesson-number', index + 1);
        setText('lesson-category', preset.category);
        setText('lesson-title', preset.name);

        const difficultyEl = document.getElementById('difficulty-badge');
        if (difficultyEl) {
            const level = Number(preset.difficulty) || 1;
            difficultyEl.querySelectorAll('.dot').forEach((dot, i) => {
                dot.classList.toggle('active', i < level);
            });
            const copy = getAppCopy(this.getLanguage());
            difficultyEl.setAttribute(
                'aria-label',
                copy.a11y.difficultyLabel.replace('{level}', String(level))
            );
        }
    }

    updateGoalSection(preset) {
        setText('goal-text', preset.goal);
    }

    updateObserveSection(preset) {
        const list = document.getElementById('observe-list');
        if (!list) return;

        clearChildren(list);
        (preset.whatToObserve || []).forEach((item) => {
            const li = document.createElement('li');
            li.textContent = item;
            list.appendChild(li);
        });
    }

    updatePracticeSection(preset) {
        const task = document.getElementById('task-text');
        const output = document.getElementById('output-text');

        if (task) task.textContent = preset.practice?.task || '';
        if (output) output.textContent = preset.practice?.expectedOutput || '';
    }

    updateNavigation(index) {
        const prevBtn = document.getElementById('btn-prev');
        const nextBtn = document.getElementById('btn-next');
        if (prevBtn) prevBtn.disabled = index === 0;
        if (nextBtn) nextBtn.disabled = index === this.presetNames.length - 1;

        document.querySelectorAll('.lesson-dot').forEach((dot, i) => {
            dot.classList.toggle('active', i === index);
            dot.setAttribute('aria-current', i === index ? 'step' : 'false');
        });
    }

    updateDotLabels(lang = this.getLanguage()) {
        const normalized = normalizeLanguage(lang);
        const prefix = normalized === 'en' ? 'Lesson' : 'Lección';

        document.querySelectorAll('.lesson-dot').forEach((dot, index) => {
            const presetName = this.presetNames[index];
            const raw = presetName ? getPreset(presetName) : null;
            const localized = raw ? localizePreset(raw, normalized) : null;
            const label = localized?.name
                ? `${prefix} ${index + 1}: ${localized.name}`
                : `${prefix} ${index + 1}`;
            dot.setAttribute('aria-label', label);
            dot.title = label;
        });
    }

    get index() {
        return this.currentIndex;
    }

    set index(val) {
        this.currentIndex = val;
    }

    _createLessonDots() {
        const container = document.getElementById('lesson-dots');
        if (!container) return;

        clearChildren(container);
        const { signal } = this._abortController;
        this.presetNames.forEach((_, index) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'lesson-dot' + (index === 0 ? ' active' : '');
            dot.setAttribute('aria-current', index === 0 ? 'step' : 'false');
            dot.addEventListener('click', () => this.onLessonLoad(index), { signal });
            container.appendChild(dot);
        });
        this.updateDotLabels();
    }

    _setupNavigation() {
        const { signal } = this._abortController;
        document.getElementById('btn-prev')?.addEventListener(
            'click',
            () => {
                if (this.currentIndex > 0) this.onLessonLoad(this.currentIndex - 1);
            },
            { signal }
        );

        document.getElementById('btn-next')?.addEventListener(
            'click',
            () => {
                if (this.currentIndex < this.presetNames.length - 1) {
                    this.onLessonLoad(this.currentIndex + 1);
                }
            },
            { signal }
        );
    }

    _setupKeyboardShortcuts() {
        const { signal } = this._abortController;
        document.addEventListener(
            'keydown',
            (e) => {
                if (isTypingOrModalTarget(e.target, e)) return;
                if (e.metaKey || e.ctrlKey || e.altKey) return;

                switch (e.key) {
                    case 'ArrowLeft':
                        if (isSliderRoleTarget(e.target)) return;
                        e.preventDefault();
                        if (this.currentIndex > 0) this.onLessonLoad(this.currentIndex - 1);
                        break;
                    case 'ArrowRight':
                        if (isSliderRoleTarget(e.target)) return;
                        e.preventDefault();
                        if (this.currentIndex < this.presetNames.length - 1) {
                            this.onLessonLoad(this.currentIndex + 1);
                        }
                        break;
                    case 'r':
                    case 'R':
                        if (e.shiftKey) {
                            if (e.repeat) return;
                            e.preventDefault();
                            appEvents.emit('resetLessonLights');
                        } else {
                            appEvents.emit('resetControls');
                        }
                        break;
                    default: {
                        const idx = parseInt(e.key, 10) - 1;
                        if (!isNaN(idx) && idx >= 0 && idx < this.presetNames.length) {
                            this.onLessonLoad(idx);
                        }
                    }
                }
            },
            { signal }
        );
    }
}
