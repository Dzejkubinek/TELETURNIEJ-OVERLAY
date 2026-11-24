// Wczytaj zmienne środowiskowe z .env (np. GROQ_API_KEY) — wbudowane w Node 20.12+/22, bez dodatkowych paczek
try {
    process.loadEnvFile(require('path').join(__dirname, '.env'));
} catch (e) {
    if (e.code !== 'ENOENT') console.warn('[ENV] Nie udało się wczytać .env:', e.message);
}
if (!process.env.GROQ_API_KEY) {
    console.warn('[ENV] Brak GROQ_API_KEY w .env — pytania z Open Trivia DB nie będą tłumaczone przez Groq AI.');
}

// Katalog stanu gier (testy ustawiają DATA_DIR na katalog tymczasowy, żeby nie nadpisywać prawdziwych danych)
const DATA_DIR = process.env.DATA_DIR || require('path').join(__dirname, 'data');
require('fs').mkdirSync(DATA_DIR, { recursive: true });

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const cors = require('cors');
const fs = require('fs');
const { ensureCached, precacheAllImages } = require('./lib/imageCache');
const triviaApi = require('./lib/triviaApi');
const multer = require('multer');

// Configure multer storage for Zgadnij mode
const storage = multer.diskStorage({
    destination: function (req, file, cb) {
        if (req.path.includes('upload-player')) {
            const dir = path.join(__dirname, 'public', 'players');
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            cb(null, dir);
        } else {
            const category = req.body.category || 'Bez kategorii';
            const dir = path.join(__dirname, 'public', 'sets', category);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            cb(null, dir);
        }
    },
    filename: function (req, file, cb) {
        const ext = path.extname(file.originalname);
        if (req.path.includes('upload-player')) {
            const name = req.body.name || 'unnamed';
            cb(null, `${name}${ext}`);
        } else {
            const owner = req.body.owner || 'unnamed';
            const description = req.body.description || '';
            const filename = description ? `${owner}__${description}${ext}` : `${owner}${ext}`;
            cb(null, filename);
        }
    }
});
const upload = multer({ storage: storage });

function scanPlayers() {
    const dir = path.join(__dirname, 'public', 'players');
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
    }
    const results = [];
    const list = fs.readdirSync(dir, { withFileTypes: true });
    list.forEach(file => {
        if (!file.isDirectory()) {
            const ext = path.extname(file.name).toLowerCase();
            if (['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext)) {
                const name = path.basename(file.name, ext);
                results.push({
                    name,
                    image: '/players/' + file.name
                });
            }
        }
    });
    return results;
}

function scanSets(dir, baseDir = '') {
    let results = [];
    if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        return results;
    }
    const list = fs.readdirSync(dir, { withFileTypes: true });
    list.forEach(file => {
        const relativePath = path.join(baseDir, file.name);
        const fullPath = path.join(dir, file.name);
        if (file.isDirectory()) {
            results = results.concat(scanSets(fullPath, relativePath));
        } else {
            const ext = path.extname(file.name).toLowerCase();
            if (['.png', '.jpg', '.jpeg', '.gif', '.webp'].includes(ext)) {
                const nameWithoutExt = path.basename(file.name, ext);
                let owner = nameWithoutExt;
                let description = '';
                if (nameWithoutExt.includes('__')) {
                    const parts = nameWithoutExt.split('__');
                    owner = parts[0];
                    description = parts[1];
                }
                let category = 'Bez kategorii';
                if (baseDir) {
                    category = baseDir.replace(/\\/g, '/');
                }
                results.push({
                    id: 'sets/' + relativePath.replace(/\\/g, '/'),
                    image: '/sets/' + relativePath.replace(/\\/g, '/'),
                    category,
                    owner,
                    description
                });
            }
        }
    });
    return results;
}

const ZGADNIJ_FILE = path.join(DATA_DIR, 'data_zgadnij.json');
let zgadnijState = {
    activeSetId: null,
    isSetVisible: false,
    customTitle: "Zgadnij czyj to zestaw?",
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

if (fs.existsSync(ZGADNIJ_FILE)) {
    try {
        zgadnijState = JSON.parse(fs.readFileSync(ZGADNIJ_FILE, 'utf8'));
    } catch (e) {
        console.error("Błąd przy ładowaniu zapisu Zgadnij. Startuję nową grę.", e);
    }
}

function saveZgadnij() {
    fs.writeFileSync(ZGADNIJ_FILE, JSON.stringify(zgadnijState, null, 2), 'utf8');
}

setInterval(() => {
    if (zgadnijState && zgadnijState.autoCycleHistory && zgadnijState.roundHistory && zgadnijState.roundHistory.length > 0) {
        const maxPage = Math.max(1, Math.ceil(zgadnijState.roundHistory.length / 5));
        zgadnijState.historyPage = ((zgadnijState.historyPage || 1) % maxPage) + 1;
        saveZgadnij();
        broadcastZgadnijState();
    }
}, 5000);

function recalculateZgadnijScores() {
    zgadnijState.scores = {};
    const currentPlayers = scanPlayers();
    currentPlayers.forEach(p => {
        zgadnijState.scores[p.name] = 0;
    });

    zgadnijState.roundHistory.forEach(round => {
        if (round.competitorLeft && round.guessLeft && round.owner) {
            if (round.guessLeft.toLowerCase() === round.owner.toLowerCase()) {
                zgadnijState.scores[round.competitorLeft] = (zgadnijState.scores[round.competitorLeft] || 0) + 1;
            }
        }
        if (round.competitorRight && round.guessRight && round.owner) {
            if (round.guessRight.toLowerCase() === round.owner.toLowerCase()) {
                zgadnijState.scores[round.competitorRight] = (zgadnijState.scores[round.competitorRight] || 0) + 1;
            }
        }
    });
}


const app = express();
const server = http.createServer(app);
const io = new Server(server, {
    cors: { origin: '*' }
});

app.use(cors());

// Optymalizacja serwowania statycznego i nagłówki cache dla przeglądarki i OBS
app.use((req, res, next) => {
    if (req.url.startsWith('/img_cache/') || req.url.startsWith('/Images/') || req.url.startsWith('/sounds/') || req.url.startsWith('/Sounds/')) {
        res.setHeader('Cache-Control', 'public, max-age=86400, immutable');
    } else if (req.url.endsWith('.css') || req.url.endsWith('.js')) {
        res.setHeader('Cache-Control', 'public, max-age=3600');
    }
    next();
});

app.use(express.static(path.join(__dirname, 'public'), { maxAge: '1h' }));

// Obsługa dźwięków oraz aliasów dźwiękowych
const SOUNDS_DIR = path.join(__dirname, 'Sound');
const SOUND_ALIASES = {
    'correct.mp3': 'good anwser.mp3',
    'good.mp3': 'good anwser.mp3',
    'whoosh.mp3': 'good anwser.mp3',
    'drumroll.mp3': 'Win.mp3',
    'win.mp3': 'Win.mp3'
};
app.use(['/sounds', '/Sounds'], (req, res, next) => {
    const requested = decodeURIComponent(req.path.replace(/^\//, ''));
    const target = SOUND_ALIASES[requested.toLowerCase()] || requested;
    const fullPath = path.join(SOUNDS_DIR, target);
    if (fs.existsSync(fullPath) && !fs.statSync(fullPath).isDirectory()) {
        return res.sendFile(fullPath);
    }
    next();
});
app.use(['/sounds', '/Sounds'], express.static(SOUNDS_DIR));
app.use(express.json());

// Przekierowania dla wygody
app.get('/dashboard', (req, res) => {
    res.redirect('/admin.html');
});
app.get('/admin', (req, res) => {
    res.redirect('/admin.html');
});
const PLAYERS_FILE = path.join(DATA_DIR, 'data_players.json');
const GRID_FILE = path.join(DATA_DIR, 'data_grid.json');
const FAMILIADA_FILE = path.join(DATA_DIR, 'data_familiada.json');
let players = {};

function syncAndGetPlayers() {
    const scanned = scanPlayers();
    let playersData = {};
    if (fs.existsSync(PLAYERS_FILE)) {
        try {
            playersData = JSON.parse(fs.readFileSync(PLAYERS_FILE, 'utf8'));
        } catch (e) {
            console.error("Error reading PLAYERS_FILE", e);
        }
    }

    const merged = {};
    scanned.forEach(sp => {
        const key = sp.name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        const existing = playersData[key] || {};
        merged[key] = {
            id: key,
            name: sp.name,
            image: sp.image,
            points: existing.points !== undefined ? existing.points : 0,
            lives: existing.lives !== undefined ? existing.lives : 3,
            team: existing.team !== undefined ? existing.team : 0,
            visible: existing.visible !== false // default true
        };
    });

    players = merged;
    savePlayers();
    return merged;
}

// Synchronizacja przy starcie serwera
syncAndGetPlayers();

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
    multiplier: 1,
    currentQuestion: null,
    answers: [],
    boardVisible: false,
    pointPool: 0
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

const GORACE_KRZESLO_FILE = path.join(DATA_DIR, 'data_gorace_krzeslo.json');
let goraceKrzesloState = {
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
    usedPhrases: [],
    loser: null,
    overlayVisible: true
};

if (fs.existsSync(GORACE_KRZESLO_FILE)) {
    try {
        goraceKrzesloState = JSON.parse(fs.readFileSync(GORACE_KRZESLO_FILE, 'utf8'));
        // Kara za PAS nie może przetrwać restartu serwera (inaczej przyciski zostałyby zablokowane)
        goraceKrzesloState.isSkipping = false;
        goraceKrzesloState.skippedPhrase = null;
    } catch (e) {
        console.error("Błąd przy ładowaniu zapisu Gorącego Krzesła.", e);
    }
}

let gkSkipToken = 0;

function saveGoraceKrzeslo() {
    fs.writeFileSync(GORACE_KRZESLO_FILE, JSON.stringify(goraceKrzesloState, null, 2), 'utf8');
}

function loadGoraceKrzeslaCategories() {
    let file = path.join(__dirname, 'Pytania_Gorace_Krzesla', 'hasla.json');
    if (!fs.existsSync(file)) {
        file = path.join(__dirname, 'Pytania_Gorace_Krzesla', 'Archive', 'hasla.json');
    }
    if (fs.existsSync(file)) {
        try {
            return JSON.parse(fs.readFileSync(file, 'utf8'));
        } catch(e) {
            console.error('Błąd czytania haseł Gorące Krzesła', e);
        }
    }
    return {};
}

function drawNextPhrase(categoryName) {
    const categories = loadGoraceKrzeslaCategories();
    const pool = categories[categoryName] || [];
    if (pool.length === 0) return "Brak haseł w kategorii";

    const getPhraseKey = (p) => (typeof p === 'object' && p !== null) ? (p.text || p.haslo || JSON.stringify(p)) : p;

    const available = pool.filter(p => !goraceKrzesloState.usedPhrases.includes(getPhraseKey(p)));
    if (available.length === 0) {
        goraceKrzesloState.usedPhrases = [];
        const drawn = pool[Math.floor(Math.random() * pool.length)];
        goraceKrzesloState.usedPhrases.push(getPhraseKey(drawn));
        return drawn;
    }
    const drawn = available[Math.floor(Math.random() * available.length)];
    goraceKrzesloState.usedPhrases.push(getPhraseKey(drawn));
    return drawn;
}

function setDrawnPhrase(drawn) {
    if (typeof drawn === 'object' && drawn !== null) {
        goraceKrzesloState.currentPhrase = drawn.text || drawn.haslo || '';
        goraceKrzesloState.currentImage = drawn.image || drawn.img || drawn.img_url || null;
    } else {
        goraceKrzesloState.currentPhrase = drawn || '';
        goraceKrzesloState.currentImage = null;
    }
}

function checkMissingImage(filename, qId) {
    if (!filename) return;
    if (filename.startsWith('http://') || filename.startsWith('https://')) {
        // Obraz zewnętrzny - obsługiwany przez imageCache
        return;
    }
    const cleanName = filename.replace('img:', '').replace(/^(\/)?img_cache\//, '').replace(/^\//, '');
    const imgPath = path.join(__dirname, 'public', 'img_cache', cleanName);
    if (!fs.existsSync(imgPath)) {
        const logsDir = path.join(__dirname, 'logs');
        if (!fs.existsSync(logsDir)) fs.mkdirSync(logsDir, { recursive: true });
        const txtPath = path.join(logsDir, 'missing_images.txt');
        const content = fs.existsSync(txtPath) ? fs.readFileSync(txtPath, 'utf8') : '';
        if (!content.includes(cleanName)) {
            fs.appendFileSync(txtPath, cleanName + '\n');
            console.warn(`Brak obrazka lokalnego! Zapisano do logs/missing_images.txt: ${cleanName}`);
        }
    }
}

function verifyImages(questions) {
    questions.forEach(q => {
        if (q.img_url) checkMissingImage(q.img_url, q.id);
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

function loadAllJsonQuestionsFromDir(dirPath) {
    let questionsData = [];
    let allParsedQuestions = [];
    function scanDir(d) {
        if (!fs.existsSync(d)) return;
        const entries = fs.readdirSync(d, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(d, entry.name);
            if (entry.isDirectory()) {
                scanDir(fullPath);
            } else if (entry.name.endsWith('.json')) {
                try {
                    const content = fs.readFileSync(fullPath, 'utf8');
                    let parsed = JSON.parse(content);
                    if (!Array.isArray(parsed)) parsed = [parsed];
                    questionsData.push({ file: entry.name, path: fullPath, data: parsed });
                    allParsedQuestions.push(...parsed);
                } catch (e) {
                    questionsData.push({ file: entry.name, path: fullPath, error: 'Błąd parsowania JSON' });
                }
            }
        }
    }
    scanDir(dirPath);
    return { questionsData, allParsedQuestions };
}

app.get('/api/questions', (req, res) => {
    const dir = path.join(__dirname, 'Pytania');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    try {
        const { questionsData, allParsedQuestions } = loadAllJsonQuestionsFromDir(dir);
        verifyImages(allParsedQuestions);
        res.json({ files: questionsData, allLoadedQuestions: allParsedQuestions });
    } catch (err) {
        res.status(500).json({ error: 'Błąd odczytu folderu z pytaniami' });
    }
});

// Endpoint dla kategorii Open Trivia DB
app.get('/api/trivia-categories', (req, res) => {
    res.json({ categories: triviaApi.TRIVIA_CATEGORIES });
});

// Endpoint do losowania i tłumaczenia pytania przez Open Trivia DB + Groq LLM
app.post('/api/draw-trivia', async (req, res) => {
    try {
        const { categoryId, difficulty } = req.body || {};
        const question = await triviaApi.drawAndTranslate({ categoryId, difficulty });
        usedQuestions.add(question.id);
        io.emit('usedQuestionsUpdate', Array.from(usedQuestions));
        res.json({ success: true, question });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Endpoint kategorii pytań ze zdjęciami
app.get('/api/image-categories', (req, res) => {
    const dir = path.join(__dirname, 'Pytania');
    const { allParsedQuestions } = loadAllJsonQuestionsFromDir(dir);
    const imgQ = allParsedQuestions.filter(q => q.img_url || q.image || q.zdjecie);
    const catCounts = {};
    imgQ.forEach(q => {
        const c = q.kategoria || 'Inne';
        catCounts[c] = (catCounts[c] || 0) + 1;
    });
    res.json({ categories: catCounts, total: imgQ.length });
});

// Endpoint do losowania pytania ze zdjęciem
app.post('/api/draw-image-question', async (req, res) => {
    try {
        const { kategoria = 'Wszystko', trudnosc = 'Wszystkie' } = req.body || {};
        const { allParsedQuestions } = loadAllJsonQuestionsFromDir(path.join(__dirname, 'Pytania'));
        const imagePool = allParsedQuestions.filter(q => q.img_url || q.image || q.zdjecie);
        let available = imagePool.filter(q =>
            !usedQuestions.has(q.id) &&
            (kategoria === 'Wszystko' || q.kategoria === kategoria) &&
            (trudnosc === 'Wszystkie' || !trudnosc || q.trudnosc === trudnosc)
        );
        if (available.length === 0 && trudnosc !== 'Wszystkie') {
            available = imagePool.filter(q =>
                !usedQuestions.has(q.id) &&
                (kategoria === 'Wszystko' || q.kategoria === kategoria)
            );
        }
        if (available.length === 0) {
            return res.status(404).json({ success: false, error: 'Brak dostępnych pytań ze zdjęciem' });
        }
        const drawnQuestion = available[Math.floor(Math.random() * available.length)];
        usedQuestions.add(drawnQuestion.id);
        io.emit('usedQuestionsUpdate', Array.from(usedQuestions));
        if (drawnQuestion.img_url) {
            const localFile = path.join(__dirname, 'public', drawnQuestion.img_url);
            if (!fs.existsSync(localFile) && drawnQuestion.remote_url) {
                try {
                    drawnQuestion.img_url = await ensureCached(drawnQuestion.remote_url, drawnQuestion.id);
                } catch (e) {}
            }
        }
        res.json({ success: true, question: drawnQuestion });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Endpoint dedykowany dla Trybu Siatki (Pytania Otwarte i Zdjęcia)
app.get('/api/grid-questions', (req, res) => {
    const dir = path.join(__dirname, 'Pytania_Grid');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    try {
        const { questionsData, allParsedQuestions } = loadAllJsonQuestionsFromDir(dir);
        verifyImages(allParsedQuestions);
        res.json({ files: questionsData, allLoadedQuestions: allParsedQuestions });
    } catch (err) {
        res.status(500).json({ error: 'Błąd odczytu folderu z pytaniami siatki' });
    }
});

// Endpoint dedykowany dla Familiady
app.get('/api/familiada-questions', (req, res) => {
    const dir = path.join(__dirname, 'Pytania_Familiada');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    try {
        const { questionsData, allParsedQuestions } = loadAllJsonQuestionsFromDir(dir);
        verifyImages(allParsedQuestions);
        familiadaAllQuestions = allParsedQuestions;
        res.json({ files: questionsData, allLoadedQuestions: allParsedQuestions });
    } catch (err) {
        res.status(500).json({ error: 'Błąd odczytu folderu z pytaniami familiady' });
    }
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

function broadcastZgadnijState() {
    io.emit('zgadnijStateUpdate', {
        state: zgadnijState,
        players: Object.values(players),
        sets: scanSets(path.join(__dirname, 'public', 'sets'))
    });
}

function broadcastGoraceKrzesloState() {
    io.emit('goraceKrzesloStateUpdate', {
        state: goraceKrzesloState,
        players: Object.values(players),
        globalPlayers: players,
        categories: loadGoraceKrzeslaCategories()
    });
}

app.get('/gorace-krzeslo', (req, res) => {
    res.redirect('/gorace-krzeslo-admin.html');
});
app.get('/gorace-krzeslo-admin', (req, res) => {
    res.redirect('/gorace-krzeslo-admin.html');
});
app.get('/api/gorace-krzeslo-categories', (req, res) => {
    res.json(loadGoraceKrzeslaCategories());
});

app.post('/api/zgadnij/upload-player', upload.single('image'), (req, res) => {
    // Synchronizuj graczy po dodaniu nowego
    syncAndGetPlayers();
    io.emit('stateUpdate', players);
    io.emit('zgadnijStateUpdate', {
        state: zgadnijState,
        players: Object.values(players),
        sets: scanSets(path.join(__dirname, 'public', 'sets'))
    });
    res.json({ success: true, message: 'Gracz dodany pomyślnie' });
});

app.post('/api/zgadnij/upload-set', upload.single('image'), (req, res) => {
    res.json({ success: true, message: 'Zestaw dodany pomyślnie' });
});

io.on('connection', (socket) => {
    console.log('Nowe połączenie:', socket.id);

    socket.emit('stateUpdate', players);
    socket.emit('usedQuestionsUpdate', Array.from(usedQuestions));
    socket.emit('gridStateUpdate', gridState);
    socket.emit('familiadaState', familiadaState);
    socket.emit('zgadnijStateUpdate', {
        state: zgadnijState,
        players: Object.values(players),
        sets: scanSets(path.join(__dirname, 'public', 'sets'))
    });
    socket.emit('goraceKrzesloStateUpdate', {
        state: goraceKrzesloState,
        players: Object.values(players),
        globalPlayers: players,
        categories: loadGoraceKrzeslaCategories()
    });

    socket.on('requestState', () => {
        socket.emit('stateUpdate', players);
        socket.emit('usedQuestionsUpdate', Array.from(usedQuestions));
        socket.emit('gridStateUpdate', gridState);
        socket.emit('familiadaState', familiadaState);
        socket.emit('zgadnijStateUpdate', {
            state: zgadnijState,
            players: Object.values(players),
            sets: scanSets(path.join(__dirname, 'public', 'sets'))
        });
        socket.emit('goraceKrzesloStateUpdate', {
            state: goraceKrzesloState,
            players: Object.values(players),
            globalPlayers: players,
            categories: loadGoraceKrzeslaCategories()
        });
    });

    socket.on('zgadnijRequestState', () => {
        socket.emit('zgadnijStateUpdate', {
            state: zgadnijState,
            players: Object.values(players),
            sets: scanSets(path.join(__dirname, 'public', 'sets'))
        });
    });

    socket.on('zgadnijSetActiveSet', (setId) => {
        zgadnijState.activeSetId = setId;
        // Widoczność w OBS bez zmian — nowy zestaw zostaje na ekranie i od razu jest rozmyty
        zgadnijState.isRevealed = false;
        zgadnijState.showAnswers = false; // also hide answers for the new set by default
        zgadnijState.isBlurred = true;
        zgadnijState.activeResponder = null;
        saveZgadnij();
        broadcastZgadnijState();
    });

    socket.on('zgadnijSetObsVisibility', (visible) => {
        zgadnijState.isSetVisible = visible;
        if (visible) {
            zgadnijState.isBlurred = false;
        } else {
            zgadnijState.isBlurred = true;
        }
        saveZgadnij();
        broadcastZgadnijState();
    });

    socket.on('zgadnijSetBlur', (blurred) => {
        zgadnijState.isBlurred = blurred;
        saveZgadnij();
        broadcastZgadnijState();
    });

    socket.on('zgadnijSetCustomTitle', (title) => {
        zgadnijState.customTitle = title;
        saveZgadnij();
        broadcastZgadnijState();
    });

    socket.on('zgadnijSetHistoryPage', (page) => {
        zgadnijState.historyPage = Math.max(1, parseInt(page) || 1);
        saveZgadnij();
        broadcastZgadnijState();
    });

    socket.on('zgadnijToggleAutoCycle', () => {
        zgadnijState.autoCycleHistory = !zgadnijState.autoCycleHistory;
        saveZgadnij();
        broadcastZgadnijState();
    });

    socket.on('zgadnijSetCompetitor', ({ side, name }) => {
        if (side === 'left' || side === 'right') {
            zgadnijState.competitors[side] = name;
            zgadnijState.guesses[side] = null;
            saveZgadnij();
            broadcastZgadnijState();
        }
    });

    socket.on('zgadnijSetGuess', ({ side, name }) => {
        if (side === 'left' || side === 'right') {
            zgadnijState.guesses[side] = name;
            saveZgadnij();
            broadcastZgadnijState();
        }
    });

    socket.on('zgadnijRevealOwner', () => {
        const sets = scanSets(path.join(__dirname, 'public', 'sets'));
        const activeSet = sets.find(s => s.id === zgadnijState.activeSetId);
        
        if (activeSet) {
            zgadnijState.roundHistory.push({
                setId: activeSet.id,
                image: activeSet.image,
                category: activeSet.category,
                owner: activeSet.owner,
                description: activeSet.description,
                competitorLeft: zgadnijState.competitors.left,
                competitorRight: zgadnijState.competitors.right,
                guessLeft: zgadnijState.guesses.left,
                guessRight: zgadnijState.guesses.right,
                isRevealed: true
            });
            
            if (!zgadnijState.playedSets.includes(activeSet.id)) {
                zgadnijState.playedSets.push(activeSet.id);
            }
            
            zgadnijState.isSetVisible = true;
            zgadnijState.isBlurred = false;
            
            recalculateZgadnijScores();
            saveZgadnij();
            broadcastZgadnijState();
            
            // We no longer reveal the answer immediately or play the sound here
        }
    });

    socket.on('zgadnijToggleAnswers', () => {
        zgadnijState.showAnswers = !zgadnijState.showAnswers;
        if (zgadnijState.showAnswers) {
            // Check if anyone was right to play the sound
            const sets = scanSets(path.join(__dirname, 'public', 'sets'));
            const activeSet = sets.find(s => s.id === zgadnijState.activeSetId);
            if (activeSet) {
                let hasCorrect = false;
                if (zgadnijState.guesses.left && zgadnijState.guesses.left.toLowerCase() === activeSet.owner.toLowerCase()) hasCorrect = true;
                if (zgadnijState.guesses.right && zgadnijState.guesses.right.toLowerCase() === activeSet.owner.toLowerCase()) hasCorrect = true;
                
                if (hasCorrect) {
                    io.emit('zgadnijSoundTriggered', { type: 'correct' });
                } else {
                    io.emit('zgadnijSoundTriggered', { type: 'reveal' });
                }
            }
        }
        saveZgadnij();
        broadcastZgadnijState();
    });

    socket.on('zgadnijTogglePoints', () => {
        zgadnijState.showPoints = !zgadnijState.showPoints;
        saveZgadnij();
        broadcastZgadnijState();
    });

    socket.on('zgadnijEditRoundHistory', ({ roundIndex, guessLeft, guessRight }) => {
        if (zgadnijState.roundHistory[roundIndex]) {
            zgadnijState.roundHistory[roundIndex].guessLeft = guessLeft;
            zgadnijState.roundHistory[roundIndex].guessRight = guessRight;
            recalculateZgadnijScores();
            saveZgadnij();
            broadcastZgadnijState();
        }
    });

    socket.on('zgadnijDeleteRoundHistory', (roundIndex) => {
        if (zgadnijState.roundHistory[roundIndex]) {
            zgadnijState.roundHistory.splice(roundIndex, 1);
            recalculateZgadnijScores();
            saveZgadnij();
            broadcastZgadnijState();
        }
    });

    socket.on('zgadnijRollResponder', () => {
        const options = [];
        if (zgadnijState.competitors.left) options.push(zgadnijState.competitors.left);
        if (zgadnijState.competitors.right) options.push(zgadnijState.competitors.right);
        
        if (options.length > 0) {
            const winner = options[Math.floor(Math.random() * options.length)];
            zgadnijState.activeResponder = winner;
            saveZgadnij();
            broadcastZgadnijState();
            io.emit('zgadnijResponderRolled', winner);
            io.emit('zgadnijSoundTriggered', { type: 'roll' });

            setTimeout(() => {
                if (zgadnijState.activeResponder === winner) {
                    zgadnijState.activeResponder = null;
                    broadcastZgadnijState();
                }
            }, 5000);
        }
    });

    socket.on('zgadnijUpdateScore', ({ playerName, amount }) => {
        zgadnijState.scores[playerName] = (zgadnijState.scores[playerName] || 0) + amount;
        saveZgadnij();
        
        const key = playerName.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        if (players[key]) {
            players[key].points = (players[key].points || 0) + amount;
            savePlayers();
            io.emit('stateUpdate', players);
        }
        
        broadcastZgadnijState();
    });

    socket.on('zgadnijRescanFiles', () => {
        syncAndGetPlayers();
        io.emit('stateUpdate', players);
        broadcastZgadnijState();
        broadcastGoraceKrzesloState();
    });

    socket.on('togglePlayerVisibility', (playerId) => {
        if (players[playerId]) {
            players[playerId].visible = players[playerId].visible !== false ? false : true;
            savePlayers();
            io.emit('stateUpdate', players);
            broadcastZgadnijState();
            broadcastGoraceKrzesloState();
        }
    });

    socket.on('zgadnijResetGame', () => {
        zgadnijState.activeSetId = null;
        zgadnijState.isSetVisible = false;
        zgadnijState.competitors = { left: null, right: null };
        zgadnijState.guesses = { left: null, right: null };
        zgadnijState.scores = {};
        zgadnijState.roundHistory = [];
        zgadnijState.isRevealed = false;
        zgadnijState.isBlurred = true;
        zgadnijState.activeResponder = null;
        zgadnijState.playedSets = [];
        recalculateZgadnijScores();
        saveZgadnij();
        broadcastZgadnijState();
    });

    socket.on('zgadnijUpdateAudioSettings', ({ enabled, volume }) => {
        zgadnijState.soundEnabled = enabled;
        zgadnijState.soundVolume = volume;
        saveZgadnij();
        broadcastZgadnijState();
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
        const img = players[id] ? players[id].image : '/Images/logo.png';
        let pObj = { id, name, image: img };
        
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
        io.emit('showQuestion', questionData);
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
        io.emit('showQuestion', drawnQuestion);

        if (drawnQuestion.audio) {
            io.emit('playCustomSound', drawnQuestion.audio);
        }

        // Zwróć informację włącznie o tym wyciągniętym pytaniu, np by admin je sobie pokazał by wiedzieć co jest poprawnie
        socket.emit('questionDrawn', drawnQuestion);
    });

    // Losowanie pytania z Open Trivia DB i tłumaczenie przez Groq AI
    socket.on('drawQuestionFromApi', async ({ categoryId = 0, difficulty = 'Wszystkie', autoShow = true } = {}) => {
        try {
            const drawnQuestion = await triviaApi.drawAndTranslate({ categoryId, difficulty });
            usedQuestions.add(drawnQuestion.id);
            io.emit('usedQuestionsUpdate', Array.from(usedQuestions));

            if (autoShow) {
                io.emit('showQuestion', drawnQuestion);
            }

            // Zwróć pytanie do panelu admina
            socket.emit('questionDrawn', drawnQuestion);
        } catch (err) {
            console.error('[TRIVIA_API] Błąd losowania z API:', err);
            socket.emit('drawError', `Błąd pobierania pytania z API: ${err.message}`);
        }
    });

    // Losowanie pytania ze zdjęciem
    socket.on('drawImageQuestion', async ({ kategoria = 'Wszystko', trudnosc = 'Wszystkie', autoShow = true } = {}) => {
        try {
            const { allParsedQuestions } = loadAllJsonQuestionsFromDir(path.join(__dirname, 'Pytania'));
            const imagePool = allParsedQuestions.filter(q => q.img_url || q.image || q.zdjecie);

            let available = imagePool.filter(q =>
                !usedQuestions.has(q.id) &&
                (kategoria === 'Wszystko' || q.kategoria === kategoria) &&
                (trudnosc === 'Wszystkie' || !trudnosc || q.trudnosc === trudnosc)
            );

            if (available.length === 0 && trudnosc !== 'Wszystkie') {
                available = imagePool.filter(q =>
                    !usedQuestions.has(q.id) &&
                    (kategoria === 'Wszystko' || q.kategoria === kategoria)
                );
            }

            if (available.length === 0) {
                socket.emit('drawError', 'Brak pytań ze zdjęciem w tej kategorii (lub wszystkie zostały zużyte)!');
                return;
            }

            const randomIndex = Math.floor(Math.random() * available.length);
            const drawnQuestion = available[randomIndex];

            usedQuestions.add(drawnQuestion.id);
            io.emit('usedQuestionsUpdate', Array.from(usedQuestions));

            if (drawnQuestion.img_url) {
                const localFile = path.join(__dirname, 'public', drawnQuestion.img_url);
                if (!fs.existsSync(localFile) && drawnQuestion.remote_url) {
                    try {
                        drawnQuestion.img_url = await ensureCached(drawnQuestion.remote_url, drawnQuestion.id);
                    } catch (e) {
                        console.error('[IMG_CACHE] Błąd:', e.message);
                    }
                }
            }

            if (autoShow) {
                io.emit('showQuestion', drawnQuestion);
            }

            socket.emit('questionDrawn', drawnQuestion);
        } catch (err) {
            console.error('[IMAGE_QUESTION] Błąd losowania:', err);
            socket.emit('drawError', `Błąd losowania pytania ze zdjęciem: ${err.message}`);
        }
    });

    // Resetowanie pamięci użytych pytań z panelu admina
    socket.on('resetUsedQuestions', () => {
        usedQuestions.clear();
        triviaApi.clearUsed?.();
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

        // Do wyrenderowania obróbki pola zwycięzcy na Nakładce OBS wysyłamy ID i nazwę
        io.emit('runPlayerRoulette', {
            winnerId: winner.id,
            winnerName: winner.name,
            totalPlayers: playerList.length,
            playersListIds: playerList.map(p => p.id)
        });
        io.emit('playSound', 'win');
    });

    // Podświetlenie gracza (np. wywołanie do odpowiedzi 1 z 10)
    socket.on('playerHighlighted', (playerId) => {
        io.emit('playerHighlighted', playerId);
    });

    // GRID 5x5 Odpowiedź na OBS
    socket.on('showGridCorrectAnswer', (ansText) => {
        io.emit('showGridCorrectAnswerToOBS', ansText);
        io.emit('playSound', 'good');
    });

    socket.on('markGridQuestionsUsed', (questions) => {
        if (Array.isArray(questions)) {
            questions.forEach(q => usedQuestions.add(q));
            io.emit('usedQuestionsUpdate', Array.from(usedQuestions));
        }
    });

    // Pokaż poprawną odpowiedź (Tryb 1)
    socket.on('showCorrectAnswerClassic', (letter) => {
        io.emit('showCorrectAnswerClassic', letter);
        io.emit('highlightCorrectAnswer', letter);
        io.emit('playSound', 'good'); // Dodatkowo dźwięk wygranej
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

    // =============================
    //  FAMILIADA — Socket Events
    // =============================

    // Załadowanie losowego pytania
    socket.on('familiadaLoadQuestion', () => {
        // WYMUSZONE LADOWANIE Z DYSKU (LIVE) - REKURENCYJNIE!
        const dir = path.join(__dirname, 'Pytania_Familiada');
        let tryLoadedQuestions = [];
        
        function readFamiliadaFiles(d) {
            if (!fs.existsSync(d)) return;
            const entries = fs.readdirSync(d, { withFileTypes: true });
            entries.forEach(entry => {
                const fullPath = path.join(d, entry.name);
                if (entry.isDirectory()) {
                    readFamiliadaFiles(fullPath);
                } else if (entry.name.endsWith('.json')) {
                    try {
                        const content = fs.readFileSync(fullPath, 'utf8');
                        let parsed = JSON.parse(content);
                        if (Array.isArray(parsed)) tryLoadedQuestions.push(...parsed);
                        else tryLoadedQuestions.push(parsed);
                    } catch(e) {}
                }
            });
        }
        
        readFamiliadaFiles(dir);
        // Akceptuj tylko te obiekty, w których istnieje pytanie i lista odpowiedzi
        familiadaAllQuestions = tryLoadedQuestions.filter(q => q && (q.question || q.pytanie));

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
            const mult = parseInt(familiadaState.multiplier) || 1;
            // Dodaj do puli przy odkryciu z uwzględnieniem mnożnika rundy
            familiadaState.pointPool += points * mult;
            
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
        familiadaState.multiplier = state.multiplier !== undefined ? state.multiplier : (familiadaState.round >= 4 ? 3 : (familiadaState.round === 3 ? 2 : 1));
        saveFamiliada();
        io.emit('familiadaState', familiadaState);
    });

    // Pokaż/Ukryj planszę na OBS
    // Overlay czyta boardVisible ze stanu — trzeba rozesłać cały stan, samo zdarzenie nie wystarczy
    socket.on('familiadaShowBoard', () => {
        familiadaState.boardVisible = true;
        saveFamiliada();
        io.emit('familiadaState', familiadaState);
    });

    socket.on('familiadaHideBoard', () => {
        familiadaState.boardVisible = false;
        saveFamiliada();
        io.emit('familiadaState', familiadaState);
    });

    // Dźwięki wywoływane z paneli (np. FANFARY w panelu głównym, potwierdzenie w edytorze) -> odtwarzacz audio.html w OBS
    socket.on('playSound', (type) => {
        if (typeof type === 'string' && /^[\w-]{1,32}$/.test(type)) io.emit('playSound', type);
    });
    socket.on('playCustomSound', (filename) => {
        // Tylko nazwa pliku z folderu Sound (bez ścieżek)
        if (typeof filename === 'string' && /^[\w .()-]{1,100}\.(mp3|wav|ogg)$/i.test(filename)) io.emit('playCustomSound', filename);
    });

    // Podświetlenie drużyny
    socket.on('familiadaHighlightTeam', (side) => {
        io.emit('familiadaHighlightTeam', side);
        io.emit('familiadaHighlight', side);
    });

    // Błąd drużyny
    socket.on('familiadaAddMistake', () => {
        if (familiadaState.mistakes < 3) {
            familiadaState.mistakes++;
            saveFamiliada();
            io.emit('familiadaMistakeTriggered', { count: familiadaState.mistakes });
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

    // =============================
    //  GORĄCE KRZESŁO — Socket Events
    // =============================
    socket.on('goraceKrzesloRequestState', () => {
        broadcastGoraceKrzesloState();
    });

    socket.on('goraceKrzesloSetupDuel', ({ playerA, playerB, roundTimeLimit, resetTimerOnSkip, category }) => {
        if (playerA) goraceKrzesloState.playerA = playerA;
        if (playerB) goraceKrzesloState.playerB = playerB;
        if (roundTimeLimit) goraceKrzesloState.roundTimeLimit = parseInt(roundTimeLimit) || 30;
        if (resetTimerOnSkip !== undefined) goraceKrzesloState.resetTimerOnSkip = !!resetTimerOnSkip;
        if (category) goraceKrzesloState.selectedCategory = category;
        
        goraceKrzesloState.timerA = goraceKrzesloState.roundTimeLimit;
        goraceKrzesloState.timerB = goraceKrzesloState.roundTimeLimit;
        goraceKrzesloState.currentTimer = goraceKrzesloState.roundTimeLimit;
        goraceKrzesloState.phase = 'setup';
        goraceKrzesloState.loser = null;
        goraceKrzesloState.timerRunning = false;
        
        saveGoraceKrzeslo();
        broadcastGoraceKrzesloState();
    });

    socket.on('goraceKrzesloStartRound', () => {
        goraceKrzesloState.phase = 'active';
        goraceKrzesloState.timerRunning = true;
        goraceKrzesloState.activeTurn = 'A';
        goraceKrzesloState.loser = null;
        goraceKrzesloState.isSkipping = false;
        goraceKrzesloState.skippedPhrase = null;
        goraceKrzesloState.timerA = goraceKrzesloState.roundTimeLimit;
        goraceKrzesloState.timerB = goraceKrzesloState.roundTimeLimit;
        goraceKrzesloState.currentTimer = goraceKrzesloState.roundTimeLimit;
        setDrawnPhrase(drawNextPhrase(goraceKrzesloState.selectedCategory));
        
        saveGoraceKrzeslo();
        broadcastGoraceKrzesloState();
        io.emit('playSound', 'good');
    });

    socket.on('goraceKrzesloPassTurn', () => {
        if (goraceKrzesloState.phase !== 'active' || goraceKrzesloState.isSkipping) return;
        
        // Zgadł / Przekaż turę: losuj nowe hasło, zmień turę A<->B, zostaw timer następnego gracza z jego zapisanym czasem
        setDrawnPhrase(drawNextPhrase(goraceKrzesloState.selectedCategory));
        goraceKrzesloState.activeTurn = goraceKrzesloState.activeTurn === 'A' ? 'B' : 'A';
        goraceKrzesloState.currentTimer = goraceKrzesloState.activeTurn === 'A' ? goraceKrzesloState.timerA : goraceKrzesloState.timerB;
        
        saveGoraceKrzeslo();
        broadcastGoraceKrzesloState();
        io.emit('playSound', 'good');
    });

    socket.on('goraceKrzesloSkipPhrase', () => {
        if (goraceKrzesloState.phase !== 'active' || goraceKrzesloState.isSkipping) return;
        
        // Pomiń hasło (kara 2 sekundy z ujawnioną odpowiedzią na ekranie, czas gracza DALEJ BIEGNIE)
        goraceKrzesloState.isSkipping = true;
        goraceKrzesloState.skippedPhrase = goraceKrzesloState.currentPhrase;
        const skipToken = ++gkSkipToken;

        io.emit('playSound', 'wrong');
        saveGoraceKrzeslo();
        broadcastGoraceKrzesloState();

        setTimeout(() => {
            // Ignoruj przeterminowany timeout (np. reset/nowa runda w trakcie 2 s)
            if (skipToken !== gkSkipToken || !goraceKrzesloState.isSkipping) return;
            if (goraceKrzesloState.phase === 'active') {
                goraceKrzesloState.isSkipping = false;
                goraceKrzesloState.skippedPhrase = null;
                setDrawnPhrase(drawNextPhrase(goraceKrzesloState.selectedCategory));
                
                if (goraceKrzesloState.resetTimerOnSkip) {
                    if (goraceKrzesloState.activeTurn === 'A') {
                        goraceKrzesloState.timerA = goraceKrzesloState.roundTimeLimit;
                    } else {
                        goraceKrzesloState.timerB = goraceKrzesloState.roundTimeLimit;
                    }
                }
                goraceKrzesloState.currentTimer = goraceKrzesloState.activeTurn === 'A' ? goraceKrzesloState.timerA : goraceKrzesloState.timerB;
                
                saveGoraceKrzeslo();
                broadcastGoraceKrzesloState();
            } else {
                goraceKrzesloState.isSkipping = false;
                goraceKrzesloState.skippedPhrase = null;
            }
        }, 2000);
    });

    socket.on('goraceKrzesloPauseTimer', () => {
        goraceKrzesloState.timerRunning = !goraceKrzesloState.timerRunning;
        saveGoraceKrzeslo();
        broadcastGoraceKrzesloState();
    });

    socket.on('goraceKrzesloResetGame', () => {
        goraceKrzesloState.phase = 'setup';
        goraceKrzesloState.timerRunning = false;
        goraceKrzesloState.loser = null;
        goraceKrzesloState.isSkipping = false;
        goraceKrzesloState.skippedPhrase = null;
        goraceKrzesloState.timerA = goraceKrzesloState.roundTimeLimit;
        goraceKrzesloState.timerB = goraceKrzesloState.roundTimeLimit;
        goraceKrzesloState.currentTimer = goraceKrzesloState.roundTimeLimit;
        goraceKrzesloState.currentPhrase = '';
        goraceKrzesloState.currentImage = null;
        saveGoraceKrzeslo();
        broadcastGoraceKrzesloState();
    });

    socket.on('goraceKrzesloToggleOverlay', (visible) => {
        goraceKrzesloState.overlayVisible = visible !== undefined ? visible : !goraceKrzesloState.overlayVisible;
        saveGoraceKrzeslo();
        broadcastGoraceKrzesloState();
    });

    socket.on('disconnect', () => {
        console.log('Klient odłączony:', socket.id);
    });
});

// ===== MODUŁY GIER (samodzielne, łączy je tylko wspólna pula graczy) =====
const gameContext = {
    app,
    io,
    dataDir: DATA_DIR,
    getPlayers: () => players,
    savePlayers
};
require('./games/muzyka')(gameContext);

const PORT = process.env.PORT || 3000;
server.listen(PORT, async () => {
    console.log(`Serwer Teleturnieju działa na porcie http://localhost:${PORT}`);
    
    // Pętla timera Gorącego Krzesła (1s tick)
    setInterval(() => {
        if (goraceKrzesloState.timerRunning && goraceKrzesloState.phase === 'active') {
            if (goraceKrzesloState.activeTurn === 'A') {
                if (goraceKrzesloState.timerA > 0) {
                    goraceKrzesloState.timerA--;
                }
                if (goraceKrzesloState.timerA <= 0) {
                    goraceKrzesloState.timerA = 0;
                    goraceKrzesloState.timerRunning = false;
                    goraceKrzesloState.phase = 'ended';
                    goraceKrzesloState.loser = 'A';
                    io.emit('playSound', 'death');
                }
            } else {
                if (goraceKrzesloState.timerB > 0) {
                    goraceKrzesloState.timerB--;
                }
                if (goraceKrzesloState.timerB <= 0) {
                    goraceKrzesloState.timerB = 0;
                    goraceKrzesloState.timerRunning = false;
                    goraceKrzesloState.phase = 'ended';
                    goraceKrzesloState.loser = 'B';
                    io.emit('playSound', 'death');
                }
            }
            // Zapewnienie kompatybilności wstecznej
            goraceKrzesloState.currentTimer = goraceKrzesloState.activeTurn === 'A' ? goraceKrzesloState.timerA : goraceKrzesloState.timerB;
            
            saveGoraceKrzeslo();
            broadcastGoraceKrzesloState();
        }
    }, 1000);

    // Pre-cache obrazów w tle bez blokowania startu serwera
    precacheAllImages('Pytania').catch(e => console.warn('[IMG_CACHE] Błąd w tle:', e.message));
});
