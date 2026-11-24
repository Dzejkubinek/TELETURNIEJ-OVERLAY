/**
 * Moduł gry "Siatka 5x5" (Grid Jeopardy) — dwie drużyny, kafelki z pytaniami otwartymi i zdjęciami.
 * Stan: data/data_grid.json, pytania: Pytania_Grid/.
 */
const path = require('path');
const { ensureCached } = require('../../lib/imageCache');

const DEFAULT_STATE = {
    teams: {
        1: { name: 'DRUŻYNA CZERWONA', score: 0 },
        2: { name: 'DRUŻYNA NIEBIESKA', score: 0 }
    },
    categories: [] // kolumny i wiersze z punktami/statusem
};

module.exports = function registerGrid(ctx) {
    const { app, io, questions } = ctx;
    const STATE_FILE = path.join(ctx.dataDir, 'data_grid.json');
    const QUESTIONS_DIR = path.join(ctx.rootDir, 'Pytania_Grid');

    let state = { ...DEFAULT_STATE, ...ctx.loadJson(STATE_FILE, {}) };
    const history = []; // cofanie akcji (tylko w pamięci)
    const update = () => {
        ctx.saveJson(STATE_FILE, state);
        io.emit('gridStateUpdate', state);
    };
    const scores = status => status !== 'free' && status !== 'neutral' && status !== 'failed';

    app.get('/api/grid-questions', (req, res) => {
        try {
            const { questionsData, allParsedQuestions } = questions.loadDir(QUESTIONS_DIR);
            questions.verifyImages(allParsedQuestions);
            res.json({ files: questionsData, allLoadedQuestions: allParsedQuestions });
        } catch (err) {
            res.status(500).json({ error: 'Błąd odczytu folderu z pytaniami siatki' });
        }
    });

    ctx.onRequestState(socket => socket.emit('gridStateUpdate', state));

    io.on('connection', (socket) => {
        socket.emit('gridStateUpdate', state);

        // Nowa plansza wygenerowana w panelu
        socket.on('setGridData', (newCategoriesData) => {
            state.categories = newCategoriesData;
            update();
        });

        socket.on('updateGridTeam', ({ teamId, name, scoreDelta } = {}) => {
            const team = state.teams[teamId];
            if (!team) return;
            if (name !== undefined) team.name = name;
            if (scoreDelta !== undefined) team.score += scoreDelta;
            update();
            if (scoreDelta > 0) io.emit('playSound', 'good');
            if (scoreDelta < 0) io.emit('playSound', 'wrong');
        });

        // Odkrycie kafelka — pytanie na środek streamu (zdjęcie z lokalnego cache)
        socket.on('openGridCell', async ({ questionData } = {}) => {
            if (!questionData) return;
            if (questionData.img_url && questionData.id) {
                try {
                    questionData.img_url = await ensureCached(questionData.img_url, questionData.id);
                } catch (e) {
                    console.error('[GRID] Błąd cache obrazka:', e.message);
                }
            }
            io.emit('displayGridQuestion', questionData);
        });

        // Rozstrzygnięcie kafelka: historia + punkty + status w jednym
        socket.on('submitGridAnswer', ({ teamId, pointsToAward, catIndex, cellIndex, newStatus } = {}) => {
            const cell = state.categories[catIndex] && state.categories[catIndex].cells[cellIndex];
            if (!cell) return;
            const awarded = scores(newStatus) && (teamId === 1 || teamId === 2);
            history.push({ teamId, pointsToAward, catIndex, cellIndex, oldStatus: cell.status, awarded });
            if (awarded) {
                state.teams[teamId].score += pointsToAward;
                io.emit('playSound', 'good');
            }
            cell.status = newStatus;
            update();
            io.emit('hideGridQuestion');
        });

        socket.on('undoGridAction', () => {
            const last = history.pop();
            if (!last) return;
            // Odejmij dokładnie to, co zostało przyznane przy tej akcji
            if (last.awarded) state.teams[last.teamId].score -= last.pointsToAward;
            const cell = state.categories[last.catIndex] && state.categories[last.catIndex].cells[last.cellIndex];
            if (cell) cell.status = last.oldStatus;
            update();
        });

        socket.on('hideGridQuestion', () => io.emit('hideGridQuestion'));

        socket.on('showGridCorrectAnswer', (ansText) => {
            io.emit('showGridCorrectAnswerToOBS', ansText);
            io.emit('playSound', 'good');
        });

        // Pytania z planszy oznaczamy jako zużyte we wspólnej pamięci pytań (nie powtórzą się w 1 z 10)
        socket.on('markGridQuestionsUsed', (ids) => {
            if (Array.isArray(ids)) questions.markUsed(ids);
        });
    });
};
