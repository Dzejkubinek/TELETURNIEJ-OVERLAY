const socket = io();

// === STAN ===
let familiadaState = {
    teamLeftName: 'DRUŻYNA A', teamRightName: 'DRUŻYNA B',
    teamLeftScore: 0, teamRightScore: 0,
    teamLeftPlayers: [], teamRightPlayers: [],
    mistakes: 0, round: 1,
    currentQuestion: null, answers: [],
};

// let pointPool = 0; // Usunięto lokalną zmienną na rzecz familiadaState.pointPool

// === RECEIVE STATE ===
socket.on('familiadaState', (state) => {
    familiadaState = state;
    document.getElementById('teamLeftScore').textContent = state.teamLeftScore;
    document.getElementById('teamRightScore').textContent = state.teamRightScore;
    document.getElementById('teamLeftName').value = state.teamLeftName;
    document.getElementById('teamRightName').value = state.teamRightName;
    document.getElementById('roundIndicator').textContent = 'RUNDA ' + state.round;
    document.getElementById('poolValue').textContent = state.pointPool || 0;
    if (state.currentQuestion) {
        document.getElementById('currentQuestion').textContent = state.currentQuestion;
    }
    
    const lP = document.getElementById('famLeftPlayers');
    if (lP) lP.innerHTML = (state.teamLeftPlayers||[]).map(p=>`<div style="padding:2px 0;">👤 ${p.name.toUpperCase()}</div>`).join('');
    
    const rP = document.getElementById('famRightPlayers');
    if (rP) rP.innerHTML = (state.teamRightPlayers||[]).map(p=>`<div style="padding:2px 0;">👤 ${p.name.toUpperCase()}</div>`).join('');
    
    updateMistakesDisplay();
    renderAnswers();
});

socket.on('familiadaError', (msg) => alert(msg));

// === PUNKTY ===
function updateFamiliadaScore(side, delta) {
    if (side === 'left') {
        familiadaState.teamLeftScore = Math.max(0, familiadaState.teamLeftScore + delta);
        document.getElementById('teamLeftScore').textContent = familiadaState.teamLeftScore;
    } else {
        familiadaState.teamRightScore = Math.max(0, familiadaState.teamRightScore + delta);
        document.getElementById('teamRightScore').textContent = familiadaState.teamRightScore;
    }
    emitState();
}

function updatePool(delta) {
    familiadaState.pointPool = Math.max(0, parseInt(familiadaState.pointPool || 0) + parseInt(delta));
    document.getElementById('poolValue').textContent = familiadaState.pointPool;
    emitState();
}

function resetPool() {
    socket.emit('familiadaResetPoolState');
}

function assignPool(side) {
    socket.emit('familiadaAddPoolToTeam', side);
}

// === RUNDY ===
function changeRound(delta) {
    familiadaState.round = Math.max(1, familiadaState.round + delta);
    document.getElementById('roundIndicator').textContent = 'RUNDA ' + familiadaState.round;
    emitState();
}

// === BŁĘDY ===
function addMistake() { socket.emit('familiadaAddMistake'); }
function resetMistakes() { socket.emit('familiadaResetMistakes'); }

function updateMistakesDisplay() {
    for (let i = 1; i <= 3; i++) {
        const el = document.getElementById('x' + i);
        if (el) el.classList.toggle('active', i <= familiadaState.mistakes);
    }
}

// === PODŚWIETLENIE DRUŻYNY ===
function highlightTeam(side) {
    socket.emit('familiadaHighlightTeam', side);
}

// === ZARZĄDZANIE CZŁONKAMI DRUŻYNY ===
function emitState() {
    familiadaState.teamLeftName = document.getElementById('teamLeftName').value.trim() || 'DRUŻYNA A';
    familiadaState.teamRightName = document.getElementById('teamRightName').value.trim() || 'DRUŻYNA B';
    socket.emit('familiadaUpdateState', familiadaState);
}

// Add players logic is now handled fully by assignFamiliadaSelected dropdown! (Deleted manual insertion)

window.removeTeamMember = function(side, index) {
    if (side === 'left') {
        familiadaState.teamLeftPlayers.splice(index, 1);
    } else {
        familiadaState.teamRightPlayers.splice(index, 1);
    }
    emitState();
}

// === ODPOWIEDZI — admin widzi wszystkie, odkrywanie via socket ===
function revealAnswer(index) {
    socket.emit('familiadaRevealAnswer', index);
    // Dodaj do puli punkty odkrytej odpowiedzi
    if (familiadaState.answers[index] && !familiadaState.answers[index].revealed) {
        familiadaState.pointPool = (familiadaState.pointPool || 0) + familiadaState.answers[index].points;
        document.getElementById('poolValue').textContent = familiadaState.pointPool;
        emitState();
    }
}

function renderAnswers() {
    const grid = document.getElementById('answersGrid');
    if (!familiadaState.answers || familiadaState.answers.length === 0) {
        grid.innerHTML = '<div class="answer-placeholder">Załaduj pytanie by zobaczyć odpowiedzi...</div>';
        return;
    }
    grid.innerHTML = '';
    familiadaState.answers.forEach((ans, i) => {
        const row = document.createElement('div');
        row.className = 'answer-row' + (ans.revealed ? ' revealed' : '');
        // Admin ZAWSZE widzi odpowiedź (szarym jeśli nieodkryta)
        const textClass = ans.revealed ? 'shown' : 'admin-peek';
        const displayText = ans.text;
        const displayPts = ans.points + ' pkt';
        row.innerHTML = `
            <span class="answer-number">${i + 1}</span>
            <span class="answer-text ${textClass}">${displayText}</span>
            <span class="answer-points" style="${ans.revealed ? '' : 'color:#333'}">${displayPts}</span>
            <button class="answer-reveal-btn" onclick="revealAnswer(${i})" ${ans.revealed ? 'disabled' : ''}>
                ${ans.revealed ? '✓' : 'ODKRYJ'}
            </button>
        `;
        grid.appendChild(row);
    });
}

// === ŁADOWANIE PYTANIA ===
document.getElementById('loadQuestionBtn').addEventListener('click', () => {
    if (familiadaState.answers && familiadaState.answers.some(a => !a.revealed)) {
        if (!confirm('Jest niezakończone pytanie. Załadować nowe?')) return;
    }
    resetPool();
    socket.emit('familiadaLoadQuestion');
});

document.getElementById('showBoardBtn').addEventListener('click', () => socket.emit('familiadaShowBoard'));
document.getElementById('hideBoardBtn').addEventListener('click', () => socket.emit('familiadaHideBoard'));

// === EMIT STATE ===
function emitState() {
    familiadaState.teamLeftName = document.getElementById('teamLeftName').value.trim() || 'DRUŻYNA A';
    familiadaState.teamRightName = document.getElementById('teamRightName').value.trim() || 'DRUŻYNA B';
    socket.emit('familiadaUpdateState', familiadaState);
}

document.getElementById('teamLeftName').addEventListener('change', emitState);
document.getElementById('teamRightName').addEventListener('change', emitState);
document.getElementById('addLeftPlayerInput').addEventListener('keypress', (e) => { if (e.key === 'Enter') addTeamMember('left'); });
document.getElementById('addRightPlayerInput').addEventListener('keypress', (e) => { if (e.key === 'Enter') addTeamMember('right'); });

// Expose
window.updateFamiliadaScore = updateFamiliadaScore;
window.changeRound = changeRound;
window.addMistake = addMistake;
window.resetMistakes = resetMistakes;
window.highlightTeam = highlightTeam;
window.addTeamMember = addTeamMember;
window.removeTeamMember = removeTeamMember;
window.revealAnswer = revealAnswer;
window.updatePool = updatePool;
window.resetPool = resetPool;
window.assignPool = assignPool;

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

// ==== DROPDOWN & NOWY GRACZ ===
const familiadaPlayersSelect = document.getElementById('familiadaPlayersSelect');
let localFamPlayersData = {};

socket.on('stateUpdate', (players) => {
    localFamPlayersData = players;
    const playerKeys = Object.keys(players);
    if (familiadaPlayersSelect) {
        const currentSelection = familiadaPlayersSelect.value;
        familiadaPlayersSelect.innerHTML = '<option value="">-- Wybierz istniejącego gracza z Głównego Panelu --</option>';
        playerKeys.forEach(id => {
            let opt = document.createElement('option');
            opt.value = id;
            opt.textContent = players[id].name;
            familiadaPlayersSelect.appendChild(opt);
        });
        if (players[currentSelection]) familiadaPlayersSelect.value = currentSelection;
    }
});

window.assignFamiliadaSelected = function(side) {
    const id = familiadaPlayersSelect.value;
    if (!id) return alert("Wybierz gracza z rozwijanej listy!");
    
    const playerName = localFamPlayersData[id].name;
    const teamArray = side === 'left' ? familiadaState.teamLeftPlayers : familiadaState.teamRightPlayers;
    
    if (teamArray.includes(playerName)) {
        return alert("Ten gracz jest już w tej drużynie!");
    }
    
    if (side === 'left') {
        familiadaState.teamLeftPlayers.push(playerName);
    } else {
        familiadaState.teamRightPlayers.push(playerName);
    }
    emitState();
    renderState();
}// Update on connect
socket.on('connect', () => {
    socket.emit('requestState');
});

