/**
 * Test zachowania gier po stronie serwera (socket.io): każda gra + powiązania przez szynę zdarzeń rdzenia.
 * Serwer startuje na KOPII danych z data/ (katalog tymczasowy). Uruchomienie: npm run test:games
 */
const fs = require('fs'), os = require('os'), path = require('path');
const ROOT = path.join(__dirname, '..');
process.env.PORT = '3086';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'gm-'));
const realData = path.join(ROOT, 'data');
if (fs.existsSync(realData)) for (const f of fs.readdirSync(realData).filter(f => f.endsWith('.json'))) fs.copyFileSync(path.join(realData, f), path.join(process.env.DATA_DIR, f));
require(path.join(ROOT, 'src', 'server.js'));
const io = require('socket.io-client');
const w = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const ok = (c, m) => { console.log((c ? 'PASS ' : 'FAIL ') + m); if (!c) fails++; };

(async () => {
    await w(1200);
    const s = io('http://localhost:3086');
    const last = {};
    for (const ev of ['stateUpdate', 'familiadaState', 'gridStateUpdate', 'zgadnijStateUpdate', 'goraceKrzesloStateUpdate', 'usedQuestionsUpdate', 'pointsUpdate', 'familiadaMistakeTriggered'])
        s.on(ev, d => { last[ev] = d; last[ev + '_n'] = (last[ev + '_n'] || 0) + 1; });
    await w(500);
    ok(last.stateUpdate && last.familiadaState && last.gridStateUpdate && last.zgadnijStateUpdate && last.goraceKrzesloStateUpdate, 'Przy połączeniu przychodzą stany rdzenia i wszystkich gier');

    const ids = Object.keys(last.stateUpdate);
    const pid = ids[0], pname = last.stateUpdate[pid].name;
    const p0 = last.stateUpdate[pid].points;

    // Rdzeń: punkty
    s.emit('updatePoints', { id: pid, delta: 3 }); await w(200);
    ok(last.stateUpdate[pid].points === p0 + 3 && last.pointsUpdate.id === pid, 'updatePoints +3 i pointsUpdate');

    // Zgadnij -> punkty w globalnej puli
    s.emit('zgadnijUpdateScore', { playerName: pname, amount: 2 }); await w(200);
    ok(last.stateUpdate[pid].points === p0 + 5, 'zgadnijUpdateScore dopisuje punkty do globalnej puli');
    ok(last.zgadnijStateUpdate.state.scores[pname] !== undefined, 'zgadnij: wynik w stanie gry');

    // Requeststate -> wszystkie gry odpowiadają
    const before = { ...last };
    s.emit('requestState'); await w(300);
    ok(['familiadaState', 'gridStateUpdate', 'zgadnijStateUpdate', 'goraceKrzesloStateUpdate'].every(e => last[e + '_n'] > before[e + '_n']), 'requestState odświeża wszystkie gry');

    // Familiada: drużyna, błąd, usunięcie gracza -> zdjęcie z drużyny (szyna)
    s.emit('familiadaAddPlayerToTeam', { id: pid, name: pname, side: 'left' }); await w(200);
    ok(last.familiadaState.teamLeftPlayers.some(p => p.id === pid), 'familiada: gracz w drużynie A');
    s.emit('unassignFromAll', pid); await w(200);
    ok(!last.familiadaState.teamLeftPlayers.some(p => p.id === pid) && last.stateUpdate[pid].team === 0, 'unassignFromAll (rdzeń) zdejmuje z drużyny Familiady');
    s.emit('familiadaResetMistakes'); await w(100);
    s.emit('familiadaAddMistake'); await w(200);
    ok(last.familiadaMistakeTriggered && last.familiadaState.mistakes === 1, 'familiada: błąd drużyny');
    s.emit('familiadaShowBoard'); await w(150);
    ok(last.familiadaState.boardVisible === true, 'familiada: pokaż planszę');
    s.emit('familiadaLoadQuestion'); await w(300);
    ok(last.familiadaState.currentQuestion && last.familiadaState.answers.length > 0, 'familiada: losowanie pytania z dysku');

    // Grid: plansza, punkty, cofnięcie, wspólna pamięć pytań
    s.emit('setGridData', [{ name: 'Test', cells: [{ points: 100, status: 'free' }] }]); await w(150);
    const t0 = last.gridStateUpdate.teams[1].score;
    s.emit('submitGridAnswer', { teamId: 1, pointsToAward: 100, catIndex: 0, cellIndex: 0, newStatus: 'red' }); await w(150);
    ok(last.gridStateUpdate.teams[1].score === t0 + 100 && last.gridStateUpdate.categories[0].cells[0].status === 'red', 'grid: punkty i status kafelka');
    s.emit('undoGridAction'); await w(150);
    ok(last.gridStateUpdate.teams[1].score === t0 && last.gridStateUpdate.categories[0].cells[0].status === 'free', 'grid: cofnięcie');
    s.emit('markGridQuestionsUsed', ['TEST_Q1']); await w(150);
    ok(last.usedQuestionsUpdate.includes('TEST_Q1'), 'grid: pytania trafiają do wspólnej pamięci (rdzeń)');

    // Gorące krzesła: start, PAS, ukrycie gracza -> odświeżenie (szyna)
    // Drugie połączenie = panel admina (pełny stan); `s` udaje overlay OBS (stan bez hasła)
    const adm = io('http://localhost:3086');
    let admState;
    adm.on('goraceKrzesloStateUpdate', d => { admState = d; });
    await new Promise(r => adm.on('connect', r));
    adm.emit('goraceKrzesloRequestState', { admin: true }); await w(200);
    s.emit('goraceKrzesloSetupDuel', { category: 'The Floor - Flagi Państw', roundTimeLimit: 20 }); await w(150);
    s.emit('goraceKrzesloStartRound'); await w(1300);
    ok(last.goraceKrzesloStateUpdate.state.phase === 'active' && last.goraceKrzesloStateUpdate.state.currentImage, 'krzesła: runda ze zdjęciem');
    ok(last.goraceKrzesloStateUpdate.state.timerA < 20, 'krzesła: zegar tyka');
    ok(last.goraceKrzesloStateUpdate.state.currentPhrase === null && !last.goraceKrzesloStateUpdate.categories && last.goraceKrzesloStateUpdate.state.usedPhrases.length === 0,
        'krzesła: overlay NIE dostaje hasła ani bazy haseł');
    ok(admState && admState.state.currentPhrase && admState.categories, 'krzesła: panel admina dostaje hasło (' + (admState && admState.state.currentPhrase) + ')');
    s.emit('goraceKrzesloSkipPhrase'); await w(200);
    ok(last.goraceKrzesloStateUpdate.state.isSkipping === true, 'krzesła: PAS pokazuje odpowiedź');
    ok(last.goraceKrzesloStateUpdate.state.skippedPhrase === admState.state.skippedPhrase && !!admState.state.skippedPhrase, 'krzesła: po PAS overlay dostaje odpowiedź na 2 s');
    await w(2100);
    ok(last.goraceKrzesloStateUpdate.state.isSkipping === false, 'krzesła: po 2 s nowe hasło');
    // Zgadł: hasło na OBS przez 1,5 s, zegary stoją, potem tura przeciwnika
    const turnBefore = last.goraceKrzesloStateUpdate.state.activeTurn;
    const phraseBefore = admState.state.currentPhrase;
    s.emit('goraceKrzesloPassTurn'); await w(150);
    const g = last.goraceKrzesloStateUpdate.state;
    ok(g.isGuessed === true && g.guessedPhrase === phraseBefore, 'krzesła: po zgadnięciu overlay pokazuje hasło (' + g.guessedPhrase + ')');
    const tA = g.timerA, tB = g.timerB;
    await w(1100);
    ok(last.goraceKrzesloStateUpdate.state.timerA === tA && last.goraceKrzesloStateUpdate.state.timerB === tB, 'krzesła: w trakcie pokazywania zegary stoją');
    await w(600);
    const g2 = last.goraceKrzesloStateUpdate.state;
    ok(!g2.isGuessed && g2.guessedPhrase === null && g2.activeTurn !== turnBefore && g2.currentPhrase === null, 'krzesła: po 1,5 s tura przeciwnika, hasło znów ukryte');
    adm.close();
    s.emit('goraceKrzesloResetGame'); await w(150);
    const gkN = last.goraceKrzesloStateUpdate_n, zgN = last.zgadnijStateUpdate_n;
    s.emit('togglePlayerVisibility', pid); await w(200);
    ok(last.goraceKrzesloStateUpdate_n > gkN && last.zgadnijStateUpdate_n > zgN, 'ukrycie gracza (rdzeń) odświeża Zgadnij i Krzesła przez szynę');
    s.emit('togglePlayerVisibility', pid); await w(200);

    // Zgadnij: nowy zestaw zostaje widoczny i rozmyty
    s.emit('zgadnijSetObsVisibility', true); await w(100);
    const sets = last.zgadnijStateUpdate.sets;
    if (sets.length) {
        s.emit('zgadnijSetActiveSet', sets[0].id); await w(200);
        const z = last.zgadnijStateUpdate.state;
        ok(z.isSetVisible === true && z.isBlurred === true, 'zgadnij: nowy zestaw widoczny i rozmyty');
    }

    // Wspólne endpointy
    const res = await fetch('http://localhost:3086/api/games').then(r => r.json());
    ok(res.games.length >= 5, 'api/games: ' + res.games.map(g => g.id).join(','));

    console.log(fails ? `\n${fails} BŁĘDÓW` : '\nWSZYSTKO OK');
    fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
    process.exit(fails ? 1 : 0);
})();
