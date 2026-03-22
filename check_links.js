const fs = require('fs');
const https = require('https');

const data = JSON.parse(fs.readFileSync('Pytania_Grid/pytania_zdjecia_FIXED.json', 'utf8'));

async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function checkUrl(url) {
    return new Promise((resolve) => {
        const req = https.get(url, { 
            headers: { 
                'User-Agent': 'TeleturniejQuizBot/1.0 (local test script for link verification)' 
            } 
        }, (res) => {
            resolve({ url, status: res.statusCode });
        });
        req.on('error', (e) => {
            resolve({ url, status: e.message });
        });
        req.setTimeout(5000, () => {
            req.destroy();
            resolve({ url, status: 'TIMEOUT' });
        });
    });
}

async function run() {
    console.log("Rozpoczynam sprawdzanie linków...");
    let failedCount = 0;
    for (const item of data) {
        if (item.img_url) {
            const result = await checkUrl(item.img_url);
            if (result.status !== 200 && result.status !== 301 && result.status !== 302 && result.status !== 304) {
                console.log(`[FAILED] ID: ${item.id} | Status: ${result.status} | URL: ${result.url}`);
                failedCount++;
            } else {
                console.log(`[OK] ID: ${item.id}`);
            }
            await sleep(1000); // 1 sekunda opoznienia by nie dostac 429
        }
    }
    console.log(`Zakończono. Znaleziono ${failedCount} błędnych linków.`);
}

run();
