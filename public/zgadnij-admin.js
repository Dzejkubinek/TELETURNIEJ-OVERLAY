const socket = io();

// State variables
let currentPlayers = [];
let currentSets = [];
let gameState = {};
let draggedPlayerName = null;

// DOM Elements
const activeSetPreview = document.getElementById('activeSetPreview');
const activeSetInfo = document.getElementById('activeSetInfo');
const visibilityBadge = document.getElementById('visibilityBadge');
const toggleObsVisibilityBtn = document.getElementById('toggleObsVisibilityBtn');
const toggleBlurBtn = document.getElementById('toggleBlurBtn');
const revealOwnerBtn = document.getElementById('revealOwnerBtn');
const rollResponderBtn = document.getElementById('rollResponderBtn');
const showAnswersBtn = document.getElementById('showAnswersBtn');
const showPointsBtn = document.getElementById('showPointsBtn');
const customTitleInput = document.getElementById('customTitleInput');
const setCustomTitleBtn = document.getElementById('setCustomTitleBtn');
const leftCompStat = document.getElementById('leftCompStat');
const rightCompStat = document.getElementById('rightCompStat');
const activeResponderIndicator = document.getElementById('activeResponderIndicator');
const leftFeedback = document.getElementById('leftFeedback');
const rightFeedback = document.getElementById('rightFeedback');
const playersList = document.getElementById('playersList');
const categoryFilter = document.getElementById('categoryFilter');
const setsGrid = document.getElementById('setsGrid');
const historyTableBody = document.getElementById('historyTableBody');
const resetGameBtn = document.getElementById('resetGameBtn');
const rescanFilesBtn = document.getElementById('rescanFilesBtn');
const soundEnabledCheck = document.getElementById('soundEnabledCheck');
const soundVolumeRange = document.getElementById('soundVolumeRange');

// Drop Slots
const leftCompSlot = document.getElementById('leftCompSlot');
const rightCompSlot = document.getElementById('rightCompSlot');
const leftGuessSlot = document.getElementById('leftGuessSlot');
const rightGuessSlot = document.getElementById('rightGuessSlot');

// Upload forms
const uploadPlayerForm = document.getElementById('uploadPlayerForm');
const uploadSetForm = document.getElementById('uploadSetForm');

// Initialize events
window.addEventListener('DOMContentLoaded', () => {
    socket.emit('zgadnijRequestState');

    // Controls
    toggleObsVisibilityBtn.addEventListener('click', () => {
        socket.emit('zgadnijSetObsVisibility', !gameState.isSetVisible);
    });

    toggleBlurBtn.addEventListener('click', () => {
        socket.emit('zgadnijSetBlur', !gameState.isBlurred);
    });


    revealOwnerBtn.addEventListener('click', () => {
        socket.emit('zgadnijRevealOwner');
    });

    showAnswersBtn.addEventListener('click', () => {
        socket.emit('zgadnijToggleAnswers');
    });

    showPointsBtn.addEventListener('click', () => {
        socket.emit('zgadnijTogglePoints');
    });

    rollResponderBtn.addEventListener('click', () => {
        socket.emit('zgadnijRollResponder');
    });

    setCustomTitleBtn.addEventListener('click', () => {
        socket.emit('zgadnijSetCustomTitle', customTitleInput.value);
    });

    resetGameBtn.addEventListener('click', () => {
        if (confirm('Czy na pewno chcesz zresetować całą rozgrywkę? Wyniki i historia zostaną wyczyszczone.')) {
            socket.emit('zgadnijResetGame');
        }
    });

    rescanFilesBtn.addEventListener('click', () => {
        socket.emit('zgadnijRescanFiles');
    });

    // Audio inputs
    soundEnabledCheck.addEventListener('change', () => {
        socket.emit('zgadnijUpdateAudioSettings', {
            enabled: soundEnabledCheck.checked,
            volume: parseFloat(soundVolumeRange.value)
        });
    });

    soundVolumeRange.addEventListener('input', () => {
        socket.emit('zgadnijUpdateAudioSettings', {
            enabled: soundEnabledCheck.checked,
            volume: parseFloat(soundVolumeRange.value)
        });
    });

    // Forms
    uploadPlayerForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const formData = new FormData(uploadPlayerForm);
        fetch('/api/zgadnij/upload-player', {
            method: 'POST',
            body: formData
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                alert('Gracz dodany pomyślnie!');
                uploadPlayerForm.reset();
                socket.emit('zgadnijRescanFiles');
            } else {
                alert('Błąd podczas dodawania gracza.');
            }
        })
        .catch(err => {
            console.error(err);
            alert('Wystąpił błąd.');
        });
    });

    uploadSetForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const formData = new FormData(uploadSetForm);
        fetch('/api/zgadnij/upload-set', {
            method: 'POST',
            body: formData
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                alert('Zestaw dodany pomyślnie!');
                uploadSetForm.reset();
                socket.emit('zgadnijRescanFiles');
            } else {
                alert('Błąd podczas dodawania zestawu.');
            }
        })
        .catch(err => {
            console.error(err);
            alert('Wystąpił błąd.');
        });
    });

    // Drag & Drop event bindings
    [leftCompSlot, rightCompSlot, leftGuessSlot, rightGuessSlot].forEach(slot => {
        slot.addEventListener('dragover', (e) => {
            e.preventDefault();
            slot.style.background = 'rgba(255, 204, 0, 0.1)';
        });

        slot.addEventListener('dragleave', () => {
            slot.style.background = '';
        });

        slot.addEventListener('drop', (e) => {
            e.preventDefault();
            slot.style.background = '';
            
            if (!draggedPlayerName) return;
            const side = slot.dataset.side;

            if (slot.id.includes('CompSlot')) {
                socket.emit('zgadnijSetCompetitor', { side, name: draggedPlayerName });
            } else {
                socket.emit('zgadnijSetGuess', { side, name: draggedPlayerName });
            }
        });
    });

    // Dropdowns
    document.querySelectorAll('.select-competitor').forEach(select => {
        select.addEventListener('change', (e) => {
            const side = e.target.dataset.side;
            socket.emit('zgadnijSetCompetitor', { side, name: e.target.value || null });
        });
    });

    document.querySelectorAll('.select-guess').forEach(select => {
        select.addEventListener('change', (e) => {
            const side = e.target.dataset.side;
            socket.emit('zgadnijSetGuess', { side, name: e.target.value || null });
        });
    });

    // Category filter
    categoryFilter.addEventListener('change', () => {
        renderSets();
    });
});

// Socket listeners
socket.on('zgadnijStateUpdate', (data) => {
    currentPlayers = data.players || [];
    currentSets = data.sets || [];
    gameState = data.state || {};

    updateUI();
});

socket.on('zgadnijResponderRolled', (name) => {
    activeResponderIndicator.textContent = `Odpowiada: ${name}`;
    activeResponderIndicator.style.color = '#ffcc00';
    setTimeout(() => {
        activeResponderIndicator.style.color = '#fff';
    }, 2000);
});

// Main UI Render
function updateUI() {
    // Check audio fields
    soundEnabledCheck.checked = gameState.soundEnabled;
    soundVolumeRange.value = gameState.soundVolume;

    // Active Preview
    const activeSet = currentSets.find(s => s.id === gameState.activeSetId);
    if (activeSet) {
        activeSetPreview.src = activeSet.image;
        activeSetInfo.innerHTML = `<strong>Kategoria:</strong> ${activeSet.category} <br>
                                   <strong>Właściciel:</strong> ${activeSet.owner} <br>
                                   <strong>Opis:</strong> ${activeSet.description || 'Brak'}`;
        if (gameState.isBlurred) {
            activeSetPreview.classList.add('blurred');
            toggleBlurBtn.textContent = '🌫️ Odbluruj';
        } else {
            activeSetPreview.classList.remove('blurred');
            toggleBlurBtn.textContent = '👁️ Zbluruj';
        }
    } else {
        activeSetPreview.src = "/Images/favicon.png";
        activeSetPreview.classList.add('blurred');
        activeSetInfo.textContent = "Brak aktywnego zestawu. Wybierz go z listy po prawej.";
    }

    // Custom Title
    customTitleInput.value = gameState.customTitle || "Zgadnij czyj to zestaw?";

    // OBS visibility badge
    if (gameState.isSetVisible) {
        visibilityBadge.textContent = "OBS: Widoczny";
        visibilityBadge.classList.add('visible');
        toggleObsVisibilityBtn.textContent = "👁️ Ukryj z OBS";
        toggleObsVisibilityBtn.style.background = '#e74c3c';
        toggleObsVisibilityBtn.style.borderColor = '#e74c3c';
    } else {
        visibilityBadge.textContent = "OBS: Ukryty";
        visibilityBadge.classList.remove('visible');
        toggleObsVisibilityBtn.textContent = "👁️ Wyślij na OBS";
        toggleObsVisibilityBtn.style.background = '';
        toggleObsVisibilityBtn.style.borderColor = '';
    }

    if (gameState.showAnswers) {
        showAnswersBtn.textContent = "🙈 Ukryj wszystkie poprawne odpowiedzi";
    } else {
        showAnswersBtn.textContent = "👁️ Wyświetl wszystkie poprawne odpowiedzi";
    }

    if (gameState.showPoints) {
        showPointsBtn.textContent = "🙈 Ukryj punkty";
    } else {
        showPointsBtn.textContent = "👁️ Pokaż punkty";
    }

    // Active responder
    activeResponderIndicator.textContent = gameState.activeResponder ? `Odpowiada: ${gameState.activeResponder}` : 'Odpowiada: Nikt';

    // Populate selectors
    populateDropdowns();

    // Render slots contents
    renderSlots();

    // Render Stats Scoreboard
    renderScoreboardStats();

    // Render Player list
    renderPlayers();

    // Render Sets
    renderCategories();
    renderSets();

    // Render History
    renderHistory();
}

function populateDropdowns() {
    // Competitor selectors
    document.querySelectorAll('.select-competitor').forEach(select => {
        const side = select.dataset.side;
        const currentVal = gameState.competitors[side] || "";
        
        select.innerHTML = '<option value="">-- Wybierz Gracza --</option>';
        currentPlayers.forEach(p => {
            if (p.visible !== false || p.name === currentVal) {
                const opt = document.createElement('option');
                opt.value = p.name;
                opt.textContent = p.name;
                if (p.name === currentVal) opt.selected = true;
                select.appendChild(opt);
            }
        });
    });

    // Guess selectors (Competitors cannot guess themselves!)
    document.querySelectorAll('.select-guess').forEach(select => {
        const side = select.dataset.side;
        const compName = gameState.competitors[side];
        const currentVal = gameState.guesses[side] || "";
        
        select.innerHTML = '<option value="">-- Wybierz Typ --</option>';
        currentPlayers.forEach(p => {
            if (p.name === compName) return; // Disallow picking self as guess!
            if (p.visible !== false || p.name === currentVal) {
                const opt = document.createElement('option');
                opt.value = p.name;
                opt.textContent = p.name;
                if (p.name === currentVal) opt.selected = true;
                select.appendChild(opt);
            }
        });
    });

    // Owner select in upload form
    const ownerUploadSelect = document.querySelector('.select-owner-upload');
    if (ownerUploadSelect) {
        const currentOwnerVal = ownerUploadSelect.value;
        ownerUploadSelect.innerHTML = '<option value="">-- Wybierz Właściciela --</option>';
        currentPlayers.forEach(p => {
            if (p.visible !== false || p.name === currentOwnerVal) {
                const opt = document.createElement('option');
                opt.value = p.name;
                opt.textContent = p.name;
                if (p.name === currentOwnerVal) opt.selected = true;
                ownerUploadSelect.appendChild(opt);
            }
        });
    }
}

function renderPlayers() {
    playersList.innerHTML = '';
    
    currentPlayers.forEach(p => {
        const pts = (gameState.scores && gameState.scores[p.name]) || 0;
        const isLeftComp = gameState.competitors && gameState.competitors.left === p.name;
        const isRightComp = gameState.competitors && gameState.competitors.right === p.name;
        const isPlaying = isLeftComp || isRightComp;
        
        const row = document.createElement('div');
        row.className = 'player-item-row';
        row.draggable = true;
        
        if (isPlaying) {
            row.style.border = '2px solid var(--amber)';
            row.style.background = 'var(--onyx-raised-2)';
        }

        const badgeHtml = isLeftComp ? '<span class="badge" style="background:var(--amber); color:#000; font-weight:700; font-size:10px; padding:2px 6px; border-radius:2px; margin-left:6px;">GRAJĄCY L</span>' 
                        : (isRightComp ? '<span class="badge" style="background:var(--amber); color:#000; font-weight:700; font-size:10px; padding:2px 6px; border-radius:2px; margin-left:6px;">GRAJĄCY P</span>' : '');

        row.innerHTML = `
            <div class="player-item-left" style="opacity: ${p.visible !== false ? '1' : '0.45'}; display:flex; align-items:center;">
                <button class="btn small ghost" style="padding: 2px 6px; font-size: 11px; margin-right: 8px;" onclick="togglePlayerVisibility('${p.id}')" title="${p.visible !== false ? 'Ukryj gracza' : 'Pokaż gracza'}">
                    ${p.visible !== false ? '<i data-lucide="eye"></i>' : '<i data-lucide="eye-off"></i>'}
                </button>
                <img src="${p.image}" class="player-item-avatar" alt="${p.name}" onerror="this.src='/Images/logo.png'">
                <span class="player-item-name" style="font-weight:${isPlaying ? '700' : '500'};">${p.name}</span>
                ${badgeHtml}
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
                <div class="player-item-score" id="score-val-${p.name}">${pts} pkt</div>
                <button class="btn small minus" style="padding: 2px 6px; font-size: 10px;" onclick="updateScore('${p.name}', -1)">-1</button>
                <button class="btn small plus" style="padding: 2px 6px; font-size: 10px;" onclick="updateScore('${p.name}', 1)">+1</button>
            </div>
        `;

        row.addEventListener('dragstart', () => {
            draggedPlayerName = p.name;
        });

        row.addEventListener('dragend', () => {
            draggedPlayerName = null;
        });

        playersList.appendChild(row);
    });

    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
}

function renderSlots() {
    const setSlotHtml = (slotEl, html) => {
        if (!slotEl) return;
        const target = slotEl.querySelector('.slot-content') || slotEl;
        target.innerHTML = html;
    };

    // Left Competitor Slot
    const leftComp = currentPlayers.find(p => p.name === gameState.competitors.left);
    setSlotHtml(leftCompSlot, leftComp 
        ? `<img src="${leftComp.image}" class="slot-avatar" style="width:32px; height:32px; object-fit:cover; border:1px solid var(--onyx-line);" alt="${leftComp.name}">
           <div class="slot-name" style="font-family:var(--font-label); font-weight:700; font-size:12px; color:var(--bone);">${leftComp.name}</div>`
        : `<span style="font-size:11px; color:var(--paper);">Brak gracza</span>`);

    // Right Competitor Slot
    const rightComp = currentPlayers.find(p => p.name === gameState.competitors.right);
    setSlotHtml(rightCompSlot, rightComp 
        ? `<img src="${rightComp.image}" class="slot-avatar" style="width:32px; height:32px; object-fit:cover; border:1px solid var(--onyx-line);" alt="${rightComp.name}">
           <div class="slot-name" style="font-family:var(--font-label); font-weight:700; font-size:12px; color:var(--bone);">${rightComp.name}</div>`
        : `<span style="font-size:11px; color:var(--paper);">Brak gracza</span>`);

    // Left Guess Slot
    const leftGuess = currentPlayers.find(p => p.name === gameState.guesses.left);
    setSlotHtml(leftGuessSlot, leftGuess 
        ? `<img src="${leftGuess.image}" class="slot-avatar" style="width:24px; height:24px; object-fit:cover; border:1px solid var(--onyx-line);" alt="${leftGuess.name}">
           <div class="slot-name" style="font-family:var(--font-label); font-weight:600; font-size:11px; color:var(--amber);">Typ: ${leftGuess.name}</div>`
        : `<span style="font-size:10px; color:var(--paper);">Brak typowania</span>`);

    if (leftFeedback) leftFeedback.style.display = "none";

    // Right Guess Slot
    const rightGuess = currentPlayers.find(p => p.name === gameState.guesses.right);
    setSlotHtml(rightGuessSlot, rightGuess 
        ? `<img src="${rightGuess.image}" class="slot-avatar" style="width:24px; height:24px; object-fit:cover; border:1px solid var(--onyx-line);" alt="${rightGuess.name}">
           <div class="slot-name" style="font-family:var(--font-label); font-weight:600; font-size:11px; color:var(--amber);">Typ: ${rightGuess.name}</div>`
        : `<span style="font-size:10px; color:var(--paper);">Brak typowania</span>`);

    if (rightFeedback) rightFeedback.style.display = "none";
}

function renderScoreboardStats() {
    const calcStats = (playerName) => {
        let correctCount = 0;
        let incorrectCount = 0;
        gameState.roundHistory.forEach(round => {
            if (round.competitorLeft === playerName && round.guessLeft && round.owner) {
                if (round.guessLeft.toLowerCase() === round.owner.toLowerCase()) correctCount++;
                else incorrectCount++;
            }
            if (round.competitorRight === playerName && round.guessRight && round.owner) {
                if (round.guessRight.toLowerCase() === round.owner.toLowerCase()) correctCount++;
                else incorrectCount++;
            }
        });
        return { correctCount, incorrectCount };
    };

    if (gameState.competitors.left) {
        const leftName = gameState.competitors.left;
        const pts = gameState.scores[leftName] || 0;
        const stats = calcStats(leftName);
        leftCompStat.innerHTML = `<strong>Gracz Lewy: ${leftName}</strong>
                                  <div>Punkty: <b>${pts} pkt</b> | (${stats.correctCount} dobrze, ${stats.incorrectCount} źle)</div>`;
    } else {
        leftCompStat.innerHTML = `<strong>Gracz Lewy: Brak</strong>
                                  <div>Punkty: 0 | (0 dobrze, 0 źle)</div>`;
    }

    if (gameState.competitors.right) {
        const rightName = gameState.competitors.right;
        const pts = gameState.scores[rightName] || 0;
        const stats = calcStats(rightName);
        rightCompStat.innerHTML = `<strong>Gracz Prawy: ${rightName}</strong>
                                   <div>Punkty: <b>${pts} pkt</b> | (${stats.correctCount} dobrze, ${stats.incorrectCount} źle)</div>`;
    } else {
        rightCompStat.innerHTML = `<strong>Gracz Prawy: Brak</strong>
                                   <div>Punkty: 0 | (0 dobrze, 0 źle)</div>`;
    }
}

function renderPlayers() {
    playersList.innerHTML = '';
    
    currentPlayers.forEach(p => {
        const pts = (gameState.scores && gameState.scores[p.name]) || 0;
        
        const row = document.createElement('div');
        row.className = 'player-item-row';
        row.draggable = true;

        row.innerHTML = `
            <div class="player-item-left" style="opacity: ${p.visible !== false ? '1' : '0.4'}">
                <button class="btn small" style="padding: 2px 6px; font-size: 11px; margin-right: 5px;" onclick="togglePlayerVisibility('${p.id}')">
                    ${p.visible !== false ? '👁️' : '🙈'}
                </button>
                <img src="${p.image}" class="player-item-avatar" alt="${p.name}">
                <span class="player-item-name">${p.name}</span>
            </div>
            <div style="display:flex; align-items:center; gap:8px;">
                <div class="player-item-score" id="score-val-${p.name}">${pts} pkt</div>
                <button class="btn small minus" style="padding: 2px 6px; font-size: 10px;" onclick="updateScore('${p.name}', -1)">-1</button>
                <button class="btn small plus" style="padding: 2px 6px; font-size: 10px;" onclick="updateScore('${p.name}', 1)">+1</button>
            </div>
        `;

        row.addEventListener('dragstart', () => {
            draggedPlayerName = p.name;
        });

        row.addEventListener('dragend', () => {
            draggedPlayerName = null;
        });

        playersList.appendChild(row);
    });
}

window.togglePlayerVisibility = function(id) {
    socket.emit('togglePlayerVisibility', id);
};

function updateScore(playerName, amount) {
    socket.emit('zgadnijUpdateScore', { playerName, amount });
}

function renderCategories() {
    const selected = categoryFilter.value;
    const cats = new Set();
    currentSets.forEach(s => cats.add(s.category));

    categoryFilter.innerHTML = '<option value="Wszystko">Wszystko</option>';
    cats.forEach(c => {
        const opt = document.createElement('option');
        opt.value = c;
        opt.textContent = c;
        if (c === selected) opt.selected = true;
        categoryFilter.appendChild(opt);
    });
}

window.shuffleSets = function() {
    currentSets.sort(() => 0.5 - Math.random());
    renderSets();
};

function renderSets() {
    if (!setsGrid) return;
    setsGrid.innerHTML = '';
    const filter = categoryFilter.value;

    const filtered = currentSets.filter(s => filter === 'Wszystko' || s.category === filter);

    filtered.forEach(s => {
        const card = document.createElement('div');
        card.className = 'set-card' + (gameState.activeSetId === s.id ? ' active' : '');
        
        const isPlayed = gameState.playedSets && gameState.playedSets.includes(s.id);
        const playedBadge = isPlayed ? '<div class="played-badge">✓ GRANY</div>' : '';
        const ownerPlayer = currentPlayers.find(p => p.name.toLowerCase() === (s.owner || '').toLowerCase());
        const avatarSrc = ownerPlayer ? ownerPlayer.image : '/Images/logo.png';

        card.innerHTML = `
            ${playedBadge}
            <div style="display:flex; align-items:center; gap:6px; padding:6px 8px; background:var(--onyx); border-bottom:1px solid var(--onyx-line);">
                <img src="${avatarSrc}" style="width:20px; height:20px; border-radius:50%; object-fit:cover; border:1px solid var(--onyx-line);" onerror="this.src='/Images/logo.png'">
                <span style="font-family:var(--font-label); font-weight:700; font-size:11px; color:var(--amber); flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${s.owner}</span>
            </div>
            <img src="${s.image}" alt="${s.owner}" style="width:100%; height:100px; object-fit:cover;">
            <div class="set-card-label" title="${s.owner} (${s.category || ''})">${s.category || 'Zestaw'}</div>
        `;

        card.addEventListener('click', () => {
            socket.emit('zgadnijSetActiveSet', s.id);
        });

        setsGrid.appendChild(card);
    });
}

window.toggleAutoCycleHistory = function() {
    socket.emit('zgadnijToggleAutoCycle');
};

window.changeHistoryPage = function(delta) {
    const totalRounds = (gameState.roundHistory || []).length;
    const maxPage = Math.max(1, Math.ceil(totalRounds / 5));
    let currentPage = gameState.historyPage || 1;
    currentPage = Math.min(maxPage, Math.max(1, currentPage + delta));
    socket.emit('zgadnijSetHistoryPage', currentPage);
};

function renderHistory() {
    if (!historyTableBody) return;
    historyTableBody.innerHTML = '';

    const totalRounds = (gameState.roundHistory || []).length;
    const maxPage = Math.max(1, Math.ceil(totalRounds / 5));
    const currentPage = Math.min(maxPage, Math.max(1, gameState.historyPage || 1));

    const pageLabel = document.getElementById('historyPageLabel');
    if (pageLabel) {
        pageLabel.textContent = `Strona ${currentPage} / ${maxPage}`;
    }

    const btnAuto = document.getElementById('btnAutoCycleHistory');
    if (btnAuto) {
        if (gameState.autoCycleHistory) {
            btnAuto.innerHTML = '<i data-lucide="refresh-cw"></i> Auto-Rotacja: WŁ (co 5s)';
            btnAuto.style.background = 'var(--mint)';
            btnAuto.style.color = 'var(--onyx)';
            btnAuto.style.borderColor = 'var(--mint)';
            btnAuto.style.fontWeight = '700';
        } else {
            btnAuto.innerHTML = '<i data-lucide="refresh-cw"></i> Auto-Rotacja: WYŁ';
            btnAuto.style.background = '';
            btnAuto.style.color = '';
            btnAuto.style.borderColor = '';
            btnAuto.style.fontWeight = '';
        }
        if (typeof lucide !== 'undefined') lucide.createIcons();
    }

    if (totalRounds === 0) {
        historyTableBody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:15px; color:#aaa;">Brak rozegranych rund</td></tr>';
        return;
    }

    gameState.roundHistory.forEach((round, idx) => {
        const row = document.createElement('tr');
        row.style.borderBottom = "1px solid #444";
        
        const ownerLower = round.owner ? round.owner.toLowerCase() : "";
        
        // Sprawdzenie poprawności
        const leftIsCorrect = round.guessLeft && round.guessLeft.toLowerCase() === ownerLower;
        const rightIsCorrect = round.guessRight && round.guessRight.toLowerCase() === ownerLower;
        
        const leftBadge = round.guessLeft ? (leftIsCorrect ? '<span style="color:#2ecc71; font-weight:bold;">✓ Dobrze</span>' : '<span style="color:#e74c3c; font-weight:bold;">✗ Źle</span>') : '';
        const rightBadge = round.guessRight ? (rightIsCorrect ? '<span style="color:#2ecc71; font-weight:bold;">✓ Dobrze</span>' : '<span style="color:#e74c3c; font-weight:bold;">✗ Źle</span>') : '';

        // Opcje select do edycji
        let leftOptions = `<option value="">-- brak --</option>`;
        currentPlayers.forEach(p => {
            leftOptions += `<option value="${p.name}" ${p.name === round.guessLeft ? 'selected' : ''}>${p.name}</option>`;
        });

        let rightOptions = `<option value="">-- brak --</option>`;
        currentPlayers.forEach(p => {
            rightOptions += `<option value="${p.name}" ${p.name === round.guessRight ? 'selected' : ''}>${p.name}</option>`;
        });

        row.innerHTML = `
            <td style="padding:10px; border-right:1px solid #444; display:flex; align-items:center; gap:10px;">
                <div style="font-size:16px; font-weight:bold; color:#ffcc00; width:30px; text-align:center;">#${idx + 1}</div>
                <img src="${round.image}" alt="Set" style="width:50px; height:40px; object-fit:contain; border:1px solid #555; background:#000;">
                <div>
                    <div style="font-size:11px; color:#ccc;">${round.category}</div>
                </div>
            </td>
            <td style="padding:10px; border-right:1px solid #444;">${round.competitorLeft || '<span style="color:#777">Nikt</span>'}</td>
            <td style="padding:10px; border-right:1px solid #444;">
                <select style="background:#222; color:white; border:1px solid #555; padding:3px; margin-right:5px; width: 100px;" onchange="editRoundHistory(${idx}, 'left', this.value)">
                    ${leftOptions}
                </select>
                ${leftBadge}
            </td>
            <td style="padding:10px; border-right:1px solid #444;">${round.competitorRight || '<span style="color:#777">Nikt</span>'}</td>
            <td style="padding:10px; border-right:1px solid #444;">
                <select style="background:#222; color:white; border:1px solid #555; padding:3px; margin-right:5px; width: 100px;" onchange="editRoundHistory(${idx}, 'right', this.value)">
                    ${rightOptions}
                </select>
                ${rightBadge}
            </td>
            <td style="padding:10px; font-weight:bold; color:#ffcc00; font-size: 15px;">
                ${round.owner}
            </td>
            <td style="padding:10px; border-left:1px solid #444; text-align:center;">
                <button class="btn danger small" style="padding:4px 8px; font-size:11px;" onclick="deleteRoundHistory(${idx})">🗑️ Usuń</button>
            </td>
        `;

        historyTableBody.appendChild(row);
    });
}

function editRoundHistory(roundIndex, side, guessVal) {
    const round = gameState.roundHistory[roundIndex];
    if (round) {
        const guessLeft = side === 'left' ? guessVal : round.guessLeft;
        const guessRight = side === 'right' ? guessVal : round.guessRight;
        socket.emit('zgadnijEditRoundHistory', { roundIndex, guessLeft, guessRight });
    }
}

function deleteRoundHistory(roundIndex) {
    if (confirm('Czy na pewno chcesz usunąć tę rundę z historii?')) {
        socket.emit('zgadnijDeleteRoundHistory', roundIndex);
    }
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

const overlayLinks = [
    { label: 'Zgadnij Overlay', url: '/zgadnij-overlay.html' },
    { label: 'Zgadnij Historia', url: '/zgadnij-history-overlay.html' },
    { label: 'Zgadnij Gracze', url: '/zgadnij-players-overlay.html' },
    { label: 'Odtwarzacz Audio', url: '/audio.html' }
];

function initFooterOverlayLinks() {
    const footerContainer = document.getElementById('obsFooterLinks');
    if (!footerContainer) return;
    footerContainer.innerHTML = '';
    
    overlayLinks.forEach(link => {
        const linkItem = document.createElement('div');
        linkItem.className = 'obs-card';
        // Style to look like grid elements in the design system
        linkItem.style.border = 'none';
        linkItem.style.borderRight = '2px solid var(--onyx-line)';
        linkItem.style.borderBottom = '2px solid var(--onyx-line)';
        
        linkItem.innerHTML = `
            <div class="l">${link.label}<small>${link.url}</small></div>
            <button class="btn ghost btn-copy" data-url="${link.url}" style="padding:8px 14px; font-size:11px;"><i data-lucide="copy"></i>Kopiuj</button>
        `;
        footerContainer.appendChild(linkItem);
    });

    // Re-initialize Lucide icons for dynamically added elements
    if(typeof lucide !== 'undefined') {
        lucide.createIcons();
    }

    const copyButtons = footerContainer.querySelectorAll('.btn-copy');
    copyButtons.forEach(btn => {
        btn.addEventListener('click', (e) => {
            const urlToCopy = e.target.closest('.btn-copy').getAttribute('data-url');
            const fullUrl = window.location.origin + urlToCopy;
            navigator.clipboard.writeText(fullUrl).then(() => {
                const originalHtml = e.target.closest('.btn-copy').innerHTML;
                e.target.closest('.btn-copy').innerHTML = '<i data-lucide="check"></i>Skopiowano';
                if(typeof lucide !== 'undefined') lucide.createIcons();
                setTimeout(() => {
                    e.target.closest('.btn-copy').innerHTML = originalHtml;
                    if(typeof lucide !== 'undefined') lucide.createIcons();
                }, 2000);
            });
        });
    });
}



document.addEventListener('DOMContentLoaded', initFooterOverlayLinks);
