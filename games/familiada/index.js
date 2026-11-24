/**
 * Moduł gry "Familiada" — tablica odpowiedzi, pula punktów, błędy, drużyny z globalnej puli graczy.
 * Stan: data/data_familiada.json, pytania: content/pytania/.
 */
const path = require('path');

const DEFAULT_STATE = {
    teamLeftName: 'DRUŻYNA A',
    teamRightName: 'DRUŻYNA B',
    teamLeftScore: 0,
    teamRightScore: 0,
    teamLeftPlayers: [],
    teamRightPlayers: [],
    mistakes: 0,
    round: 1,
    multiplier: 1,
    currentQuestion: null,
    answers: [],
    boardVisible: false,
    pointPool: 0
};

module.exports = function registerFamiliada(ctx) {
    const { app, io, players, bus, questions } = ctx;
    const STATE_FILE = path.join(ctx.dataDir, 'data_familiada.json');
    const QUESTIONS_DIR = path.join(__dirname, 'content', 'pytania');

    let state = { ...DEFAULT_STATE, ...ctx.loadJson(STATE_FILE, {}) };
    const update = () => {
        ctx.saveJson(STATE_FILE, state);
        io.emit('familiadaState', state);
    };

    function removeFromTeams(id) {
        state.teamLeftPlayers = state.teamLeftPlayers.filter(p => p.id !== id);
        state.teamRightPlayers = state.teamRightPlayers.filter(p => p.id !== id);
    }

    app.get('/api/familiada-questions', (req, res) => {
        try {
            const { questionsData, allParsedQuestions } = questions.loadDir(QUESTIONS_DIR);
            questions.verifyImages(allParsedQuestions);
            res.json({ files: questionsData, allLoadedQuestions: allParsedQuestions });
        } catch (err) {
            res.status(500).json({ error: 'Błąd odczytu folderu z pytaniami familiady' });
        }
    });

    // Gracz usunięty / wypisany ze wszystkich drużyn w panelu graczy -> zdejmij go z drużyn Familiady
    bus.on('player:removed', (id) => { removeFromTeams(id); update(); });
    bus.on('player:unassigned', (id) => { removeFromTeams(id); update(); });
    ctx.onRequestState(socket => socket.emit('familiadaState', state));

    io.on('connection', (socket) => {
        socket.emit('familiadaState', state);

        socket.on('familiadaAddPlayerToTeam', ({ id, name, side } = {}) => {
            const p = players.all()[id];
            removeFromTeams(id);
            const pObj = { id, name, image: p ? p.image : '/Images/logo.png' };
            if (side === 'left') state.teamLeftPlayers.push(pObj);
            else if (side === 'right') state.teamRightPlayers.push(pObj);
            update();
        });

        // Losowe pytanie (zawsze świeżo z dysku, żeby nowe pliki były od razu widoczne)
        socket.on('familiadaLoadQuestion', () => {
            const all = questions.loadDir(QUESTIONS_DIR).allParsedQuestions.filter(q => q && (q.question || q.pytanie));
            if (all.length === 0) {
                socket.emit('familiadaError', 'Brak poprawnych pytań w folderze games/familiada/content/pytania!');
                return;
            }
            const q = all[Math.floor(Math.random() * all.length)];
            state.currentQuestion = q.question || q.pytanie || 'Błąd nazewnictwa pytania!';
            state.answers = (q.answers || q.warianty || q.odpowiedzi || []).map((a, i) => ({
                text: a.text || a.wariant || `Opcja ${i + 1}`,
                points: a.points || a.punkty || 0,
                revealed: false
            }));
            state.mistakes = 0;
            update();
        });

        socket.on('familiadaRevealAnswer', (index) => {
            const a = state.answers[index];
            if (!a || a.revealed) return;
            a.revealed = true;
            // Do puli z uwzględnieniem mnożnika rundy
            state.pointPool += (parseInt(a.points) || 0) * (parseInt(state.multiplier) || 1);
            update();
            io.emit('playSound', 'good');
        });

        socket.on('familiadaAddPoolToTeam', (side) => {
            if (state.pointPool <= 0) return;
            if (side === 'left') state.teamLeftScore += state.pointPool;
            else if (side === 'right') state.teamRightScore += state.pointPool;
            state.pointPool = 0;
            update();
            io.emit('playSound', 'good');
        });

        socket.on('familiadaResetPoolState', () => { state.pointPool = 0; update(); });

        // Aktualizacja punktów, nazw drużyn, rundy, graczy itp. (pytanie i odpowiedzi zostają)
        socket.on('familiadaUpdateState', (s = {}) => {
            state.teamLeftName = s.teamLeftName || state.teamLeftName;
            state.teamRightName = s.teamRightName || state.teamRightName;
            for (const key of ['teamLeftScore', 'teamRightScore', 'pointPool', 'mistakes', 'round']) {
                if (s[key] !== undefined) state[key] = s[key];
            }
            state.teamLeftPlayers = s.teamLeftPlayers || state.teamLeftPlayers;
            state.teamRightPlayers = s.teamRightPlayers || state.teamRightPlayers;
            state.multiplier = s.multiplier !== undefined ? s.multiplier : (state.round >= 4 ? 3 : (state.round === 3 ? 2 : 1));
            update();
        });

        // Overlay czyta boardVisible ze stanu — trzeba rozesłać cały stan
        socket.on('familiadaShowBoard', () => { state.boardVisible = true; update(); });
        socket.on('familiadaHideBoard', () => { state.boardVisible = false; update(); });

        socket.on('familiadaHighlightTeam', (side) => {
            io.emit('familiadaHighlightTeam', side);
            io.emit('familiadaHighlight', side);
        });

        socket.on('familiadaAddMistake', () => {
            if (state.mistakes >= 3) return;
            state.mistakes++;
            ctx.saveJson(STATE_FILE, state);
            io.emit('familiadaMistakeTriggered', { count: state.mistakes });
            io.emit('familiadaState', state);
            io.emit('playSound', 'wrong');
        });

        socket.on('familiadaResetMistakes', () => {
            state.mistakes = 0;
            state.pointPool = 0;
            update();
        });
    });
};
