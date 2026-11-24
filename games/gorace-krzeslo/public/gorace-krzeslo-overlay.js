const socket = io();

// DOM Elements
const gkOverlayRoot = document.getElementById('gkOverlayRoot');
const gkCategoryBadge = document.getElementById('gkCategoryBadge');

const obsCardA = document.getElementById('obsCardA');
const obsAvatarA = document.getElementById('obsAvatarA');
const obsNameA = document.getElementById('obsNameA');
const obsTimerA = document.getElementById('obsTimerA');

const obsCardB = document.getElementById('obsCardB');
const obsAvatarB = document.getElementById('obsAvatarB');
const obsNameB = document.getElementById('obsNameB');
const obsTimerB = document.getElementById('obsTimerB');

const obsTimerDisplay = document.getElementById('obsTimerDisplay');
const obsTimerFill = document.getElementById('obsTimerFill');
const obsPhraseText = document.getElementById('obsPhraseText');

const obsSkipBanner = document.getElementById('obsSkipBanner');
const obsSkipAnswer = document.getElementById('obsSkipAnswer');
const obsPhraseContainer = document.getElementById('obsPhraseContainer');
const obsPhraseImageBox = document.getElementById('obsPhraseImageBox');
const obsPhraseImage = document.getElementById('obsPhraseImage');
const obsPhraseLabel = document.getElementById('obsPhraseLabel');

const obsGameOverScreen = document.getElementById('obsGameOverScreen');
const obsLoserName = document.getElementById('obsLoserName');

function formatTime(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
}

socket.on('connect', () => {
    socket.emit('goraceKrzesloRequestState');
});

socket.on('goraceKrzesloStateUpdate', (data) => {
    const { state } = data;
    if (!state) return;

    // Overlay Visibility Toggle
    if (state.overlayVisible === false) {
        gkOverlayRoot.classList.add('hidden');
    } else {
        gkOverlayRoot.classList.remove('hidden');
    }

    // Players Info
    if (state.playerA) {
        obsNameA.textContent = state.playerA.name || 'GRACZ A';
        obsAvatarA.src = state.playerA.image || '/Images/logo.png';
    }
    if (state.playerB) {
        obsNameB.textContent = state.playerB.name || 'GRACZ B';
        obsAvatarB.src = state.playerB.image || '/Images/logo.png';
    }

    // Active Turn Highlight
    obsCardA.classList.remove('active-turn');
    obsCardB.classList.remove('active-turn');

    if (state.phase === 'active') {
        if (state.activeTurn === 'A') {
            obsCardA.classList.add('active-turn');
        } else if (state.activeTurn === 'B') {
            obsCardB.classList.add('active-turn');
        }
    }

    // Timers setup
    const tA = state.timerA !== undefined ? state.timerA : 30;
    const tB = state.timerB !== undefined ? state.timerB : 30;
    const maxTime = state.roundTimeLimit || 30;

    obsTimerA.textContent = formatTime(tA);
    obsTimerB.textContent = formatTime(tB);

    // Active Timer Danger Class & Fill percentage
    const curTime = state.activeTurn === 'A' ? tA : tB;
    const pct = Math.max(0, Math.min(100, (curTime / maxTime) * 100));
    obsTimerFill.style.width = `${pct}%`;

    // Reset Danger classes
    obsTimerA.classList.remove('danger');
    obsTimerB.classList.remove('danger');
    obsTimerFill.classList.remove('danger');

    if (curTime <= 5 && curTime > 0 && state.phase === 'active') {
        obsTimerFill.classList.add('danger');
        if (state.activeTurn === 'A') {
            obsTimerA.classList.add('danger');
        } else {
            obsTimerB.classList.add('danger');
        }
    }

    // Category & Phrase
    gkCategoryBadge.textContent = `KATEGORIA: ${state.selectedCategory || 'DOWOLNA'}`;

    // Obsługa zdjęcia w formacie "The Floor"
    // Serwer NIE wysyła tu tekstu hasła (widzi go tylko panel prowadzącego) — overlay pokazuje samo zdjęcie
    const active = state.phase === 'active';
    if (state.currentImage && active) {
        if (obsPhraseImage.getAttribute('src') !== state.currentImage) {
            obsPhraseImageBox.style.display = 'block';
            obsPhraseImage.src = state.currentImage;
        }
        obsPhraseLabel.textContent = 'CO JEST NA ZDJĘCIU?';
    } else {
        obsPhraseImage.removeAttribute('src');
        obsPhraseImageBox.style.display = 'none';
        obsPhraseLabel.textContent = active ? 'ODGADNIJ HASŁO' : 'GORĄCE KRZESŁA';
    }

    // Odpowiedź na OBS tylko na chwilę: PAS (2 s, czerwony pasek) albo poprawne zgadnięcie (1,5 s, zielony)
    const revealed = (state.isSkipping && state.skippedPhrase) || (state.isGuessed && state.guessedPhrase);
    if (revealed) {
        const guessed = !!(state.isGuessed && state.guessedPhrase);
        obsSkipBanner.classList.remove('hidden');
        obsSkipBanner.classList.toggle('guessed', guessed);
        obsSkipBanner.querySelector('.gk-skip-kicker').textContent = guessed ? '✅ ZGADŁ! TO BYŁO:' : '⚠️ PAS! ODPOWIEDŹ TO:';
        obsSkipAnswer.textContent = revealed;
        obsPhraseContainer.classList.toggle('skipping-active', !guessed);
        obsPhraseContainer.classList.toggle('guessed-active', guessed);
        obsPhraseText.textContent = revealed;
    } else {
        obsSkipBanner.classList.add('hidden');
        obsPhraseContainer.classList.remove('skipping-active', 'guessed-active');
        obsPhraseText.textContent = active ? '? ? ?' : (state.phase === 'ended' ? 'KONIEC RUNDY' : 'OCZEKIWANIE NA START...');
    }

    // Game Over / End Phase (Faza 3)
    if (state.phase === 'ended') {
        obsGameOverScreen.classList.remove('hidden');
        if (state.loser === 'A') {
            obsLoserName.textContent = state.playerA ? state.playerA.name : 'GRACZ A';
        } else if (state.loser === 'B') {
            obsLoserName.textContent = state.playerB ? state.playerB.name : 'GRACZ B';
        } else {
            obsLoserName.textContent = 'NIEZNANY';
        }
    } else {
        obsGameOverScreen.classList.add('hidden');
    }
});
