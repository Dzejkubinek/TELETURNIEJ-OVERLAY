const socket = io();
const playersGrid = document.getElementById('playersGrid');
const addPlayerBtn = document.getElementById('addPlayerBtn');
const playerNameInput = document.getElementById('playerName');

let playersData = {};

socket.on('stateUpdate', (players) => {
    playersData = players;
    renderPlayers();
});

addPlayerBtn.addEventListener('click', () => {
    const name = playerNameInput.value.trim();
    if (!name) return alert('Wpisz nazwę gracza!');

    // Proste ID na podstawie nazwy, usuwając spacje i polskie znaki
    const id = name.toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9-]/g, '');

    socket.emit('setPlayer', { id, name, points: 0, lives: 3 });
    playerNameInput.value = '';
});

function updatePoints(btn, delta) {
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    socket.emit('updatePoints', { id, delta });
}

function updateLives(btn, delta) {
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    socket.emit('updateLives', { id, delta });
}

function removePlayer(btn) {
    if (!confirm("Czy na pewno chcesz usunąć gracza i jego punkty?")) return;
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    socket.emit('removePlayer', id);
}

function unassignFromAll(btn) {
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    socket.emit('unassignFromAll', id);
}

function highlightPlayerManual(element) {
    const card = element.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    socket.emit('playerHighlighted', id);
}

function assignToGame(btn, game, team) {
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    const name = card.querySelector('.player-name').textContent;
    
    if (game === 'grid') {
        socket.emit('setPlayerTeam', { id, team });
    } else if (game === 'familiada') {
        socket.emit('familiadaAddPlayerToTeam', { id, name, side: team });
    }
}


function renderPlayers() {
    playersGrid.innerHTML = '';
    const template = document.getElementById('playerTemplate');

    for (const [id, player] of Object.entries(playersData)) {
        const clone = template.content.cloneNode(true);

        clone.querySelector('.player-name').textContent = player.name;
        clone.querySelector('.player-id').textContent = player.id;
        clone.querySelector('.score-display').textContent = player.points;
        clone.querySelector('.lives-display').textContent = player.lives;

        playersGrid.appendChild(clone);
    }
}

// Kopiowanie linku
function copyLink(btn, type) {
    const card = btn.closest('.player-card');
    const id = card.querySelector('.player-id').textContent;
    let url = `${window.location.origin}/${type}.html?player=${id}`;
    // Overlay domyślnie z tłem ETP
    if (type === 'overlay') url += '&bg=on';

    navigator.clipboard.writeText(url).then(() => {
        const originalText = btn.textContent;
        btn.textContent = 'Skopiowano!';
        setTimeout(() => { btn.textContent = originalText; }, 2000);
    });
}

const categoryButtonsDiv = document.getElementById('categoryButtons');
const currentQuestionInfoDiv = document.getElementById('currentQuestionInfo');
const showQuestionBtn = document.getElementById('showQuestionBtn');
const hideQuestionBtn = document.getElementById('hideQuestionBtn');
const resetQuestionsBtn = document.getElementById('resetQuestionsBtn');
const difficultySelect = document.getElementById('difficultySelect');

let allQuestionsDataGlobal = []; // Wszystkie pytania zlłączone z wszystkich jsonów
let usedQuestionsGlobal = []; // ID wylosowanych dotychczas pytań
let lastDrawnQuestion = null; // Zapis ostatnio wylosowanego pytania

// Funkcja aktualizująca pasek statystyk
function updateStats() {
    const total = allQuestionsDataGlobal.length;
    // Zliczamy jedynie użyte ID które faktycznie istnieją w bieżącej załadowanej z json puli
    const used = allQuestionsDataGlobal.filter(q => usedQuestionsGlobal.includes(q.id)).length;
    const left = total - used;

    document.getElementById('statTotal').textContent = total;
    document.getElementById('statUsed').textContent = used;
    document.getElementById('statLeft').textContent = left;
}

// Otrzymanie i zapisanie zmienionej w locie na serwerze puli wykopanych pytań
socket.on('usedQuestionsUpdate', (usedIds) => {
    usedQuestionsGlobal = usedIds;
    updateStats();
});

fetch('/api/questions')
    .then(res => res.json())
    .then(data => {
        allQuestionsDataGlobal = data.allLoadedQuestions || [];

        categoryButtonsDiv.innerHTML = '';
        if (allQuestionsDataGlobal.length === 0) {
            categoryButtonsDiv.innerHTML = '<span>Brak poprawnych pytań w folderze!</span>';
            return;
        }

        // Wyciągamy unikalne kategorie
        const categories = [...new Set(allQuestionsDataGlobal.map(q => q.kategoria || 'Bez Kategorii'))];

        // Dodajemy guzik "Wszystko" jako losowy ze wszystkich zestawów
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
        
        // Odśwież statystyki po pierwszym załadowaniu z bazy REST
        updateStats();
    })
    .catch(err => {
        console.error('Błąd pobierania pytań: ', err);
        categoryButtonsDiv.innerHTML = '<span>Błąd ładowania pytań z backendu.</span>';
    });

// Wysłanie zapytania do serwera
function losujPytanie(kategoria, disabledArray = []) {
    const trudnosc = difficultySelect.value;
    socket.emit('drawQuestion', { kategoria, trudnosc, allLoadedQuestions: allQuestionsDataGlobal, disabledCats: disabledArray });
}

// Nasłuchuj serwera na informacje pomyślnego losowania pytania by pokazac adminowi, jaka to treść i opcje!
socket.on('questionDrawn', (q) => {
    lastDrawnQuestion = q; // Zachowaj by móć je ponownie 'pokazać' przyciskiem
    currentQuestionInfoDiv.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'q-card';

    let correctLetter = q.poprawna;
    let correctAnswerText = (q.warianty && correctLetter && q.warianty[correctLetter]) ? q.warianty[correctLetter] : 'Brak Opcji lub Opisowa / Ustna';

    card.innerHTML = `
        <div class="q-content">
            <span style="font-size:12px;color:#999;text-transform:uppercase;">TRWA WYŚWIETLANIE: Kategoria ${q.kategoria || 'Bez Kategorii'}</span>
            <strong>${q.pytanie}</strong>
            <div class="q-info">Poprawna: <span class="q-correct">${correctLetter ? correctLetter + ' - ' : ''}${correctAnswerText}</span></div>
        </div>
        <div style="display:flex; gap:10px; margin-top: 10px;">
            <button class="btn primary js-btn-stream">Pokaż Pytanie na OBS</button>
            <button class="btn btn-black js-btn-answer" style="color:#00ffcc; border-color:#00ffcc;">Podświetl dobrą (OBS)</button>
        </div>
    `;

    // Bezpieczne przypisanie onClick po dodaniu elementu do DOM
    card.querySelector('.js-btn-stream').onclick = () => pokaPytanie(q);
    card.querySelector('.js-btn-answer').onclick = () => socket.emit('showCorrectAnswerClassic', q.poprawna);

    currentQuestionInfoDiv.appendChild(card);
});

// Zaimplmentowane wypychanie ręczne ponowne
function pokaPytanie(q) {
    socket.emit('showQuestion', q);
}

// Nasłuchuj na błędy (np zero pytań)
socket.on('drawError', (msg) => {
    alert(msg);
});

// Pokazywanie pytania na nowo
showQuestionBtn.addEventListener('click', () => {
    if (lastDrawnQuestion) {
        socket.emit('showQuestion', lastDrawnQuestion);
    } else {
        alert("Brak zapisanego pytania. Najpierw wylosuj pytanie z kategorii!");
    }
});

// Ukrywanie pytania
hideQuestionBtn.addEventListener('click', () => {
    socket.emit('hideQuestion');
});

// Resetowanie zużytych identyfikatorów z puli pamięci
resetQuestionsBtn.addEventListener('click', () => {
    if (confirm("Czy na pewno chcesz zresetować pamięć pytań i pozwolić na losowanie tych już użytych dziś?")) {
        socket.emit('resetUsedQuestions');
        alert('Zresetowano pulę wylosowanych pytań. Otwierają się nowe (lub stare) możliwości!');
    }
});

// Wprawienie w ruch animacji wskazywania Gracza na ekranie
document.getElementById('spinWheelBtn').addEventListener('click', () => {
    if(Object.keys(playersData).length === 0) {
        alert("Brak graczy w sesji do wylosowania!");
        return;
    }
    socket.emit('startPlayerRoulette');
});

// Nasłuchiwanie na wynik losowania — wyświetlenie zwycięzcy w panelu admina
socket.on('runPlayerRoulette', (data) => {
    const resultDiv = document.getElementById('rouletteResult');
    const winnerNameEl = document.getElementById('rouletteWinnerName');
    
    if (resultDiv && winnerNameEl && data.winnerId) {
        // Znajdź nazwę zwycięzcy
        const winner = playersData[data.winnerId];
        const winnerName = winner ? winner.name : data.winnerId;
        
        winnerNameEl.textContent = winnerName;
        resultDiv.style.display = 'flex';
        
        // Podświetl kartę zwycięzcy w panelu admina
        document.querySelectorAll('.player-card').forEach(card => {
            card.style.outline = '';
            card.style.outlineOffset = '';
        });
        
        document.querySelectorAll('.player-card').forEach(card => {
            const cardId = card.querySelector('.player-id')?.textContent;
            if (cardId === data.winnerId) {
                card.style.outline = '3px solid #ffcc00';
                card.style.outlineOffset = '2px';
                // Usuń podświetlenie po 10 sekundach
                setTimeout(() => {
                    card.style.outline = '';
                    card.style.outlineOffset = '';
                }, 10000);
            }
        });
    }
});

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

// Request na wymuszenie list po starcie
socket.on('connect', () => {
    socket.emit('requestState');
});
