/**
 * triviaApi.js — Integracja z Open Trivia DB oraz Groq LLM do tłumaczenia pytań na język polski
 */

const https = require('https');

// Klucz API czytany wyłącznie ze zmiennej środowiskowej (plik .env w katalogu głównym — patrz .env.example)
const GROQ_MODELS = ['openai/gpt-oss-120b', 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'];

// Słownik kategorii Open Trivia DB przetłumaczonych na język polski
const TRIVIA_CATEGORIES = [
    { id: 0,  name: 'Wszystko (Dowolna)', en: 'Any Category', icon: 'shuffle' },
    { id: 9,  name: 'Wiedza Ogólna', en: 'General Knowledge', icon: 'globe' },
    { id: 11, name: 'Film i Kino', en: 'Film', icon: 'film' },
    { id: 12, name: 'Muzyka', en: 'Music', icon: 'music' },
    { id: 15, name: 'Gry Wideo', en: 'Video Games', icon: 'gamepad-2' },
    { id: 22, name: 'Geografia', en: 'Geography', icon: 'map-pin' },
    { id: 23, name: 'Historia', en: 'History', icon: 'landmark' },
    { id: 17, name: 'Nauka i Przyroda', en: 'Science & Nature', icon: 'atom' },
    { id: 18, name: 'Informatyka i IT', en: 'Computers', icon: 'cpu' },
    { id: 21, name: 'Sport', en: 'Sports', icon: 'trophy' },
    { id: 20, name: 'Mitologia', en: 'Mythology', icon: 'sparkles' },
    { id: 10, name: 'Książki i Literatura', en: 'Books', icon: 'book-open' },
    { id: 14, name: 'Telewizja i Seriale', en: 'Television', icon: 'tv' },
    { id: 16, name: 'Gry Planszowe', en: 'Board Games', icon: 'dice-5' },
    { id: 19, name: 'Matematyka', en: 'Mathematics', icon: 'calculator' },
    { id: 25, name: 'Sztuka', en: 'Art', icon: 'palette' },
    { id: 26, name: 'Celebryci i Gwiazdy', en: 'Celebrities', icon: 'star' },
    { id: 27, name: 'Zwierzęta', en: 'Animals', icon: 'paw-print' },
    { id: 28, name: 'Pojazdy i Motoryzacja', en: 'Vehicles', icon: 'car' },
    { id: 29, name: 'Komiksy', en: 'Comics', icon: 'layers' },
    { id: 31, name: 'Anime i Manga', en: 'Anime & Manga', icon: 'tv-2' },
    { id: 32, name: 'Kreskówki i Animacje', en: 'Cartoons', icon: 'smile' }
];

// Pamięć podręczna wylosowanych pytań (hash pytań), aby unikać powtórek w sesji
const usedApiQuestions = new Set();

// Bufor pytań z Open Trivia DB dla uniknięcia limitu 1 zapytania na 5 sekund
const questionBuffer = new Map();

function getBufferKey(categoryId, difficulty) {
    return `${categoryId || 0}_${difficulty || 'all'}`;
}

/**
 * Dekodowanie encji HTML z Open Trivia DB
 */
function decodeHtml(html) {
    if (!html) return '';
    return html
        .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(dec))
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
        .replace(/&quot;/g, '"')
        .replace(/&#039;/g, "'")
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&eacute;/g, 'é')
        .replace(/&ntilde;/g, 'ñ')
        .replace(/&aring;/g, 'å')
        .replace(/&auml;/g, 'ä')
        .replace(/&ouml;/g, 'ö')
        .replace(/&uuml;/g, 'ü')
        .replace(/&oacute;/g, 'ó')
        .replace(/&iacute;/g, 'í')
        .replace(/&aacute;/g, 'á')
        .replace(/&uacute;/g, 'ú')
        .replace(/&rsquo;/g, "'")
        .replace(/&lsquo;/g, "'")
        .replace(/&ldquo;/g, '"')
        .replace(/&rdquo;/g, '"')
        .replace(/&hellip;/g, '…')
        .replace(/&mdash;/g, '—')
        .replace(/&ndash;/g, '–')
        .replace(/&shy;/g, '')
        .replace(/&nbsp;/g, ' ');
}

/**
 * Pobiera pytanie z Open Trivia DB z buforowaniem, mechanizmem retry i fallback
 */
async function fetchFromOpenTDB(categoryId, difficulty, retryCount = 0) {
    const key = getBufferKey(categoryId, difficulty);
    const buf = questionBuffer.get(key) || [];
    if (buf.length > 0) {
        return buf.pop();
    }

    let url = 'https://opentdb.com/api.php?amount=10&type=multiple';
    if (categoryId && categoryId !== '0' && categoryId !== 0 && categoryId !== 'Wszystko') {
        url += `&category=${categoryId}`;
    }
    if (difficulty && difficulty !== 'Wszystkie' && difficulty !== 'all') {
        const diffMap = {
            'latwe': 'easy', 'srednie': 'medium', 'trudne': 'hard',
            'easy': 'easy', 'medium': 'medium', 'hard': 'hard'
        };
        if (diffMap[difficulty]) url += `&difficulty=${diffMap[difficulty]}`;
    }

    return new Promise((resolve, reject) => {
        https.get(url, { headers: { 'User-Agent': 'TeleturniejETPGames/2.0' } }, res => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', async () => {
                try {
                    const json = JSON.parse(data);
                    if (json.response_code === 0 && json.results && json.results.length > 0) {
                        const results = json.results;
                        const first = results.pop();
                        questionBuffer.set(key, results);
                        return resolve(first);
                    }
                    // Kod 5: Rate limit (OpenTDB wymaga odczekania 5s)
                    if (json.response_code === 5 && retryCount < 2) {
                        await new Promise(r => setTimeout(r, 5200));
                        return fetchFromOpenTDB(categoryId, difficulty, retryCount + 1).then(resolve).catch(reject);
                    }
                    // Kod 1: Brak wystarczającej liczby pytań w tej kategorii/trudności -> spróbuj z dowolną trudnością lub kategorią
                    if (json.response_code === 1) {
                        if (difficulty && difficulty !== 'Wszystkie') {
                            return fetchFromOpenTDB(categoryId, null, retryCount).then(resolve).catch(reject);
                        }
                        if (categoryId && categoryId !== 0) {
                            return fetchFromOpenTDB(0, null, retryCount).then(resolve).catch(reject);
                        }
                    }
                    reject(new Error(`Open Trivia DB błąd: kod ${json.response_code}`));
                } catch (err) {
                    reject(new Error(`Błąd parsowania OpenTDB: ${err.message}`));
                }
            });
        }).on('error', reject);
    });
}

/**
 * Wywołuje Groq API z obsługą modeli rezerwowych
 */
async function callGroqTranslation(userPrompt) {
    const GROQ_API_KEY = process.env.GROQ_API_KEY;
    if (!GROQ_API_KEY) {
        throw new Error('Brak GROQ_API_KEY — dodaj klucz do pliku .env (wzór w .env.example)');
    }
    let lastError = null;

    for (const model of GROQ_MODELS) {
        try {
            const payload = {
                model: model,
                messages: [
                    {
                        role: 'system',
                        content: `Jesteś profesjonalnym tłumaczem pytań do teleturniejów w języku polskim (np. "Milionerzy", "Jeden z dziesięciu").
Przetłumacz pytanie, kategorię oraz odpowiedzi na naturalny, płynny i poprawny gramatycznie język polski.
Dbaj o precyzję merytoryczną i odpowiednie polskie nazewnictwo.
Zwróć WYŁĄCZNIE poprawny format JSON (bez komentarzy i znaczników markdown poza czystym JSON-em) o strukturze:
{
  "kategoria": "przetłumaczona nazwa kategorii po polsku",
  "pytanie": "treść pytania po polsku",
  "poprawna_odpowiedz": "przetłumaczona poprawna odpowiedź",
  "bledne_odpowiedzi": [
    "przetłumaczona błędna odpowiedź 1",
    "przetłumaczona błędna odpowiedź 2",
    "przetłumaczona błędna odpowiedź 3"
  ]
}`
                    },
                    {
                        role: 'user',
                        content: userPrompt
                    }
                ],
                response_format: { type: 'json_object' },
                temperature: 0.2
            };

            const postData = JSON.stringify(payload);

            const result = await new Promise((resolve, reject) => {
                const req = https.request('https://api.groq.com/openai/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${GROQ_API_KEY}`,
                        'Content-Type': 'application/json',
                        'Content-Length': Buffer.byteLength(postData)
                    },
                    timeout: 10000
                }, res => {
                    let data = '';
                    res.on('data', chunk => data += chunk);
                    res.on('end', () => {
                        try {
                            const parsed = JSON.parse(data);
                            if (parsed.choices && parsed.choices[0] && parsed.choices[0].message) {
                                let rawContent = parsed.choices[0].message.content.trim();
                                if (rawContent.startsWith('```json')) {
                                    rawContent = rawContent.replace(/^```json\s*/, '').replace(/```\s*$/, '').trim();
                                } else if (rawContent.startsWith('```')) {
                                    rawContent = rawContent.replace(/^```\s*/, '').replace(/```\s*$/, '').trim();
                                }
                                const content = JSON.parse(rawContent);
                                resolve(content);
                            } else {
                                reject(new Error(`Groq HTTP ${res.statusCode}: ${data}`));
                            }
                        } catch (e) {
                            reject(new Error(`Błąd parsowania JSON z Groq: ${e.message}`));
                        }
                    });
                });

                req.on('timeout', () => {
                    req.destroy();
                    reject(new Error(`Timeout zapytania do Groq (${model})`));
                });
                req.on('error', reject);
                req.write(postData);
                req.end();
            });

            return result; // Sukces
        } catch (err) {
            console.warn(`[TRIVIA_API] Model ${model} zgłosił błąd: ${err.message}. Sprawdzam rezerwowy...`);
            lastError = err;
        }
    }

    throw lastError || new Error('Wszystkie modele Groq zawiodły');
}

/**
 * Główna funkcja: losuje pytanie z Open Trivia DB, tłumaczy przez Groq i przygotowuje format teleturnieju
 */
async function drawAndTranslate({ categoryId = 0, difficulty = 'Wszystkie' } = {}) {
    // 1. Pobierz z Open Trivia DB (z buforowaniem)
    const raw = await fetchFromOpenTDB(categoryId, difficulty);

    const rawCategory = decodeHtml(raw.category);
    const rawQuestion = decodeHtml(raw.question);
    const rawCorrect = decodeHtml(raw.correct_answer);
    const rawIncorrect = (raw.incorrect_answers || []).map(decodeHtml);

    // 2. Przygotuj prompt dla Groq
    const userPrompt = `Przetłumacz poniższe pytanie quizowe na naturalny język polski:
Kategoria: ${rawCategory}
Pytanie: ${rawQuestion}
Poprawna odpowiedź: ${rawCorrect}
Błędne odpowiedzi:
${rawIncorrect.map((ans, i) => `${i + 1}. ${ans}`).join('\n')}`;

    // 3. Tłumaczenie przez Groq LLM (z fallbackiem na oryginalne teksty w razie awarii)
    let translated;
    try {
        translated = await callGroqTranslation(userPrompt);
    } catch (llmErr) {
        console.warn('[TRIVIA_API] Błąd tłumaczenia LLM, używam oryginalnego tekstu:', llmErr.message);
        translated = {
            kategoria: rawCategory,
            pytanie: rawQuestion,
            poprawna_odpowiedz: rawCorrect,
            bledne_odpowiedzi: rawIncorrect
        };
    }

    // 4. Bezpieczne losowanie układu wariantów A, B, C, D w JavaScript
    const correctText = translated.poprawna_odpowiedz || rawCorrect;
    const incorrectList = (translated.bledne_odpowiedzi && translated.bledne_odpowiedzi.length > 0)
        ? translated.bledne_odpowiedzi
        : rawIncorrect;

    const allOptions = [
        { text: correctText, isCorrect: true },
        ...incorrectList.map(t => ({ text: t, isCorrect: false }))
    ].sort(() => Math.random() - 0.5);

    const letters = ['A', 'B', 'C', 'D'];
    const warianty = {};
    let poprawna = 'A';

    allOptions.forEach((opt, idx) => {
        const l = letters[idx] || `X${idx}`;
        warianty[l] = opt.text;
        if (opt.isCorrect) poprawna = l;
    });

    const questionId = `API_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    usedApiQuestions.add(questionId);

    // Znajdź polską nazwę kategorii z naszej listy jeśli dostępna
    const matchedCategory = TRIVIA_CATEGORIES.find(c => c.id == categoryId);
    const categoryName = (matchedCategory && matchedCategory.id !== 0)
        ? matchedCategory.name
        : (translated.kategoria || rawCategory);

    return {
        id: questionId,
        kategoria: categoryName,
        pytanie: translated.pytanie || rawQuestion,
        warianty: warianty,
        poprawna: poprawna,
        trudnosc: raw.difficulty === 'easy' ? 'latwe' : (raw.difficulty === 'hard' ? 'trudne' : 'srednie'),
        typ: 'ABCD',
        zrodlo: 'Open Trivia DB + Groq AI',
        originalQuestion: rawQuestion
    };
}

function clearUsed() {
    usedApiQuestions.clear();
    questionBuffer.clear();
}

module.exports = {
    TRIVIA_CATEGORIES,
    fetchFromOpenTDB,
    callGroqTranslation,
    drawAndTranslate,
    clearUsed
};
