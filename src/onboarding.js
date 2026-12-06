const STORAGE_KEY = 'chromalabOnboarding';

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

export function setupOnboarding(onStartCallback, { skipAutoStart = false } = {}) {
    const overlay = document.getElementById('onboarding');
    const card = overlay?.querySelector('.onboarding-card');
    const startBtn = document.getElementById('btn-start');
    const tipClose = document.getElementById('tip-close');

    let started = false;
    const invokeStartOnce = () => {
        if (started) return;
        started = true;
        if (typeof onStartCallback === 'function') {
            onStartCallback();
        }
    };

    // Load initial lesson immediately in the background so the studio is lit behind the overlay
    invokeStartOnce();

    const hasSeenOnboarding = readOnboardingSeen();
    if (skipAutoStart || hasSeenOnboarding) {
        overlay?.classList.add('hidden');
    } else {
        overlay?.classList.remove('hidden');
    }

    const dismiss = () => {
        if (!overlay || overlay.classList.contains('hidden')) return;
        overlay.classList.add('hidden');
        writeOnboardingSeen();
        invokeStartOnce();
    };

    startBtn?.addEventListener('click', dismiss);

    // Dismiss on backdrop click outside .onboarding-card
    overlay?.addEventListener('click', (e) => {
        if (card && !card.contains(e.target)) {
            dismiss();
        }
    });

    // Dismiss on Escape while onboarding is open
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && overlay && !overlay.classList.contains('hidden')) {
            e.preventDefault();
            dismiss();
        }
    });

    tipClose?.addEventListener('click', () => {
        document.getElementById('floating-tip')?.classList.add('hidden');
    });
}
