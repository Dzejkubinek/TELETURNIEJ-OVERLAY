const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const cors = require('cors');
const fs = require('fs');
const { ensureCached, precacheAllImages } = require('./imageCache');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*' }
});

app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));
app.use('/sounds', express.static(path.join(__dirname, 'Sound')));
app.use(express.json());

const PLAYERS_FILE = path.join(__dirname, 'data_players.json');
const GRID_FILE = path.join(__dirname, 'data_grid.json');
const FAMILIADA_FILE = path.join(__dirname, 'data_familiada.json');
let players = {};
if (fs.existsSync(PLAYERS_FILE)) {
    try {
        players = JSON.parse(fs.readFileSync(PLAYERS_FILE, 'utf8'));
    } catch (e) {
        console.error("Nie można załadować graczy z dysku. Startuję z czystą kartą.", e);
    }
}

let gridState = {
    teams: {
        1: { name: 'DRUŻYNA CZERWONA', score: 0 },
        2: { name: 'DRUŻYNA NIEBIESKA', score: 0 }
    },
    categories: [] // Przechowa kolumny i wiersze z danymi punktów/statusu
};
if (fs.existsSync(GRID_FILE)) {
    try {
        gridState = JSON.parse(fs.readFileSync(GRID_FILE, 'utf8'));
    } catch (e) {
        console.error("Błąd przy ładowaniu zapisu Siatki. Startuję nową planszę.", e);
    }
}

let gridHistory = [];

function savePlayers() {
    fs.writeFileSync(PLAYERS_FILE, JSON.stringify(players, null, 2), 'utf8');
}
function saveGrid() {
    fs.writeFileSync(GRID_FILE, JSON.stringify(gridState, null, 2), 'utf8');
}

let usedQuestions = new Set();

let familiadaState = {
    teamLeftName: 'DRUŻYNA A',
    teamRightName: 'DRUŻYNA B',
    teamLeftScore: 0,
    teamRightScore: 0,
    teamLeftPlayers: [],
    teamRightPlayers: [],
    mistakes: 0,
    round: 1,
    currentQuestion: null,
    answers: [],
    boardVisible: false,
    pointPool: 0,
    teamLeftPlayers: [],
    teamRightPlayers: []
};
if (fs.existsSync(FAMILIADA_FILE)) {
    try {
        familiadaState = JSON.parse(fs.readFileSync(FAMILIADA_FILE, 'utf8'));
    } catch (e) {
        console.error('Błąd przy ładowaniu zapisu Familiady.', e);
    }
}

let familiadaAllQuestions = [];

function saveFamiliada() {
    fs.writeFileSync(FAMILIADA_FILE, JSON.stringify(familiadaState, null, 2), 'utf8');
}

function checkMissingImage(filename) {
    if (!filename) return;
    const cleanName = filename.replace('img:', '');
    const imgPath = path.join(__dirname, 'public', 'img_cache', cleanName);
    if (!fs.existsSync(imgPath)) {
        const txtPath = path.join(__dirname, 'missing_images.txt');
        const content = fs.existsSync(txtPath) ? fs.readFileSync(txtPath, 'utf8') : '';
        if (!content.includes(cleanName)) {
            fs.appendFileSync(txtPath, cleanName + '\n');
            console.warn(`Brak obrazka! Zapisano do txt: ${cleanName}`);
        }
    }
}

function verifyImages(questions) {
    questions.forEach(q => {
        if (q.img_url) checkMissingImage(q.img_url);
        if (q.warianty) {
            Object.values(q.warianty).forEach(w => {
                if (w && typeof w === 'string' && w.startsWith('img:')) {
                    checkMissingImage(w);
                } else if (w && typeof w === 'object' && w.text && w.text.startsWith('img:')) {
                    checkMissingImage(w.text);
                }
            });
        }
    });
}
// =======================

app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

app.get('/api/questions', (req, res) => {
    const dir = path.join(__dirname, 'Pytania');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);

    fs.readdir(dir, (err, files) => {
        if (err) return res.status(500).json({ error: 'Błąd odczytu folderu z pytaniami' });

        const jsonFiles = files.filter(f => f.endsWith('.json'));
        const questionsData = jsonFiles.map(file => {
            try {
                const content = fs.readFileSync(path.join(dir, file), 'utf8');
                return { file, data: JSON.parse(content) };
            } catch (e) {
                return { file, error: 'Błąd parsowania JSON' };
            }
        });

        const allParsedQuestions = questionsData
            .filter(d => !d.error)
            .flatMap(d => d.data);

        verifyImages(allParsedQuestions);

        res.json({ files: questionsData, allLoadedQuestions: allParsedQuestions });
    });
});

// Endpoint dedykowany dla Trybu Siatki (Pytania Otwarte i Zdjęcia)
app.get('/api/grid-questions', (req, res) => {
    const dir = path.join(__dirname, 'Pytania_Grid');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir); // Automatycznie stworzy nowy folder jeśli nie ma

    fs.readdir(dir, (err, files) => {
        if (err) return res.status(500).json({ error: 'Błąd odczytu folderu z pytaniami siatki' });

        const jsonFiles = files.filter(f => f.endsWith('.json'));
        const questionsData = jsonFiles.map(file => {
            try {
                const content = fs.readFileSync(path.join(dir, file), 'utf8');
                let parsed = JSON.parse(content);
                // Wymuszenie formy Array nawet jak ktos rzuci pojedynczy json obiekt okienko
                if (!Array.isArray(parsed)) parsed = [parsed];
                return { file, data: parsed };
            } catch (e) {
                return { file, error: 'Błąd parsowania JSON' };
            }
        });

        const allParsedQuestions = questionsData
            .filter(d => !d.error)
            .flatMap(d => d.data);

        verifyImages(allParsedQuestions);

        res.json({ files: questionsData, allLoadedQuestions: allParsedQuestions });
    });
});

// Endpoint dedykowany dla Familiady
app.get('/api/familiada-questions', (req, res) => {
    const dir = path.join(__dirname, 'Pytania_Familiada');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);

    fs.readdir(dir, (err, files) => {
        if (err) return res.status(500).json({ error: 'Błąd odczytu folderu z pytaniami familiady' });

        const jsonFiles = files.filter(f => f.endsWith('.json'));
        const questionsData = jsonFiles.map(file => {
            try {
                const content = fs.readFileSync(path.join(dir, file), 'utf8');
                let parsed = JSON.parse(content);
                if (!Array.isArray(parsed)) parsed = [parsed];
                return { file, data: parsed };
            } catch (e) {
                return { file, error: 'Błąd parsowania JSON' };
            }
        });

        const allParsedQuestions = questionsData
            .filter(d => !d.error)
            .flatMap(d => d.data);

        verifyImages(allParsedQuestions);

        familiadaAllQuestions = allParsedQuestions;
        res.json({ allLoadedQuestions: allParsedQuestions });
    });
});

// Endpoint zapisujący nowe pytania z Edytora (zapisuje tylko do custom_pytania.json w danym folderze)
app.post('/api/save-question', (req, res) => {
    const { mode, questionData } = req.body;
    if (!mode || !questionData) return res.status(400).json({ error: 'Brakujące dane' });

    let targetFolder = '';
    if (mode === 'classic') targetFolder = 'Pytania';
    else if (mode === 'grid') targetFolder = 'Pytania_Grid';
    else if (mode === 'familiada') targetFolder = 'Pytania_Familiada';
    else return res.status(400).json({ error: 'Błędny tryb gry' });

    const dir = path.join(__dirname, targetFolder);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir);

    const filePath = path.join(dir, 'custom_pytania.json');
    let currentData = [];

    if (fs.existsSync(filePath)) {
        try {
            const content = fs.readFileSync(filePath, 'utf8');
            let parsed = JSON.parse(content);
            if (!Array.isArray(parsed)) parsed = [parsed];
            currentData = parsed;
        } catch (e) {
            console.error('Błąd odczytu poprzednich custom_pytania.json, nadpisuję nowy plik', e);
        }
    }

    currentData.push(questionData);

    try {
        fs.writeFileSync(filePath, JSON.stringify(currentData, null, 4), 'utf8');
        res.json({ success: true, message: 'Zapisano pomyślnie' });
    } catch (e) {
        res.status(500).json({ error: 'Błąd podczas zapisu pliku' });
    }
});

io.on('connection', (socket) => {
    console.log('Nowe połączenie:', socket.id);

    socket.emit('stateUpdate', players);
    socket.emit('usedQuestionsUpdate', Array.from(usedQuestions));
    socket.emit('gridStateUpdate', gridState);
    socket.emit('familiadaState', familiadaState);

    socket.on('requestState', () => {
        socket.emit('stateUpdate', players);
        socket.emit('usedQuestionsUpdate', Array.from(usedQuestions));
        socket.emit('gridStateUpdate', gridState);
        socket.emit('familiadaState', familiadaState);
    });

    socket.on('setPlayer', (data) => {
        const { id, name, points = 0, lives = 3 } = data;
        
        const existingPlayer = Object.values(players).find(p => p.name.toLowerCase() === name.toLowerCase());
        if (existingPlayer && existingPlayer.id !== id) {
            socket.emit('playerError', 'Gracz o tym nicku już istnieje w puli!');
            return;
        }

        if (!players[id]) {
            players[id] = { id, name, points, lives, team: 0 }; // 0 - bez drużyny, 1 - czerwona, 2 - niebieska
        } else {
            if (name !== undefined) players[id].name = name;
        }
        savePlayers();
        io.emit('stateUpdate', players);
    });

    // Przypisanie gracza do drużyny (Siatka ETP)
    socket.on('setPlayerTeam', ({ id, team }) => {
        if (players[id]) {
            players[id].team = team;
            savePlayers();
            io.emit('stateUpdate', players);
        }
    });

    // Przypisanie do drużyny w Familiadzie
    socket.on('familiadaAddPlayerToTeam', (data) => {
        const { id, name, side } = data;
        let pObj = { id, name };
        
        familiadaState.teamLeftPlayers = familiadaState.teamLeftPlayers.filter(p => p.id !== id);
        familiadaState.teamRightPlayers = familiadaState.teamRightPlayers.filter(p => p.id !== id);

        if (side === 'left') {
            familiadaState.teamLeftPlayers.push(pObj);
        } else if (side === 'right') {
            familiadaState.teamRightPlayers.push(pObj);
        }
        
        saveFamiliada();
        io.emit('familiadaState', familiadaState);
    });

    socket.on('removePlayer', (id) => {
        if (players[id]) {
            delete players[id];
            savePlayers();
            io.emit('stateUpdate', players);
            
            // Wypisz też z Familiady
            familiadaState.teamLeftPlayers = familiadaState.teamLeftPlayers.filter(p => p.id !== id);
            familiadaState.teamRightPlayers = familiadaState.teamRightPlayers.filter(p => p.id !== id);
            saveFamiliada();
            io.emit('familiadaState', familiadaState);
        }
    });

    // Reset graczy i punktów
    socket.on('resetPlayers', () => {
        players = {};
        savePlayers();
        io.emit('stateUpdate', players);
        
        familiadaState.teamLeftPlayers = [];
        familiadaState.teamRightPlayers = [];
        saveFamiliada();
        io.emit('familiadaState', familiadaState);
    });

    // Wypisanie gracza ze wszystkich drużyn ręcznie
    socket.on('unassignFromAll', (id) => {
        if (players[id]) players[id].team = 0;
        savePlayers();
        io.emit('stateUpdate', players);
        
        familiadaState.teamLeftPlayers = familiadaState.teamLeftPlayers.filter(p => p.id !== id);
        familiadaState.teamRightPlayers = familiadaState.teamRightPlayers.filter(p => p.id !== id);
        saveFamiliada();
        io.emit('familiadaState', familiadaState);
    });

    // Aktualizacja punktów
    socket.on('updatePoints', ({ id, delta }) => {
        if (players[id]) {
            players[id].points += delta;
            savePlayers();
            io.emit('stateUpdate', players);
            io.emit('pointsUpdate', { id, points: players[id].points });

            if (delta > 0) {
                io.emit('playSound', 'good');
            }
        }
    });

    // Aktualizacja żyć
    socket.on('updateLives', ({ id, delta }) => {
        if (players[id]) {
            players[id].lives += delta;
            if (players[id].lives < 0) players[id].lives = 0; // Opcjonalnie ograniczenie do 0

            savePlayers();
            io.emit('stateUpdate', players);
            io.emit('livesUpdate', { id, lives: players[id].lives });

            if (delta < 0) {
                if (players[id].lives === 0) {
                    io.emit('playSound', 'death');
                } else {
                    io.emit('playSound', 'wrong');
                }
            }
        }
    });

    // Wysłanie pytania do OBS
    socket.on('showQuestion', (questionData) => {
        // questionData = { id, pytanie, warianty: {A, B, C, D} } - bez poprawnej!
        io.emit('displayQuestion', questionData);
    });

    // Losowanie pytania z danej kategorii i wysyłanie na strumyk
    socket.on('drawQuestion', ({ kategoria, trudnosc, allLoadedQuestions, disabledCats = [] }) => {
        // Z dostępnej puli obcinamy te co były, te gorszej kategorii oraz niepasującej trudności oraz wyłączone.
        const available = allLoadedQuestions.filter(q =>
            !usedQuestions.has(q.id) &&
            (!disabledCats.includes(q.kategoria)) &&
            (kategoria === 'Wszystko' || q.kategoria === kategoria) &&
            (trudnosc === 'Wszystkie' || !trudnosc || q.trudnosc === trudnosc)
        );

        if (available.length === 0) {
            socket.emit('drawError', 'Brak nowych pytań w tej kategorii!');
            return;
        }

        const randomIndex = Math.floor(Math.random() * available.length);
        const drawnQuestion = available[randomIndex];

        // Zaznacz jako zużyte i wyślij
        usedQuestions.add(drawnQuestion.id);
        io.emit('usedQuestionsUpdate', Array.from(usedQuestions));
        io.emit('displayQuestion', drawnQuestion);

        if (drawnQuestion.audio) {
            io.emit('playCustomSound', drawnQuestion.audio);
        }

        // Zwróć informację włącznie o tym wyciągniętym pytaniu, np by admin je sobie pokazał by wiedzieć co jest poprawnie
        socket.emit('questionDrawn', drawnQuestion);
    });

    // Resetowanie pamięci użytych pytań z panelu admina
    socket.on('resetUsedQuestions', () => {
        usedQuestions.clear();
        io.emit('usedQuestionsUpdate', Array.from(usedQuestions));
    });

    // Ukrywanie pytania z OBS
    socket.on('hideQuestion', () => {
        io.emit('hideQuestion');
    });

    // Wysłuch Maszyny Losującej na ekranach Graczy z pierwszej metody gry (Overlay - Ruletka Osob)
    socket.on('startPlayerRoulette', () => {
        const playerList = Object.values(players).filter(p => p.lives > 0);
        if(playerList.length === 0) {
            socket.emit('playerError', 'Brak graczy z życiami do wylosowania!');
            return;
        }

        const winnerIndex = Math.floor(Math.random() * playerList.length);
        const winner = playerList[winnerIndex];

        // Do wyrenderowania obróbki pola zwycięscy na Nakładce OBS wysyłamy tylko ID Wygranego 
        io.emit('runPlayerRoulette', {
            winnerId: winner.id,
            totalPlayers: playerList.length,
            playersListIds: playerList.map(p => p.id)
        });
        
    });

    // Pokaż poprawną odpowiedź (Tryb 1)
    socket.on('showCorrectAnswerClassic', (letter) => {
        io.emit('highlightCorrectAnswer', letter);
        io.emit('playSound', 'good'); // Dodatkowo trąbka "Wygrał" by zrobić hype
    });



    // ==================================
    // LOGIKA SEKCJI SIATKI DRUŻYNOWEJ
    // ==================================

    // 1. Inicjalizacja nowej siatki, gdy ktoś wygeneruje ją z pytań (cała tablica do zapisania i rozesłania)
    socket.on('setGridData', (newCategoriesData) => {
        gridState.categories = newCategoriesData;
        saveGrid();
        io.emit('gridStateUpdate', gridState);
    });

    // 2. Obsługa zmiany nazwy / punktacji konkretnego panelu Drużyny
    socket.on('updateGridTeam', ({ teamId, name, scoreDelta }) => {
        if (gridState.teams[teamId]) {
            if (name !== undefined) gridState.teams[teamId].name = name;
            if (scoreDelta !== undefined) gridState.teams[teamId].score += scoreDelta;
            saveGrid();
            io.emit('gridStateUpdate', gridState);
            
            // Odtworzenie dźwięku przy punktowaniu
            if (scoreDelta > 0) io.emit('playSound', 'good');
            if (scoreDelta < 0) io.emit('playSound', 'wrong');
        }
    });

    // 3. Rozpoczęcie odkrywania Kafelka (Pokaż na środku streamu, otwórz panel)
    socket.on('openGridCell', async ({ catIndex, cellIndex, questionData }) => {
        // Jeśli pytanie ma obrazek, podmień URL na lokalny cache
        if (questionData.img_url && questionData.id) {
            try {
                const localUrl = await ensureCached(questionData.img_url, questionData.id);
                questionData.img_url = localUrl;
            } catch(e) {
                console.error('[GRID] Błąd cache obrazka:', e.message);
            }
        }
        io.emit('displayGridQuestion', questionData);
    });

    // 4. Załatwienie pytania - rejestracja historii, nadanie punktów i flagi w JEDNYM
    socket.on('submitGridAnswer', ({ teamId, pointsToAward, catIndex, cellIndex, newStatus }) => {
        if (!gridState.categories[catIndex] || !gridState.categories[catIndex].cells[cellIndex]) return;
        
        let cell = gridState.categories[catIndex].cells[cellIndex];
        
        gridHistory.push({
            teamId,
            pointsToAward,
            catIndex,
            cellIndex,
            oldStatus: cell.status
        });

        if (newStatus !== 'free' && newStatus !== 'neutral' && newStatus !== 'failed') {
            if (teamId === 1 || teamId === 2) {
                gridState.teams[teamId].score += pointsToAward;
                io.emit('playSound', 'good');
            }
        }

        cell.status = newStatus;
        
        saveGrid();
        io.emit('gridStateUpdate', gridState);
        io.emit('hideGridQuestion');
    });

    // 5. Cofnięcie ostatnio zaznaczonego kafli z wstrzykiwaczem
    socket.on('undoGridAction', () => {
        if (gridHistory.length === 0) return;
        const lastAction = gridHistory.pop();
        
        if (lastAction.teamId === 1 || lastAction.teamId === 2) {
            if (lastAction.oldStatus !== 'free' && lastAction.oldStatus !== 'failed' && lastAction.oldStatus !== 'neutral') {
                gridState.teams[lastAction.teamId].score -= lastAction.pointsToAward;
            }
        }

        if (gridState.categories[lastAction.catIndex] && gridState.categories[lastAction.catIndex].cells[lastAction.cellIndex]) {
            gridState.categories[lastAction.catIndex].cells[lastAction.cellIndex].status = lastAction.oldStatus;
        }

        saveGrid();
        io.emit('gridStateUpdate', gridState);
    });

    socket.on('hideGridQuestion', () => {
        io.emit('hideGridQuestion');
    });

    socket.on('showGridCorrectAnswer', (ansText) => {
        io.emit('displayGridCorrectAnswer', ansText);
        io.emit('playSound', 'good');
    });

    // =============================
    //  FAMILIADA — Socket Events
    // =============================

    // Załadowanie losowego pytania
    socket.on('familiadaLoadQuestion', () => {
        // WYMUSZONE LADOWANIE Z DYSKU (LIVE) - BRAK CACHE!
        const dir = path.join(__dirname, 'Pytania_Familiada');
        let tryLoadedQuestions = [];
        if (fs.existsSync(dir)) {
            const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
            tryLoadedQuestions = files.flatMap(file => {
                try {
                    const content = fs.readFileSync(path.join(dir, file), 'utf8');
                    let parsed = JSON.parse(content);
                    return Array.isArray(parsed) ? parsed : [parsed];
                } catch(e) { return []; }
            });
            // Akceptuj tylko te obiekty, w których istnieje pytanie i lista odpowiedzi
            familiadaAllQuestions = tryLoadedQuestions.filter(q => q && (q.question || q.pytanie));
        }

        if (familiadaAllQuestions.length === 0) {
            socket.emit('familiadaError', 'Brak poprawnych pytań w folderze Pytania_Familiada/ !!!');
            return;
        }

        // Losuj pytanie
        const idx = Math.floor(Math.random() * familiadaAllQuestions.length);
        const q = familiadaAllQuestions[idx];

        familiadaState.currentQuestion = q.question || q.pytanie || "Błąd nazewnictwa pytania!";
        const pureAnswers = q.answers || q.warianty || q.odpowiedzi || [];

        familiadaState.answers = pureAnswers.map((a, i) => ({
            text: a.text || a.wariant || `Opcja ${i+1}`,
            points: a.points || a.punkty || 0,
            revealed: false
        }));
        familiadaState.mistakes = 0;

        saveFamiliada();
        io.emit('familiadaState', familiadaState);
    });

    // Odkrycie odpowiedzi
    socket.on('familiadaRevealAnswer', (index) => {
        if (familiadaState.answers[index] && !familiadaState.answers[index].revealed) {
            familiadaState.answers[index].revealed = true;
            const points = parseInt(familiadaState.answers[index].points) || 0;
            // Dodaj do puli przy odkryciu - bez resetu (Pula jest niezależna, można ją ręcznie przekazać)
            familiadaState.pointPool += points;
            
            saveFamiliada();
            io.emit('familiadaState', familiadaState);
            io.emit('playSound', 'good');
        }
    });

    socket.on('familiadaAddPoolToTeam', (side) => {
        const pool = familiadaState.pointPool;
        if (pool > 0) {
            if (side === 'left') {
                familiadaState.teamLeftScore += pool;
            } else if (side === 'right') {
                familiadaState.teamRightScore += pool;
            }
            familiadaState.pointPool = 0; // zerujemy z automatu.
            saveFamiliada();
            io.emit('familiadaState', familiadaState);
            io.emit('playSound', 'good');
        }
    });

    socket.on('familiadaAddPlayerToTeam', ({ id, name, side }) => {
        familiadaState.teamLeftPlayers = familiadaState.teamLeftPlayers.filter(p => p.id !== id);
        familiadaState.teamRightPlayers = familiadaState.teamRightPlayers.filter(p => p.id !== id);
        
        if (side === 'left') {
            familiadaState.teamLeftPlayers.push({ id, name });
        } else if (side === 'right') {
            familiadaState.teamRightPlayers.push({ id, name });
        }
        saveFamiliada();
        io.emit('familiadaState', familiadaState);
    });

    socket.on('familiadaResetPoolState', () => {
        familiadaState.pointPool = 0;
        saveFamiliada();
        io.emit('familiadaState', familiadaState);
    });

    // Aktualizacja stanu (punkty, nazwy drużyn, runda, gracze drużyn etc.)
    socket.on('familiadaUpdateState', (state) => {
        // Zachowaj odpowiedzi i pytanie, aktualizuj resztę
        familiadaState.teamLeftName = state.teamLeftName || familiadaState.teamLeftName;
        familiadaState.teamRightName = state.teamRightName || familiadaState.teamRightName;
        familiadaState.teamLeftScore = state.teamLeftScore !== undefined ? state.teamLeftScore : familiadaState.teamLeftScore;
        familiadaState.teamRightScore = state.teamRightScore !== undefined ? state.teamRightScore : familiadaState.teamRightScore;
        familiadaState.pointPool = state.pointPool !== undefined ? state.pointPool : familiadaState.pointPool;
        familiadaState.teamLeftPlayers = state.teamLeftPlayers || familiadaState.teamLeftPlayers;
        familiadaState.teamRightPlayers = state.teamRightPlayers || familiadaState.teamRightPlayers;
        familiadaState.mistakes = state.mistakes !== undefined ? state.mistakes : familiadaState.mistakes;
        familiadaState.round = state.round !== undefined ? state.round : familiadaState.round;
        saveFamiliada();
        io.emit('familiadaState', familiadaState);
    });

    // Pokaż/Ukryj planszę na OBS
    socket.on('familiadaShowBoard', () => {
        familiadaState.boardVisible = true;
        io.emit('familiadaShow');
    });

    socket.on('familiadaHideBoard', () => {
        familiadaState.boardVisible = false;
        io.emit('familiadaHide');
    });

    // Podświetlenie drużyny
    socket.on('familiadaHighlightTeam', (side) => {
        io.emit('familiadaHighlightTeam', side);
    });

    // Błąd drużyny
    socket.on('familiadaAddMistake', () => {
        if (familiadaState.mistakes < 3) {
            familiadaState.mistakes++;
            saveFamiliada();
            io.emit('familiadaState', familiadaState);
            io.emit('playSound', 'wrong');
        }
    });

    socket.on('familiadaResetMistakes', () => {
        familiadaState.mistakes = 0;
        familiadaState.pointPool = 0; // Resetuj pulę punktów
        saveFamiliada();
        io.emit('familiadaState', familiadaState);
    });

    socket.on('disconnect', () => {
        console.log('Klient odłączony:', socket.id);
    });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, async () => {
    console.log(`Serwer Teleturnieju działa na porcie http://localhost:${PORT}`);
    
    // Pre-cache obrazów z pytań gridowych w tle
    console.log('[IMG_CACHE] Rozpoczynam pre-cache obrazów...');
    await precacheAllImages('Pytania_Grid');
    console.log('[IMG_CACHE] Pre-cache zakończony.');
});
