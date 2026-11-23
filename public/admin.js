const socket = io();
const playersGrid = document.getElementById('playersGrid');
const addPlayerBtn = document.getElementById('addPlayerBtn');
const playerNameInput = document.getElementById('playerName');
const spinWheelBtn = document.getElementById('spinWheelBtn');
const rouletteResult = document.getElementById('rouletteResult');
const rouletteWinnerName = document.getElementById('rouletteWinnerName');

let playersData = {};

socket.on('stateUpdate', (players) => {
    playersData = players;
    renderPlayers();
});

if (spinWheelBtn) {
    spinWheelBtn.addEventListener('click', () => {
        socket.emit('startPlayerRoulette');
    });
}

socket.on('runPlayerRoulette', (data) => {
    if (rouletteResult && rouletteWinnerName) {
        rouletteWinnerName.textContent = data.winnerName || data.winnerId;
        rouletteResult.style.display = 'inline-flex';
        if (typeof lucide !== 'undefined') lucide.createIcons();
        setTimeout(() => {
            rouletteResult.style.display = 'none';
        }, 6000);
    }
});

if (addPlayerBtn) {
    addPlayerBtn.addEventListener('click', () => {
        const name = playerNameInput.value.trim();
        if (!name) return alert('Wpisz nazwę gracza!');
        const id = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');
        socket.emit('setPlayer', { id, name, points: 0, lives: 3 });
        playerNameInput.value = '';
    });
}

window.updatePoints = function(btn, delta) {
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    socket.emit('updatePoints', { id, delta });
};

window.updateLives = function(btn, delta) {
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    socket.emit('updateLives', { id, delta });
};

window.removePlayer = function(btn) {
    if (!confirm("Czy na pewno chcesz usunąć gracza i jego punkty?")) return;
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    socket.emit('removePlayer', id);
};

window.toggleVisibility = function(btn) {
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    socket.emit('togglePlayerVisibility', id);
};

window.unassignFromAll = function(btn) {
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    socket.emit('unassignFromAll', id);
};

window.highlightPlayerManual = function(element) {
    const card = element.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    socket.emit('playerHighlighted', id);
};

window.assignToGame = function(btn, game, team) {
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    const name = card.querySelector('.player-name').textContent;
    
    if (game === 'grid') {
        socket.emit('setPlayerTeam', { id, team });
    } else if (game === 'familiada') {
        socket.emit('familiadaAddPlayerToTeam', { id, name, side: team });
    }
};

let draggedCardId = null;

function renderPlayers() {
    if (!playersGrid) return;
    playersGrid.innerHTML = '';
    const template = document.getElementById('playerTemplate');
    if (!template) return;

    const playerEntries = Object.entries(playersData);
    const visibleEntries = playerEntries.filter(([_, p]) => p.visible !== false);
    const hiddenEntries = playerEntries.filter(([_, p]) => p.visible === false);

    // Visible players
    visibleEntries.forEach(([id, player]) => {
        const clone = template.content.cloneNode(true);
        const cardContainer = clone.querySelector('.player-card');
        
        cardContainer.setAttribute('draggable', 'true');
        cardContainer.dataset.id = id;

        clone.querySelector('.player-name').textContent = player.name;
        clone.querySelector('.player-id').textContent = player.id;
        clone.querySelector('.score-display').textContent = player.points;
        clone.querySelector('.lives-display').textContent = player.lives;

        const avatar = clone.querySelector('.player-avatar');
        if (avatar) {
            avatar.src = player.image || `/players/${encodeURIComponent(player.name)}.jpg`;
            avatar.onerror = function() { this.src = '/Images/logo.png'; };
        }

        const visBtn = clone.querySelector('.visibility-btn');
        if (visBtn) visBtn.innerHTML = '<i data-lucide="eye"></i>';

        // Drag-and-drop events
        cardContainer.addEventListener('dragstart', (e) => {
            draggedCardId = id;
            cardContainer.style.opacity = '0.4';
        });
        cardContainer.addEventListener('dragend', () => {
            draggedCardId = null;
            cardContainer.style.opacity = '1';
        });
        cardContainer.addEventListener('dragover', (e) => { e.preventDefault(); });
        cardContainer.addEventListener('drop', (e) => {
            e.preventDefault();
            if (draggedCardId && draggedCardId !== id) {
                const targetCard = e.currentTarget;
                const parent = targetCard.parentNode;
                const draggedCard = Array.from(parent.children).find(c => c.dataset.id === draggedCardId);
                if (draggedCard) parent.insertBefore(draggedCard, targetCard);
            }
        });

        playersGrid.appendChild(clone);
    });

    // Hidden players (moved to end, compact view, only photo + nick + eye-off button)
    hiddenEntries.forEach(([id, player]) => {
        const div = document.createElement('div');
        div.className = 'player-card hidden-player-card';
        div.dataset.id = id;
        div.style.opacity = '0.45';
        div.style.background = 'var(--onyx)';
        div.style.border = '2px dashed var(--onyx-line)';
        div.style.padding = '12px';
        div.style.display = 'flex';
        div.style.alignItems = 'center';
        div.style.gap = '12px';
        
        const avatarSrc = player.image || `/players/${encodeURIComponent(player.name)}.jpg`;

        div.innerHTML = `
            <img src="${avatarSrc}" style="width:36px; height:36px; object-fit:cover; border:1px solid var(--onyx-line);" onerror="this.src='/Images/logo.png'">
            <div style="flex:1; overflow:hidden;">
                <div class="player-name" style="font-family:var(--font-label); font-weight:700; font-size:13px; color:var(--paper); text-transform:uppercase; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${player.name}</div>
                <div class="player-id" style="display:none;">${player.id}</div>
            </div>
            <button class="btn ghost visibility-btn" style="padding:6px 8px; font-size:11px;" onclick="toggleVisibility(this)" title="Pokaż gracza"><i data-lucide="eye-off"></i></button>
        `;

        playersGrid.appendChild(div);
    });

    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
}

window.copyLink = function(btn, type) {
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    let url = `${window.location.origin}/${type}.html?player=${id}`;
    if (type === 'overlay') url += '&bg=on';

    navigator.clipboard.writeText(url).then(() => {
        const originalText = btn.textContent;
        btn.textContent = 'Skopiowano!';
        setTimeout(() => { btn.textContent = originalText; }, 2000);
    });
};

// =======================
// SEKCJA PYTAŃ
// =======================
const categoryButtonsDiv = document.getElementById('categoryButtons');
const currentQuestionInfoDiv = document.getElementById('currentQuestionInfo');
const showQuestionBtn = document.getElementById('showQuestionBtn');
const hideQuestionBtn = document.getElementById('hideQuestionBtn');
const resetQuestionsBtn = document.getElementById('resetQuestionsBtn');
const difficultySelect = document.getElementById('difficultySelect');

let allQuestionsDataGlobal = [];
let usedQuestionsGlobal = [];
let lastDrawnQuestion = null;

function updateStats() {
    const total = allQuestionsDataGlobal.length;
    const used = allQuestionsDataGlobal.filter(q => usedQuestionsGlobal.includes(q.id)).length;
    const left = total - used;

    const sT = document.getElementById('statTotal');
    const sU = document.getElementById('statUsed');
    const sL = document.getElementById('statLeft');
    if (sT) sT.textContent = total;
    if (sU) sU.textContent = used;
    if (sL) sL.textContent = left;
}

socket.on('usedQuestionsUpdate', (usedIds) => {
    usedQuestionsGlobal = usedIds;
    updateStats();
});

fetch('/api/questions')
    .then(res => res.json())
    .then(data => {
        allQuestionsDataGlobal = data.allLoadedQuestions || [];

        if (!categoryButtonsDiv) return;
        categoryButtonsDiv.innerHTML = '';
        if (allQuestionsDataGlobal.length === 0) {
            categoryButtonsDiv.innerHTML = '<span>Brak poprawnych pytań w folderze!</span>';
            return;
        }

        const categories = [...new Set(allQuestionsDataGlobal.map(q => q.kategoria || 'Bez Kategorii'))];
        categories.unshift('Wszystko');

        let disabledCats = [];
        window.disabledCats = disabledCats;

        categories.forEach(cat => {
            if (cat === 'Wszystko') {
                const btn = document.createElement('button');
                btn.className = 'btn primary';
                btn.textContent = cat;
                btn.onclick = () => losujPytanie(cat, disabledCats);
                categoryButtonsDiv.appendChild(btn);
            } else {
                const btn = document.createElement('button');
                btn.className = 'btn primary';
                btn.style.display = 'flex';
                btn.style.alignItems = 'center';
                btn.style.padding = '0';
                btn.style.overflow = 'hidden';
                btn.style.border = '1px solid #111';
                
                const textSpan = document.createElement('span');
                textSpan.textContent = cat;
                textSpan.style.padding = '10px 15px';
                textSpan.style.flex = '1';
                textSpan.onclick = () => { if(!disabledCats.includes(cat)) losujPytanie(cat, disabledCats); };
                
                const toggleBox = document.createElement('div');
                toggleBox.style.padding = '10px 15px';
                toggleBox.style.background = 'rgba(0,0,0,0.5)';
                toggleBox.style.cursor = 'pointer';
                toggleBox.style.borderLeft = '1px solid #000';
                toggleBox.innerHTML = '✅';
                toggleBox.title = "Wyklucz kategorię z losowania ze 'Wszystkie'";
                
                toggleBox.onclick = () => {
                    const idx = disabledCats.indexOf(cat);
                    if (idx > -1) {
                        disabledCats.splice(idx, 1);
                        toggleBox.innerHTML = '✅';
                        toggleBox.style.background = 'rgba(0,0,0,0.5)';
                        textSpan.style.opacity = '1';
                    } else {
                        disabledCats.push(cat);
                        toggleBox.innerHTML = '❌';
                        toggleBox.style.background = 'rgba(255,0,0,0.6)';
                        textSpan.style.opacity = '0.4';
                    }
                };
                
                btn.appendChild(textSpan);
                btn.appendChild(toggleBox);
                categoryButtonsDiv.appendChild(btn);
            }
        });
        
        updateStats();
    })
    .catch(err => {
        console.error('Błąd pobierania pytań: ', err);
        if (categoryButtonsDiv) categoryButtonsDiv.innerHTML = '<span>Błąd ładowania pytań z backendu.</span>';
    });

function losujPytanie(kategoria, disabledArray = []) {
    const trudnosc = difficultySelect ? difficultySelect.value : 'Wszystkie';
    socket.emit('drawQuestion', { kategoria, trudnosc, allLoadedQuestions: allQuestionsDataGlobal, disabledCats: disabledArray });
}

socket.on('questionDrawn', (q) => {
    lastDrawnQuestion = q;
    if (!currentQuestionInfoDiv) return;
    currentQuestionInfoDiv.style.display = 'block';
    currentQuestionInfoDiv.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'q-card';
    card.style.background = 'var(--onyx-raised-2)';
    card.style.border = '2px solid var(--mint)';
    card.style.padding = '20px';
    card.style.marginTop = '15px';

    let correctLetter = q.poprawna;
    let correctAnswerText = (q.warianty && correctLetter && q.warianty[correctLetter]) ? q.warianty[correctLetter] : 'Brak Opcji lub Opisowa / Ustna';

    card.innerHTML = `
        <div class="q-content">
            <div style="font-family:var(--font-mono); font-size:12px; color:var(--mint); text-transform:uppercase; font-weight:700; margin-bottom:6px;">TRWA WYŚWIETLANIE: Kategoria ${q.kategoria || 'Bez Kategorii'}</div>
            <h3 style="font-family:var(--font-display); font-size:22px; color:var(--bone); margin:8px 0 14px 0;">${q.pytanie}</h3>
            <div class="q-info" style="font-size:15px; font-weight:700; color:var(--bone);">Poprawna odpowiedź: <span class="q-correct" style="color:var(--mint); text-decoration:underline;">${correctLetter ? correctLetter + ' - ' : ''}${correctAnswerText}</span></div>
        </div>
        <div style="display:flex; gap:10px; margin-top: 15px; flex-wrap:wrap;">
            <button class="btn mint js-btn-stream"><i data-lucide="tv"></i> Pokaż Pytanie na OBS</button>
            <button class="btn outline js-btn-answer" style="color:var(--mint); border-color:var(--mint);"><i data-lucide="check-circle"></i> Podświetl dobrą (OBS)</button>
        </div>
    `;

    card.querySelector('.js-btn-stream').onclick = () => socket.emit('showQuestion', q);
    card.querySelector('.js-btn-answer').onclick = () => socket.emit('showCorrectAnswerClassic', q.poprawna);

    currentQuestionInfoDiv.appendChild(card);
});

socket.on('drawError', (msg) => {
    alert(msg);
});

if (showQuestionBtn) {
    showQuestionBtn.addEventListener('click', () => {
        if (lastDrawnQuestion) socket.emit('showQuestion', lastDrawnQuestion);
        else alert("Brak zapisanego pytania. Najpierw wylosuj pytanie!");
    });
}

const showAnswerBtn = document.getElementById('showAnswerBtn');
if (showAnswerBtn) {
    showAnswerBtn.addEventListener('click', () => {
        if (lastDrawnQuestion && lastDrawnQuestion.poprawna) {
            socket.emit('showCorrectAnswerClassic', lastDrawnQuestion.poprawna);
        } else {
            alert("Brak zapisanego pytania lub poprawnej odpowiedzi. Najpierw wylosuj pytanie!");
        }
    });
}

if (hideQuestionBtn) {
    hideQuestionBtn.addEventListener('click', () => {
        socket.emit('hideQuestion');
    });
}

if (resetQuestionsBtn) {
    resetQuestionsBtn.addEventListener('click', () => {
        if (confirm("Resetować pamięć wylosowanych pytań?")) {
            socket.emit('resetUsedQuestions');
        }
    });
}

const obsOverlayLinks = [
    { label: "Karta gracza (całość)", url: "/overlay.html" },
    { label: "Dźwięki globalne", url: "/audio.html" },
    { label: "Widok pytań (OBS)", url: "/question.html" },
    { label: "Tytuł ETP Games", url: "/title-overlay.html" },
    { label: "Powered by ETP", url: "/powered-overlay.html" }
];

function initFooterOverlayLinks() {
    const container = document.getElementById('obsFooterLinks');
    if (!container) return;
    container.innerHTML = '';
    
    const origin = window.location.origin;
    obsOverlayLinks.forEach(l => {
        const fullUrl = origin + l.url;
        const div = document.createElement('div');
        div.style.background = 'var(--onyx-raised-2)';
        div.style.padding = '12px';
        div.style.display = 'flex';
        div.style.flexDirection = 'column';
        div.style.justifyContent = 'space-between';
        div.style.border = '1px solid var(--onyx-line)';
        
        div.innerHTML = `
            <div style="font-family:var(--font-label); font-weight:700; font-size:12px; color:var(--bone); text-transform:uppercase;">${l.label}</div>
            <div style="font-family:var(--font-mono); font-size:11px; color:var(--paper); margin:6px 0; word-break:break-all;">${fullUrl}</div>
            <button class="btn ghost btn-copy" data-url="${fullUrl}" style="padding:4px 8px; font-size:11px; align-self:flex-start;">Kopiuj</button>
        `;
        container.appendChild(div);
    });

    container.querySelectorAll('.btn-copy').forEach(btn => {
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
});
initFooterOverlayLinks();

socket.on('connect', () => {
    socket.emit('requestState');
});
