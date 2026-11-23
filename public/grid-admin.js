const socket = io();

const jeopardyGrid = document.getElementById('jeopardyGrid');
const btnGenerateGrid = document.getElementById('btnGenerateGrid');
const btnCopyOverlay = document.getElementById('btnCopyOverlay');
const setupStatus = document.getElementById('setupStatus');

const team1Name = document.getElementById('team1Name');
const team2Name = document.getElementById('team2Name');
const team1Score = document.getElementById('team1Score');
const team2Score = document.getElementById('team2Score');

const activeQuestionPanel = document.getElementById('activeQuestionPanel');
const activeQText = document.getElementById('activeQText');
const activeQAnswer = document.getElementById('activeQAnswer');
const playersWrapper = document.getElementById('playersWrapper');
const existingPlayersSelect = document.getElementById('existingPlayersSelect');

let currentGridState = null;
let activeCellCoords = null; // { catIndex, cellIndex, cellData }
let allQs = []; // Pobrane z API
let availableCategories = []; // Nazwy wszystkich kategorii
let localPlayersData = {};

// Pobierz pytania siatki z API
fetch('/api/grid-questions')
    .then(res => res.json())
    .then(data => {
        allQs = data.allLoadedQuestions || [];
        if (!allQs || allQs.length === 0) return;

        const byCategory = {};
        allQs.forEach(q => {
            const k = q.kategoria || 'Inne';
            if (!byCategory[k]) byCategory[k] = [];
            byCategory[k].push(q);
        });

        availableCategories = Object.keys(byCategory);
        
        for (let i = 0; i < 5; i++) {
            let select = document.getElementById(`catSelect${i}`);
            if (select) {
                select.innerHTML = '<option value="RANDOM">Losowa Kategoria</option>';
                availableCategories.forEach(cat => {
                    let opt = document.createElement('option');
                    opt.value = cat;
                    opt.textContent = cat;
                    select.appendChild(opt);
                });
            }
        }
    });

// Socket state update
socket.on('gridStateUpdate', (state) => {
    currentGridState = state;
    renderGrid();
    renderTeams();
});

socket.on('stateUpdate', (players) => {
    localPlayersData = players;
    const playerKeys = Object.keys(players);
    
    // Dropdown wyboru graczy
    if (existingPlayersSelect) {
        const currentSelection = existingPlayersSelect.value;
        existingPlayersSelect.innerHTML = '<option value="">-- Wybierz gracza z bazy --</option>';
        playerKeys.forEach(id => {
            let opt = document.createElement('option');
            opt.value = id;
            opt.textContent = players[id].name;
            existingPlayersSelect.appendChild(opt);
        });
        if (players[currentSelection]) existingPlayersSelect.value = currentSelection;
    }

    // Listy drużyn w boxach
    const pCze = document.getElementById('gridCzePlayers');
    const pNie = document.getElementById('gridNiePlayers');

    if (pCze) {
        pCze.innerHTML = '';
        playerKeys.filter(id => players[id].team === 1).forEach(id => {
            let p = players[id];
            let el = document.createElement('div');
            el.style.display = 'flex';
            el.style.alignItems = 'center';
            el.style.justifyContent = 'space-between';
            el.style.padding = '4px 0';
            el.style.borderBottom = '1px solid var(--onyx-line)';
            el.innerHTML = `
                <span style="font-family:var(--font-label); font-weight:700; color:var(--bone);">👤 ${p.name.toUpperCase()}</span>
                <button class="btn ghost danger" style="padding:2px 6px; font-size:10px;" onclick="assignPlayerTeam('${p.id}', 0)">✕</button>
            `;
            pCze.appendChild(el);
        });
    }

    if (pNie) {
        pNie.innerHTML = '';
        playerKeys.filter(id => players[id].team === 2).forEach(id => {
            let p = players[id];
            let el = document.createElement('div');
            el.style.display = 'flex';
            el.style.alignItems = 'center';
            el.style.justifyContent = 'space-between';
            el.style.padding = '4px 0';
            el.style.borderBottom = '1px solid var(--onyx-line)';
            el.innerHTML = `
                <span style="font-family:var(--font-label); font-weight:700; color:var(--bone);">👤 ${p.name.toUpperCase()}</span>
                <button class="btn ghost danger" style="padding:2px 6px; font-size:10px;" onclick="assignPlayerTeam('${p.id}', 0)">✕</button>
            `;
            pNie.appendChild(el);
        });
    }

    if (playersWrapper) {
        playersWrapper.innerHTML = '';
        let assignedCount = 0;
        playerKeys.forEach(id => {
            let p = players[id];
            if (p.team === 0) return;
            assignedCount++;
            let card = document.createElement('div');
            card.style.display = 'inline-flex';
            card.style.alignItems = 'center';
            card.style.gap = '8px';
            card.style.padding = '6px 12px';
            card.style.margin = '4px';
            card.style.border = '2px solid ' + (p.team === 1 ? 'var(--crimson)' : 'var(--cobalt)');
            card.style.background = 'var(--onyx-raised-2)';
            card.innerHTML = `
                <div style="font-family:var(--font-label); font-weight:700; font-size: 13px; color:var(--bone);">${p.name} (${p.team === 1 ? 'Czerwoni' : 'Niebiescy'})</div>
                <button class="btn ghost danger" style="padding:2px 6px; font-size:10px;" onclick="assignPlayerTeam('${p.id}', 0)">✕</button>
            `;
            playersWrapper.appendChild(card);
        });
        if (assignedCount === 0) {
            playersWrapper.innerHTML = '<div style="color:var(--paper); font-style:italic; font-size:12px;">Brak graczy w drużynach Gridu.</div>';
        }
    }
});

function renderTeams() {
    if (!currentGridState) return;
    if (document.activeElement !== team1Name) team1Name.value = currentGridState.teams[1].name;
    if (document.activeElement !== team2Name) team2Name.value = currentGridState.teams[2].name;
    team1Score.textContent = currentGridState.teams[1].score;
    team2Score.textContent = currentGridState.teams[2].score;
}

if (team1Name) {
    team1Name.addEventListener('blur', () => {
        socket.emit('updateGridTeam', { teamId: 1, name: team1Name.value.trim() });
    });
}
if (team2Name) {
    team2Name.addEventListener('blur', () => {
        socket.emit('updateGridTeam', { teamId: 2, name: team2Name.value.trim() });
    });
}

window.updateTeamScore = function(teamId, delta) {
    socket.emit('updateGridTeam', { teamId, scoreDelta: delta });
};

window.assignPlayerTeam = function(playerId, teamId) {
    socket.emit('setPlayerTeam', { id: playerId, team: teamId });
};

window.assignSelectedPlayer = function(teamId) {
    const select = document.getElementById('existingPlayersSelect');
    if (!select || !select.value) return alert('Wybierz gracza z bazy!');
    socket.emit('setPlayerTeam', { id: select.value, team: teamId });
};

if (btnGenerateGrid) {
    btnGenerateGrid.addEventListener('click', () => {
        if (!confirm("Generowanie nowego Gridu zresetuje planszę. Kontynuować?")) return;
        setupStatus.textContent = "Buduję nową planszę...";

        if (!allQs || allQs.length === 0) {
            alert("Błąd: Pusta baza pytań siatki!");
            return;
        }

        const byCategory = {};
        allQs.forEach(q => {
            const k = q.kategoria || 'Inne';
            if (!byCategory[k]) byCategory[k] = [];
            byCategory[k].push(q);
        });

        let chosenCategories = [];
        for (let i = 0; i < 5; i++) {
            let select = document.getElementById(`catSelect${i}`);
            let val = select ? select.value : 'RANDOM';
            chosenCategories.push(val);
        }

        let randomPool = Object.keys(byCategory).sort(() => 0.5 - Math.random());
        let distinctPool = randomPool.filter(c => !chosenCategories.includes(c));

        for (let i = 0; i < 5; i++) {
            if (chosenCategories[i] === 'RANDOM') {
                chosenCategories[i] = distinctPool.pop() || randomPool.pop();
            }
        }

        const pointsRewards = [5, 10, 15, 25, 40];
        let newCategoriesInfo = [];
        let actuallyUsedArray = [];

        chosenCategories.forEach((catName) => {
            let catQuestions = byCategory[catName] || [];
            let easyQs = catQuestions.filter(q => q.trudnosc === 'latwe' || q.trudnosc === 'łatwe').sort(() => 0.5 - Math.random());
            let midQs = catQuestions.filter(q => q.trudnosc === 'srednie' || q.trudnosc === 'średnie').sort(() => 0.5 - Math.random());
            let hardQs = catQuestions.filter(q => q.trudnosc === 'trudne').sort(() => 0.5 - Math.random());
            let remaining = catQuestions.filter(q => 
                q.trudnosc !== 'latwe' && q.trudnosc !== 'łatwe' && 
                q.trudnosc !== 'srednie' && q.trudnosc !== 'średnie' && 
                q.trudnosc !== 'trudne'
            ).sort(() => 0.5 - Math.random());

            const pullQ = (arr1, arr2) => {
                if (arr1.length > 0) return arr1.pop();
                if (arr2.length > 0) return arr2.pop();
                return null;
            };

            let colCells = [];
            for (let i = 0; i < 5; i++) {
                let picked = null;
                if (i === 0 || i === 1) picked = pullQ(easyQs, remaining);
                else if (i === 2 || i === 3) picked = pullQ(midQs, remaining);
                else if (i === 4) picked = pullQ(hardQs, remaining);

                if (!picked && catQuestions.length > i) { picked = catQuestions[i]; }

                if (picked && picked.pytanie) {
                    actuallyUsedArray.push(picked.pytanie);
                }

                colCells.push({
                    points: pointsRewards[i],
                    status: 'neutral', 
                    questionData: picked || { pytanie: "Zabrakło pytań!", warianty: {}, poprawna: "" }
                });
            }

            newCategoriesInfo.push({
                name: catName,
                cells: colCells
            });
        });

        socket.emit('markGridQuestionsUsed', actuallyUsedArray);
        socket.emit('setGridData', newCategoriesInfo);
        setupStatus.textContent = "Plansza gotowa!";
        setTimeout(() => { setupStatus.textContent = "" }, 3000);
    });
}

function renderGrid() {
    if (!jeopardyGrid) return;
    jeopardyGrid.innerHTML = '';
    if (!currentGridState || !currentGridState.categories || currentGridState.categories.length === 0) {
        jeopardyGrid.innerHTML = '<div style="grid-column: 1/-1; text-align:center; padding:50px; color:var(--paper);">Brak wygenerowanego Gridu! Naciśnij guzik na górze.</div>';
        return;
    }

    const categories = currentGridState.categories;

    for (let c = 0; c < 5; c++) {
        let h = document.createElement('div');
        h.className = 'jeopardy-header grid-header';
        h.textContent = categories[c]?.name || 'Puste';
        jeopardyGrid.appendChild(h);
    }

    for (let rowIndex = 0; rowIndex < 5; rowIndex++) {
        for (let colIndex = 0; colIndex < 5; colIndex++) {
            let cat = categories[colIndex];
            let cell = cat ? cat.cells[rowIndex] : null;
            let div = document.createElement('div');
            
            if (cell) {
                div.className = `grid-cell cell-${cell.status || 'neutral'}`;
                if (cell.status === 'free') div.textContent = 'FREE';
                else div.textContent = cell.points;
                
                div.onclick = () => {
                    openCellMenu(colIndex, rowIndex, cell);
                };
            } else {
                div.className = 'grid-cell';
                div.textContent = 'X';
            }

            jeopardyGrid.appendChild(div);
        }
    }
}

function openCellMenu(catIndex, cellIndex, cellData) {
    if (activeQuestionPanel) activeQuestionPanel.style.display = 'block';
    
    if (activeQText) activeQText.textContent = cellData.questionData.pytanie;
    
    let correctAns = cellData.questionData.poprawna || cellData.questionData.odpowiedz || "Brak zdefiniowanej odpowiedzi";
    if (activeQAnswer) activeQAnswer.textContent = "Poprawna odpowiedź: " + correctAns;

    activeCellCoords = { catIndex, cellIndex, cellData };
    socket.emit('openGridCell', { catIndex, cellIndex, questionData: cellData.questionData });
}

window.resolveQuestion = function(status) {
    if (!activeCellCoords) return;

    const pointsToAward = activeCellCoords.cellData.points;
    let teamId = 0;
    if (status === 'red') teamId = 1;
    if (status === 'blue') teamId = 2;

    socket.emit('submitGridAnswer', { 
        teamId: teamId, 
        pointsToAward: pointsToAward, 
        catIndex: activeCellCoords.catIndex, 
        cellIndex: activeCellCoords.cellIndex, 
        newStatus: status 
    });
    
    if (activeQuestionPanel) activeQuestionPanel.style.display = 'none';
    activeCellCoords = null;
};

window.showGridCorrectAnswer = function() {
    if (!activeCellCoords || !activeCellCoords.cellData) return;
    const ansText = activeCellCoords.cellData.questionData.poprawna || activeCellCoords.cellData.questionData.odpowiedz || "Brak poprawnej odpowiedzi";
    socket.emit('showGridCorrectAnswer', ansText);
};

window.hideActiveQuestionOnly = function() {
    if (activeQuestionPanel) activeQuestionPanel.style.display = 'none';
    socket.emit('hideGridQuestion');
};

const obsOverlayLinks = [
    { label: "Grid Overlay", url: "/grid-overlay.html" },
    { label: "Grid Overlay (Prawa)", url: "/grid-overlay-right.html" },
    { label: "Tytuł Streamu", url: "/title-overlay.html" },
    { label: "Odtwarzacz Audio", url: "/audio.html" }
];

function initFooterOverlayLinks() {
    const footerContainer = document.getElementById('obsFooterLinks');
    if (!footerContainer) return;
    footerContainer.innerHTML = '';
    
    const origin = window.location.origin;
    obsOverlayLinks.forEach(link => {
        const fullUrl = origin + link.url;
        const linkItem = document.createElement('div');
        linkItem.style.background = 'var(--onyx-raised-2)';
        linkItem.style.padding = '12px';
        linkItem.style.display = 'flex';
        linkItem.style.flexDirection = 'column';
        linkItem.style.justifyContent = 'space-between';
        linkItem.style.border = '1px solid var(--onyx-line)';
        
        linkItem.innerHTML = `
            <div style="font-family:var(--font-label); font-weight:700; font-size:12px; color:var(--bone); text-transform:uppercase;">${link.label}</div>
            <div style="font-family:var(--font-mono); font-size:11px; color:var(--paper); margin:6px 0; word-break:break-all;">${fullUrl}</div>
            <button class="btn ghost btn-copy" data-url="${fullUrl}" style="padding:4px 8px; font-size:11px; align-self:flex-start;">Kopiuj</button>
        `;
        footerContainer.appendChild(linkItem);
    });

    footerContainer.querySelectorAll('.btn-copy').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const urlToCopy = e.target.closest('.btn-copy').getAttribute('data-url');
            navigator.clipboard.writeText(urlToCopy).then(() => {
                const original = e.target.closest('.btn-copy').textContent;
                e.target.closest('.btn-copy').textContent = 'Skopiowano!';
                setTimeout(() => {
                    e.target.closest('.btn-copy').textContent = original;
                }, 2000);
            });
        });
    });
}

if (btnCopyOverlay) {
    btnCopyOverlay.addEventListener('click', () => {
        const urlToCopy = window.location.origin + '/grid-overlay.html';
        navigator.clipboard.writeText(urlToCopy).then(() => {
            const original = btnCopyOverlay.innerHTML;
            btnCopyOverlay.innerHTML = '<i data-lucide="check"></i> Skopiowano!';
            if (typeof lucide !== 'undefined') lucide.createIcons();
            setTimeout(() => {
                btnCopyOverlay.innerHTML = original;
                if (typeof lucide !== 'undefined') lucide.createIcons();
            }, 2000);
        });
    });
}

document.addEventListener('DOMContentLoaded', () => {
    initFooterOverlayLinks();
    if (typeof lucide !== 'undefined') lucide.createIcons();
});
initFooterOverlayLinks();
if (typeof lucide !== 'undefined') lucide.createIcons();

socket.on('connect', () => {
    socket.emit('requestState');
});
