/**
 * Tworzy folder "Z palca" ze skrótami (.lnk) do folderów, które uzupełnia się ręcznie
 * (zdjęcia graczy, pytania, obrazki, zestawy, hasła, dźwięki) + instrukcję "CO GDZIE WRZUCAĆ.txt".
 *
 * Skróty rdzenia są zdefiniowane poniżej, skróty gier pochodzą z pola "content" w games/<id>/manifest.json —
 * nowa gra sama doda swoje skróty. Skrypt jest idempotentny (start.bat uruchamia go przy każdym starcie).
 *
 * Uruchomienie: npm run skroty
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'Z palca');
const GAMES_DIR = path.join(ROOT, 'games');

const CORE = [
    { name: 'Gracze - zdjęcia', path: 'content/gracze', info: 'Zdjęcie gracza = nowy gracz. Nazwa pliku to nick (np. Marvo.jpg). Formaty: jpg, png, webp, gif.' },
    { name: '1 z 10 - pytania', path: 'content/pytania', info: 'Pliki .json z pytaniami ABCD / TAK-NIE:\r\n    [{"id":"moje_001","kategoria":"Geografia","typ":"ABCD","trudnosc":"latwe","pytanie":"...","warianty":{"A":"...","B":"...","C":"...","D":"..."},"poprawna":"C"}]\r\n    TAK/NIE: "typ":"TAKNIE","warianty":{"Tak":"","Nie":""},"poprawna":"Tak"\r\n    Pytanie ze zdjęciem: dodaj "img_url":"/img_cache/nazwa-pliku.jpg" (plik wrzuć do "1 z 10 - obrazki do pytań").' },
    { name: '1 z 10 - obrazki do pytań', path: 'content/obrazki-pytan', info: 'Zdjęcia do pytań. W pytaniu wpisujesz "img_url":"/img_cache/<nazwa pliku>".' },
    { name: 'Dźwięki', path: 'content/dzwieki', info: 'Efekty dźwiękowe (mp3/wav/ogg) odtwarzane przez overlay audio.html.' }
];

function collectShortcuts() {
    const list = CORE.map(s => ({ ...s, target: path.join(ROOT, s.path) }));
    if (!fs.existsSync(GAMES_DIR)) return list;
    for (const id of fs.readdirSync(GAMES_DIR).sort()) {
        const manifestPath = path.join(GAMES_DIR, id, 'manifest.json');
        if (!fs.existsSync(manifestPath)) continue;
        const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
        for (const c of m.content || []) list.push({ ...c, target: path.join(GAMES_DIR, id, c.path) });
    }
    return list;
}

function main() {
    const shortcuts = collectShortcuts();
    fs.mkdirSync(OUT_DIR, { recursive: true });

    // Usuń stare skróty (np. po zmianie nazwy albo usunięciu gry)
    for (const f of fs.readdirSync(OUT_DIR)) if (f.endsWith('.lnk')) fs.unlinkSync(path.join(OUT_DIR, f));

    shortcuts.forEach(s => fs.mkdirSync(s.target, { recursive: true }));

    if (process.platform === 'win32') {
        // Skróty Windows (.lnk) przez WScript.Shell; ścieżki przekazujemy jako dane (bez wstawiania w kod)
        const ps = `
$items = ConvertFrom-Json $env:ETP_SHORTCUTS
$shell = New-Object -ComObject WScript.Shell
foreach ($i in $items) {
  $lnk = $shell.CreateShortcut($i.lnk)
  $lnk.TargetPath = $i.target
  $lnk.Description = $i.desc
  $lnk.IconLocation = "$env:SystemRoot\\System32\\shell32.dll,3"
  $lnk.Save()
}`;
        const payload = shortcuts.map(s => ({ lnk: path.join(OUT_DIR, `${s.name}.lnk`), target: s.target, desc: s.info.split('\r\n')[0].slice(0, 250) }));
        execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', ps], {
            env: { ...process.env, ETP_SHORTCUTS: JSON.stringify(payload) },
            stdio: ['ignore', 'ignore', 'inherit']
        });
    }

    const txt = [
        'CO GDZIE WRZUCAĆ',
        '================',
        'Skróty w tym folderze prowadzą do folderów, które uzupełniasz ręcznie.',
        'Po dodaniu zdjęć graczy kliknij "Skanuj folder" w Admin Graczy. Nowe pytania i hasła widać po odświeżeniu panelu (F5).',
        'Ten folder tworzy się sam przy starcie (start.bat). Nie trzymaj tu własnych plików.',
        '',
        ...shortcuts.flatMap(s => [`▶ ${s.name}`, `    ${path.relative(ROOT, s.target)}`, `    ${s.info}`, ''])
    ].join('\r\n');
    fs.writeFileSync(path.join(OUT_DIR, 'CO GDZIE WRZUCAĆ.txt'), '﻿' + txt, 'utf8');

    console.log(`[Z palca] ${shortcuts.length} skrótów w folderze "Z palca"${process.platform === 'win32' ? '' : ' (skróty .lnk tylko w Windows — utworzono samą instrukcję)'}`);
}

main();
