const socket = io();

let familiadaState = {
    teamLeftName: 'DRUŻYNA A', teamRightName: 'DRUŻYNA B',
    teamLeftScore: 0, teamRightScore: 0,
    teamLeftPlayers: [], teamRightPlayers: [],
    mistakes: 0, round: 1,
    currentQuestion: null, answers: [], pointPool: 0
};

let localFamPlayersData = {};

socket.on('familiadaState', (state) => {
    familiadaState = state;
    const lS = document.getElementById('teamLeftScore');
    const rS = document.getElementById('teamRightScore');
    const lN = document.getElementById('teamLeftName');
    const rN = document.getElementById('teamRightName');
    const rI = document.getElementById('roundIndicator');
    const pV = document.getElementById('poolValue');
    const cQ = document.getElementById('currentQuestion');

    if (lS) lS.textContent = state.teamLeftScore;
    if (rS) rS.textContent = state.teamRightScore;
    if (lN && document.activeElement !== lN) lN.value = state.teamLeftName;
    if (rN && document.activeElement !== rN) rN.value = state.teamRightName;
    const mult = state.multiplier || (state.round >= 4 ? 3 : (state.round === 3 ? 2 : 1));
    familiadaState.multiplier = mult;
    if (rI) rI.textContent = 'RUNDA ' + state.round + ' (x' + mult + ')';
    for (let m = 1; m <= 3; m++) {
        const mBtn = document.getElementById('mult' + m);
        if (mBtn) {
            mBtn.style.background = m === mult ? 'var(--amber)' : '';
            mBtn.style.color = m === mult ? 'var(--onyx)' : '';
            mBtn.style.borderColor = m === mult ? 'var(--amber)' : '';
            mBtn.style.fontWeight = m === mult ? '700' : '';
        }
    }
    if (pV) pV.textContent = state.pointPool || 0;
    if (cQ && state.currentQuestion) cQ.textContent = state.currentQuestion;
    
    const lP = document.getElementById('famLeftPlayers');
    if (lP) {
        lP.innerHTML = (state.teamLeftPlayers||[]).map((p, idx)=>{
            const name = typeof p === 'string' ? p : (p.name || p);
            return `<div style="display:flex; align-items:center; justify-content:space-between; padding:4px 0; border-bottom:1px solid var(--onyx-line);">
                <span>👤 ${name.toUpperCase()}</span>
                <button class="btn ghost danger" style="padding:2px 6px; font-size:10px;" onclick="removeTeamMember('left', ${idx})">✕</button>
            </div>`;
        }).join('');
    }
    
    const rP = document.getElementById('famRightPlayers');
    if (rP) {
        rP.innerHTML = (state.teamRightPlayers||[]).map((p, idx)=>{
            const name = typeof p === 'string' ? p : (p.name || p);
            return `<div style="display:flex; align-items:center; justify-content:space-between; padding:4px 0; border-bottom:1px solid var(--onyx-line);">
                <span>👤 ${name.toUpperCase()}</span>
                <button class="btn ghost danger" style="padding:2px 6px; font-size:10px;" onclick="removeTeamMember('right', ${idx})">✕</button>
            </div>`;
        }).join('');
    }
    
    updateMistakesDisplay();
    renderAnswers();
    if (typeof lucide !== 'undefined') lucide.createIcons();
});

socket.on('stateUpdate', (players) => {
    localFamPlayersData = players;
    const select = document.getElementById('familiadaPlayersSelect');
    if (select) {
        const currentSelection = select.value;
        select.innerHTML = '<option value="">-- Wybierz istniejącego gracza z Głównego Panelu --</option>';
        Object.keys(players).forEach(id => {
            let opt = document.createElement('option');
            opt.value = id;
            opt.textContent = players[id].name;
            select.appendChild(opt);
        });
        if (players[currentSelection]) select.value = currentSelection;
    }
});

socket.on('familiadaError', (msg) => alert(msg));

window.assignFamiliadaSelected = function(side) {
    const select = document.getElementById('familiadaPlayersSelect');
    if (!select || !select.value) return alert("Wybierz gracza z rozwijanej listy!");
    const id = select.value;
    const name = localFamPlayersData[id] ? localFamPlayersData[id].name : select.options[select.selectedIndex].text;
    socket.emit('familiadaAddPlayerToTeam', { id, name, side });
};

window.removeTeamMember = function(side, index) {
    if (side === 'left') {
        familiadaState.teamLeftPlayers.splice(index, 1);
    } else {
        familiadaState.teamRightPlayers.splice(index, 1);
    }
    emitState();
};

function emitState() {
    familiadaState.teamLeftName = document.getElementById('teamLeftName')?.value.trim() || 'DRUŻYNA A';
    familiadaState.teamRightName = document.getElementById('teamRightName')?.value.trim() || 'DRUŻYNA B';
    socket.emit('familiadaUpdateState', familiadaState);
}

window.updateFamiliadaScore = function(side, delta) {
    if (side === 'left') {
        familiadaState.teamLeftScore = Math.max(0, familiadaState.teamLeftScore + delta);
    } else {
        familiadaState.teamRightScore = Math.max(0, familiadaState.teamRightScore + delta);
    }
    emitState();
};

window.updatePool = function(delta) {
    familiadaState.pointPool = Math.max(0, parseInt(familiadaState.pointPool || 0) + parseInt(delta));
    const pV = document.getElementById('poolValue');
    if (pV) pV.textContent = familiadaState.pointPool;
    emitState();
};

window.resetPool = function() {
    socket.emit('familiadaResetPoolState');
};

window.assignPool = function(side) {
    socket.emit('familiadaAddPoolToTeam', side);
};

window.changeRound = function(delta) {
    familiadaState.round = Math.max(1, familiadaState.round + delta);
    familiadaState.multiplier = familiadaState.round >= 4 ? 3 : (familiadaState.round === 3 ? 2 : 1);
    emitState();
};

window.setMultiplier = function(m) {
    familiadaState.multiplier = m;
    emitState();
};

window.addMistake = function() { socket.emit('familiadaAddMistake'); };
window.resetMistakes = function() { socket.emit('familiadaResetMistakes'); };

function updateMistakesDisplay() {
    for (let i = 1; i <= 3; i++) {
        const el = document.getElementById('x' + i);
        if (el) el.classList.toggle('active', i <= familiadaState.mistakes);
    }
}

window.highlightTeam = function(side) {
    socket.emit('familiadaHighlightTeam', side);
};

function renderAnswers() {
    const answersGrid = document.getElementById('answersGrid');
    if (!answersGrid) return;
    answersGrid.innerHTML = '';
    
    if (!familiadaState.answers || familiadaState.answers.length === 0) {
        answersGrid.innerHTML = '<div style="color:var(--paper); font-family:var(--font-mono); font-size:12px;">Załaduj pytanie by zobaczyć odpowiedzi...</div>';
        return;
    }
    
    familiadaState.answers.forEach((ans, idx) => {
        const row = document.createElement('div');
        row.style.display = 'flex';
        row.style.alignItems = 'center';
        row.style.justifyContent = 'space-between';
        row.style.padding = '10px 14px';
        row.style.border = '1px solid var(--onyx-line)';
        
        if (ans.revealed) {
            row.style.background = 'var(--bone)';
            row.style.color = 'var(--onyx)';
            row.innerHTML = `
                <div style="display:flex; align-items:center; gap:10px;">
                    <span style="font-family:var(--font-mono); font-weight:900; color:var(--crimson); font-size:16px;">${idx + 1}.</span>
                    <span style="font-family:var(--font-label); font-weight:700; font-size:16px; text-transform:uppercase;">${ans.text}</span>
                </div>
                <div style="display:flex; align-items:center; gap:12px;">
                    <span style="font-family:var(--font-display); font-weight:900; font-size:22px; color:var(--onyx);">${ans.points} PKT</span>
                    <span style="color:var(--mint); font-weight:900;">✓ ODKRYTE</span>
                </div>
            `;
        } else {
            row.style.background = 'var(--onyx-raised-1)';
            row.style.color = 'var(--bone)';
            row.innerHTML = `
                <div style="display:flex; align-items:center; gap:10px;">
                    <span style="font-family:var(--font-mono); font-weight:700; color:var(--paper); font-size:14px;">${idx + 1}.</span>
                    <span style="font-family:var(--font-label); font-weight:600; font-size:15px; text-transform:uppercase; color:var(--bone);">${ans.text}</span>
                </div>
                <div style="display:flex; align-items:center; gap:12px;">
                    <span style="font-family:var(--font-display); font-weight:700; font-size:18px; color:var(--amber);">${ans.points} PKT</span>
                    <button class="btn mint" style="padding:4px 12px; font-size:11px;" onclick="revealAnswer(${idx})">ODKRYJ</button>
                </div>
            `;
        }
        answersGrid.appendChild(row);
    });
}

window.revealAnswer = function(idx) {
    socket.emit('familiadaRevealAnswer', idx);
};

const obsOverlayLinks = [
    { label: "Familiada Overlay", url: "/familiada-overlay.html" },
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

document.addEventListener('DOMContentLoaded', () => {
    initFooterOverlayLinks();
    if (typeof lucide !== 'undefined') lucide.createIcons();
    
    document.getElementById('loadQuestionBtn')?.addEventListener('click', () => {
        socket.emit('familiadaLoadQuestion');
    });
    document.getElementById('showBoardBtn')?.addEventListener('click', () => {
        socket.emit('familiadaShowBoard');
    });
    document.getElementById('hideBoardBtn')?.addEventListener('click', () => {
        socket.emit('familiadaHideBoard');
    });
});
initFooterOverlayLinks();

socket.on('connect', () => {
    socket.emit('requestState');
});
