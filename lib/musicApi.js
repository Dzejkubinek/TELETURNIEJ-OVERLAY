/**
 * musicApi.js — źródło utworów dla trybu "Zgadnij Melodię" (tylko polscy wykonawcy).
 *
 * Deezer API: darmowe, bez klucza, 30-sekundowe fragmenty MP3. Linki do fragmentów są podpisane
 * i wygasają, dlatego listy utworów trzymamy w pamięci tylko przez kilkanaście minut i pobieramy je
 * na bieżąco przy losowaniu rundy.
 * Baza artystów (z ID Deezera): Pytania_Audio/polskie_hity.json (generuje scripts/build_music_db.js).
 */
const https = require('https');
const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, '..', 'Pytania_Audio', 'polskie_hity.json');
const TRACKS_TTL_MS = 15 * 60 * 1000;
const TOP_TRACKS_PER_ARTIST = 10; // tylko największe hity, żeby dało się je rozpoznać
const SKIP_TITLE = /\b(remix|live|instrumental|karaoke|acoustic|akustycznie|intro|outro|skit|sped up|slowed)\b/i;

// "Cykady na Cykladach (2011 Remaster)" -> "Cykady na Cykladach", "To nie tak (Album Version)" -> "To nie tak"
function cleanTitle(title) {
    return title
        .replace(/\s*[([][^)\]]*(remaster|version|edit|feat\.?|ft\.|wersja|z filmu|piosenka do|mix)[^)\]]*[)\]]/gi, '')
        .replace(/\s+-\s+.*(remaster|version|edit|z filmu).*$/i, '')
        .trim();
}
// Klucz porównania tytułów: bez polskich znaków, wielkości liter i interpunkcji ("Słodkiego, miłego życia" == "Slodkiego milego zycia")
const titleKey = t => t.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'l').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const tracksCache = new Map(); // deezerId -> { at, tracks }

function deezerGet(apiPath) {
    return new Promise((resolve, reject) => {
        const req = https.get('https://api.deezer.com' + apiPath, { headers: { 'User-Agent': 'ETPGames/2.0' } }, res => {
            let data = '';
            res.on('data', c => data += c);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    if (json.error) return reject(new Error(`Deezer: ${json.error.message || json.error.type}`));
                    resolve(json);
                } catch (e) {
                    reject(new Error(`Deezer: niepoprawna odpowiedź (HTTP ${res.statusCode})`));
                }
            });
        });
        req.on('error', reject);
        req.setTimeout(8000, () => req.destroy(new Error('Deezer: timeout')));
    });
}

function loadDb() {
    if (!fs.existsSync(DB_FILE)) return { categories: {} };
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
}

function getCategories() {
    const db = loadDb();
    return Object.entries(db.categories || {}).map(([name, artists]) => ({ name, artists: artists.length }));
}

async function getTopTracks(artist) {
    const cached = tracksCache.get(artist.deezerId);
    if (cached && Date.now() - cached.at < TRACKS_TTL_MS) return cached.tracks;

    const res = await deezerGet(`/artist/${artist.deezerId}/top?limit=${TOP_TRACKS_PER_ARTIST}`);
    const seen = new Set();
    const tracks = (res.data || [])
        // tylko utwory, w których to główny wykonawca (duety/featuringi innych artystów dawałyby dwie poprawne odpowiedzi)
        .filter(t => t.preview && t.readable !== false && t.artist && t.artist.id === artist.deezerId && !SKIP_TITLE.test(t.title))
        .map(t => ({
            id: t.id,
            title: cleanTitle(t.title_short || t.title),
            artist: artist.name,
            preview: t.preview,
            cover: (t.album && (t.album.cover_xl || t.album.cover_big || t.album.cover_medium)) || null
        }))
        .filter(t => {
            const key = titleKey(t.title);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    tracksCache.set(artist.deezerId, { at: Date.now(), tracks });
    return tracks;
}

const shuffle = arr => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
};

/**
 * Losuje rundę: utwór + 4 odpowiedzi ABCD ("Wykonawca – Tytuł"), każda od innego wykonawcy z wybranych kategorii.
 * @param {string[]} categoryNames — puste = wszystkie kategorie
 * @param {number[]} usedTrackIds — utwory już zagrane (nie powtarzamy)
 */
async function drawRound(categoryNames = [], usedTrackIds = []) {
    const db = loadDb();
    const selected = categoryNames.length ? categoryNames : Object.keys(db.categories || {});
    const artists = [...new Map(selected.flatMap(c => db.categories[c] || []).map(a => [a.deezerId, a])).values()];
    if (artists.length < 4) throw new Error('Za mało wykonawców w wybranych kategoriach (minimum 4).');

    const used = new Set(usedTrackIds);
    const order = shuffle(artists);
    let answer = null, answerArtist = null;

    for (const artist of order.slice(0, 8)) {
        try {
            const fresh = (await getTopTracks(artist)).filter(t => !used.has(t.id));
            if (fresh.length) { answer = fresh[Math.floor(Math.random() * fresh.length)]; answerArtist = artist; break; }
        } catch (e) {
            console.warn(`[MUZYKA] ${artist.name}: ${e.message}`);
        }
    }
    if (!answer) throw new Error('Nie udało się wylosować utworu (brak nowych utworów lub Deezer nie odpowiada).');

    const distractors = [];
    for (const artist of order) {
        if (distractors.length === 3) break;
        if (artist.deezerId === answerArtist.deezerId) continue;
        try {
            const tracks = (await getTopTracks(artist)).filter(t => titleKey(t.title) !== titleKey(answer.title));
            if (tracks.length) distractors.push(tracks[Math.floor(Math.random() * tracks.length)]);
        } catch (e) { /* pomiń wykonawcę */ }
    }
    if (distractors.length < 3) throw new Error('Nie udało się dobrać 3 błędnych odpowiedzi.');

    const letters = ['A', 'B', 'C', 'D'];
    const options = shuffle([answer, ...distractors]);
    return {
        trackId: answer.id,
        title: answer.title,
        artist: answer.artist,
        preview: answer.preview,
        cover: answer.cover,
        options: Object.fromEntries(options.map((t, i) => [letters[i], `${t.artist} – ${t.title}`])),
        correct: letters[options.indexOf(answer)]
    };
}

module.exports = { deezerGet, getCategories, getTopTracks, drawRound };
