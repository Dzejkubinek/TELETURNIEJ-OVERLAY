/**
 * imageCache.js — Moduł proxy/cache dla obrazów z Wikimedia Commons
 * 
 * Zamiast przekazywać do OBS bezpośrednie URLe Wikimedia (redirect 302, CORS, 403),
 * pobieramy obraz na dysk do content/obrazki-pytan/ i serwujemy lokalnie pod /img_cache/.
 */

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const CACHE_DIR = path.resolve(__dirname, '..', '..', 'content', 'obrazki-pytan');

// Upewnij się że folder istnieje
if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
}

/**
 * Wyciąga nazwę pliku z URLa wikimedia Special:FilePath
 * np. "https://commons.wikimedia.org/wiki/Special:FilePath/Tour_Eiffel.jpg" → "Tour_Eiffel.jpg"
 */
function extractFilenameFromUrl(url) {
    if (!url) return null;
    
    // Format Special:FilePath/FILENAME (może mieć parametry ?width=...)
    const filePathMatch = url.match(/Special:FilePath\/([^?#]+)/i);
    if (filePathMatch) return decodeURIComponent(filePathMatch[1]);
    
    // Format upload.wikimedia.org/.../thumb/.../FILENAME/NNNpx-FILENAME
    if (url.includes('/thumb/')) {
        const parts = url.split('?')[0].split('/');
        const candidate = parts[parts.length - 2];
        if (candidate && candidate.includes('.')) {
            return decodeURIComponent(candidate);
        }
    }

    // Format upload.wikimedia.org/.../FILENAME (bez thumb)
    const uploadMatch = url.match(/upload\.wikimedia\.org\/.*\/([^\/?#]+)$/);
    if (uploadMatch) {
        let fn = decodeURIComponent(uploadMatch[1]);
        return fn.replace(/^\d+px-/, '');
    }
    
    // Fallback — ostatni segment URL bez query params
    const cleanUrl = url.split('?')[0];
    const parts = cleanUrl.split('/');
    let last = decodeURIComponent(parts[parts.length - 1]);
    return last.replace(/^\d+px-/, '');
}

/**
 * Odpytuje Wikimedia API żeby uzyskać bezpośredni URL do pliku
 * Zamiast polegać na redirect Special:FilePath, używamy imageinfo
 */
/**
 * Rozszerzenie pliku w cache. Wikimedia zwraca miniatury SVG jako PNG (thumburl "...svg.png"),
 * więc SVG zapisujemy jako .png — inaczej przeglądarka nie wyświetli pliku (zła zawartość vs rozszerzenie).
 */
function cacheExtFor(filename) {
    const ext = path.extname(filename).toLowerCase() || '.jpg';
    return ext === '.svg' ? '.png' : ext;
}

function resolveWikimediaDirectUrl(filename) {
    return new Promise((resolve, reject) => {
        const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&titles=File:${encodeURIComponent(filename)}&prop=imageinfo&iiprop=url&iiurlwidth=1280&format=json`;
        
        https.get(apiUrl, {
            headers: {
                'User-Agent': 'TeleturniejQuizApp/1.0 (local quiz game; contact: none)'
            }
        }, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    const pages = json.query.pages;
                    const pageId = Object.keys(pages)[0];
                    
                    if (pageId === '-1' || !pages[pageId].imageinfo) {
                        // Plik nie istnieje na Wikimedia
                        reject(new Error(`Plik "${filename}" nie istnieje na Wikimedia Commons`));
                        return;
                    }
                    
                    // Zwróć zoptymalizowany thumbnail 1280px zamiast 700MB oryginału
                    const directUrl = pages[pageId].imageinfo[0].thumburl || pages[pageId].imageinfo[0].url;
                    resolve(directUrl);
                } catch (e) {
                    reject(new Error(`Błąd parsowania odpowiedzi API: ${e.message}`));
                }
            });
        }).on('error', reject);
    });
}

/**
 * Pobiera plik z podanego URL i zapisuje na dysku
 * Obsługuje redirecty (301/302)
 */
function downloadFile(url, destPath, redirectCount = 0) {
    return new Promise((resolve, reject) => {
        if (redirectCount > 5) {
            reject(new Error('Za dużo przekierowań'));
            return;
        }

        const client = url.startsWith('https') ? https : http;
        
        client.get(url, {
            headers: {
                'User-Agent': 'TeleturniejQuizApp/1.0 (local quiz game)'
            }
        }, (res) => {
            // Obsługa przekierowań
            if (res.statusCode === 301 || res.statusCode === 302 || res.statusCode === 303) {
                const redirectUrl = res.headers.location;
                if (redirectUrl) {
                    downloadFile(redirectUrl, destPath, redirectCount + 1).then(resolve).catch(reject);
                    return;
                }
            }

            if (res.statusCode !== 200) {
                reject(new Error(`HTTP ${res.statusCode} dla ${url}`));
                return;
            }

            const fileStream = fs.createWriteStream(destPath);
            res.pipe(fileStream);
            fileStream.on('finish', () => {
                fileStream.close();
                resolve(destPath);
            });
            fileStream.on('error', (err) => {
                fs.unlink(destPath, () => {}); // Posprzątaj niedokończony plik
                reject(err);
            });
        }).on('error', reject);
    });
}

/**
 * Główna funkcja: zapewnij że obraz jest w cache'u i zwróć lokalny URL
 * 
 * @param {string} originalUrl — URL z JSONa (np. Special:FilePath/...)
 * @param {string} questionId — ID pytania (np. IMG_ZAB01) do nazwy pliku w cache
 * @returns {Promise<string>} — lokalny URL do użycia w OBS (np. /img_cache/IMG_ZAB01.jpg)
 */
async function ensureCached(originalUrl, questionId) {
    if (!originalUrl) return null;
    // Lokalny plik (np. /img_cache/IMG_ZAB01.jpg) — nic do pobierania
    if (!/^https?:\/\//i.test(originalUrl)) return originalUrl;

    const filename = extractFilenameFromUrl(originalUrl);
    if (!filename) return originalUrl; // Nie da się przetworzyć, oddaj oryginał
    
    const ext = cacheExtFor(filename);
    const cacheFilename = `${questionId}${ext}`;
    const cachePath = path.join(CACHE_DIR, cacheFilename);
    const localUrl = `/img_cache/${cacheFilename}`;

    // Jeśli już mamy w cache — zwróć od razu
    if (fs.existsSync(cachePath)) {
        return localUrl;
    }

    try {
        // Krok 1: Uzyskaj bezpośredni URL z Wikimedia API
        console.log(`[IMG_CACHE] Resolving: ${filename}`);
        const directUrl = await resolveWikimediaDirectUrl(filename);
        
        // Krok 2: Pobierz plik na dysk
        console.log(`[IMG_CACHE] Downloading: ${directUrl}`);
        await downloadFile(directUrl, cachePath);
        
        console.log(`[IMG_CACHE] Cached: ${cacheFilename}`);
        return localUrl;
    } catch (err) {
        console.error(`[IMG_CACHE] BŁĄD dla ${questionId}: ${err.message}`);
        // Fallback: spróbuj pobrać bezpośrednio z oryginalnego URL (Special:FilePath robi redirect)
        try {
            // Dla SVG prosimy o render PNG (Special:FilePath?width=), żeby zawartość zgadzała się z rozszerzeniem .png
            const fallbackUrl = path.extname(filename).toLowerCase() === '.svg'
                ? originalUrl + (originalUrl.includes('?') ? '&' : '?') + 'width=1280'
                : originalUrl;
            await downloadFile(fallbackUrl, cachePath);
            console.log(`[IMG_CACHE] Cached (fallback): ${cacheFilename}`);
            return localUrl;
        } catch (err2) {
            console.error(`[IMG_CACHE] Fallback FAILED dla ${questionId}: ${err2.message}`);
            return originalUrl; // Ostatnia deska ratunku: oddaj oryginalny URL
        }
    }
}

/**
 * Pre-cache: pobierz wszystkie brakujące obrazy przy starcie serwera
 */
async function precacheAllImages(questionsDir) {
    const dir = path.resolve(questionsDir); // ścieżka bezwzględna do folderu z pytaniami
    if (!fs.existsSync(dir)) return;

    function getJsonFiles(d) {
        let results = [];
        const entries = fs.readdirSync(d, { withFileTypes: true });
        for (const entry of entries) {
            const fullPath = path.join(d, entry.name);
            if (entry.isDirectory()) {
                if (entry.name !== 'archiwum' && entry.name !== 'node_modules' && !entry.name.startsWith('.')) {
                    results = results.concat(getJsonFiles(fullPath));
                }
            } else if (entry.name.endsWith('.json')) {
                results.push(fullPath);
            }
        }
        return results;
    }

    const files = getJsonFiles(dir);
    let totalCached = 0;
    let totalFailed = 0;

    for (const fullPath of files) {
        try {
            const content = fs.readFileSync(fullPath, 'utf8');
            let questions = JSON.parse(content);
            if (!Array.isArray(questions)) questions = [questions];

            for (const q of questions) {
                if (q.img_url && q.id && /^https?:\/\//i.test(q.img_url)) {
                    const cachePath = path.join(CACHE_DIR, `${q.id}${cacheExtFor(extractFilenameFromUrl(q.img_url) || '')}`);
                    
                    if (!fs.existsSync(cachePath)) {
                        try {
                            await ensureCached(q.img_url, q.id);
                            totalCached++;
                            // Mały delay by nie zaspamować Wikimedia
                            await new Promise(r => setTimeout(r, 500));
                        } catch (e) {
                            totalFailed++;
                        }
                    }
                }
            }
        } catch (e) {
            console.error(`[IMG_CACHE] Błąd parsowania ${fullPath}: ${e.message}`);
        }
    }

    if (totalCached > 0 || totalFailed > 0) {
        console.log(`[IMG_CACHE] Pre-cache zakończony: ${totalCached} pobranych, ${totalFailed} błędów.`);
    }
}

module.exports = { ensureCached, precacheAllImages, extractFilenameFromUrl };
