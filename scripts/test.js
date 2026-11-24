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
// Wszystkie pliki JS projektu (wykrywane automatycznie — nowy plik nie zostanie pominięty)
const jsFiles = ['server.js', ...['lib', 'games', 'public', 'scripts'].filter(dir => fs.existsSync(path.join(ROOT_DIR, dir))).flatMap(dir =>
    fs.readdirSync(path.join(ROOT_DIR, dir)).filter(f => f.endsWith('.js')).map(f => `${dir}/${f}`)
)];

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
const publicDir = path.join(ROOT_DIR, 'public');
const htmlFiles = fs.readdirSync(publicDir).filter(f => f.endsWith('.html'));

htmlFiles.forEach(file => {
    const content = fs.readFileSync(path.join(publicDir, file), 'utf8');

    // Sprawdź brakujące lokalne skrypty
    const scriptRegex = /<script[^>]+src=["']([^"']+)["']/gi;
    let match;
    while ((match = scriptRegex.exec(content)) !== null) {
        const src = match[1];
        if (!src.startsWith('http') && !src.startsWith('//') && !src.startsWith('/socket.io/')) {
            const resolved = src.startsWith('/') ? path.join(publicDir, src) : path.join(publicDir, src);
            assert(fs.existsSync(resolved), `[${file}] Skrypt istnieje: ${src}`);
        }
    }

    // Sprawdź brakujące arkusze stylów
    const linkRegex = /<link[^>]+href=["']([^"']+)["']/gi;
    while ((match = linkRegex.exec(content)) !== null) {
        const href = match[1];
        if (!href.startsWith('http') && !href.startsWith('//') && !href.startsWith('data:')) {
            const resolved = href.startsWith('/') ? path.join(publicDir, href) : path.join(publicDir, href);
            assert(fs.existsSync(resolved), `[${file}] Arkusz styli/ikona istnieje: ${href}`);
        }
    }
});

// 3b. Spójność zdarzeń socket.io (każdy emit ma odbiorcę i odwrotnie)
console.log('\n--- 3b. SPÓJNOŚĆ ZDARZEŃ SOCKET.IO ---');
{
    // Strona serwera = server.js + moduły gier z games/
    const gamesDir = path.join(ROOT_DIR, 'games');
    const srv = [path.join(ROOT_DIR, 'server.js'), ...(fs.existsSync(gamesDir) ? fs.readdirSync(gamesDir).filter(f => f.endsWith('.js')).map(f => path.join(gamesDir, f)) : [])]
        .map(f => fs.readFileSync(f, 'utf8')).join('\n');
    const front = fs.readdirSync(publicDir).filter(f => /\.(js|html)$/.test(f)).map(f => fs.readFileSync(path.join(publicDir, f), 'utf8')).join('\n');
    const ons = src => new Set([...src.matchAll(/socket\.on\(\s*['"]([\w:-]+)['"]/g)].map(m => m[1]));
    const emits = src => new Set([...src.matchAll(/(?:socket|io)(?:\.to\([^)]*\))?\.emit\(\s*['"]([\w:-]+)['"]/g)].map(m => m[1]));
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
    require(path.join(ROOT_DIR, 'server.js'));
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
        '/api/trivia-categories'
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
