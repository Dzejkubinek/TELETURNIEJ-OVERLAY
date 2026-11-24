/**
 * Moduł gry "Zgadnij Melodię — Polskie Hity".
 *
 * Samodzielny moduł: własny stan (data/data_muzyka.json), własne zdarzenia socket.io (prefiks "muzyka"),
 * własne endpointy. Z rdzeniem łączy go tylko wspólna pula graczy (ctx.getPlayers / ctx.savePlayers).
 * Ładowany automatycznie przez rdzeń (server.js wczytuje każdy folder games/<id>/ z index.js i manifest.json).
 *
 * Przebieg rundy: admin losuje utwór -> "Odtwórz" puszcza fragment na overlayu (OBS przechwytuje dźwięk)
 * -> gracze zgadują (ABCD) -> admin przyznaje punkty -> "Odkryj" pokazuje okładkę, wykonawcę i tytuł.
 */
const fs = require('fs');
const path = require('path');
const musicApi = require('../../lib/musicApi');

const DEFAULT_STATE = {
    phase: 'idle',          // idle | loading | ready | playing | revealed
    categories: [],         // wybrane kategorie (puste = wszystkie)
    clipSeconds: 10,        // długość fragmentu w rundzie
    totalRounds: 10,
    round: 0,
    current: null,          // { trackId, title, artist, preview, cover, options, correct }
    showOptions: true,      // pokazuj odpowiedzi ABCD na overlayu
    contestants: [],        // id graczy z globalnej puli
    scores: {},             // id -> punkty w tej grze
    usedTrackIds: [],
    history: [],            // [{ round, artist, title, winners: [id] }]
    overlayVisible: true,
    error: null
};

module.exports = function registerMuzyka(ctx) {
    const { app, io, dataDir, players: corePlayers, bus } = ctx;
    const getPlayers = corePlayers.all;
    const STATE_FILE = path.join(dataDir, 'data_muzyka.json');
    let state = { ...DEFAULT_STATE };
    try {
        if (fs.existsSync(STATE_FILE)) state = { ...DEFAULT_STATE, ...JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')) };
    } catch (e) {
        console.error('[MUZYKA] Błąd wczytywania stanu:', e.message);
    }
    // Po restarcie nie wznawiamy odtwarzania ani ładowania
    if (state.phase === 'playing' || state.phase === 'loading') state.phase = state.current ? 'ready' : 'idle';

    const save = () => fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2), 'utf8');

    // Overlay nie dostaje poprawnej odpowiedzi przed odkryciem (podgląd źródła w OBS nic nie zdradzi)
    function publicState() {
        const s = { ...state };
        if (s.current && s.phase !== 'revealed') {
            const { title, artist, cover, correct, ...hidden } = s.current;
            s.current = hidden;
        }
        return s;
    }
    function broadcast() {
        const players = Object.values(getPlayers()).filter(p => p.visible !== false);
        io.emit('muzykaStateUpdate', { state: publicState(), players, categories: musicApi.getCategories() });
        io.to('muzyka-admin').emit('muzykaAdminState', state); // pełny stan (z odpowiedzią) tylko dla paneli admina
    }

    bus.on('players:changed', broadcast);
    ctx.onRequestState(() => broadcast());

    app.get('/api/muzyka/categories', (req, res) => {
        try { res.json({ categories: musicApi.getCategories() }); }
        catch (e) { res.status(500).json({ error: e.message }); }
    });

    io.on('connection', (socket) => {
        socket.on('muzykaRequestState', ({ admin } = {}) => {
            if (admin) socket.join('muzyka-admin');
            broadcast();
        });

        socket.on('muzykaSetup', ({ categories, clipSeconds, totalRounds, contestants, showOptions } = {}) => {
            if (Array.isArray(categories)) state.categories = categories.filter(c => typeof c === 'string');
            if (Number.isFinite(+clipSeconds)) state.clipSeconds = Math.min(30, Math.max(1, Math.round(+clipSeconds)));
            if (Number.isFinite(+totalRounds)) state.totalRounds = Math.min(100, Math.max(1, Math.round(+totalRounds)));
            if (Array.isArray(contestants)) {
                state.contestants = contestants.filter(id => getPlayers()[id]);
                state.contestants.forEach(id => { if (state.scores[id] === undefined) state.scores[id] = 0; });
            }
            if (typeof showOptions === 'boolean') state.showOptions = showOptions;
            save();
            broadcast();
        });

        socket.on('muzykaNextRound', async () => {
            if (state.phase === 'loading') return;
            state.phase = 'loading';
            state.error = null;
            broadcast();
            try {
                state.current = await musicApi.drawRound(state.categories, state.usedTrackIds);
                state.usedTrackIds.push(state.current.trackId);
                state.round += 1;
                state.phase = 'ready';
                const { trackId, artist, title } = state.current;
                state.history.push({ round: state.round, trackId, artist, title, winners: [] });
            } catch (e) {
                console.warn('[MUZYKA]', e.message);
                state.error = e.message;
                state.phase = state.current ? 'ready' : 'idle';
            }
            save();
            broadcast();
        });

        // Odtworzenie fragmentu: overlay gra od początku przez `seconds` (domyślnie długość rundy)
        socket.on('muzykaPlay', ({ seconds } = {}) => {
            if (!state.current) return;
            const dur = Number.isFinite(+seconds) ? Math.min(30, Math.max(1, +seconds)) : state.clipSeconds;
            state.phase = state.phase === 'revealed' ? 'revealed' : 'playing';
            io.emit('muzykaPlayback', { action: 'play', src: state.current.preview, seconds: dur, nonce: Date.now() });
            save();
            broadcast();
        });

        socket.on('muzykaStop', () => {
            io.emit('muzykaPlayback', { action: 'stop' });
            if (state.phase === 'playing') state.phase = 'ready';
            save();
            broadcast();
        });

        // Overlay zgłasza koniec fragmentu
        socket.on('muzykaPlaybackEnded', () => {
            if (state.phase === 'playing') { state.phase = 'ready'; save(); broadcast(); }
        });

        socket.on('muzykaReveal', () => {
            if (!state.current) return;
            state.phase = 'revealed';
            io.emit('playSound', 'good');
            // Po odkryciu puszczamy cały 30-sekundowy fragment
            io.emit('muzykaPlayback', { action: 'play', src: state.current.preview, seconds: 30, nonce: Date.now() });
            save();
            broadcast();
        });

        // Punkty: liczone w grze i dopisywane do globalnej puli graczy (jak w innych trybach)
        socket.on('muzykaAward', ({ playerId, delta } = {}) => {
            const players = getPlayers();
            const d = Math.round(+delta) || 0;
            if (!players[playerId] || !d) return;
            state.scores[playerId] = (state.scores[playerId] || 0) + d;
            corePlayers.addPoints(playerId, d);
            if (d > 0) {
                const entry = state.history.find(h => state.current && h.trackId === state.current.trackId);
                if (entry && !entry.winners.includes(playerId)) entry.winners.push(playerId);
                io.emit('playSound', 'good');
            } else {
                io.emit('playSound', 'wrong');
            }
            save();
            broadcast();
        });

        socket.on('muzykaToggleOverlay', () => {
            state.overlayVisible = !state.overlayVisible;
            save();
            broadcast();
        });

        socket.on('muzykaReset', () => {
            io.emit('muzykaPlayback', { action: 'stop' });
            state = {
                ...DEFAULT_STATE,
                categories: state.categories,
                clipSeconds: state.clipSeconds,
                totalRounds: state.totalRounds,
                contestants: state.contestants,
                showOptions: state.showOptions,
                scores: Object.fromEntries(state.contestants.map(id => [id, 0]))
            };
            save();
            broadcast();
        });
    });

    return { broadcast };
};
