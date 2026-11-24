const socket = io();

// DOM Elements
const selectPlayerA = document.getElementById('selectPlayerA');
const selectPlayerB = document.getElementById('selectPlayerB');
const selectCategory = document.getElementById('selectCategory');
const inputRoundTime = document.getElementById('inputRoundTime');
const checkResetOnSkip = document.getElementById('checkResetOnSkip');
const btnSetupDuel = document.getElementById('btnSetupDuel');
const btnToggleOverlay = document.getElementById('btnToggleOverlay');

const cardPlayerA = document.getElementById('cardPlayerA');
const avatarPlayerA = document.getElementById('avatarPlayerA');
const namePlayerA = document.getElementById('namePlayerA');
const statusPlayerA = document.getElementById('statusPlayerA');

const cardPlayerB = document.getElementById('cardPlayerB');
const avatarPlayerB = document.getElementById('avatarPlayerB');
const namePlayerB = document.getElementById('namePlayerB');
const statusPlayerB = document.getElementById('statusPlayerB');
const timerPlayerA = document.getElementById('timerPlayerA');
const timerPlayerB = document.getElementById('timerPlayerB');

const gkTimerDisplay = document.getElementById('gkTimerDisplay');
const gkStatusBanner = document.getElementById('gkStatusBanner');
const gkCurrentPhrase = document.getElementById('gkCurrentPhrase');
const gkCategoryInfo = document.getElementById('gkCategoryInfo');
const gkAdminImageBox = document.getElementById('gkAdminImageBox');
const gkAdminPhraseImage = document.getElementById('gkAdminPhraseImage');

const btnStartRound = document.getElementById('btnStartRound');
const btnPassTurn = document.getElementById('btnPassTurn');
const btnSkipPhrase = document.getElementById('btnSkipPhrase');
const btnPauseRound = document.getElementById('btnPauseRound');
const btnResetRound = document.getElementById('btnResetRound');

let globalPlayersCache = {};
let availableCategories = {};
let currentState = null;

// Format seconds to mm:ss
function formatTime(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, '0');
    const s = (sec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
}

// Receive State Updates
socket.on('goraceKrzesloStateUpdate', (data) => {
    const { state, categories, globalPlayers } = data;
    currentState = state;

    if (globalPlayers) {
        globalPlayersCache = globalPlayers;
        populatePlayerDropdowns(globalPlayers);
    }
    if (categories) {
        availableCategories = categories;
        populateCategoryDropdown(categories);
    }

    if (state) {
        renderState(state);
    }
});

function populatePlayerDropdowns(playersObj) {
    const playersArr = Array.isArray(playersObj) ? playersObj : Object.values(playersObj || {});
    // Filtruj tylko widocznych graczy
    const visiblePlayers = playersArr.filter(p => p.visible !== false);
    
    // Save selected values if any
    const valA = selectPlayerA.value;
    const valB = selectPlayerB.value;

    selectPlayerA.innerHTML = '<option value="">-- Wybierz Gracza A --</option>';
    selectPlayerB.innerHTML = '<option value="">-- Wybierz Gracza B --</option>';

    visiblePlayers.forEach(p => {
        const name = p.name;
        const img = p.image || '/players/' + name + '.png';
        const id = p.id || name;

        const optA = document.createElement('option');
        optA.value = id;
        optA.textContent = name;
        optA.dataset.name = name;
        optA.dataset.image = img;
        if (id === valA) optA.selected = true;
        selectPlayerA.appendChild(optA);

        const optB = document.createElement('option');
        optB.value = id;
        optB.textContent = name;
        optB.dataset.name = name;
        optB.dataset.image = img;
        if (id === valB) optB.selected = true;
        selectPlayerB.appendChild(optB);
    });
}

function populateCategoryDropdown(categoriesObj) {
    const catKeys = Object.keys(categoriesObj || {});
    const valCat = selectCategory.value;
    selectCategory.innerHTML = '';

    catKeys.forEach(cat => {
        const opt = document.createElement('option');
        opt.value = cat;
        opt.textContent = `${cat} (${categoriesObj[cat].length} haseł)`;
        if (cat === valCat) opt.selected = true;
        selectCategory.appendChild(opt);
    });
}

function renderState(state) {
    // Players info
    if (state.playerA) {
        namePlayerA.textContent = state.playerA.name || 'GRACZ A';
        avatarPlayerA.src = state.playerA.image || '/Images/logo.png';
    }
    if (state.playerB) {
        namePlayerB.textContent = state.playerB.name || 'GRACZ B';
        avatarPlayerB.src = state.playerB.image || '/Images/logo.png';
    }

    // Timers setup
    const tA = state.timerA !== undefined ? state.timerA : 30;
    const tB = state.timerB !== undefined ? state.timerB : 30;

    timerPlayerA.textContent = formatTime(tA);
    timerPlayerB.textContent = formatTime(tB);

    // Active central timer display
    const curTime = state.activeTurn === 'A' ? tA : tB;
    gkTimerDisplay.textContent = formatTime(curTime);

    if (curTime <= 5 && curTime > 0 && state.phase === 'active') {
        gkTimerDisplay.classList.add('danger');
    } else {
        gkTimerDisplay.classList.remove('danger');
    }

    // Reset Danger classes on individual timers
    timerPlayerA.classList.remove('danger');
    timerPlayerB.classList.remove('danger');
    if (state.phase === 'active' && curTime <= 5 && curTime > 0) {
        if (state.activeTurn === 'A') {
            timerPlayerA.classList.add('danger');
        } else {
            timerPlayerB.classList.add('danger');
        }
    }

    // Phrase, Image & Category
    const revealing = state.isSkipping || state.isGuessed;
    gkCurrentPhrase.textContent = state.isSkipping ? `⚠️ [PAS] ${state.skippedPhrase || state.currentPhrase}`
        : state.isGuessed ? `✅ [ZGADŁ] ${state.guessedPhrase || state.currentPhrase}`
        : (state.currentPhrase || 'Wciśnij "START RUNDY"');
    gkCategoryInfo.textContent = `Kategoria: ${state.selectedCategory || '-'}`;

    if (gkAdminPhraseImage && gkAdminImageBox) {
        if (state.currentImage) {
            gkAdminPhraseImage.src = state.currentImage;
            gkAdminImageBox.style.display = 'block';
        } else {
            gkAdminPhraseImage.removeAttribute('src');
            gkAdminImageBox.style.display = 'none';
        }
    }

    // Blokada przycisków, gdy na OBS jest pokazywana odpowiedź (PAS 2 s / zgadnięte 1,5 s)
    if (revealing) {
        btnPassTurn.disabled = true;
        btnSkipPhrase.disabled = true;
        btnPassTurn.style.opacity = '0.4';
        btnSkipPhrase.style.opacity = '0.4';
    } else {
        btnPassTurn.disabled = false;
        btnSkipPhrase.disabled = false;
        btnPassTurn.style.opacity = '1';
        btnSkipPhrase.style.opacity = '1';
    }

    // Phase & Turns styling
    cardPlayerA.classList.remove('active-turn', 'loser');
    cardPlayerB.classList.remove('active-turn', 'loser');
    statusPlayerA.textContent = 'OCZEKIWANIE';
    statusPlayerA.style.color = '#aaa';
    statusPlayerB.textContent = 'OCZEKIWANIE';
    statusPlayerB.style.color = '#aaa';

    if (state.phase === 'setup') {
        gkStatusBanner.textContent = '⚙️ FAZA 1: PRZYGOTOWANIE (USTAW GRACZY I CZAS)';
        gkStatusBanner.style.color = '#ffcc00';
    } else if (state.phase === 'active') {
        if (state.isSkipping) {
            gkStatusBanner.textContent = '🚨 KARA ZA PAS: 2 SEKUNDY! (ODPOWIEDŹ NA EKRANIE, CZAS UCIEKA)';
            gkStatusBanner.style.color = '#ef4444';
        } else if (state.isGuessed) {
            gkStatusBanner.textContent = '✅ ZGADŁ! HASŁO NA EKRANIE (ZEGARY STOJĄ), ZARAZ TURA PRZECIWNIKA';
            gkStatusBanner.style.color = '#17D9A0';
        } else {
            gkStatusBanner.textContent = state.timerRunning ? '🔥 RUNDA W TOKU!' : '⏸️ RUNDA WSTRZYMANA (PAUZA)';
            gkStatusBanner.style.color = state.timerRunning ? '#00ffcc' : '#ff9900';
        }

        if (state.activeTurn === 'A') {
            cardPlayerA.classList.add('active-turn');
            statusPlayerA.textContent = '🔥 JEGO TURA! HASŁO NA EKRANIE';
            statusPlayerA.style.color = '#00ffcc';
        } else {
            cardPlayerB.classList.add('active-turn');
            statusPlayerB.textContent = '🔥 JEGO TURA! HASŁO NA EKRANIE';
            statusPlayerB.style.color = '#00ffcc';
        }
    } else if (state.phase === 'ended') {
        gkStatusBanner.textContent = '💥 KONIEC CZASU! RUNDA ZAKOŃCZONA!';
        gkStatusBanner.style.color = '#ff3366';

        if (state.loser === 'A') {
            cardPlayerA.classList.add('loser');
            statusPlayerA.textContent = '💀 PRZEGRAŁ RUNDĘ! (BOMBA WYBUCHŁA)';
            statusPlayerA.style.color = '#ff3366';
            statusPlayerB.textContent = '🏆 PRZETRWAŁ RUNDĘ!';
            statusPlayerB.style.color = '#00ffcc';
        } else if (state.loser === 'B') {
            cardPlayerB.classList.add('loser');
            statusPlayerB.textContent = '💀 PRZEGRAŁ RUNDĘ! (BOMBA WYBUCHŁA)';
            statusPlayerB.style.color = '#ff3366';
            statusPlayerA.textContent = '🏆 PRZETRWAŁ RUNDĘ!';
            statusPlayerA.style.color = '#00ffcc';
        }
    }

    // Overlay button state
    if (state.overlayVisible) {
        btnToggleOverlay.style.background = '#00ffcc';
        btnToggleOverlay.style.color = '#000';
        btnToggleOverlay.textContent = '🟢 OBS: WIDOCZNY';
    } else {
        btnToggleOverlay.style.background = '#ff3366';
        btnToggleOverlay.style.color = '#fff';
        btnToggleOverlay.textContent = '🔴 OBS: SCHOWANY';
    }
}

// Action Handlers
btnSetupDuel.addEventListener('click', () => {
    const selA = selectPlayerA.options[selectPlayerA.selectedIndex];
    const selB = selectPlayerB.options[selectPlayerB.selectedIndex];
    if (!selA || !selA.value) return alert('Wybierz Gracza A!');
    if (!selB || !selB.value) return alert('Wybierz Gracza B!');
    if (selA.value === selB.value) return alert('Wybierz DWÓCH RÓŻNYCH graczy do pojedynku!');

    const playerA = { id: selA.value, name: selA.dataset.name, image: selA.dataset.image };
    const playerB = { id: selB.value, name: selB.dataset.name, image: selB.dataset.image };
    const roundTimeLimit = parseInt(inputRoundTime.value) || 30;
    const resetTimerOnSkip = checkResetOnSkip.checked;
    const category = selectCategory.value || 'Popkultura i Film';

    socket.emit('goraceKrzesloSetupDuel', { playerA, playerB, roundTimeLimit, resetTimerOnSkip, category });
});

btnStartRound.addEventListener('click', () => {
    socket.emit('goraceKrzesloStartRound');
});

btnPassTurn.addEventListener('click', () => {
    socket.emit('goraceKrzesloPassTurn');
});

btnSkipPhrase.addEventListener('click', () => {
    socket.emit('goraceKrzesloSkipPhrase');
});

btnPauseRound.addEventListener('click', () => {
    socket.emit('goraceKrzesloPauseTimer');
});

btnResetRound.addEventListener('click', () => {
    socket.emit('goraceKrzesloResetGame');
});

btnToggleOverlay.addEventListener('click', () => {
    socket.emit('goraceKrzesloToggleOverlay');
});

// Keyboard Hotkeys listener for host
document.addEventListener('keydown', (e) => {
    // Avoid triggering when host is typing in input fields
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') return;

    if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyZ') {
        e.preventDefault();
        if (currentState && (currentState.isSkipping || currentState.isGuessed)) return;
        socket.emit('goraceKrzesloPassTurn');
    } else if (e.code === 'KeyS' || e.code === 'Backspace') {
        e.preventDefault();
        if (currentState && (currentState.isSkipping || currentState.isGuessed)) return;
        socket.emit('goraceKrzesloSkipPhrase');
    } else if (e.code === 'KeyP') {
        e.preventDefault();
        socket.emit('goraceKrzesloPauseTimer');
    }
});

// Standard Footer OBS Overlay Links generator
const overlayLinks = [
    { label: 'Gorące Krzesła', url: '/gorace-krzeslo-overlay.html' },
    { label: 'Odtwarzacz Audio', url: '/audio.html' }
];

function initFooterOverlayLinks() {
    const footerContainer = document.getElementById('obsFooterLinks');
    if (!footerContainer) return;
    footerContainer.innerHTML = '';
    
    overlayLinks.forEach(link => {
        const linkItem = document.createElement('div');
        linkItem.className = 'obs-card';
        // Style to look like grid elements in the design system
        linkItem.style.border = 'none';
        linkItem.style.borderRight = '2px solid var(--onyx-line)';
        linkItem.style.borderBottom = '2px solid var(--onyx-line)';
        
        linkItem.innerHTML = `
            <div class="l">${link.label}<small>${link.url}</small></div>
            <button class="btn ghost btn-copy" data-url="${link.url}" style="padding:8px 14px; font-size:11px;"><i data-lucide="copy"></i>Kopiuj</button>
        `;
        footerContainer.appendChild(linkItem);
    });

    // Re-initialize Lucide icons for dynamically added elements
    if(typeof lucide !== 'undefined') {
        lucide.createIcons();
    }

    const copyButtons = footerContainer.querySelectorAll('.btn-copy');
    copyButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const urlToCopy = e.target.closest('.btn-copy').getAttribute('data-url');
            const fullUrl = window.location.origin + urlToCopy;
            navigator.clipboard.writeText(fullUrl).then(() => {
                const originalHtml = e.target.closest('.btn-copy').innerHTML;
                e.target.closest('.btn-copy').innerHTML = '<i data-lucide="check"></i>Skopiowano';
                if(typeof lucide !== 'undefined') lucide.createIcons();
                setTimeout(() => {
                    e.target.closest('.btn-copy').innerHTML = originalHtml;
                    if(typeof lucide !== 'undefined') lucide.createIcons();
                }, 2000);
            });
        });
    });
}

function copyToClipboard(text, btn) {
    navigator.clipboard.writeText(text).then(() => {
        const orig = btn.textContent;
        btn.textContent = 'SKOPIOWANO!';
        btn.style.background = '#00ffcc';
        btn.style.color = '#000';
        setTimeout(() => {
            btn.textContent = orig;
            btn.style.background = '#1a1a1a';
            btn.style.color = 'var(--yellow)';
        }, 1500);
    });
}

// Odświeżaj graczy przy każdej zmianie w głównym panelu (zmiana widoczności, punktów itp.)
socket.on('stateUpdate', (playersObj) => {
    if (playersObj && typeof playersObj === 'object') {
        globalPlayersCache = playersObj;
        populatePlayerDropdowns(playersObj);
    }
});

// Poproś o stan po nawiązaniu połączenia (nie DOMContentLoaded, bo socket może nie być gotowy)
socket.on('connect', () => {
    socket.emit('goraceKrzesloRequestState', { admin: true });
});

document.addEventListener('DOMContentLoaded', () => {
    initFooterOverlayLinks();
    // Jeśli socket już połączony (np. szybki load), też poproś od razu
    if (socket.connected) {
        socket.emit('goraceKrzesloRequestState', { admin: true });
    }
});
