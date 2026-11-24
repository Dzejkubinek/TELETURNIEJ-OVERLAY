/**
 * Generator bazy pytań ze zdjęciami (content/pytania/BAZA_PYTAN_ZDJECIA.json)
 * oraz kategorii "The Floor" dla Gorących Krzeseł (games/gorace-krzeslo/content/hasla/hasla.json + WZOR_HASLA.json).
 *
 * Zasady:
 *  - wyłącznie pytania ABCD i TAK/NIE (żadnych otwartych, żadnych ciekawostek),
 *  - każde pytanie dotyczy rozpoznania tego, co jest NA ZDJĘCIU,
 *  - każde zdjęcie z listy poniżej zostało ręcznie zweryfikowane (zawartość pliku = poprawna odpowiedź).
 *
 * Uruchomienie: node scripts/build_full_image_and_floor_db.js
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const IMG = (f) => `/img_cache/${f}`;

// Szablony pytań per kategoria
const CATEGORIES = {
    'Zabytki i Miejsca Świata': {
        floor: 'The Floor - Słynne Budowle i Miejsca',
        abcd: 'Jakie miejsce widać na zdjęciu?',
        tn: (n) => `Czy na zdjęciu jest ${n}?`
    },
    'Zwierzęta i Przyroda': {
        floor: 'The Floor - Zwierzęta Świata',
        abcd: 'Jakie zwierzę widać na zdjęciu?',
        tn: (n) => `Czy zwierzę na zdjęciu to ${n.toLowerCase()}?`
    },
    'Sztuka i Malarstwo': {
        floor: 'The Floor - Słynne Dzieła Sztuki',
        abcd: 'Jaki tytuł nosi dzieło widoczne na zdjęciu?',
        tn: (n) => `Czy to dzieło nosi tytuł „${n}”?`
    },
    'Flagi i Symbole': {
        floor: 'The Floor - Flagi Państw',
        abcd: 'Do którego państwa należy ta flaga?',
        tn: (n) => `Czy to flaga państwa ${n}?`
    },
    'Kosmos i Astronomia': {
        floor: 'The Floor - Kosmos',
        abcd: 'Co przedstawia to zdjęcie?',
        tn: (n) => `Czy na zdjęciu jest ${n}?`
    },
    'Jedzenie i Kulinaria': {
        floor: 'The Floor - Jedzenie',
        abcd: 'Co widać na zdjęciu?',
        tn: (n) => `Czy na zdjęciu jest ${n.toLowerCase()}?`
    }
};

// [plik, poprawna odpowiedź, [3 błędne odpowiedzi], opcje]
//   opcje.q      — własna treść pytania ABCD
//   opcje.floor  — nazwa hasła w Gorących Krzesłach (domyślnie = poprawna odpowiedź)
//   opcje.noTN   — nie generuj wersji TAK/NIE
//   opcje.diff   — trudność (domyślnie "srednie")
const ITEMS = {
    'Zabytki i Miejsca Świata': [
        ['IMG_ZAB01.jpg', 'Wieża Eiffla', ['Tokyo Tower', 'Wieża Blackpool', 'Wieża Petřín'], { diff: 'latwe' }],
        ['IMG_ZAB02.jpg', 'Koloseum', ['Arena w Weronie', 'Panteon', 'Teatr Marcellusa'], { diff: 'latwe' }],
        ['IMG_ZAB03.JPG', 'Tadż Mahal', ['Meczet Szejka Zajida', 'Błękitny Meczet', 'Złota Świątynia w Amritsarze'], { diff: 'latwe' }],
        ['IMG_ZAB04.jpg', 'Most Golden Gate', ['Most Brookliński', 'Most 25 Kwietnia w Lizbonie', 'Tower Bridge'], { diff: 'latwe' }],
        ['IMG_ZAB05.jpg', 'Opera w Sydney', ['Filharmonia nad Łabą w Hamburgu', 'Muzeum Guggenheima w Bilbao', 'Teatr Esplanade w Singapurze'], { diff: 'latwe' }],
        ['IMG_ZAB06.jpg', 'Big Ben', ['Baszta Spasska na Kremlu', 'Ratusz w Monachium', 'Wieża Zegarowa w Pradze']],
        ['IMG_ZAB07.jpg', 'Stonehenge', ['Kamienne kręgi w Carnac', 'Krąg Avebury', 'Newgrange']],
        ['IMG_ZAB08.jpg', 'Statua Wolności', ['Chrystus Odkupiciel', 'Pomnik Bavaria w Monachium', 'Matka Ojczyzna Wzywa'], { diff: 'latwe' }],
        ['IMG_ZAB09.jpg', 'Sagrada Família', ['Katedra w Kolonii', 'Katedra w Mediolanie', 'Katedra Notre-Dame'], {}],
        ['IMG_ZAB10.jpg', 'Góra Fudżi', ['Kilimandżaro', 'Wezuwiusz', 'Etna']],
        ['IMG_ZAB16.jpg', 'Krzywa Wieża w Pizie', ['Wieża Asinelli w Bolonii', 'Kampanila św. Marka w Wenecji', 'Krzywa Wieża w Toruniu'], { diff: 'latwe' }],
        ['IMG_ZAB17.jpg', 'Piramidy w Gizie', ['Piramidy w Meroe', 'Piramida Słońca w Teotihuacán', 'Chichén Itzá'], { diff: 'latwe' }],
        ['IMG_ZAB18.jpg', 'Partenon', ['Panteon w Rzymie', 'Świątynia Zeusa Olimpijskiego', 'Walhalla w Ratyzbonie']],
        ['zgab_001.jpg', 'Machu Picchu', ['Chichén Itzá', 'Teotihuacán', 'Petra']],
        ['zgab_002.jpg', 'Angkor Wat', ['Borobudur', 'Wat Arun', 'Bagan'], { diff: 'trudne' }],
        ['zgab_003.jpg', 'Hagia Sophia', ['Błękitny Meczet', 'Meczet Umajjadów', 'Tadż Mahal'], { diff: 'trudne' }],
        ['zgab_004.JPG', 'Petra', ['Abu Simbel', 'Persepolis', 'Jaskinie Ellora'], { diff: 'trudne' }]
    ],
    'Zwierzęta i Przyroda': [
        ['IMG_ZWI01.jpg', 'Żyrafa', ['Okapi', 'Wielbłąd', 'Lama'], { diff: 'latwe' }],
        ['IMG_ZWI02.jpg', 'Gepard', ['Lampart', 'Jaguar', 'Serwal']],
        ['IMG_ZWI03.jpg', 'Dziobak', ['Wydra', 'Bóbr', 'Kolczatka']],
        ['IMG_ZWI04.jpg', 'Paw', ['Bażant', 'Indyk', 'Kur bankiwa'], { diff: 'latwe' }],
        ['IMG_ZWI05.jpg', 'Niedźwiedź polarny', ['Niedźwiedź brunatny', 'Baribal', 'Wilk polarny'], { diff: 'latwe' }],
        ['IMG_ZWI06.jpg', 'Czarna wdowa', ['Ptasznik', 'Krzyżak ogrodowy', 'Pająk wilczy']],
        ['IMG_ZWI10.JPG', 'Panda wielka', ['Panda mała', 'Niedźwiedź malajski', 'Borsuk'], { diff: 'latwe' }],
        ['IMG_ZWI11.jpg', 'Koala', ['Wombat', 'Leniwiec', 'Opos'], { diff: 'latwe' }],
        ['IMG_ZWI12.jpg', 'Lemur katta', ['Szop pracz', 'Marmozeta', 'Wari']],
        ['IMG_ZWI14.jpg', 'Tukan', ['Dzioborożec', 'Ara', 'Kakadu']],
        ['zgzwi_002.jpg', 'Meduza', ['Ukwiał', 'Rozgwiazda', 'Mątwa'], { diff: 'trudne' }],
        ['zgzwi_003.jpg', 'Ośmiornica', ['Kałamarnica', 'Mątwa', 'Łodzik']]
    ],
    'Sztuka i Malarstwo': [
        ['IMG_MAL01.jpg', 'Mona Lisa', ['Dama z gronostajem', 'Dziewczyna z perłą', 'Madonna Sykstyńska'], { diff: 'latwe' }],
        ['IMG_MAL02.jpg', 'Gwiaździsta noc', ['Słoneczniki', 'Taras kawiarni w nocy', 'Impresja, wschód słońca']],
        ['IMG_MAL03.jpg', 'Krzyk', ['Melancholia', 'Guernica', 'Wędrowiec nad morzem mgły'], { diff: 'latwe' }],
        ['IMG_MAL04.jpg', 'Narodziny Wenus', ['Wiosna (Primavera)', 'Szkoła ateńska', 'Stworzenie Adama']],
        ['IMG_MAL05.jpg', 'Dziewczyna z perłą', ['Mleczarka', 'Mona Lisa', 'Dama z gronostajem']],
        ['IMG_MAL06.jpg', 'Straż nocna', ['Lekcja anatomii doktora Tulpa', 'Las Meninas', 'Bitwa pod Grunwaldem'], { diff: 'trudne' }],
        ['zgmal_001.jpg', 'Stworzenie Adama', ['Sąd Ostateczny', 'Szkoła ateńska', 'Narodziny Wenus']],
        ['zgmal_002.jpg', 'Las Meninas', ['Straż nocna', 'Portret małżonków Arnolfinich', 'Lekcja anatomii doktora Tulpa'], { diff: 'trudne' }],
        ['zgmal_004.jpg', 'Amerykański gotyk', ['Matka Whistlera', 'Nocne marki', 'Świat Krystyny'], { diff: 'trudne' }]
    ],
    'Flagi i Symbole': [
        ['IMG_FLAG01.svg', 'Japonia', ['Korea Południowa', 'Bangladesz', 'Chiny'], { diff: 'latwe' }],
        ['IMG_FLAG02.svg', 'Brazylia', ['Portugalia', 'Jamajka', 'Argentyna'], { diff: 'latwe' }],
        ['IMG_FLAG03.svg', 'Nepal', ['Bhutan', 'Sri Lanka', 'Tybet']],
        ['IMG_FLAG04.svg', 'Francja', ['Holandia', 'Rosja', 'Włochy'], { diff: 'latwe' }],
        ['IMG_FLAG05.svg', 'RPA', ['Kenia', 'Jamajka', 'Zimbabwe']],
        // zgfla_* to pliki PNG (oryginały miały błędne rozszerzenie .svg)
        ['zgfla_001.png', 'Bhutan', ['Nepal', 'Sri Lanka', 'Wietnam'], { diff: 'trudne' }],
        ['zgfla_002.png', 'Sri Lanka', ['Bhutan', 'Indie', 'Malediwy'], { diff: 'trudne' }],
        ['zgfla_003.png', 'Mozambik', ['Angola', 'Zimbabwe', 'Kenia'], { diff: 'trudne' }],
        ['zgfla_004.png', 'Wielka Brytania', ['Australia', 'Nowa Zelandia', 'Islandia'], { diff: 'latwe' }]
    ],
    'Kosmos i Astronomia': [
        ['IMG_KOS01.jpg', 'Saturn', ['Jowisz', 'Uran', 'Neptun'], { diff: 'latwe' }],
        ['IMG_KOS02.jpg', 'Mars', ['Wenus', 'Merkury', 'Jowisz'], { diff: 'latwe' }],
        ['IMG_KOS03.jpg', 'Mgławica Helix', ['Mgławica Kraba', 'Mgławica Oriona', 'Galaktyka Andromedy'], { diff: 'trudne' }],
        ['IMG_KOS04.png', 'Blada Niebieska Kropka', ['Wschód Ziemi', 'Filary Stworzenia', 'Ultragłębokie Pole Hubble\'a'], { diff: 'trudne', noTN: true }],
        ['IMG_KOS05.jpg', 'Na Księżycu', ['Na Marsie', 'Na pustyni w Nevadzie', 'Na stacji ISS'], { q: 'Gdzie zostało zrobione to zdjęcie astronauty?', floor: 'Astronauta na Księżycu', noTN: true, diff: 'latwe' }],
        ['zgkos_001.jpg', 'Ziemia', ['Mars', 'Wenus', 'Słońce'], { q: 'Co widać nad horyzontem Księżyca na tym zdjęciu?', floor: 'Wschód Ziemi', noTN: true }],
        ['zgkos_002.jpg', 'Tysiące odległych galaktyk', ['Pas planetoid', 'Pierścienie Saturna z bliska', 'Burza piaskowa na Marsie'], { floor: 'Ultragłębokie Pole Hubble\'a', noTN: true }],
        ['zgkos_004.jpg', 'Mgławica Kraba', ['Mgławica Helix', 'Mgławica Oriona', 'Galaktyka Andromedy'], { diff: 'trudne' }]
    ],
    'Jedzenie i Kulinaria': [
        ['IMG_JED01.jpg', 'Sashimi', ['Ceviche', 'Carpaccio', 'Poke']],
        ['IMG_JED02.jpg', 'Żurek', ['Rosół', 'Kapuśniak', 'Flaki']],
        ['IMG_JED03.jpg', 'Spaghetti carbonara', ['Spaghetti bolognese', 'Pad thai', 'Lasagne'], { diff: 'latwe' }],
        ['IMG_JED04.jpg', 'Kimchi', ['Bigos', 'Coleslaw', 'Pikle z rzodkiewki']],
        ['IMG_JED05.jpg', 'Lody matcha', ['Lody pistacjowe', 'Guacamole', 'Mus z awokado']],
        ['zgjedk_002.jpg', 'Grzyby', ['Korzeń imbiru', 'Bulwy żeń-szenia', 'Pędy bambusa'], { floor: 'Grzyby matsutake', noTN: true, diff: 'latwe' }]
    ]
};

// Deterministyczny generator losowy (stały wynik przy każdym uruchomieniu)
function seededRandom(seedStr) {
    let h = 2166136261;
    for (const ch of seedStr) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; };
}
function shuffle(arr, seed) {
    const a = arr.slice();
    const rnd = seededRandom(seed);
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rnd() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

// ==========================================
// 1. BAZA PYTAŃ ZE ZDJĘCIAMI (WYŁĄCZNIE ABCD I TAK/NIE)
// ==========================================
const imageQuestions = [];
const floorCategories = {};
let tnCounter = 0;

for (const [kategoria, items] of Object.entries(ITEMS)) {
    const cat = CATEGORIES[kategoria];
    floorCategories[cat.floor] = [];

    for (const [file, correct, wrong, opts = {}] of items) {
        const imgPath = path.join(ROOT, 'content', 'obrazki-pytan', file);
        if (!fs.existsSync(imgPath)) {
            console.warn(`[WARN] Brak pliku ${file} — pomijam`);
            continue;
        }
        const baseId = 'IMG_' + path.basename(file, path.extname(file)).replace(/^IMG_/, '').toUpperCase();
        const trudnosc = opts.diff || 'srednie';

        // ABCD
        const letters = ['A', 'B', 'C', 'D'];
        const options = shuffle([correct, ...wrong], baseId);
        imageQuestions.push({
            id: baseId,
            kategoria,
            typ: 'ABCD',
            trudnosc,
            pytanie: opts.q || cat.abcd,
            img_url: IMG(file),
            warianty: Object.fromEntries(letters.map((l, i) => [l, options[i]])),
            poprawna: letters[options.indexOf(correct)],
            zrodlo: 'Baza Pytań ze Zdjęciami'
        });

        // TAK/NIE — mniej więcej co drugie zdjęcie, na przemian prawdziwe i fałszywe twierdzenie
        if (!opts.noTN && seededRandom(baseId + '_tn')() < 0.5) {
            const isTrue = tnCounter++ % 2 === 0;
            const claim = isTrue ? correct : wrong[0];
            imageQuestions.push({
                id: baseId + '_TN',
                kategoria,
                typ: 'TAKNIE',
                trudnosc: 'latwe',
                pytanie: cat.tn(claim),
                img_url: IMG(file),
                warianty: { Tak: '', Nie: '' },
                poprawna: isTrue ? 'Tak' : 'Nie',
                zrodlo: 'Baza Pytań ze Zdjęciami'
            });
        }

        // Hasło The Floor dla Gorących Krzeseł
        floorCategories[cat.floor].push({ text: opts.floor || correct, image: IMG(file) });
    }
}

const imageQuestionsPath = path.join(ROOT, 'content', 'pytania', 'BAZA_PYTAN_ZDJECIA.json');
fs.writeFileSync(imageQuestionsPath, JSON.stringify(imageQuestions, null, 2), 'utf8');
const nAbcd = imageQuestions.filter(q => q.typ === 'ABCD').length;
console.log(`[OK] Zapisano ${imageQuestions.length} pytań ze zdjęciami (${nAbcd} ABCD + ${imageQuestions.length - nAbcd} TAK/NIE) do BAZA_PYTAN_ZDJECIA.json`);

// ==========================================
// 2. GORĄCE KRZESŁA - KATEGORIE THE FLOOR
// ==========================================
const haslaPath = path.join(ROOT, 'games', 'gorace-krzeslo', 'content', 'hasla', 'hasla.json');
const wzorPath = path.join(ROOT, 'games', 'gorace-krzeslo', 'content', 'hasla', 'WZOR_HASLA.json');

function updateHaslaFile(file) {
    let existing = {};
    if (fs.existsSync(file)) {
        try { existing = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.warn(`[WARN] Nie można odczytać ${file}: ${e.message}`); }
    }
    // Usuń stare kategorie "The Floor" (mogły mieć błędne przypisania zdjęć) i dodaj aktualne na początku
    const userCategories = Object.fromEntries(Object.entries(existing).filter(([k]) => !k.startsWith('The Floor')));
    fs.writeFileSync(file, JSON.stringify({ ...floorCategories, ...userCategories }, null, 4), 'utf8');
}
updateHaslaFile(haslaPath);
updateHaslaFile(wzorPath);
console.log(`[OK] Zaktualizowano hasla.json oraz WZOR_HASLA.json (${Object.keys(floorCategories).length} kategorii The Floor, ${Object.values(floorCategories).flat().length} haseł ze zdjęciami)`);
