const fs = require('fs');

const FILE_PATH = 'Pytania_Grid/pytania_zdjecia_FIXED.json';
const data = JSON.parse(fs.readFileSync(FILE_PATH, 'utf8'));

let fixedCount = 0;

for (const item of data) {
    if (item.img_url && item.img_url.includes('/thumb/')) {
        // Przykład wejścia: https://upload.wikimedia.org/wikipedia/commons/thumb/a/a8/Tour_Eiffel_Wikimedia_Commons.jpg/800px-Tour_Eiffel_Wikimedia_Commons.jpg
        // Chcemy wyjąć: Tour_Eiffel_Wikimedia_Commons.jpg
        
        const parts = item.img_url.split('/');
        // parts to: ['https:', '', 'upload.wikimedia.org', 'wikipedia', 'commons', 'thumb', 'a', 'a8', 'Tour_Eiffel_Wikimedia_Commons.jpg', '800px-Tour_Eiffel_...']
        
        // Plik źródłowy to zawsze przedostatni element przed /800px-
        const filename = parts[parts.length - 2];
        
        if (filename && filename.includes('.')) {
            const newUrl = `https://commons.wikimedia.org/wiki/Special:FilePath/${filename}`;
            console.log(`Zmieniam: \n${item.img_url} \nna: \n${newUrl}\n`);
            item.img_url = newUrl;
            fixedCount++;
        }
    }
}

fs.writeFileSync(FILE_PATH, JSON.stringify(data, null, 2), 'utf8');
console.log(`Naprawiono ${fixedCount} linków w pliku.`);
