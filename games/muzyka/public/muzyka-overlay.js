// Overlay OBS — Zgadnij Melodię. Odtwarza fragmenty (OBS przechwytuje dźwięk źródła przeglądarki).
const socket = io();
const $ = (id) => document.getElementById(id);
const root = $('root');
const player = $('player');
const progressFill = $('progressFill');

let stopTimer = null;
let lastScores = {};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

socket.on('connect', () => socket.emit('muzykaRequestState'));

socket.on('muzykaStateUpdate', ({ state, players }) => {
    root.classList.toggle('off', !state.overlayVisible);
    root.classList.toggle('revealed', state.phase === 'revealed');
    $('roundBadge').textContent = `RUNDA ${state.round} / ${state.totalRounds}`;

    const c = state.current;
    const revealed = state.phase === 'revealed' && c && c.title;
    const cover = $('cover');
    if (revealed && c.cover && cover.src !== c.cover) cover.src = c.cover;
    // Okładka, która się nie wczytała, zostaje ukryta (widać samą płytę)
    cover.classList.toggle('hidden', !revealed || !c.cover || cover.dataset.failed === c.cover);

    if (revealed) {
        $('kicker').textContent = 'TO BYŁ UTWÓR';
        $('headline').textContent = c.title;
        $('subline').textContent = c.artist;
    } else if (c) {
        $('kicker').textContent = 'POLSKIE HITY';
        $('headline').textContent = 'CO TO ZA UTWÓR?';
        $('subline').textContent = state.phase === 'loading' ? 'LOSOWANIE…' : '';
    } else {
        $('kicker').textContent = 'POLSKIE HITY';
        $('headline').textContent = 'ZGADNIJ MELODIĘ';
        $('subline').textContent = state.phase === 'loading' ? 'LOSOWANIE…' : 'ZARAZ ZACZYNAMY';
    }

    // Odpowiedzi ABCD (poprawna podświetla się dopiero po odkryciu)
    $('options').innerHTML = c && state.showOptions ? Object.entries(c.options).map(([l, txt]) =>
        `<div class="mz-opt${revealed && l === c.correct ? ' correct' : ''}"><b>${l}</b><span>${esc(txt)}</span></div>`).join('') : '';

    // Tablica wyników
    const contestants = state.contestants.map(id => players.find(p => p.id === id)).filter(Boolean)
        .sort((a, b) => (state.scores[b.id] || 0) - (state.scores[a.id] || 0));
    const top = contestants.length ? (state.scores[contestants[0].id] || 0) : 0;
    $('scoreboard').innerHTML = contestants.map(p => {
        const pts = state.scores[p.id] || 0;
        const bump = lastScores[p.id] !== undefined && lastScores[p.id] !== pts ? ' bump' : '';
        return `<div class="mz-score${pts > 0 && pts === top ? ' leader' : ''}${bump}">
            <img src="${esc(p.image || '/Images/logo.png')}" onerror="this.src='/Images/logo.png'">
            <span class="nm">${esc(p.name)}</span><span class="pt">${pts}</span></div>`;
    }).join('');
    lastScores = { ...state.scores };
});

function stopPlayback() {
    clearTimeout(stopTimer);
    player.pause();
    root.classList.remove('playing');
    progressFill.style.transition = 'none';
    progressFill.style.width = '0';
}

socket.on('muzykaPlayback', ({ action, src, seconds }) => {
    stopPlayback();
    if (action !== 'play' || !src) return;

    player.src = src;
    player.currentTime = 0;
    player.play().then(() => {
        root.classList.add('playing');
        // Pasek czasu fragmentu
        void progressFill.offsetWidth;
        progressFill.style.transition = `width ${seconds}s linear`;
        progressFill.style.width = '100%';
        stopTimer = setTimeout(() => {
            stopPlayback();
            socket.emit('muzykaPlaybackEnded');
        }, seconds * 1000);
    }).catch(err => {
        console.warn('Nie można odtworzyć fragmentu:', err.message);
        socket.emit('muzykaPlaybackEnded');
    });
});

player.addEventListener('ended', () => {
    stopPlayback();
    socket.emit('muzykaPlaybackEnded');
});
