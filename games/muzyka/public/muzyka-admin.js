// Panel admina — Zgadnij Melodię (Polskie Hity)
const socket = io();

const $ = (id) => document.getElementById(id);
const categoryChips = $('categoryChips');
const playerChips = $('playerChips');
const monitorAudio = $('monitorAudio');

let adminState = null;    // pełny stan (z poprawną odpowiedzią)
let allPlayers = [];
let allCategories = [];
let selectedCategories = new Set();
let selectedPlayers = new Set();
let setupDirty = false;   // nie nadpisuj niezapisanych zmian w formularzu przy każdej aktualizacji
let monitorTimer = null;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

socket.on('connect', () => socket.emit('muzykaRequestState', { admin: true }));

socket.on('muzykaStateUpdate', ({ players, categories }) => {
    allPlayers = players || [];
    allCategories = categories || [];
    if (adminState) render();
});

socket.on('muzykaAdminState', (state) => {
    const first = !adminState;
    adminState = state;
    if (first || !setupDirty) {
        selectedCategories = new Set(state.categories);
        selectedPlayers = new Set(state.contestants);
        $('inputClip').value = state.clipSeconds;
        $('inputRounds').value = state.totalRounds;
        $('checkShowOptions').checked = state.showOptions;
    }
    render();
});

// Odsłuch w panelu (opcjonalny) — ten sam fragment co na overlayu
socket.on('muzykaPlayback', ({ action, src, seconds }) => {
    clearTimeout(monitorTimer);
    monitorAudio.pause();
    if (action !== 'play' || !$('checkMonitor').checked) return;
    monitorAudio.src = src;
    monitorAudio.currentTime = 0;
    monitorAudio.play().catch(() => {});
    monitorTimer = setTimeout(() => monitorAudio.pause(), seconds * 1000);
});

function renderChips(container, items, selected, labelFn) {
    container.innerHTML = '';
    items.forEach(item => {
        const key = item.key;
        const chip = document.createElement('div');
        chip.className = 'chip' + (selected.has(key) ? ' on' : '');
        chip.innerHTML = labelFn(item);
        chip.addEventListener('click', () => {
            selected.has(key) ? selected.delete(key) : selected.add(key);
            setupDirty = true;
            chip.classList.toggle('on');
        });
        container.appendChild(chip);
    });
}

function render() {
    const s = adminState;

    renderChips(categoryChips, allCategories.map(c => ({ ...c, key: c.name })), selectedCategories,
        c => `${esc(c.name)}<small>${c.artists}</small>`);
    renderChips(playerChips, allPlayers.map(p => ({ ...p, key: p.id })), selectedPlayers,
        p => esc(p.name));
    if (!allPlayers.length) playerChips.innerHTML = '<span class="status">Brak graczy — dodaj zdjęcia graczy (Z palca → Gracze - zdjęcia) i kliknij „Skanuj folder” w Admin Graczy.</span>';

    $('roundInfo').textContent = `${s.round} / ${s.totalRounds}`;

    // Status
    const status = $('statusText');
    status.classList.toggle('err', !!s.error);
    status.textContent = s.error ? `Błąd: ${s.error}` : ({
        idle: 'Wciśnij "Losuj utwór"',
        loading: 'Losowanie utworu…',
        ready: 'Gotowe — odtwórz fragment',
        playing: '▶ Fragment gra na OBS',
        revealed: 'Odpowiedź odkryta'
    }[s.phase] || s.phase);
    if (s.round >= s.totalRounds && s.phase === 'revealed') status.textContent = 'Koniec gry — ostatnia runda odkryta';

    // Utwór (admin widzi odpowiedź od razu)
    const c = s.current;
    $('trackCover').src = (c && c.cover) || '/Images/logo.png';
    $('trackArtist').textContent = c ? c.artist : '—';
    $('trackTitle').textContent = c ? c.title : 'Brak utworu';
    $('optionsBox').innerHTML = c ? Object.entries(c.options).map(([l, txt]) =>
        `<div class="opt${l === c.correct ? ' correct' : ''}"><b>${l}</b>${esc(txt)}</div>`).join('') : '';

    // Przyciski
    const busy = s.phase === 'loading';
    $('btnNext').disabled = busy;
    ['btnPlay', 'btnPlayLong', 'btnStop', 'btnReveal'].forEach(id => { $(id).disabled = !c || busy; });
    $('btnReveal').disabled = !c || busy || s.phase === 'revealed';

    // Punkty
    const box = $('contestantsBox');
    const contestants = s.contestants.map(id => allPlayers.find(p => p.id === id)).filter(Boolean);
    box.innerHTML = contestants.length ? '' : '<span class="status">Wybierz graczy w ustawieniach i zapisz.</span>';
    contestants
        .sort((a, b) => (s.scores[b.id] || 0) - (s.scores[a.id] || 0))
        .forEach(p => {
            const row = document.createElement('div');
            row.className = 'contestant';
            row.innerHTML = `
                <img src="${esc(p.image || '/Images/logo.png')}" onerror="this.src='/Images/logo.png'">
                <span class="nm">${esc(p.name)}</span>
                <button class="btn ghost" data-d="-1">−1</button>
                <button class="btn mint" data-d="1">+1</button>
                <button class="btn amber" data-d="2" title="Bonus za szybką odpowiedź">+2</button>
                <span class="sc">${s.scores[p.id] || 0}</span>`;
            row.querySelectorAll('button').forEach(b => b.addEventListener('click', () =>
                socket.emit('muzykaAward', { playerId: p.id, delta: +b.dataset.d })));
            box.appendChild(row);
        });

    // Historia
    const name = id => (allPlayers.find(p => p.id === id) || {}).name || id;
    $('historyBox').innerHTML = s.history.slice().reverse().map(h =>
        `<div class="history-row">#${h.round} ${esc(h.artist)} – ${esc(h.title)} ${h.winners.length ? '→ ' + esc(h.winners.map(name).join(', ')) : ''}</div>`
    ).join('') || '<span class="status">Brak zagranych utworów.</span>';

    if (typeof lucide !== 'undefined') lucide.createIcons();
}

// Akcje
$('btnSaveSetup').addEventListener('click', () => {
    socket.emit('muzykaSetup', {
        categories: [...selectedCategories],
        contestants: [...selectedPlayers],
        clipSeconds: +$('inputClip').value,
        totalRounds: +$('inputRounds').value,
        showOptions: $('checkShowOptions').checked
    });
    setupDirty = false;
});
['inputClip', 'inputRounds', 'checkShowOptions'].forEach(id => $(id).addEventListener('change', () => { setupDirty = true; }));

$('btnNext').addEventListener('click', () => socket.emit('muzykaNextRound'));
$('btnPlay').addEventListener('click', () => socket.emit('muzykaPlay', {}));
$('btnPlayLong').addEventListener('click', () => socket.emit('muzykaPlay', { seconds: (adminState ? adminState.clipSeconds : 10) + 5 }));
$('btnStop').addEventListener('click', () => socket.emit('muzykaStop'));
$('btnReveal').addEventListener('click', () => socket.emit('muzykaReveal'));
$('btnToggleOverlay').addEventListener('click', () => socket.emit('muzykaToggleOverlay'));
$('btnReset').addEventListener('click', () => {
    if (confirm('Zresetować grę? Punkty w tej grze i historia zostaną wyczyszczone (punkty w globalnej puli zostają).')) socket.emit('muzykaReset');
});

// Skróty klawiszowe (poza polami tekstowymi)
document.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) || !adminState) return;
    if (e.code === 'KeyN') { e.preventDefault(); socket.emit('muzykaNextRound'); }
    else if (e.code === 'Space') { e.preventDefault(); socket.emit(adminState.phase === 'playing' ? 'muzykaStop' : 'muzykaPlay', {}); }
    else if (e.code === 'KeyR') { e.preventDefault(); socket.emit('muzykaReveal'); }
});
