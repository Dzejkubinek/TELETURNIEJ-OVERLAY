const http = require('http');

async function runE2ETest() {
    process.env.PORT = '3199';
    // Pusty katalog stanu gier — test nie dotyka prawdziwych danych w data/
    const fs = require('fs'), os = require('os'), path = require('path');
    process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'etp-e2e-data-'));
    process.on('exit', () => { try { fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); } catch (e) {} });
    require('../src/server.js');
    const triviaApi = require('../src/lib/triviaApi.js');
    await new Promise(r => setTimeout(r, 1500));

    console.log('--- TEST 1: GET /api/trivia-categories ---');
    await new Promise((resolve, reject) => {
        http.get('http://localhost:3199/api/trivia-categories', res => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                const json = JSON.parse(data);
                if (json.categories && json.categories.length === 22) {
                    console.log('PASS: Załadowano 22 kategorie Open Trivia DB');
                    resolve();
                } else {
                    reject(new Error('Niepoprawna liczba kategorii'));
                }
            });
        }).on('error', reject);
    });

    console.log('\n--- TEST 2: POST /api/draw-trivia (Kategoria Gry Wideo: 15) ---');
    await new Promise((resolve, reject) => {
        const postData = JSON.stringify({ categoryId: 15, difficulty: 'Wszystkie' });
        const req = http.request('http://localhost:3199/api/draw-trivia', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(postData)
            }
        }, res => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(data);
                    if (json.success && json.question) {
                        console.log('PASS: Pytanie z API wygenerowane pomyślnie!');
                        console.log('  Pytanie:', json.question.pytanie);
                        console.log('  Kategoria:', json.question.kategoria);
                        console.log('  Poprawna:', json.question.poprawna);
                        console.log('  Warianty:', json.question.warianty);
                        resolve();
                    } else {
                        reject(new Error('Błąd losowania: ' + JSON.stringify(json)));
                    }
                } catch (e) {
                    reject(e);
                }
            });
        });
        req.on('error', reject);
        req.write(postData);
        req.end();
    });

    console.log('\n--- TEST 3: Losowanie z losowej kategorii (categoryId: 0) ---');
    const randomQ = await triviaApi.drawAndTranslate({ categoryId: 0, difficulty: 'srednie' });
    console.log('PASS: Losowe pytanie ze średnią trudnością:');
    console.log('  Pytanie:', randomQ.pytanie);
    console.log('  Kategoria:', randomQ.kategoria);
    console.log('  Poprawna:', randomQ.poprawna, '->', randomQ.warianty[randomQ.poprawna]);
    console.log('  Trudność:', randomQ.trudnosc);

    console.log('\n=============================================');
    console.log('  WSZYSTKIE TESTY E2E TRIVIA API ZDANE!       ');
    console.log('=============================================\n');
    process.exit(0);
}

runE2ETest().catch(err => {
    console.error('BŁĄD TESTU E2E:', err);
    process.exit(1);
});
