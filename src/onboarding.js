const STORAGE_KEY = 'chromalabOnboarding';
let activeAbortController = null;

function readOnboardingSeen() {
    try {
        if (typeof localStorage !== 'undefined') {
            return localStorage.getItem(STORAGE_KEY) === 'true';
        }
    } catch {
        // Ignore restricted storage environments
    }
    return false;
}

function writeOnboardingSeen() {
    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(STORAGE_KEY, 'true');
        }
    } catch {
        // Ignore restricted storage environments
    }
}

export function isOnboardingOpen() {
    if (typeof document === 'undefined') return false;
    const overlay = document.getElementById('onboarding');
    return Boolean(overlay && !overlay.classList.contains('hidden'));
}

export function setupOnboarding(onStartCallback, { skipAutoStart = false } = {}) {
    activeAbortController?.abort();
    const controller = new AbortController();
    activeAbortController = controller;
    const { signal } = controller;

    const overlay = document.getElementById('onboarding');
    const card = overlay?.querySelector('.onboarding-card');
    const startBtn = document.getElementById('btn-start');
    const tipClose = document.getElementById('tip-close');

    if (overlay) {
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        const heading = overlay.querySelector('h2');
        if (heading) {
            if (!heading.id) heading.id = 'onboarding-title';
            overlay.setAttribute('aria-labelledby', heading.id);
        }
    }

    let started = false;
    let returnFocusEl = null;

    const invokeStartOnce = () => {
        if (started) return;
        started = true;
        if (typeof onStartCallback === 'function') {
            onStartCallback();
        }
    };

    const getFocusableElements = () => {
        if (!card) return [];
        return Array.from(
            card.querySelectorAll(
                'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
            )
        );
    };

    const open = (triggerEl = null) => {
        if (!overlay) return;
        returnFocusEl =
            triggerEl ||
            (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null);
        overlay.classList.remove('hidden');
        overlay.setAttribute('aria-hidden', 'false');
        startBtn?.focus?.();
    };

    const dismiss = () => {
        if (!overlay || overlay.classList.contains('hidden')) return;
        overlay.classList.add('hidden');
        overlay.setAttribute('aria-hidden', 'true');
        writeOnboardingSeen();
        invokeStartOnce();

        const target = returnFocusEl;
        returnFocusEl = null;
        if (target && target.isConnected && typeof target.focus === 'function') {
            target.focus();
        }
    };

    // Load initial lesson immediately in the background so the studio is lit behind the overlay
    invokeStartOnce();

    const hasSeenOnboarding = readOnboardingSeen();
    if (skipAutoStart || hasSeenOnboarding) {
        overlay?.classList.add('hidden');
        overlay?.setAttribute('aria-hidden', 'true');
    } else {
        open(null);
    }

    startBtn?.addEventListener('click', dismiss, { signal });

    // Dismiss on backdrop click outside .onboarding-card
    overlay?.addEventListener(
        'click',
        (e) => {
            if (card && !card.contains(e.target)) {
                dismiss();
            }
        },
        { signal }
    );

    // Handle Escape and Tab focus trapping while onboarding is open
    document.addEventListener(
        'keydown',
        (e) => {
            if (!isOnboardingOpen()) return;
            if (e.key === 'Escape') {
                e.preventDefault();
                dismiss();
                return;
            }
            if (e.key === 'Tab') {
                const focusables = getFocusableElements();
                if (!focusables.length) return;
                const first = focusables[0];
                const last = focusables[focusables.length - 1];
                if (card && !card.contains(document.activeElement)) {
                    e.preventDefault();
                    (e.shiftKey ? last : first).focus();
                } else if (e.shiftKey && document.activeElement === first) {
                    e.preventDefault();
                    last.focus();
                } else if (!e.shiftKey && document.activeElement === last) {
                    e.preventDefault();
                    first.focus();
                }
            }
        },
        { signal }
    );

    tipClose?.addEventListener(
        'click',
        () => {
            const tip = document.getElementById('floating-tip');
            if (!tip) return;
            if (tip.contains(document.activeElement)) {
                const fallbackTarget =
                    document.getElementById('studio-main') || document.getElementById('btn-help');
                fallbackTarget?.focus?.();
            }
            tip.classList.add('hidden');
        },
        { signal }
    );

    const destroy = () => {
        controller.abort();
        if (activeAbortController === controller) {
            activeAbortController = null;
        }
        returnFocusEl = null;
    };

    return {
        open,
        close: dismiss,
        isOpen: isOnboardingOpen,
        destroy
    };
}
