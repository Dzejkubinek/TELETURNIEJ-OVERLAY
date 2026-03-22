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

let currentGridState = null;
let activeCellCoords = null; // { catIndex, cellIndex }

let allQs = []; // Pobrane z API
let availableCategories = []; // Nazwy wszystkich kategorii

fetch('/api/grid-questions') // Zmieniono endpoint na poprawny
    .then(res => res.json())
    .then(data => {
        allQs = data.allLoadedQuestions;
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
            availableCategories.forEach(cat => {
                let opt = document.createElement('option');
                opt.value = cat;
                opt.textContent = cat;
                select.appendChild(opt);
            });
        }
    });

socket.on('gridStateUpdate', (state) => {
    currentGridState = state;
    renderGrid();
    renderTeams();
});

socket.on('stateUpdate', (players) => {
    const pCze = document.getElementById('gridCzePlayers');
    const pNie = document.getElementById('gridNiePlayers');
    
    let redPls = Object.values(players).filter(p => p.team == 1).map(p=>`<div style="padding:2px 0;">👤 ${p.name.toUpperCase()}</div>`).join('');
    let bluePls = Object.values(players).filter(p => p.team == 2).map(p=>`<div style="padding:2px 0;">👤 ${p.name.toUpperCase()}</div>`).join('');
    
    if (pCze) pCze.innerHTML = redPls;
    if (pNie) pNie.innerHTML = bluePls;
});

function renderTeams() {
    if (!currentGridState) return;

    if (document.activeElement !== team1Name) team1Name.textContent = currentGridState.teams[1].name;
    if (document.activeElement !== team2Name) team2Name.textContent = currentGridState.teams[2].name;

    team1Score.textContent = currentGridState.teams[1].score;
    team2Score.textContent = currentGridState.teams[2].score;
}

team1Name.addEventListener('blur', () => {
    socket.emit('updateGridTeam', { teamId: 1, name: team1Name.textContent.trim() });
});
team2Name.addEventListener('blur', () => {
    socket.emit('updateGridTeam', { teamId: 2, name: team2Name.textContent.trim() });

});

function updateTeamScore(teamId, delta) {
    socket.emit('updateGridTeam', { teamId, scoreDelta: delta });
}

btnGenerateGrid.addEventListener('click', () => {
    if (!confirm("OSTRZEŻENIE! Wygenerowanie nowego Gridu zresetuje obecny. Twoje postępy na ekranie OBS (kolory i punkty za te zagadki do zebrania) zostaną wyczyszczone. Czy chcesz kontynuować?")) return;

    setupStatus.textContent = "Buduję nową planszę...";

    if (!allQs || allQs.length === 0) {
        alert("Błąd: Pusty folder! Wrzuć przynajmniej jedno pytanie do Pytania_Grid w pliku JSON by zobaczyć chociaż jedno pole na Planszy!");
        return;
    }

    const byCategory = {};
    allQs.forEach(q => {
        const k = q.kategoria || 'Inne';
        if (!byCategory[k]) byCategory[k] = [];
        byCategory[k].push(q);
    });


    let neededRandomsCount = 0;
    let chosenCategories = [];

    for (let i = 0; i < 5; i++) {
        let val = document.getElementById(`catSelect${i}`).value;
        chosenCategories.push(val);
        if (val === 'RANDOM') neededRandomsCount++;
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
        let catQuestions = byCategory[catName];

        if(!catQuestions) {
            newCategoriesInfo.push({ name: catName + " (Brak)", cells: [] });
            return;
        }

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
        for(let i = 0; i < 5; i++) {
            let picked = null;
            if(i === 0 || i === 1) picked = pullQ(easyQs, remaining);
            else if(i === 2 || i === 3) picked = pullQ(midQs, remaining);
            else if(i === 4) picked = pullQ(hardQs, remaining);

            if (!picked && catQuestions.length > i) { picked = catQuestions[i]; }

            if (picked && picked.pytanie) {
                actuallyUsedArray.push(picked.pytanie);
            }

            colCells.push({
                points: pointsRewards[i],
                status: 'neutral', 
                questionData: picked || { pytanie: "Zabrakło Pytań (Za mało pytań w sekcji)!", warianty: {}, poprawna: "" }
            });
        }

        newCategoriesInfo.push({
            name: catName,
            cells: colCells
        });
    });

    socket.emit('markGridQuestionsUsed', actuallyUsedArray);
    socket.emit('setGridData', newCategoriesInfo);
    setupStatus.textContent = "Najnowsza plansza wdrożona!";
    setTimeout(() => { setupStatus.textContent = "" }, 3000);
});

function renderGrid() {
    jeopardyGrid.innerHTML = '';
    if (!currentGridState || !currentGridState.categories || currentGridState.categories.length === 0) {
        jeopardyGrid.innerHTML = '<div style="grid-column: 1/-1; text-align:center; padding:50px;">Brak wygenerowanego Gridu! Naciśnij guzik na górze.</div>';
        return;
    }

    const categories = currentGridState.categories;

    for(let c = 0; c < 5; c++) {
        let h = document.createElement('div');
        h.className = 'grid-header';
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
                if (cell.status === 'neutral' || cell.status === 'failed') div.textContent = cell.points;
                else if (cell.status === 'free') div.textContent = 'FREE';
                else div.textContent = '';
                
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
    activeQuestionPanel.style.display = 'block';
    
    activeQText.textContent = cellData.questionData.pytanie;
    
    let correctAns = cellData.questionData.poprawna || "Brak zdefiniowanej odpowiedzi";
    activeQAnswer.textContent = "Odpowiedź do weryfikacji: " + correctAns;

    activeCellCoords = { catIndex, cellIndex, cellData };

    socket.emit('openGridCell', { catIndex, cellIndex, questionData: cellData.questionData });
}

function resolveQuestion(status) {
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
    
    activeQuestionPanel.style.display = 'none';
    activeCellCoords = null;
}

// Opcja podmiany wybranej kolumny, jeżeli nic nie padło
window.changeColumnCategory = function(colIndex) {
    if (!currentGridState || !currentGridState.categories || currentGridState.categories.length === 0) {
        alert("Wygeneruj najpierw całą planszę głównym Przyciskiem! Dopiero potem możesz miksować mniejsze działy.");
        return;
    }

    const currentCat = currentGridState.categories[colIndex];
    if (currentCat.cells.some(c => c.status !== 'neutral')) {
        alert("Nie możesz zmienić tej kolumny, ponieważ padły już w niej odpowiedzi (przydzielono komuś punkty, lub anulowano pytanie). Oszustwo!");
        return;
    }

    if (!confirm(`Czy na pewno chcesz spalić kolumnę "${currentCat.name}" (W tym wyciągnięte pytania) i wygenerować na jej miejsce 5 nowych z ustalonego źródła?`)) return;

    setupStatus.textContent = "Podmieniam kolumnę...";

    let val = document.getElementById(`catSelect${colIndex}`).value;

    const byCategory = {};
    allQs.forEach(q => {
        const k = q.kategoria || 'Inne';
        if (!byCategory[k]) byCategory[k] = [];
        byCategory[k].push(q);
    });

    let chosenCatName = val;
    if (val === 'RANDOM') {
        const usedCats = currentGridState.categories.map(c => c.name);
        const randomPool = Object.keys(byCategory).filter(c => !usedCats.includes(c)).sort(() => 0.5 - Math.random());
        chosenCatName = randomPool.length > 0 ? randomPool[0] : Object.keys(byCategory)[Math.floor(Math.random()*Object.keys(byCategory).length)];
    }

    let catQuestions = byCategory[chosenCatName];
    if(!catQuestions) {
        alert("Błąd: Brak pytań w tej kategorii.");
        setupStatus.textContent = "";
        return;
    }

    // Sortowanie by zapewnić gradacje poziomu trudnosci na wiersze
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

    const pointsRewards = [5, 10, 15, 25, 40];
    let colCells = [];
    for(let i = 0; i < 5; i++) {
        let picked = null;
        if(i === 0 || i === 1) picked = pullQ(easyQs, remaining);
        else if(i === 2 || i === 3) picked = pullQ(midQs, remaining);
        else if(i === 4) picked = pullQ(hardQs, remaining);

        if (!picked && catQuestions.length > i) { picked = catQuestions[i]; }

        colCells.push({
            points: pointsRewards[i],
            status: 'neutral', 
            questionData: picked || { pytanie: "Zabrakło Pytań!", warianty: {}, poprawna: "" }
        });
    }

    currentGridState.categories[colIndex] = {
        name: chosenCatName,
        cells: colCells
    }; // Mieszamy i nadpisujemy z puli w pamięci

    socket.emit('setGridData', currentGridState.categories);
    setupStatus.textContent = "Kolumna podmieniona!";
    setTimeout(() => { setupStatus.textContent = "" }, 3000);
}

// Emisja odpowiedzi na środek ekranu OBS Trybu Grid
window.showGridCorrectAnswer = function() {
    if (!activeCellCoords) return;
    const ans = activeCellCoords.cellData.questionData.poprawna || activeCellCoords.cellData.questionData.odpowiedz || "Brak podanej odpowiedzi";
    socket.emit('showGridCorrectAnswer', ans);
}

// Anulowanie (zwinięcie z OBS bo np ktoś zle wyklikal i chce pomyłka zamknac)
function hideActiveQuestionOnly() {
    socket.emit('hideGridQuestion');
    activeQuestionPanel.style.display = 'none';
    activeCellCoords = null;
}

// Kopiowanie obsa
btnCopyOverlay.addEventListener('click', () => {
    const url = `${window.location.origin}/grid-overlay.html`;
    navigator.clipboard.writeText(url).then(() => {
        let old = btnCopyOverlay.textContent;
        btnCopyOverlay.textContent = 'Skopiowano Link!';
        setTimeout(() => btnCopyOverlay.textContent = old, 1500);
    });
});

const playersWrapper = document.getElementById('playersWrapper');
const existingPlayersSelect = document.getElementById('existingPlayersSelect');

let localPlayersData = {}; // Cache graczy

socket.on('stateUpdate', (players) => {
    localPlayersData = players;
    const playerKeys = Object.keys(players);
    
    // Wypychanie do Selecta DropDown!
    if (existingPlayersSelect) {
        const currentSelection = existingPlayersSelect.value;
        existingPlayersSelect.innerHTML = '<option value="">-- Wybierz istniejącego gracza by dodać do Gridu --</option>';
        playerKeys.forEach(id => {
            let opt = document.createElement('option');
            opt.value = id;
            opt.textContent = players[id].name;
            existingPlayersSelect.appendChild(opt);
        });
        if (players[currentSelection]) existingPlayersSelect.value = currentSelection;
    }

    if(!playersWrapper) return;
    playersWrapper.innerHTML = '';
    
    // Pokaż na kartach TYLKO Tych przypisanych od zespołu 1 (CZE) i 2 (NIE) - 0 nie pokazuj!
    let assignedCount = 0;

    playerKeys.forEach(id => {
        let p = players[id];
        if (p.team === 0) return; // Ignoruj tych co nie pgrają w Grid
        
        assignedCount++;
        let teamClass = p.team === 1 ? 'team-1' : 'team-2';
        let card = document.createElement('div');
        card.className = `grid-player-card ${teamClass}`;
        card.innerHTML = `
            <div style="font-weight:900; font-size: 16px;">${p.name}</div>
            <button class="btn btn-neutral" style="padding:2px 8px; font-size:10px;" onclick="assignPlayerTeam('${p.id}', 0)">Wyrzuć</button>
        `;
        playersWrapper.appendChild(card);
    });
    
    if (assignedCount === 0) {
        playersWrapper.innerHTML = '<div style="color:#aaa; font-style:italic;">Żaden z graczy nie jest jeszcze przyłączony do walki.</div>';
    }
});

function assignPlayerTeam(playerId, teamId) {
    socket.emit('setPlayerTeam', { id: playerId, team: teamId });
}

function copyObs(btn, url) {
    navigator.clipboard.writeText(url).then(() => {
        btn.textContent = 'Skopiowano!';
        btn.classList.add('copied');
        setTimeout(() => {
            btn.textContent = 'Kopiuj';
            btn.classList.remove('copied');
        }, 2000);
    });
}

// REQUEST STATE
socket.on('connect', () => {
    socket.emit('requestState');
});
window.resetUsedGridQuestions = function() {
    socket.emit('resetUsedGridQuestions');
};
