/**
 * Sprawdza zdjęcia we wszystkich bazach pytań (Pytania, Pytania_Grid, Pytania_Familiada) i hasłach Gorących Krzeseł.
 *
 *  - lokalne ścieżki (/img_cache/...) — czy plik istnieje i czy jego zawartość zgadza się z rozszerzeniem
 *    (np. PNG zapisany jako .svg nie wyświetli się w przeglądarce),
 *  - zdalne URL-e — sprawdzane tylko z flagą --remote (wolne, 1 zapytanie/s żeby nie dostać 429).
 *
 * Użycie:  npm run check:images            (tylko lokalne)
 *          npm run check:images -- --remote (także linki zewnętrzne)
 * Kod wyjścia 1, jeśli znaleziono problemy.
 */
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const CHECK_REMOTE = process.argv.includes('--remote');
const DIRS = ['Pytania', 'Pytania_Grid', 'Pytania_Familiada'];

function jsonFiles(dir) {
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) return e.name === 'Archive' ? [] : jsonFiles(full);
        return e.name.endsWith('.json') ? [full] : [];
    });
}

// Wykrycie faktycznego formatu po nagłówku pliku
function sniffType(file) {
    const b = Buffer.alloc(16);
    const fd = fs.openSync(file, 'r');
    fs.readSync(fd, b, 0, 16, 0);
    fs.closeSync(fd);
    if (b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG') return 'png';
    if (b[0] === 0xff && b[1] === 0xd8) return 'jpg';
    if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'webp';
    if (b.toString('ascii', 0, 3) === 'GIF') return 'gif';
    if (/^\s*(<\?xml|<svg)/i.test(b.toString('utf8'))) return 'svg';
    return 'unknown';
}
const EXT_TYPE = { '.png': 'png', '.jpg': 'jpg', '.jpeg': 'jpg', '.webp': 'webp', '.gif': 'gif', '.svg': 'svg' };

function checkRemote(url) {
    return new Promise(resolve => {
        const client = url.startsWith('https') ? https : http;
        const req = client.request(url, { method: 'HEAD', headers: { 'User-Agent': 'ETPGamesImageCheck/1.0' } }, res => resolve(res.statusCode));
        req.on('error', e => resolve(e.message));
        req.setTimeout(8000, () => { req.destroy(); resolve('TIMEOUT'); });
        req.end();
    });
}

async function main() {
    // Zbierz wszystkie odwołania do zdjęć: [źródło, id, url]
    const refs = [];
    for (const d of DIRS) {
        for (const file of jsonFiles(path.join(ROOT, d))) {
            let data;
            try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { continue; }
            const list = Array.isArray(data) ? data : [data];
            for (const q of list) {
                const url = q && (q.img_url || q.image || q.zdjecie);
                if (url) refs.push([path.relative(ROOT, file), q.id || '?', url]);
            }
        }
    }
    const hasla = path.join(ROOT, 'Pytania_Gorace_Krzesla', 'hasla.json');
    if (fs.existsSync(hasla)) {
        for (const [cat, items] of Object.entries(JSON.parse(fs.readFileSync(hasla, 'utf8')))) {
            for (const it of items) if (it && typeof it === 'object' && it.image) refs.push(['hasla.json', `${cat} / ${it.text}`, it.image]);
        }
    }

    let problems = 0, remote = 0;
    for (const [src, id, url] of refs) {
        if (/^https?:\/\//i.test(url)) {
            if (!CHECK_REMOTE) { remote++; continue; }
            const status = await checkRemote(url);
            if (!(status >= 200 && status < 400)) { console.log(`[ZDALNY ${status}] ${src} :: ${id} :: ${url}`); problems++; }
            await new Promise(r => setTimeout(r, 1000));
            continue;
        }
        const local = path.join(PUBLIC, url.replace(/^\//, ''));
        if (!fs.existsSync(local)) { console.log(`[BRAK PLIKU] ${src} :: ${id} :: ${url}`); problems++; continue; }
        const expected = EXT_TYPE[path.extname(local).toLowerCase()];
        const actual = sniffType(local);
        if (expected && actual !== 'unknown' && expected !== actual) {
            console.log(`[ZŁY FORMAT] ${src} :: ${id} :: ${url} (rozszerzenie ${expected}, a plik to ${actual})`);
            problems++;
        }
    }

    console.log(`\nSprawdzono ${refs.length} odwołań do zdjęć${CHECK_REMOTE ? '' : ` (${remote} zdalnych pominięto — użyj --remote)`}.`);
    console.log(problems ? `Znaleziono problemów: ${problems}` : 'Wszystko w porządku.');
    process.exit(problems ? 1 : 0);
}

main();
