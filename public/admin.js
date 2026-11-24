const socket = io();
const playersGrid = document.getElementById('playersGrid');
const spinWheelBtn = document.getElementById('spinWheelBtn');
const rouletteResult = document.getElementById('rouletteResult');
const rouletteWinnerName = document.getElementById('rouletteWinnerName');

let playersData = {};

socket.on('stateUpdate', (players) => {
    playersData = players;
    renderPlayers();
});

socket.on('playerError', (msg) => alert(msg));

// Dodawanie gracza (ksywka + zdjęcie) — zapis do public/players przez rdzeń
const uploadPlayerForm = document.getElementById('uploadPlayerForm');
if (uploadPlayerForm) {
    uploadPlayerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const status = document.getElementById('uploadStatus');
        const name = document.getElementById('newPlayerName').value.trim();
        const file = document.getElementById('newPlayerImage').files[0];
        if (!name || !file) return;
        // Nazwa musi być przed plikiem — serwer nadaje plikowi nazwę gracza
        const formData = new FormData();
        formData.append('name', name);
        formData.append('image', file);
        status.textContent = 'Wysyłanie…';
        try {
            const res = await fetch('/api/zgadnij/upload-player', { method: 'POST', body: formData });
            const data = await res.json();
            if (!data.success) throw new Error(data.message || 'błąd serwera');
            status.textContent = `Dodano: ${name}`;
            status.style.color = 'var(--mint)';
            uploadPlayerForm.reset();
        } catch (err) {
            status.textContent = `Błąd: ${err.message}`;
            status.style.color = 'var(--crimson)';
        }
        setTimeout(() => { status.textContent = ''; status.style.color = ''; }, 4000);
    });
}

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
// SEKCJA PYTAŃ (Lokalne Tekstowe, Ze Zdjęciami & Open Trivia DB + AI)
// =======================
const categoryButtonsDiv = document.getElementById('categoryButtons');
const imageCategoryButtonsDiv = document.getElementById('imageCategoryButtons');
const apiCategoryButtonsDiv = document.getElementById('apiCategoryButtons');

const sourceLocalBtn = document.getElementById('sourceLocalBtn');
const sourceImageBtn = document.getElementById('sourceImageBtn');
const sourceApiBtn = document.getElementById('sourceApiBtn');
const quickRandomBtn = document.getElementById('quickRandomBtn');

const autoShowObsCheck = document.getElementById('autoShowObsCheck');
const apiLoader = document.getElementById('apiLoader');
const currentQuestionInfoDiv = document.getElementById('currentQuestionInfo');
const showQuestionBtn = document.getElementById('showQuestionBtn');
const hideQuestionBtn = document.getElementById('hideQuestionBtn');
const resetQuestionsBtn = document.getElementById('resetQuestionsBtn');
const difficultySelect = document.getElementById('difficultySelect');

const statBoxTotal = document.getElementById('statBoxTotal');
const statBoxUsed = document.getElementById('statBoxUsed');
const statBoxLeft = document.getElementById('statBoxLeft');
const statBoxImages = document.getElementById('statBoxImages');
const statImagesCount = document.getElementById('statImagesCount');
const statBoxApi = document.getElementById('statBoxApi');
const statApiCount = document.getElementById('statApiCount');

let allQuestionsDataGlobal = [];
let usedQuestionsGlobal = [];
let lastDrawnQuestion = null;
let apiQuestionsDrawnTotal = 0;
let currentSourceMode = 'local'; // 'local' | 'images' | 'api'

function updateStats() {
    const textQuestions = allQuestionsDataGlobal.filter(q => !q.img_url && !q.image && !q.zdjecie);
    const imageQuestions = allQuestionsDataGlobal.filter(q => !!(q.img_url || q.image || q.zdjecie));

    const pool = (currentSourceMode === 'images') ? imageQuestions : textQuestions;
    const total = pool.length;
    const used = pool.filter(q => usedQuestionsGlobal.includes(q.id)).length;
    const left = total - used;

    const sT = document.getElementById('statTotal');
    const sU = document.getElementById('statUsed');
    const sL = document.getElementById('statLeft');
    if (sT) sT.textContent = total;
    if (sU) sU.textContent = used;
    if (sL) sL.textContent = left;
    if (statApiCount) statApiCount.textContent = apiQuestionsDrawnTotal;
    if (statImagesCount) {
        const unusedImg = imageQuestions.filter(q => !usedQuestionsGlobal.includes(q.id)).length;
        statImagesCount.textContent = `${unusedImg} / ${imageQuestions.length}`;
    }
}

// Przełączanie źródła pytań (Tekstowe / Ze Zdjęciami / Open Trivia DB + AI)
function setQuestionSource(mode) {
    currentSourceMode = mode;
    sourceLocalBtn?.classList.toggle('active', mode === 'local');
    sourceImageBtn?.classList.toggle('active', mode === 'images');
    sourceApiBtn?.classList.toggle('active', mode === 'api');

    if (categoryButtonsDiv) categoryButtonsDiv.style.display = (mode === 'local') ? 'flex' : 'none';
    if (imageCategoryButtonsDiv) imageCategoryButtonsDiv.style.display = (mode === 'images') ? 'flex' : 'none';
    if (apiCategoryButtonsDiv) apiCategoryButtonsDiv.style.display = (mode === 'api') ? 'flex' : 'none';

    if (statBoxTotal) statBoxTotal.style.display = (mode === 'api') ? 'none' : 'block';
    if (statBoxUsed) statBoxUsed.style.display = (mode === 'api') ? 'none' : 'block';
    if (statBoxLeft) statBoxLeft.style.display = (mode === 'api') ? 'none' : 'block';
    if (statBoxImages) statBoxImages.style.display = (mode === 'images') ? 'block' : 'none';
    if (statBoxApi) statBoxApi.style.display = (mode === 'api') ? 'block' : 'none';

    if (quickRandomBtn) {
        if (mode === 'images') {
            quickRandomBtn.innerHTML = '<i data-lucide="image"></i> 📸 Losowe ze zdjęciem';
        } else if (mode === 'api') {
            quickRandomBtn.innerHTML = '<i data-lucide="sparkles"></i> 🎲 Szybkie z API';
        } else {
            quickRandomBtn.innerHTML = '<i data-lucide="shuffle"></i> 🎲 Szybkie losowanie';
        }
    }

    if (mode === 'api') {
        loadApiCategories();
    }

    updateStats();
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

if (sourceLocalBtn) sourceLocalBtn.onclick = () => setQuestionSource('local');
if (sourceImageBtn) sourceImageBtn.onclick = () => setQuestionSource('images');
if (sourceApiBtn) sourceApiBtn.onclick = () => setQuestionSource('api');

// Ładowanie kategorii ze zdjęciami
function renderImageCategories(imageQuestions) {
    if (!imageCategoryButtonsDiv) return;
    imageCategoryButtonsDiv.innerHTML = '';

    const iconMap = {
        'Co to za miejsce / Zabytki': 'landmark',
        'Co to za zwierzę': 'paw-print',
        'Co to za dzieło sztuki / Malarstwo': 'palette',
        'Co to za flaga / Państwa': 'flag',
        'Co to za potrawa / Jedzenie': 'utensils',
        'Kosmos i Astronomia': 'sparkles'
    };

    const categories = [...new Set(imageQuestions.map(q => q.kategoria || 'Inne'))];
    categories.unshift('Wszystko (Dowolna kategoria)');

    categories.forEach(cat => {
        const isAll = cat.startsWith('Wszystko');
        const catKey = isAll ? 'Wszystko' : cat;
        const count = isAll ? imageQuestions.length : imageQuestions.filter(q => q.kategoria === cat).length;
        const iconName = isAll ? 'shuffle' : (iconMap[cat] || 'image');

        const btn = document.createElement('button');
        btn.className = isAll ? 'btn mint' : 'btn primary';
        btn.style.display = 'flex';
        btn.style.alignItems = 'center';
        btn.style.gap = '8px';
        btn.style.padding = '10px 14px';
        btn.style.textAlign = 'left';
        btn.style.justifyContent = 'flex-start';

        btn.innerHTML = `
            <i data-lucide="${iconName}"></i>
            <span>${cat}</span>
            <span style="margin-left:auto; font-family:var(--font-mono); font-size:11px; opacity:0.75; padding-left:8px;">(${count})</span>
        `;

        btn.onclick = () => losujPytanieZeZdjeciem(catKey);
        imageCategoryButtonsDiv.appendChild(btn);
    });

    if (typeof lucide !== 'undefined') lucide.createIcons();
}

// Losowanie pytania ze zdjęciem
function losujPytanieZeZdjeciem(kategoria = 'Wszystko') {
    const trudnosc = difficultySelect ? difficultySelect.value : 'Wszystkie';
    const autoShow = autoShowObsCheck ? autoShowObsCheck.checked : true;
    socket.emit('drawImageQuestion', { kategoria, trudnosc, autoShow });
}

// Ładowanie kategorii z Open Trivia DB
let apiCategoriesLoaded = false;
function loadApiCategories() {
    if (apiCategoriesLoaded || !apiCategoryButtonsDiv) return;
    apiCategoryButtonsDiv.innerHTML = '<span style="font-family: var(--font-mono); color: var(--paper); font-size:11px;">Pobieranie kategorii Open Trivia...</span>';

    fetch('/api/trivia-categories')
        .then(res => res.json())
        .then(data => {
            const categories = data.categories || [];
            apiCategoryButtonsDiv.innerHTML = '';

            categories.forEach(cat => {
                const btn = document.createElement('button');
                btn.className = (cat.id === 0) ? 'btn mint' : 'btn primary';
                btn.style.display = 'flex';
                btn.style.alignItems = 'center';
                btn.style.gap = '8px';
                btn.style.padding = '10px 14px';
                btn.style.textAlign = 'left';
                btn.style.justifyContent = 'flex-start';

                const iconName = cat.icon || 'help-circle';
                btn.innerHTML = `<i data-lucide="${iconName}"></i> <span>${cat.name}</span>`;
                btn.onclick = () => losujZApi(cat.id);
                apiCategoryButtonsDiv.appendChild(btn);
            });

            apiCategoriesLoaded = true;
            if (typeof lucide !== 'undefined') lucide.createIcons();
        })
        .catch(err => {
            console.error('Błąd pobierania kategorii Open Trivia:', err);
            apiCategoryButtonsDiv.innerHTML = '<span>Błąd ładowania kategorii API</span>';
        });
}

// Wywołanie losowania pytania z API
function losujZApi(categoryId = 0) {
    if (apiLoader) apiLoader.style.display = 'flex';
    if (typeof lucide !== 'undefined') lucide.createIcons();

    const trudnosc = difficultySelect ? difficultySelect.value : 'Wszystkie';
    const autoShow = autoShowObsCheck ? autoShowObsCheck.checked : true;

    socket.emit('drawQuestionFromApi', {
        categoryId,
        difficulty: trudnosc,
        autoShow: autoShow
    });
}

// Główny przycisk szybkiego losowania
if (quickRandomBtn) {
    quickRandomBtn.onclick = () => {
        if (currentSourceMode === 'images') {
            losujPytanieZeZdjeciem('Wszystko');
        } else if (currentSourceMode === 'api') {
            losujZApi(0);
        } else {
            losujPytanie('Wszystko', window.disabledCats || []);
        }
    };
}

socket.on('usedQuestionsUpdate', (usedIds) => {
    usedQuestionsGlobal = usedIds;
    updateStats();
});

fetch('/api/questions')
    .then(res => res.json())
    .then(data => {
        allQuestionsDataGlobal = data.allLoadedQuestions || [];

        const textQuestions = allQuestionsDataGlobal.filter(q => !q.img_url && !q.image && !q.zdjecie);
        const imageQuestions = allQuestionsDataGlobal.filter(q => !!(q.img_url || q.image || q.zdjecie));

        // Wygeneruj kategorie ze zdjęciami
        renderImageCategories(imageQuestions);

        // Wygeneruj kategorie tekstowe
        if (!categoryButtonsDiv) return;
        categoryButtonsDiv.innerHTML = '';
        if (textQuestions.length === 0) {
            categoryButtonsDiv.innerHTML = '<span>Brak poprawnych pytań w folderze!</span>';
            return;
        }

        const categories = [...new Set(textQuestions.map(q => q.kategoria || 'Bez Kategorii'))];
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
        if (typeof lucide !== 'undefined') lucide.createIcons();
    })
    .catch(err => {
        console.error('Błąd pobierania pytań: ', err);
        if (categoryButtonsDiv) categoryButtonsDiv.innerHTML = '<span>Błąd ładowania pytań z backendu.</span>';
    });

function losujPytanie(kategoria, disabledArray = []) {
    const trudnosc = difficultySelect ? difficultySelect.value : 'Wszystkie';
    const textQuestions = allQuestionsDataGlobal.filter(q => !q.img_url && !q.image && !q.zdjecie);
    socket.emit('drawQuestion', { kategoria, trudnosc, allLoadedQuestions: textQuestions, disabledCats: disabledArray });
}

socket.on('questionDrawn', (q) => {
    lastDrawnQuestion = q;
    if (apiLoader) apiLoader.style.display = 'none';

    if (q.zrodlo && q.zrodlo.includes('API')) {
        apiQuestionsDrawnTotal++;
        if (statApiCount) statApiCount.textContent = apiQuestionsDrawnTotal;
    }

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
    let correctAnswerText = (q.warianty && correctLetter && q.warianty[correctLetter]) ? q.warianty[correctLetter] : (q.poprawna || 'Brak Opcji lub Opisowa / Ustna');

    let badgesHtml = `<span class="quiz-cat" style="margin-bottom:0; margin-right:8px;">${q.kategoria || 'Bez Kategorii'}</span>`;
    
    const imgUrl = q.img_url || q.image || q.zdjecie;
    if (imgUrl) {
        badgesHtml += `<span class="api-badge" style="background:rgba(255,180,0,0.15); border-color:var(--amber); color:var(--amber); margin-right:8px;"><i data-lucide="image"></i> Zdjęcie</span>`;
    }
    if (q.zrodlo) {
        badgesHtml += `<span class="api-badge" style="margin-right:8px;"><i data-lucide="sparkles"></i> ${q.zrodlo}</span>`;
    }
    if (q.trudnosc) {
        const diffColor = q.trudnosc === 'latwe' ? 'var(--mint)' : (q.trudnosc === 'trudne' ? 'var(--crimson)' : 'var(--amber)');
        badgesHtml += `<span style="font-family:var(--font-mono); font-size:11px; padding:3px 8px; background:var(--onyx); border:1px solid var(--onyx-line); color:${diffColor}; text-transform:uppercase; font-weight:700;">${q.trudnosc}</span>`;
    }

    let imagePreviewHtml = '';
    if (imgUrl) {
        imagePreviewHtml = `
            <div style="margin: 12px 0 16px 0; text-align: left;">
                <div style="font-family:var(--font-mono); font-size:11px; color:var(--paper); margin-bottom:6px; text-transform:uppercase;">📸 Załączone zdjęcie (widoczne na OBS):</div>
                <img src="${imgUrl}" alt="Podgląd zdjęcia" style="max-height: 200px; max-width: 100%; border: 3px solid var(--mint); border-radius: 4px; box-shadow: 0 4px 15px rgba(0,0,0,0.6); object-fit: contain; background: #000; display:block;">
            </div>
        `;
    }

    let variantsHtml = '';
    if (q.warianty && Object.keys(q.warianty).length > 0) {
        variantsHtml = '<div class="quiz-grid" style="margin: 16px 0;">';
        for (const [key, val] of Object.entries(q.warianty)) {
            const isCorrect = key === correctLetter;
            // TAK/NIE: puste opisy wariantów — pokazujemy samą nazwę
            const letter = val ? key : (/^tak$/i.test(key) ? '✓' : (/^nie$/i.test(key) ? '✗' : key));
            const label = val || key.toUpperCase();
            variantsHtml += `
                <div class="quiz-opt ${isCorrect ? 'correct' : ''}" style="${isCorrect ? 'border-color:var(--mint); background:rgba(23,217,160,0.15);' : ''}">
                    <span class="letter" style="${isCorrect ? 'background:var(--mint); color:var(--onyx);' : ''}">${letter}</span>
                    <span class="txt">${label} ${isCorrect ? '<b style="color:var(--mint); margin-left:6px;">(DOBRA)</b>' : ''}</span>
                </div>
            `;
        }
        variantsHtml += '</div>';
    } else {
        variantsHtml = `
            <div class="q-info" style="font-size:15px; font-weight:700; color:var(--bone); margin:14px 0;">
                Poprawna odpowiedź: <span class="q-correct" style="color:var(--mint); text-decoration:underline;">${correctAnswerText}</span>
            </div>
        `;
    }

    let originalEnHtml = '';
    if (q.originalQuestion) {
        originalEnHtml = `<div style="font-family:var(--font-mono); font-size:11.5px; color:var(--paper); margin-bottom:10px; font-style:italic;">EN: ${q.originalQuestion}</div>`;
    }

    card.innerHTML = `
        <div class="q-content">
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:10px;">
                ${badgesHtml}
            </div>
            <h3 style="font-family:var(--font-display); font-size:22px; color:var(--bone); margin:6px 0 10px 0; line-height:1.3;">${q.pytanie}</h3>
            ${originalEnHtml}
            ${imagePreviewHtml}
            ${variantsHtml}
        </div>
        <div style="display:flex; gap:10px; margin-top: 15px; flex-wrap:wrap;">
            <button class="btn mint js-btn-stream"><i data-lucide="tv"></i> Pokaż Pytanie na OBS</button>
            <button class="btn cobalt js-btn-answer"><i data-lucide="check-circle"></i> Podświetl poprawną (OBS)</button>
            <button class="btn crimson js-btn-hide"><i data-lucide="eye-off"></i> Schowaj z OBS</button>
        </div>
    `;

    card.querySelector('.js-btn-stream').onclick = () => socket.emit('showQuestion', q);
    card.querySelector('.js-btn-answer').onclick = () => socket.emit('showCorrectAnswerClassic', q.poprawna);
    card.querySelector('.js-btn-hide').onclick = () => socket.emit('hideQuestion');

    currentQuestionInfoDiv.appendChild(card);
    if (typeof lucide !== 'undefined') lucide.createIcons();
});

socket.on('drawError', (msg) => {
    if (apiLoader) apiLoader.style.display = 'none';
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

function initFooterOverlayLinks(gameLinks = []) {
    const container = document.getElementById('obsFooterLinks');
    if (!container) return;
    container.innerHTML = '';

    const origin = window.location.origin;
    [...obsOverlayLinks, ...gameLinks].forEach(l => {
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

initFooterOverlayLinks();
// Overlaye zainstalowanych gier (z manifestów modułów, patrz public/nav.js)
if (window.ETP_GAMES) {
    window.ETP_GAMES.then(games => initFooterOverlayLinks(
        games.flatMap(g => (g.overlays || []).map(o => ({ label: `${g.name}: ${o.name}`, url: o.url })))
    ));
}

socket.on('connect', () => {
    socket.emit('requestState');
});
