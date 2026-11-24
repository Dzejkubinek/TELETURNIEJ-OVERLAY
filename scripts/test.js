const fs = require('fs');
const path = require('path');
const http = require('http');

const ROOT_DIR = path.resolve(__dirname, '..');
let failures = 0;

function assert(condition, message) {
    if (!condition) {
        console.error(`[FAIL] ${message}`);
        failures++;
    } else {
        console.log(`[PASS] ${message}`);
    }
}

console.log('=============================================');
console.log('   ETP GAMES v2.0 - PEŁNY AUDYT SYSTEMOWY   ');
console.log('=============================================\n');

// 1. Walidacja składni wszystkich plików JS
console.log('--- 1. SPRAWDZANIE SKŁADNI JS ---');
// Struktura: rdzeń src/ (server.js, lib/, public/) + treści content/ + moduły gier games/<id>/{index.js, manifest.json, public/, content/}
const SERVER = path.join(ROOT_DIR, 'src', 'server.js');
const publicDir = path.join(ROOT_DIR, 'src', 'public');
const gamesDir = path.join(ROOT_DIR, 'games');
const gameIds = fs.existsSync(gamesDir) ? fs.readdirSync(gamesDir).filter(d => fs.existsSync(path.join(gamesDir, d, 'index.js'))) : [];
// Wszystkie katalogi stron serwowane pod "/" (rdzeń + gry)
const publicDirs = [publicDir, ...gameIds.map(id => path.join(gamesDir, id, 'public')).filter(d => fs.existsSync(d))];
const listFiles = (dir, re) => fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => re.test(f)).map(f => path.join(dir, f)) : [];

// Wszystkie pliki JS projektu (wykrywane automatycznie — nowy plik nie zostanie pominięty)
const jsFiles = [
    SERVER,
    ...[path.join(ROOT_DIR, 'src', 'lib'), path.join(ROOT_DIR, 'scripts')].flatMap(d => listFiles(d, /\.js$/)),
    ...gameIds.flatMap(id => listFiles(path.join(gamesDir, id), /\.js$/)),
    ...publicDirs.flatMap(d => listFiles(d, /\.js$/))
].map(f => path.relative(ROOT_DIR, f));

jsFiles.forEach(rel => {
    const full = path.join(ROOT_DIR, rel);
    try {
        require('child_process').execSync(`node --check "${full}"`);
        assert(true, `Składnia JS poprawna: ${rel}`);
    } catch (e) {
        assert(false, `Błąd składni w ${rel}: ${e.message}`);
    }
});

// 2. Walidacja poprawności wszystkich plików JSON
console.log('\n--- 2. WALIDACJA PLIKÓW JSON ---');
function walkDir(dir, filter) {
    let results = [];
    if (!fs.existsSync(dir)) return results;
    const list = fs.readdirSync(dir);
    list.forEach(file => {
        if (file === 'node_modules' || file === '.git') return;
        const full = path.join(dir, file);
        const stat = fs.statSync(full);
        if (stat.isDirectory()) results = results.concat(walkDir(full, filter));
        else if (filter(full)) results.push(full);
    });
    return results;
}

const jsonFiles = walkDir(ROOT_DIR, f => f.endsWith('.json'));
jsonFiles.forEach(f => {
    const rel = path.relative(ROOT_DIR, f);
    try {
        JSON.parse(fs.readFileSync(f, 'utf8'));
        assert(true, `Poprawny JSON: ${rel}`);
    } catch (e) {
        assert(false, `Błąd parsowania JSON w ${rel}: ${e.message}`);
    }
});

// 3. Sprawdzanie zasobów w plikach HTML (Images, Scripts, Stylesheets)
console.log('\n--- 3. SPRAWDZANIE ZASOBÓW STATYCZNYCH W HTML ---');
// Plik może leżeć w public/ rdzenia albo w public/ dowolnej gry (wszystkie są serwowane pod "/")
const existsInPublic = (url) => publicDirs.some(d => fs.existsSync(path.join(d, url.replace(/^\//, '').split('?')[0])));
const isLocal = (url) => !/^(https?:)?\/\//.test(url) && !url.startsWith('data:') && !url.startsWith('/socket.io/');

publicDirs.flatMap(d => listFiles(d, /\.html$/)).forEach(full => {
    const file = path.relative(ROOT_DIR, full);
    const content = fs.readFileSync(full, 'utf8');
    for (const [, src] of content.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)) {
        if (isLocal(src)) assert(existsInPublic(src), `[${file}] Skrypt istnieje: ${src}`);
    }
    for (const [, href] of content.matchAll(/<link[^>]+href=["']([^"']+)["']/gi)) {
        if (isLocal(href)) assert(existsInPublic(href), `[${file}] Arkusz styli/ikona istnieje: ${href}`);
    }
});

// 3-bis. Martwe pliki: każdy JS/CSS w katalogach stron musi być załadowany przez jakąś stronę
{
    const allHtml = publicDirs.flatMap(d => listFiles(d, /\.html$/)).map(f => fs.readFileSync(f, 'utf8')).join('\n');
    publicDirs.flatMap(d => listFiles(d, /\.(js|css)$/)).forEach(f => {
        const name = path.basename(f);
        assert(new RegExp(`(src|href)=["'][^"']*\\b${name.replace(/\./g, '\\.')}["']`).test(allHtml), `Plik jest używany przez stronę: ${path.relative(ROOT_DIR, f)}`);
    });
}

// 3-ter. Porządek w katalogu głównym — tylko ustalona struktura projektu
{
    const allowed = new Set(['.git', '.gitignore', '.env', '.env.example', 'node_modules', 'package.json', 'package-lock.json',
        'README.md', 'start.bat', 'src', 'games', 'content', 'data', 'scripts', 'docs', 'Z palca']);
    fs.readdirSync(ROOT_DIR).forEach(name =>
        assert(allowed.has(name), `Katalog główny: "${name}" ${allowed.has(name) ? 'na swoim miejscu' : '— nie pasuje do struktury (przenieś do src/, content/, games/<gra>/content/, docs/ albo usuń)'}`));
}

// 3a. Manifesty gier
console.log('\n--- 3a. MANIFESTY MODUŁÓW GIER ---');
gameIds.forEach(id => {
    const manifestPath = path.join(gamesDir, id, 'manifest.json');
    assert(fs.existsSync(manifestPath), `[games/${id}] Ma manifest.json`);
    if (!fs.existsSync(manifestPath)) return;
    const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    assert(m.id === id, `[games/${id}] id w manifeście zgodne z nazwą folderu`);
    (m.content || []).forEach(c =>
        assert(fs.existsSync(path.join(gamesDir, id, c.path)), `[games/${id}] Folder z treścią istnieje: ${c.path}`));
    [m.admin, ...(m.overlays || []).map(o => o.url)].filter(Boolean).forEach(url =>
        assert(fs.existsSync(path.join(gamesDir, id, 'public', url.replace(/^\//, ''))), `[games/${id}] Strona z manifestu istnieje w module: ${url}`));
    // Gra nie może sięgać do plików innej gry
    const src = fs.readFileSync(path.join(gamesDir, id, 'index.js'), 'utf8');
    gameIds.filter(other => other !== id).forEach(other =>
        assert(!src.includes(`games/${other}`) && !src.includes(`../${other}`), `[games/${id}] Nie importuje modułu ${other}`));
});

// 3b. Spójność zdarzeń socket.io (każdy emit ma odbiorcę i odwrotnie)
console.log('\n--- 3b. SPÓJNOŚĆ ZDARZEŃ SOCKET.IO ---');
{
    // Strona serwera = rdzeń + moduły gier; strona klienta = public/ rdzenia + public/ gier
    const srv = [SERVER, ...gameIds.flatMap(id => listFiles(path.join(gamesDir, id), /\.js$/))]
        .map(f => fs.readFileSync(f, 'utf8')).join('\n');
    const front = publicDirs.flatMap(d => listFiles(d, /\.(js|html)$/)).map(f => fs.readFileSync(f, 'utf8')).join('\n');
    const ons = src => new Set([...src.matchAll(/socket\.on\(\s*['"]([\w:-]+)['"]/g)].map(m => m[1]));
    const emits = src => new Set([...src.matchAll(/(?:socket|io)(?:\.(?:to|except)\([^)]*\))?\.emit\(\s*['"]([\w:-]+)['"]/g)].map(m => m[1]));
    const builtIn = new Set(['connect', 'disconnect', 'connection']);
    const srvOn = ons(srv), srvEmit = emits(srv), fOn = ons(front), fEmit = emits(front);
    [...fEmit].filter(e => !srvOn.has(e)).forEach(e => assert(false, `Panel wysyła "${e}", ale serwer go nie obsługuje`));
    [...srvOn].filter(e => !builtIn.has(e) && !fEmit.has(e)).forEach(e => assert(false, `Serwer obsługuje "${e}", ale nikt go nie wysyła (martwy kod)`));
    [...srvEmit].filter(e => !fOn.has(e)).forEach(e => assert(false, `Serwer wysyła "${e}", ale żaden overlay/panel go nie słucha`));
    [...fOn].filter(e => !builtIn.has(e) && !srvEmit.has(e)).forEach(e => assert(false, `Overlay słucha "${e}", ale serwer go nigdy nie wysyła`));
    assert(true, `Zdarzenia socket.io spójne (${srvOn.size} obsługiwanych, ${srvEmit.size} wysyłanych)`);
}

// 4. Testy endpointów HTTP serwera Express
console.log('\n--- 4. TESTY INTEGRACYJNE HTTP SERWERA ---');
async function testServer() {
    process.env.PORT = '3098';
    // Serwer testowy pracuje na KOPII stanu gier, żeby test nie nadpisywał prawdziwych danych w data/
    const os = require('os');
    const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'etp-test-data-'));
    const realData = path.join(ROOT_DIR, 'data');
    if (fs.existsSync(realData)) {
        fs.readdirSync(realData).filter(f => f.endsWith('.json')).forEach(f => fs.copyFileSync(path.join(realData, f), path.join(tmpData, f)));
    }
    process.env.DATA_DIR = tmpData;
    process.on('exit', () => { try { fs.rmSync(tmpData, { recursive: true, force: true }); } catch (e) {} });
    
    // Uruchom server
    require(SERVER);
    await new Promise(r => setTimeout(r, 1500));

    const testUrls = [
        '/',
        '/admin.html',
        '/familiada-admin.html',
        '/grid-admin.html',
        '/zgadnij-admin.html',
        '/gorace-krzeslo-admin.html',
        '/editor.html',
        '/grid-overlay.html',
        '/grid-overlay-right.html',
        '/familiada-overlay.html',
        '/zgadnij-overlay.html',
        '/zgadnij-history-overlay.html',
        '/zgadnij-players-overlay.html',
        '/gorace-krzeslo-overlay.html',
        '/muzyka-admin.html',
        '/muzyka-overlay.html',
        '/api/muzyka/categories',
        '/overlay.html',
        '/question.html',
        '/title-overlay.html',
        '/powered-overlay.html',
        '/audio.html',
        '/Images/logo.png',
        '/Images/favicon.png',
        '/Images/faviconlow.png',
        '/sounds/good%20anwser.mp3',
        '/sounds/correct.mp3',
        '/sounds/wrong.mp3',
        '/sounds/death.mp3',
        '/sounds/drumroll.mp3',
        '/sounds/Win.mp3',
        '/api/questions',
        '/api/grid-questions',
        '/api/familiada-questions',
        '/api/gorace-krzeslo-categories',
        '/api/trivia-categories',
        '/api/games',
        '/nav.js'
    ];

    for (const urlPath of testUrls) {
        await new Promise((resolve) => {
            http.get(`http://localhost:3098${urlPath}`, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => {
                    const isOk = res.statusCode === 200;
                    assert(isOk, `GET ${urlPath} -> HTTP ${res.statusCode} (${data.length} B)`);
                    
                    // Dodatkowa asercja: API pytań nie może być puste!
                    if (urlPath === '/api/questions' || urlPath === '/api/grid-questions' || urlPath === '/api/familiada-questions') {
                        try {
                            const json = JSON.parse(data);
                            const count = (json.allLoadedQuestions || []).length;
                            assert(count > 0, `Pytania w ${urlPath}: załadowano ${count} pytań`);
                        } catch (e) {
                            assert(false, `Błąd parsowania JSON odpowiedzi z ${urlPath}`);
                        }
                    }
                    resolve();
                });
            }).on('error', (err) => {
                assert(false, `GET ${urlPath} błąd sieci: ${err.message}`);
                resolve();
            });
        });
    }

    // 5. Wydanie w częściach: rdzeń + tylko wybrana gra (osobny proces z ETP_GAMES)
    console.log('\n--- 5. WYDANIE W CZĘŚCIACH (ETP_GAMES) ---');
    if (gameIds.length > 1) {
        const only = gameIds.includes('gorace-krzeslo') ? 'gorace-krzeslo' : gameIds[0];
        const other = gameIds.find(id => id !== only);
        const otherAdmin = JSON.parse(fs.readFileSync(path.join(gamesDir, other, 'manifest.json'), 'utf8')).admin;
        const child = require('child_process').spawn(process.execPath, [SERVER], {
            env: { ...process.env, PORT: '3097', ETP_GAMES: only },
            stdio: 'ignore'
        });
        const get = (url) => new Promise(resolve => {
            http.get(`http://localhost:3097${url}`, res => {
                let data = '';
                res.on('data', c => data += c);
                res.on('end', () => resolve({ status: res.statusCode, data }));
            }).on('error', () => resolve({ status: 0, data: '' }));
        });
        let games = null;
        for (let i = 0; i < 30 && !games; i++) {
            await new Promise(r => setTimeout(r, 200));
            const r = await get('/api/games');
            if (r.status === 200) games = JSON.parse(r.data).games;
        }
        assert(games && games.length === 1 && games[0].id === only, `Tylko gra "${only}" wczytana (${games ? games.map(g => g.id).join(',') : 'serwer nie wystartował'})`);
        assert((await get('/admin.html')).status === 200, 'Panel graczy (rdzeń) działa bez pozostałych gier');
        assert((await get(otherAdmin)).status === 404, `Panel wyłączonej gry "${other}" nie jest serwowany (${otherAdmin})`);
        child.kill();
    }

    console.log('\n=============================================');
    if (failures === 0) {
        console.log('  WSZYSTKIE TESTY ZAKOŃCZONE SUKCESEM! (0 błędów)');
        console.log('=============================================\n');
        process.exit(0);
    } else {
        console.error(`  ZNALEZIONO ${failures} BŁĘDÓW!`);
        console.log('=============================================\n');
        process.exit(1);
    }
}

testServer();
