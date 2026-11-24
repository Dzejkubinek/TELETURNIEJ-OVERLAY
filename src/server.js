/**
 * ETP Games — rdzeń serwera.
 *
 * Rdzeń odpowiada za: wspólną pulę graczy, quiz "1 z 10" (pytania, Open Trivia DB, pytania ze zdjęciami),
 * edytor pytań, dźwięki oraz wczytanie modułów gier z folderu games/.
 *
 * Każda gra to folder games/<id>/ z plikami:
 *   index.js      — module.exports = function (ctx) { ... }  (logika serwera gry)
 *   manifest.json — nazwa, kolejność, panel, overlaye i foldery z treścią (nawigacja, sekcja OBS, skróty "Z palca")
 *   public/       — strony gry (serwowane pod tym samym adresem co dotąd, np. /familiada-admin.html)
 *   content/      — treści gry (pytania, hasła, zestawy) — gra jest kompletna razem ze swoimi danymi
 * Gry nie odwołują się do siebie nawzajem — korzystają tylko z kontekstu `ctx` (gracze, pamięć pytań, szyna zdarzeń).
 * Usunięcie folderu gry (albo zmienna ETP_GAMES=lista,id) wyłącza grę bez wpływu na resztę.
 *
 * Treści rdzenia leżą w content/: gracze/, pytania/ (1 z 10), obrazki-pytan/, dzwieki/.
 */

const ROOT_DIR = require('path').join(__dirname, '..');

// Zmienne środowiskowe z .env (np. GROQ_API_KEY) — wbudowane w Node 20.12+/22, bez dodatkowych paczek
try {
    process.loadEnvFile(require('path').join(ROOT_DIR, '.env'));
} catch (e) {
    if (e.code !== 'ENOENT') console.warn('[ENV] Nie udało się wczytać .env:', e.message);
}
if (!process.env.GROQ_API_KEY) {
    console.warn('[ENV] Brak GROQ_API_KEY w .env — pytania z Open Trivia DB nie będą tłumaczone przez Groq AI.');
}

const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const fs = require('fs');
const cors = require('cors');
const multer = require('multer');
const EventEmitter = require('events');
const { ensureCached, precacheAllImages } = require('./lib/imageCache');
const triviaApi = require('./lib/triviaApi');

// Katalog stanu gier (testy ustawiają DATA_DIR na katalog tymczasowy, żeby nie nadpisywać prawdziwych danych)
const DATA_DIR = process.env.DATA_DIR || path.join(ROOT_DIR, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

const PUBLIC_DIR = path.join(__dirname, 'public');
const CONTENT_DIR = path.join(ROOT_DIR, 'content');
const PLAYERS_DIR = path.join(CONTENT_DIR, 'gracze');
const QUESTIONS_DIR = path.join(CONTENT_DIR, 'pytania');
const IMG_CACHE_DIR = path.join(CONTENT_DIR, 'obrazki-pytan');
const SOUNDS_DIR = path.join(CONTENT_DIR, 'dzwieki');
const GAMES_DIR = path.join(ROOT_DIR, 'games');
const LOGS_DIR = path.join(DATA_DIR, 'logs');
const PLAYERS_FILE = path.join(DATA_DIR, 'data_players.json');
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.gif', '.webp'];

// ===================== POMOCNICZE =====================
function loadJson(file, fallback) {
    if (!fs.existsSync(file)) return fallback;
    try {
        return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (e) {
        console.error(`[DANE] Błąd odczytu ${path.relative(ROOT_DIR, file)}:`, e.message);
        return fallback;
    }
}
function saveJson(file, data) {
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

// ===================== SERWER HTTP =====================
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

app.use(cors());
// Cache: obrazki i dźwięki na dobę; HTML/JS/CSS zawsze sprawdzane (ETag), żeby po aktualizacji
// panele i overlaye w OBS od razu dostawały nowy kod, a nie wersję sprzed godziny
const STATIC_OPTIONS = {
    setHeaders: (res, filePath) => {
        const ext = path.extname(filePath).toLowerCase();
        res.setHeader('Cache-Control', ['.html', '.js', '.css', '.json'].includes(ext) ? 'no-cache' : 'public, max-age=86400');
    }
};
app.use(express.static(PUBLIC_DIR, STATIC_OPTIONS));
// Treści rdzenia pod dotychczasowymi adresami (OBS i bazy pytań odwołują się do /players/ i /img_cache/)
app.use('/players', express.static(PLAYERS_DIR, STATIC_OPTIONS));
app.use('/img_cache', express.static(IMG_CACHE_DIR, STATIC_OPTIONS));

// Dźwięki z content/dzwieki + aliasy nazw używanych w starszych panelach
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
    if (fullPath.startsWith(SOUNDS_DIR) && fs.existsSync(fullPath) && !fs.statSync(fullPath).isDirectory()) {
        return res.sendFile(fullPath, { maxAge: '1d' });
    }
    next();
});
app.use(['/sounds', '/Sounds'], express.static(SOUNDS_DIR, STATIC_OPTIONS));
app.use(express.json());

app.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'admin.html')));
app.get(['/dashboard', '/admin'], (req, res) => res.redirect('/admin.html'));

// Szyna zdarzeń między rdzeniem a modułami gier (zamiast bezpośrednich odwołań między grami)
//   players:changed   — zmieniła się lista graczy (nowy, ukryty, usunięty, ponowne skanowanie)
//   player:removed    — (id) gracz usunięty z puli
//   player:unassigned — (id) gracz wypisany ze wszystkich drużyn
const bus = new EventEmitter();
const requestStateHooks = [];

// ===================== GRACZE (wspólna pula) =====================
let players = {};

const playerIdFromName = (name) => String(name || '').toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

// Gracze = zdjęcia w content/gracze; punkty/życia/drużyny trzymane w data_players.json
function syncPlayers() {
    fs.mkdirSync(PLAYERS_DIR, { recursive: true });
    const saved = loadJson(PLAYERS_FILE, {});
    const merged = {};
    for (const file of fs.readdirSync(PLAYERS_DIR, { withFileTypes: true })) {
        const ext = path.extname(file.name).toLowerCase();
        if (file.isDirectory() || !IMAGE_EXT.includes(ext)) continue;
        const name = path.basename(file.name, ext);
        const id = playerIdFromName(name);
        const existing = saved[id] || {};
        merged[id] = {
            id,
            name,
            image: '/players/' + file.name,
            points: existing.points !== undefined ? existing.points : 0,
            lives: existing.lives !== undefined ? existing.lives : 3,
            team: existing.team !== undefined ? existing.team : 0,
            visible: existing.visible !== false
        };
    }
    players = merged;
    savePlayers();
}
const savePlayers = () => saveJson(PLAYERS_FILE, players);
const broadcastPlayers = () => io.emit('stateUpdate', players);

function addPoints(id, delta) {
    if (!players[id] || !delta) return false;
    players[id].points = (players[id].points || 0) + delta;
    savePlayers();
    broadcastPlayers();
    io.emit('pointsUpdate', { id, points: players[id].points });
    return true;
}

syncPlayers();

// Dodawanie gracza (zdjęcie) — używane w panelu Zgadnij Czyje i Admin Graczy
const uploadPlayer = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => {
            fs.mkdirSync(PLAYERS_DIR, { recursive: true });
            cb(null, PLAYERS_DIR);
        },
        filename: (req, file, cb) => {
            const safeName = String(req.body.name || 'unnamed').replace(/[\\/:*?"<>|]/g, '').trim() || 'unnamed';
            cb(null, safeName + path.extname(file.originalname));
        }
    })
});
app.post('/api/zgadnij/upload-player', uploadPlayer.single('image'), (req, res) => {
    syncPlayers();
    broadcastPlayers();
    bus.emit('players:changed');
    res.json({ success: true, message: 'Gracz dodany pomyślnie' });
});

// ===================== PYTANIA (wspólna pamięć użytych pytań) =====================
const usedQuestions = new Set();
const broadcastUsed = () => io.emit('usedQuestionsUpdate', Array.from(usedQuestions));

// Wczytuje rekurencyjnie wszystkie pliki .json z pytaniami z folderu
function loadQuestionsDir(dirPath) {
    fs.mkdirSync(dirPath, { recursive: true });
    const questionsData = [];
    const allParsedQuestions = [];
    (function scan(d) {
        for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
            const fullPath = path.join(d, entry.name);
            if (entry.isDirectory()) { scan(fullPath); continue; }
            if (!entry.name.endsWith('.json')) continue;
            try {
                let parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
                if (!Array.isArray(parsed)) parsed = [parsed];
                questionsData.push({ file: entry.name, path: fullPath, data: parsed });
                allParsedQuestions.push(...parsed);
            } catch (e) {
                questionsData.push({ file: entry.name, path: fullPath, error: 'Błąd parsowania JSON' });
            }
        }
    })(dirPath);
    return { questionsData, allParsedQuestions };
}

// Brakujące lokalne zdjęcia zapisujemy do data/logs/missing_images.txt
function checkMissingImage(filename) {
    if (!filename || /^https?:\/\//.test(filename)) return; // zewnętrzne obsługuje imageCache
    const cleanName = filename.replace('img:', '').replace(/^(\/)?img_cache\//, '').replace(/^\//, '');
    if (fs.existsSync(path.join(IMG_CACHE_DIR, cleanName))) return;
    fs.mkdirSync(LOGS_DIR, { recursive: true });
    const txtPath = path.join(LOGS_DIR, 'missing_images.txt');
    const content = fs.existsSync(txtPath) ? fs.readFileSync(txtPath, 'utf8') : '';
    if (!content.includes(cleanName)) {
        fs.appendFileSync(txtPath, cleanName + '\n');
        console.warn(`Brak obrazka w content/obrazki-pytan! Zapisano do data/logs/missing_images.txt: ${cleanName}`);
    }
}
// Adres /img_cache/<plik> -> ścieżka na dysku
const localImagePath = (url) => path.join(IMG_CACHE_DIR, String(url).replace(/^(\/)?img_cache\//, ''));
function verifyImages(questions) {
    questions.forEach(q => {
        if (q.img_url) checkMissingImage(q.img_url);
        Object.values(q.warianty || {}).forEach(w => {
            if (typeof w === 'string' && w.startsWith('img:')) checkMissingImage(w);
            else if (w && typeof w === 'object' && typeof w.text === 'string' && w.text.startsWith('img:')) checkMissingImage(w.text);
        });
    });
}

const hasImage = q => !!(q.img_url || q.image || q.zdjecie);

// Losuje pytanie ze zdjęciem (z fallbackiem: gdy brak w danej trudności, bierze dowolną trudność)
async function drawImageQuestion(kategoria = 'Wszystko', trudnosc = 'Wszystkie') {
    const pool = loadQuestionsDir(QUESTIONS_DIR).allParsedQuestions.filter(hasImage);
    const fits = (q, withDifficulty) => !usedQuestions.has(q.id) &&
        (kategoria === 'Wszystko' || q.kategoria === kategoria) &&
        (!withDifficulty || trudnosc === 'Wszystkie' || !trudnosc || q.trudnosc === trudnosc);
    let available = pool.filter(q => fits(q, true));
    if (available.length === 0 && trudnosc !== 'Wszystkie') available = pool.filter(q => fits(q, false));
    if (available.length === 0) return null;

    const q = available[Math.floor(Math.random() * available.length)];
    usedQuestions.add(q.id);
    broadcastUsed();
    if (q.img_url && !fs.existsSync(localImagePath(q.img_url)) && q.remote_url) {
        try { q.img_url = await ensureCached(q.remote_url, q.id); } catch (e) { console.error('[IMG_CACHE] Błąd:', e.message); }
    }
    return q;
}

app.get('/api/questions', (req, res) => {
    try {
        const { questionsData, allParsedQuestions } = loadQuestionsDir(QUESTIONS_DIR);
        verifyImages(allParsedQuestions);
        res.json({ files: questionsData, allLoadedQuestions: allParsedQuestions });
    } catch (err) {
        res.status(500).json({ error: 'Błąd odczytu folderu z pytaniami' });
    }
});

app.get('/api/trivia-categories', (req, res) => res.json({ categories: triviaApi.TRIVIA_CATEGORIES }));

app.post('/api/draw-trivia', async (req, res) => {
    try {
        const { categoryId, difficulty } = req.body || {};
        const question = await triviaApi.drawAndTranslate({ categoryId, difficulty });
        usedQuestions.add(question.id);
        broadcastUsed();
        res.json({ success: true, question });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/image-categories', (req, res) => {
    const imgQ = loadQuestionsDir(QUESTIONS_DIR).allParsedQuestions.filter(hasImage);
    const categories = {};
    imgQ.forEach(q => { const c = q.kategoria || 'Inne'; categories[c] = (categories[c] || 0) + 1; });
    res.json({ categories, total: imgQ.length });
});

app.post('/api/draw-image-question', async (req, res) => {
    try {
        const { kategoria, trudnosc } = req.body || {};
        const question = await drawImageQuestion(kategoria, trudnosc);
        if (!question) return res.status(404).json({ success: false, error: 'Brak dostępnych pytań ze zdjęciem' });
        res.json({ success: true, question });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Edytor pytań: dopisuje do custom_pytania.json w folderze danego trybu
const EDITOR_FOLDERS = {
    classic: QUESTIONS_DIR,
    grid: path.join(GAMES_DIR, 'grid', 'content', 'pytania'),
    familiada: path.join(GAMES_DIR, 'familiada', 'content', 'pytania')
};
app.post('/api/save-question', (req, res) => {
    const { mode, questionData } = req.body || {};
    if (!mode || !questionData) return res.status(400).json({ error: 'Brakujące dane' });
    if (!EDITOR_FOLDERS[mode]) return res.status(400).json({ error: 'Błędny tryb gry' });

    const dir = EDITOR_FOLDERS[mode];
    fs.mkdirSync(dir, { recursive: true });
    const filePath = path.join(dir, 'custom_pytania.json');
    let current = loadJson(filePath, []);
    if (!Array.isArray(current)) current = [current];
    current.push(questionData);
    try {
        fs.writeFileSync(filePath, JSON.stringify(current, null, 4), 'utf8');
        res.json({ success: true, message: 'Zapisano pomyślnie' });
    } catch (e) {
        res.status(500).json({ error: 'Błąd podczas zapisu pliku' });
    }
});

// ===================== SOCKET.IO — RDZEŃ =====================
io.on('connection', (socket) => {
    socket.emit('stateUpdate', players);
    socket.emit('usedQuestionsUpdate', Array.from(usedQuestions));

    // Pełne odświeżenie panelu: rdzeń + wszystkie zainstalowane gry
    socket.on('requestState', () => {
        socket.emit('stateUpdate', players);
        socket.emit('usedQuestionsUpdate', Array.from(usedQuestions));
        requestStateHooks.forEach(fn => fn(socket));
    });

    // ----- Gracze -----
    socket.on('updatePoints', ({ id, delta } = {}) => {
        if (addPoints(id, delta) && delta > 0) io.emit('playSound', 'good');
    });

    socket.on('updateLives', ({ id, delta } = {}) => {
        const p = players[id];
        if (!p) return;
        p.lives = Math.max(0, p.lives + delta);
        savePlayers();
        broadcastPlayers();
        io.emit('livesUpdate', { id, lives: p.lives });
        if (delta < 0) io.emit('playSound', p.lives === 0 ? 'death' : 'wrong');
    });

    socket.on('setPlayerTeam', ({ id, team } = {}) => {
        if (!players[id]) return;
        players[id].team = team;
        savePlayers();
        broadcastPlayers();
    });

    socket.on('unassignFromAll', (id) => {
        if (players[id]) players[id].team = 0;
        savePlayers();
        broadcastPlayers();
        bus.emit('player:unassigned', id);
    });

    socket.on('removePlayer', (id) => {
        if (!players[id]) return;
        delete players[id];
        savePlayers();
        broadcastPlayers();
        bus.emit('player:removed', id);
        bus.emit('players:changed');
    });

    socket.on('togglePlayerVisibility', (id) => {
        if (!players[id]) return;
        players[id].visible = players[id].visible === false;
        savePlayers();
        broadcastPlayers();
        bus.emit('players:changed');
    });

    // Ponowne skanowanie folderu content/gracze (nazwa zdarzenia zachowana dla panelu Zgadnij Czyje)
    socket.on('zgadnijRescanFiles', () => {
        syncPlayers();
        broadcastPlayers();
        bus.emit('players:changed');
    });

    // Losowanie gracza z życiami (ruletka na overlayu kart graczy)
    socket.on('startPlayerRoulette', () => {
        const alive = Object.values(players).filter(p => p.lives > 0);
        if (alive.length === 0) return socket.emit('playerError', 'Brak graczy z życiami do wylosowania!');
        const winner = alive[Math.floor(Math.random() * alive.length)];
        io.emit('runPlayerRoulette', {
            winnerId: winner.id,
            winnerName: winner.name,
            totalPlayers: alive.length,
            playersListIds: alive.map(p => p.id)
        });
        io.emit('playSound', 'win');
    });

    socket.on('playerHighlighted', (playerId) => io.emit('playerHighlighted', playerId));

    // ----- Quiz "1 z 10" -----
    socket.on('showQuestion', (questionData) => io.emit('showQuestion', questionData));
    socket.on('hideQuestion', () => io.emit('hideQuestion'));

    socket.on('showCorrectAnswerClassic', (letter) => {
        io.emit('showCorrectAnswerClassic', letter);
        io.emit('highlightCorrectAnswer', letter);
        io.emit('playSound', 'good');
    });

    socket.on('drawQuestion', ({ kategoria, trudnosc, allLoadedQuestions = [], disabledCats = [] } = {}) => {
        const available = allLoadedQuestions.filter(q =>
            !usedQuestions.has(q.id) &&
            !disabledCats.includes(q.kategoria) &&
            (kategoria === 'Wszystko' || q.kategoria === kategoria) &&
            (trudnosc === 'Wszystkie' || !trudnosc || q.trudnosc === trudnosc)
        );
        if (available.length === 0) return socket.emit('drawError', 'Brak nowych pytań w tej kategorii!');

        const q = available[Math.floor(Math.random() * available.length)];
        usedQuestions.add(q.id);
        broadcastUsed();
        io.emit('showQuestion', q);
        if (q.audio) io.emit('playCustomSound', q.audio);
        socket.emit('questionDrawn', q); // admin widzi poprawną odpowiedź
    });

    socket.on('drawQuestionFromApi', async ({ categoryId = 0, difficulty = 'Wszystkie', autoShow = true } = {}) => {
        try {
            const q = await triviaApi.drawAndTranslate({ categoryId, difficulty });
            usedQuestions.add(q.id);
            broadcastUsed();
            if (autoShow) io.emit('showQuestion', q);
            socket.emit('questionDrawn', q);
        } catch (err) {
            console.error('[TRIVIA_API] Błąd losowania z API:', err);
            socket.emit('drawError', `Błąd pobierania pytania z API: ${err.message}`);
        }
    });

    socket.on('drawImageQuestion', async ({ kategoria = 'Wszystko', trudnosc = 'Wszystkie', autoShow = true } = {}) => {
        try {
            const q = await drawImageQuestion(kategoria, trudnosc);
            if (!q) return socket.emit('drawError', 'Brak pytań ze zdjęciem w tej kategorii (lub wszystkie zostały zużyte)!');
            if (autoShow) io.emit('showQuestion', q);
            socket.emit('questionDrawn', q);
        } catch (err) {
            console.error('[IMAGE_QUESTION] Błąd losowania:', err);
            socket.emit('drawError', `Błąd losowania pytania ze zdjęciem: ${err.message}`);
        }
    });

    socket.on('resetUsedQuestions', () => {
        usedQuestions.clear();
        if (typeof triviaApi.clearUsed === 'function') triviaApi.clearUsed();
        broadcastUsed();
    });

    // ----- Dźwięki z paneli (np. FANFARY, potwierdzenie w edytorze) -> odtwarzacz audio.html w OBS -----
    socket.on('playSound', (type) => {
        if (typeof type === 'string' && /^[\w-]{1,32}$/.test(type)) io.emit('playSound', type);
    });
    socket.on('playCustomSound', (filename) => {
        // Tylko nazwa pliku z content/dzwieki (bez ścieżek)
        if (typeof filename === 'string' && /^[\w .()-]{1,100}\.(mp3|wav|ogg)$/i.test(filename)) io.emit('playCustomSound', filename);
    });
});

// ===================== MODUŁY GIER =====================
const gameContext = {
    app,
    io,
    bus,
    rootDir: ROOT_DIR,
    dataDir: DATA_DIR,
    loadJson,
    saveJson,
    // Udostępnienie folderu modułu pod adresem (np. zestawy Zgadnij Czyje pod /sets)
    serveStatic: (urlPath, dir) => app.use(urlPath, express.static(dir, STATIC_OPTIONS)),
    // Zdjęcia do pytań: lokalny cache w content/obrazki-pytan (adresy /img_cache/...)
    images: {
        ensureCached,
        localPath: localImagePath
    },
    players: {
        all: () => players,
        idFromName: playerIdFromName,
        addPoints,
        save: savePlayers,
        broadcast: broadcastPlayers
    },
    questions: {
        loadDir: loadQuestionsDir,
        verifyImages,
        markUsed: (ids) => { ids.forEach(id => usedQuestions.add(id)); broadcastUsed(); }
    },
    // Wywoływane, gdy panel prosi o pełne odświeżenie stanu (zdarzenie requestState)
    onRequestState: (fn) => requestStateHooks.push(fn)
};

const enabledFilter = process.env.ETP_GAMES ? new Set(process.env.ETP_GAMES.split(',').map(s => s.trim()).filter(Boolean)) : null;
const installedGames = [];

for (const id of fs.existsSync(GAMES_DIR) ? fs.readdirSync(GAMES_DIR).sort() : []) {
    const dir = path.join(GAMES_DIR, id);
    const manifest = loadJson(path.join(dir, 'manifest.json'), null);
    if (!manifest || !fs.existsSync(path.join(dir, 'index.js'))) continue;
    if (manifest.enabled === false || (enabledFilter && !enabledFilter.has(manifest.id || id))) continue;
    try {
        const publicDir = path.join(dir, 'public');
        if (fs.existsSync(publicDir)) app.use(express.static(publicDir, STATIC_OPTIONS));
        require(dir)(gameContext);
        installedGames.push({ id: manifest.id || id, name: manifest.name || id, order: manifest.order || 100, admin: manifest.admin, overlays: manifest.overlays || [] });
    } catch (e) {
        // Błąd jednej gry nie może zatrzymać pozostałych
        console.error(`[GRY] Nie udało się wczytać gry "${id}":`, e);
    }
}
installedGames.sort((a, b) => a.order - b.order);
console.log(`[GRY] Wczytane: ${installedGames.map(g => g.name).join(', ') || 'brak'}`);

// Lista zainstalowanych gier — dla nawigacji (public/nav.js) i sekcji OBS w panelu
app.get('/api/games', (req, res) => res.json({ games: installedGames }));

// ===================== START =====================
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
    console.log(`Serwer Teleturnieju działa na porcie http://localhost:${PORT}`);
    // Pre-cache obrazów w tle bez blokowania startu serwera
    precacheAllImages(QUESTIONS_DIR).catch(e => console.warn('[IMG_CACHE] Błąd w tle:', e.message));
});
