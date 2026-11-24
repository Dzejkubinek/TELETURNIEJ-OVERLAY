/**
 * Buduje bazę polskich artystów dla trybu "Zgadnij Melodię" (games/muzyka/content/polskie_hity.json).
 *
 * Dla każdego artysty wyszukuje jego ID w Deezer API (darmowe, bez klucza) i zapisuje je w bazie,
 * żeby w trakcie gry nie trafić na zagranicznego wykonawcę o tej samej nazwie.
 * Artyści z ręcznie wpisanym `deezerId` (OVERRIDES) nie są wyszukiwani.
 *
 * Uruchomienie: npm run build:music
 *   --check  dodatkowo wypisuje 3 najpopularniejsze utwory każdego artysty (do ręcznej weryfikacji)
 */
const fs = require('fs');
const path = require('path');
const { deezerGet, getTopTracks } = require('../games/muzyka/musicApi');

const OUT = path.join(__dirname, '..', 'games', 'muzyka', 'content', 'polskie_hity.json');
const CHECK = process.argv.includes('--check');

const CATEGORIES = {
    'Klasyka PRL': [
        'Czesław Niemen', 'Maryla Rodowicz', 'Perfect', 'Lady Pank', 'Budka Suflera', 'Republika', 'Kombi',
        'Maanam', 'Krzysztof Krawczyk', 'Anna Jantar', 'Czerwone Gitary', 'Skaldowie', 'Bajm', 'Lombard',
        'Seweryn Krajewski', 'Urszula', 'Dżem', 'Wanda i Banda', 'Irena Santor', 'Krzysztof Klenczon', 'Zbigniew Wodecki'
    ],
    'Lata 90 i 2000': [
        'Kult', 'T.Love', 'Hey', 'Myslovitz', 'Varius Manx', 'Ich Troje', 'Wilki', 'Kayah', 'Edyta Górniak',
        'Feel', 'Golec uOrkiestra', 'Virgin', 'Sistars', 'Kasia Kowalska', 'Andrzej Piaseczny', 'Łzy',
        'Enej', 'Kasia Cerekwicka', 'Blue Café', 'Ania Dąbrowska', 'Strachy na Lachy'
    ],
    'Współczesny pop': [
        'Dawid Podsiadło', 'sanah', 'Daria Zawiałow', 'Kwiat Jabłoni', 'Ralph Kaminski', 'Margaret', 'Brodka',
        'Sylwia Grzeszczak', 'Viki Gabor', 'Kortez', 'Organek', 'Krzysztof Zalewski',
        'Mrozu', 'Natalia Szroeder', 'Michał Szpak', 'Doda', 'Ania Karwan', 'Vito Bambino', 'Bovska'
    ],
    'Polski rap': [
        'Taco Hemingway', 'Quebonafide', 'Mata', 'O.S.T.R.', 'Paktofonika', 'Sokół', 'Peja', 'Pezet',
        'Białas', 'Kizo', 'Bedoes 2115', 'Sobel', 'Young Leosia', 'Żabson', 'Szpaku', 'Tede', 'Kękę',
        'Malik Montana', 'Paluch', 'Otsochodzi', 'Oki'
    ],
    'Disco polo': [
        'Akcent', 'Boys', 'Weekend', 'Top One', 'Classic', 'Piękni i Młodzi', 'Skaner',
        'Bayer Full', 'Exaited', 'Power Play', 'Defis', 'After Party', 'Mig', 'Skolim', 'Łobuzy'
    ]
};

// Ręczne ID dla niejednoznacznych nazw (uzupełniane po weryfikacji --check)
const OVERRIDES = {
    'Czesław Niemen': 4328841, // w Deezerze jako "Niemen"
    'Feel': 382667181,         // nie francuski "FEEL"
    'Weekend': 5832867,        // nie niemiecki "Weekend"
    'Mig': 120005552,          // nie francuski "Mig"
    'Akcent': 86140602         // nie rumuński "Akcent"
};

// Wybierz wykonawcę, którego nazwa dokładnie pasuje; przy kilku — tego z największą liczbą fanów
function pickArtist(name, results) {
    const norm = s => s.toLowerCase().normalize('NFKC').trim();
    const exact = results.filter(a => norm(a.name) === norm(name));
    const pool = exact.length ? exact : results.slice(0, 1);
    return pool.sort((a, b) => (b.nb_fan || 0) - (a.nb_fan || 0))[0] || null;
}

async function main() {
    const out = { _info: 'Baza polskich artystów dla trybu Zgadnij Melodię. Generowana przez scripts/build_music_db.js — edytuj listę tam.', categories: {} };
    let missing = 0;

    for (const [cat, artists] of Object.entries(CATEGORIES)) {
        out.categories[cat] = [];
        for (const name of artists) {
            let id = OVERRIDES[name];
            if (!id) {
                const res = await deezerGet(`/search/artist?q=${encodeURIComponent(name)}&limit=10`);
                const a = pickArtist(name, res.data || []);
                if (!a) { console.warn(`[BRAK] ${cat} / ${name}`); missing++; continue; }
                id = a.id;
                if (a.name.toLowerCase() !== name.toLowerCase()) console.warn(`[UWAGA] ${name} -> dopasowano "${a.name}" (${a.id})`);
            }
            out.categories[cat].push({ name, deezerId: id });

            if (CHECK) {
                // Te same filtry co w grze (główny wykonawca, bez live/remixów, oczyszczone tytuły)
                const tracks = await getTopTracks({ name, deezerId: id });
                const flag = tracks.length < 3 ? '[MAŁO] ' : '';
                console.log(`${flag}${cat.padEnd(16)} ${name.padEnd(20)} ${String(id).padEnd(10)} ${tracks.length} utw.: ${tracks.slice(0, 3).map(t => t.title).join(' | ')}`);
            }
            await new Promise(r => setTimeout(r, 120)); // limit Deezer: 50 zapytań / 5 s
        }
    }

    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(out, null, 2), 'utf8');
    const total = Object.values(out.categories).flat().length;
    console.log(`\n[OK] Zapisano ${total} artystów w ${Object.keys(out.categories).length} kategoriach (${missing} nie znaleziono) -> ${path.relative(process.cwd(), OUT)}`);
}

main().catch(e => { console.error(e); process.exit(1); });
