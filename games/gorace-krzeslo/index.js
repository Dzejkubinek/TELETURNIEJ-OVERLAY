/**
 * Moduł gry "Gorące Krzesła" — pojedynek 1v1 na czas, hasła (także ze zdjęciami w formacie The Floor).
 * Stan: data/data_gorace_krzeslo.json, hasła: content/hasla/hasla.json (gdy brak — wzór WZOR_HASLA.json).
 */
const fs = require('fs');
const path = require('path');

const DEFAULT_STATE = {
    phase: 'setup', // 'setup', 'active', 'ended'
    playerA: { id: 'p1', name: 'GRACZ A', image: '/Images/logo.png' },
    playerB: { id: 'p2', name: 'GRACZ B', image: '/Images/logo.png' },
    activeTurn: 'A', // 'A' lub 'B'
    roundTimeLimit: 30,
    timerA: 30,
    timerB: 30,
    currentTimer: 30,
    timerRunning: false,
    resetTimerOnSkip: false,
    selectedCategory: 'Popkultura i Film',
    currentPhrase: '',
    currentImage: null,
    isSkipping: false,
    skippedPhrase: null,
    isGuessed: false,      // 1,5 s po poprawnej odpowiedzi: hasło na OBS, zegary stoją
    guessedPhrase: null,
    usedPhrases: [],
    loser: null,
    overlayVisible: true
};

module.exports = function registerGoraceKrzeslo(ctx) {
    const { app, io, players, bus } = ctx;
    const STATE_FILE = path.join(ctx.dataDir, 'data_gorace_krzeslo.json');
    const HASLA_DIR = path.join(__dirname, 'content', 'hasla');

    let state = { ...DEFAULT_STATE, ...ctx.loadJson(STATE_FILE, {}) };
    // Pokazywanie odpowiedzi (PAS / zgadnięte) nie może przetrwać restartu serwera (przyciski zostałyby zablokowane)
    state.isSkipping = false;
    state.skippedPhrase = null;
    state.isGuessed = false;
    state.guessedPhrase = null;
    let skipToken = 0;
    const GUESS_REVEAL_MS = 1500;
    const busy = () => state.isSkipping || state.isGuessed; // w trakcie pokazywania odpowiedzi ignorujemy kolejne kliknięcia
    // Przerwanie pokazywania odpowiedzi (nowa runda / reset) — unieważnia zaplanowane przejście do kolejnego hasła
    const clearReveal = () => {
        skipToken++;
        state.isSkipping = false;
        state.skippedPhrase = null;
        state.isGuessed = false;
        state.guessedPhrase = null;
    };

    const save = () => ctx.saveJson(STATE_FILE, state);
    const activeTimer = () => (state.activeTurn === 'A' ? state.timerA : state.timerB);

    function loadCategories() {
        let file = path.join(HASLA_DIR, 'hasla.json');
        if (!fs.existsSync(file)) file = path.join(HASLA_DIR, 'WZOR_HASLA.json');
        return ctx.loadJson(file, {});
    }

    const phraseKey = (p) => (typeof p === 'object' && p !== null) ? (p.text || p.haslo || JSON.stringify(p)) : p;

    function drawNextPhrase(categoryName) {
        const pool = loadCategories()[categoryName] || [];
        if (pool.length === 0) return 'Brak haseł w kategorii';
        let available = pool.filter(p => !state.usedPhrases.includes(phraseKey(p)));
        if (available.length === 0) {
            state.usedPhrases = [];
            available = pool;
        }
        const drawn = available[Math.floor(Math.random() * available.length)];
        state.usedPhrases.push(phraseKey(drawn));
        return drawn;
    }

    function setDrawnPhrase(drawn) {
        if (typeof drawn === 'object' && drawn !== null) {
            state.currentPhrase = drawn.text || drawn.haslo || '';
            state.currentImage = drawn.image || drawn.img || drawn.img_url || null;
        } else {
            state.currentPhrase = drawn || '';
            state.currentImage = null;
        }
    }

    // Panel admina (pokój ADMIN_ROOM) dostaje pełny stan z hasłem i bazą haseł.
    // Overlay OBS i wszyscy pozostali — stan BEZ tekstu hasła: hasło ma odgadnąć gracz, widzowie nie mogą go widzieć.
    // Tekst trafia na overlay tylko na 2 s po PAS (skippedPhrase).
    const ADMIN_ROOM = 'gorace-krzeslo-admin';
    const adminPayload = () => ({
        state,
        players: Object.values(players.all()),
        globalPlayers: players.all(),
        categories: loadCategories()
    });
    const publicPayload = () => {
        const { currentPhrase, usedPhrases, skippedPhrase, guessedPhrase, ...rest } = state;
        return {
            state: {
                ...rest,
                currentPhrase: null,
                usedPhrases: [],
                // Odpowiedź trafia na OBS tylko na chwilę: po PAS (2 s) i po poprawnym zgadnięciu (1,5 s)
                skippedPhrase: state.isSkipping ? skippedPhrase : null,
                guessedPhrase: state.isGuessed ? guessedPhrase : null
            },
            players: Object.values(players.all())
        };
    };
    const payloadFor = (socket) => (socket.rooms.has(ADMIN_ROOM) ? adminPayload() : publicPayload());
    const broadcast = () => {
        io.to(ADMIN_ROOM).emit('goraceKrzesloStateUpdate', adminPayload());
        io.except(ADMIN_ROOM).emit('goraceKrzesloStateUpdate', publicPayload());
    };

    app.get('/gorace-krzeslo', (req, res) => res.redirect('/gorace-krzeslo-admin.html'));
    app.get('/gorace-krzeslo-admin', (req, res) => res.redirect('/gorace-krzeslo-admin.html'));
    app.get('/api/gorace-krzeslo-categories', (req, res) => res.json(loadCategories()));

    // Zmiana listy graczy w rdzeniu (nowy gracz, ukrycie, usunięcie) -> odśwież panel
    bus.on('players:changed', broadcast);
    ctx.onRequestState(socket => socket.emit('goraceKrzesloStateUpdate', payloadFor(socket)));

    // Zegar pojedynku (1 s)
    setInterval(() => {
        // Przy pokazywaniu zgadniętego hasła zegary stoją (nikt nie traci czasu na animację)
        if (!state.timerRunning || state.phase !== 'active' || state.isGuessed) return;
        const key = state.activeTurn === 'A' ? 'timerA' : 'timerB';
        if (state[key] > 0) state[key]--;
        if (state[key] <= 0) {
            state[key] = 0;
            state.timerRunning = false;
            state.phase = 'ended';
            state.loser = state.activeTurn;
            io.emit('playSound', 'death');
        }
        state.currentTimer = activeTimer();
        save();
        broadcast();
    }, 1000);

    io.on('connection', (socket) => {
        socket.emit('goraceKrzesloStateUpdate', publicPayload());

        // Panel admina wysyła { admin: true } i dołącza do pokoju z pełnym stanem
        socket.on('goraceKrzesloRequestState', ({ admin } = {}) => {
            if (admin) socket.join(ADMIN_ROOM);
            socket.emit('goraceKrzesloStateUpdate', payloadFor(socket));
        });

        socket.on('goraceKrzesloSetupDuel', ({ playerA, playerB, roundTimeLimit, resetTimerOnSkip, category } = {}) => {
            if (playerA) state.playerA = playerA;
            if (playerB) state.playerB = playerB;
            if (roundTimeLimit) state.roundTimeLimit = parseInt(roundTimeLimit) || 30;
            if (resetTimerOnSkip !== undefined) state.resetTimerOnSkip = !!resetTimerOnSkip;
            if (category) state.selectedCategory = category;
            state.timerA = state.timerB = state.currentTimer = state.roundTimeLimit;
            state.phase = 'setup';
            state.loser = null;
            state.timerRunning = false;
            save();
            broadcast();
        });

        socket.on('goraceKrzesloStartRound', () => {
            state.phase = 'active';
            state.timerRunning = true;
            state.activeTurn = 'A';
            state.loser = null;
            clearReveal();
            state.timerA = state.timerB = state.currentTimer = state.roundTimeLimit;
            setDrawnPhrase(drawNextPhrase(state.selectedCategory));
            save();
            broadcast();
            io.emit('playSound', 'good');
        });

        // Zgadł: 1,5 s z odgadniętym hasłem na OBS (zegary stoją), potem nowe hasło i tura przeciwnika
        socket.on('goraceKrzesloPassTurn', () => {
            if (state.phase !== 'active' || busy()) return;
            state.isGuessed = true;
            state.guessedPhrase = state.currentPhrase;
            const token = ++skipToken;
            io.emit('playSound', 'good');
            save();
            broadcast();

            setTimeout(() => {
                if (token !== skipToken || !state.isGuessed) return;
                state.isGuessed = false;
                state.guessedPhrase = null;
                if (state.phase !== 'active') return;
                setDrawnPhrase(drawNextPhrase(state.selectedCategory));
                state.activeTurn = state.activeTurn === 'A' ? 'B' : 'A';
                state.currentTimer = activeTimer();
                save();
                broadcast();
            }, GUESS_REVEAL_MS);
        });

        // PAS: 2 s z odpowiedzią na ekranie, czas gracza DALEJ BIEGNIE, potem nowe hasło
        socket.on('goraceKrzesloSkipPhrase', () => {
            if (state.phase !== 'active' || busy()) return;
            state.isSkipping = true;
            state.skippedPhrase = state.currentPhrase;
            const token = ++skipToken;
            io.emit('playSound', 'wrong');
            save();
            broadcast();

            setTimeout(() => {
                // Ignoruj przeterminowany timeout (np. reset/nowa runda w trakcie 2 s)
                if (token !== skipToken || !state.isSkipping) return;
                state.isSkipping = false;
                state.skippedPhrase = null;
                if (state.phase !== 'active') return;
                setDrawnPhrase(drawNextPhrase(state.selectedCategory));
                if (state.resetTimerOnSkip) state[state.activeTurn === 'A' ? 'timerA' : 'timerB'] = state.roundTimeLimit;
                state.currentTimer = activeTimer();
                save();
                broadcast();
            }, 2000);
        });

        socket.on('goraceKrzesloPauseTimer', () => {
            state.timerRunning = !state.timerRunning;
            save();
            broadcast();
        });

        socket.on('goraceKrzesloResetGame', () => {
            state.phase = 'setup';
            state.timerRunning = false;
            state.loser = null;
            clearReveal();
            state.timerA = state.timerB = state.currentTimer = state.roundTimeLimit;
            state.currentPhrase = '';
            state.currentImage = null;
            save();
            broadcast();
        });

        socket.on('goraceKrzesloToggleOverlay', (visible) => {
            state.overlayVisible = visible !== undefined ? visible : !state.overlayVisible;
            save();
            broadcast();
        });
    });
};
