/**
 * Moduł gry "Zgadnij Czyje" — zgadywanie właściciela zestawu zdjęć.
 * Stan: data/data_zgadnij.json. Zestawy: content/zestawy/<kategoria>/<właściciel>__<opis>.<ext>
 * (serwowane pod /sets/, wgrywane też przez /api/zgadnij/upload-set).
 */
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.gif', '.webp'];

const DEFAULT_STATE = {
    activeSetId: null,
    isSetVisible: false,
    customTitle: 'Zgadnij czyj to zestaw?',
    competitors: { left: null, right: null },
    guesses: { left: null, right: null },
    scores: {},
    roundHistory: [],
    isRevealed: false,
    showAnswers: false,
    showPoints: false,
    isBlurred: true,
    activeResponder: null,
    soundVolume: 0.5,
    soundEnabled: true,
    playedSets: []
};

module.exports = function registerZgadnij(ctx) {
    const { app, io, players, bus } = ctx;
    const STATE_FILE = path.join(ctx.dataDir, 'data_zgadnij.json');
    const SETS_DIR = path.join(__dirname, 'content', 'zestawy');
    fs.mkdirSync(SETS_DIR, { recursive: true });
    ctx.serveStatic('/sets', SETS_DIR);

    let state = { ...DEFAULT_STATE, ...ctx.loadJson(STATE_FILE, {}) };
    const save = () => ctx.saveJson(STATE_FILE, state);

    // Zestawy: content/zestawy/<kategoria>/<właściciel>__<opis>.<ext>
    function scanSets(dir = SETS_DIR, baseDir = '') {
        let results = [];
        if (!fs.existsSync(dir)) {
            fs.mkdirSync(dir, { recursive: true });
            return results;
        }
        for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
            const relativePath = path.join(baseDir, file.name);
            if (file.isDirectory()) {
                results = results.concat(scanSets(path.join(dir, file.name), relativePath));
                continue;
            }
            const ext = path.extname(file.name).toLowerCase();
            if (!IMAGE_EXT.includes(ext)) continue;
            const nameWithoutExt = path.basename(file.name, ext);
            const [owner, description = ''] = nameWithoutExt.includes('__') ? nameWithoutExt.split('__') : [nameWithoutExt];
            const rel = relativePath.replace(/\\/g, '/');
            results.push({
                id: 'sets/' + rel,
                image: '/sets/' + rel,
                category: baseDir ? baseDir.replace(/\\/g, '/') : 'Bez kategorii',
                owner,
                description
            });
        }
        return results;
    }

    function recalculateScores() {
        state.scores = {};
        Object.values(players.all()).forEach(p => { state.scores[p.name] = 0; });
        const hit = (guess, owner) => guess && owner && guess.toLowerCase() === owner.toLowerCase();
        state.roundHistory.forEach(round => {
            if (round.competitorLeft && hit(round.guessLeft, round.owner)) state.scores[round.competitorLeft] = (state.scores[round.competitorLeft] || 0) + 1;
            if (round.competitorRight && hit(round.guessRight, round.owner)) state.scores[round.competitorRight] = (state.scores[round.competitorRight] || 0) + 1;
        });
    }

    const payload = () => ({ state, players: Object.values(players.all()), sets: scanSets() });
    const broadcast = () => io.emit('zgadnijStateUpdate', payload());
    const update = () => { save(); broadcast(); };

    // Wgrywanie zestawów
    const upload = multer({
        storage: multer.diskStorage({
            destination: (req, file, cb) => {
                const dir = path.join(SETS_DIR, req.body.category || 'Bez kategorii');
                fs.mkdirSync(dir, { recursive: true });
                cb(null, dir);
            },
            filename: (req, file, cb) => {
                const ext = path.extname(file.originalname);
                const owner = req.body.owner || 'unnamed';
                const description = req.body.description || '';
                cb(null, description ? `${owner}__${description}${ext}` : `${owner}${ext}`);
            }
        })
    });
    app.post('/api/zgadnij/upload-set', upload.single('image'), (req, res) => {
        broadcast();
        res.json({ success: true, message: 'Zestaw dodany pomyślnie' });
    });

    bus.on('players:changed', broadcast);
    ctx.onRequestState(socket => socket.emit('zgadnijStateUpdate', payload()));

    // Auto-rotacja stron historii na overlayu
    setInterval(() => {
        if (state.autoCycleHistory && state.roundHistory && state.roundHistory.length > 0) {
            const maxPage = Math.max(1, Math.ceil(state.roundHistory.length / 5));
            state.historyPage = ((state.historyPage || 1) % maxPage) + 1;
            update();
        }
    }, 5000);

    io.on('connection', (socket) => {
        socket.emit('zgadnijStateUpdate', payload());

        socket.on('zgadnijRequestState', () => socket.emit('zgadnijStateUpdate', payload()));

        socket.on('zgadnijSetActiveSet', (setId) => {
            state.activeSetId = setId;
            // Widoczność w OBS bez zmian — nowy zestaw zostaje na ekranie i od razu jest rozmyty
            state.isRevealed = false;
            state.showAnswers = false;
            state.isBlurred = true;
            state.activeResponder = null;
            update();
        });

        socket.on('zgadnijSetObsVisibility', (visible) => {
            state.isSetVisible = visible;
            state.isBlurred = !visible;
            update();
        });

        socket.on('zgadnijSetBlur', (blurred) => { state.isBlurred = blurred; update(); });
        socket.on('zgadnijSetCustomTitle', (title) => { state.customTitle = title; update(); });
        socket.on('zgadnijSetHistoryPage', (page) => { state.historyPage = Math.max(1, parseInt(page) || 1); update(); });
        socket.on('zgadnijToggleAutoCycle', () => { state.autoCycleHistory = !state.autoCycleHistory; update(); });
        socket.on('zgadnijTogglePoints', () => { state.showPoints = !state.showPoints; update(); });

        socket.on('zgadnijSetCompetitor', ({ side, name } = {}) => {
            if (side !== 'left' && side !== 'right') return;
            state.competitors[side] = name;
            state.guesses[side] = null;
            update();
        });

        socket.on('zgadnijSetGuess', ({ side, name } = {}) => {
            if (side !== 'left' && side !== 'right') return;
            state.guesses[side] = name;
            update();
        });

        socket.on('zgadnijRevealOwner', () => {
            const activeSet = scanSets().find(s => s.id === state.activeSetId);
            if (!activeSet) return;
            state.roundHistory.push({
                setId: activeSet.id,
                image: activeSet.image,
                category: activeSet.category,
                owner: activeSet.owner,
                description: activeSet.description,
                competitorLeft: state.competitors.left,
                competitorRight: state.competitors.right,
                guessLeft: state.guesses.left,
                guessRight: state.guesses.right,
                isRevealed: true
            });
            if (!state.playedSets.includes(activeSet.id)) state.playedSets.push(activeSet.id);
            state.isSetVisible = true;
            state.isBlurred = false;
            recalculateScores();
            update();
        });

        socket.on('zgadnijToggleAnswers', () => {
            state.showAnswers = !state.showAnswers;
            if (state.showAnswers) {
                const activeSet = scanSets().find(s => s.id === state.activeSetId);
                if (activeSet) {
                    const owner = activeSet.owner.toLowerCase();
                    const hasCorrect = [state.guesses.left, state.guesses.right].some(g => g && g.toLowerCase() === owner);
                    io.emit('zgadnijSoundTriggered', { type: hasCorrect ? 'correct' : 'reveal' });
                }
            }
            update();
        });

        socket.on('zgadnijEditRoundHistory', ({ roundIndex, guessLeft, guessRight } = {}) => {
            if (!state.roundHistory[roundIndex]) return;
            state.roundHistory[roundIndex].guessLeft = guessLeft;
            state.roundHistory[roundIndex].guessRight = guessRight;
            recalculateScores();
            update();
        });

        socket.on('zgadnijDeleteRoundHistory', (roundIndex) => {
            if (!state.roundHistory[roundIndex]) return;
            state.roundHistory.splice(roundIndex, 1);
            recalculateScores();
            update();
        });

        socket.on('zgadnijRollResponder', () => {
            const options = [state.competitors.left, state.competitors.right].filter(Boolean);
            if (!options.length) return;
            const winner = options[Math.floor(Math.random() * options.length)];
            state.activeResponder = winner;
            update();
            io.emit('zgadnijResponderRolled', winner);
            io.emit('zgadnijSoundTriggered', { type: 'roll' });
            setTimeout(() => {
                if (state.activeResponder === winner) {
                    state.activeResponder = null;
                    broadcast();
                }
            }, 5000);
        });

        // Punkty w grze + dopisanie do globalnej puli graczy
        socket.on('zgadnijUpdateScore', ({ playerName, amount } = {}) => {
            state.scores[playerName] = (state.scores[playerName] || 0) + amount;
            save();
            players.addPoints(players.idFromName(playerName), amount);
            broadcast();
        });

        socket.on('zgadnijResetGame', () => {
            Object.assign(state, {
                activeSetId: null,
                isSetVisible: false,
                competitors: { left: null, right: null },
                guesses: { left: null, right: null },
                roundHistory: [],
                isRevealed: false,
                isBlurred: true,
                activeResponder: null,
                playedSets: []
            });
            recalculateScores();
            update();
        });

        socket.on('zgadnijUpdateAudioSettings', ({ enabled, volume } = {}) => {
            state.soundEnabled = enabled;
            state.soundVolume = volume;
            update();
        });
    });
};
