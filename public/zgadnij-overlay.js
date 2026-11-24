const socket = io();

// State variables
let currentPlayers = [];
let currentSets = [];
let gameState = {};

// Web Audio API Synth Engine
let audioCtx = null;

function initAudio() {
    if (!audioCtx) {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
}

function playSynthesizedSound(type) {
    if (!gameState.soundEnabled) return;
    initAudio();
    if (audioCtx.state === 'suspended') {
        audioCtx.resume();
    }

    const volume = gameState.soundVolume !== undefined ? gameState.soundVolume : 0.5;
    const oscTime = audioCtx.currentTime;

    // Master gain node for volume control
    const masterGain = audioCtx.createGain();
    masterGain.gain.setValueAtTime(volume, oscTime);
    masterGain.connect(audioCtx.destination);

    switch(type) {
        case 'correct': {
            // Three short notes (ascending chord) on triangle wave
            // C5 (523Hz), E5 (659Hz), G5 (784Hz)
            const notes = [
                { freq: 523.25, start: 0, dur: 0.18 },
                { freq: 659.25, start: 0.16, dur: 0.18 },
                { freq: 784.00, start: 0.30, dur: 0.30 }
            ];

            notes.forEach(note => {
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();

                osc.type = 'triangle';
                osc.frequency.setValueAtTime(note.freq, oscTime + note.start);

                gain.gain.setValueAtTime(0, oscTime + note.start);
                gain.gain.linearRampToValueAtTime(0.3, oscTime + note.start + 0.02);
                gain.gain.setValueAtTime(0.3, oscTime + note.start + note.dur - 0.05);
                gain.gain.exponentialRampToValueAtTime(0.001, oscTime + note.start + note.dur);

                osc.connect(gain);
                gain.connect(masterGain);

                osc.start(oscTime + note.start);
                osc.stop(oscTime + note.start + note.dur);
            });
            break;
        }
        case 'reveal':
        case 'incorrect': {
            // One long descending slide on sawtooth wave
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();
            const dur = 0.40;

            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(300, oscTime);
            osc.frequency.exponentialRampToValueAtTime(100, oscTime + dur);

            gain.gain.setValueAtTime(0, oscTime);
            gain.gain.linearRampToValueAtTime(0.2, oscTime + 0.05);
            gain.gain.setValueAtTime(0.2, oscTime + dur - 0.1);
            gain.gain.exponentialRampToValueAtTime(0.001, oscTime + dur);

            osc.connect(gain);
            gain.connect(masterGain);

            osc.start(oscTime);
            osc.stop(oscTime + dur);
            break;
        }
        case 'suspense': {
            // Four fast slightly ascending sine notes
            const notes = [
                { freq: 180, start: 0, dur: 0.18 },
                { freq: 200, start: 0.12, dur: 0.18 },
                { freq: 220, start: 0.24, dur: 0.18 },
                { freq: 240, start: 0.36, dur: 0.18 }
            ];

            notes.forEach(note => {
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();

                osc.type = 'sine';
                osc.frequency.setValueAtTime(note.freq, oscTime + note.start);

                gain.gain.setValueAtTime(0, oscTime + note.start);
                gain.gain.linearRampToValueAtTime(0.4, oscTime + note.start + 0.02);
                gain.gain.setValueAtTime(0.4, oscTime + note.start + note.dur - 0.04);
                gain.gain.exponentialRampToValueAtTime(0.001, oscTime + note.start + note.dur);

                osc.connect(gain);
                gain.connect(masterGain);

                osc.start(oscTime + note.start);
                osc.stop(oscTime + note.start + note.dur);
            });
            break;
        }
        case 'roll': {
            // Dice roll - square wave quick clicks
            const notes = [
                { freq: 880, start: 0, dur: 0.08 },
                { freq: 820, start: 0.06, dur: 0.08 },
                { freq: 760, start: 0.12, dur: 0.08 },
                { freq: 700, start: 0.18, dur: 0.08 }
            ];

            notes.forEach(note => {
                const osc = audioCtx.createOscillator();
                const gain = audioCtx.createGain();

                osc.type = 'square';
                osc.frequency.setValueAtTime(note.freq, oscTime + note.start);

                gain.gain.setValueAtTime(0, oscTime + note.start);
                gain.gain.linearRampToValueAtTime(0.15, oscTime + note.start + 0.01);
                gain.gain.setValueAtTime(0.15, oscTime + note.start + note.dur - 0.02);
                gain.gain.exponentialRampToValueAtTime(0.001, oscTime + note.start + note.dur);

                osc.connect(gain);
                gain.connect(masterGain);

                osc.start(oscTime + note.start);
                osc.stop(oscTime + note.start + note.dur);
            });
            break;
        }
    }
}

// DOM Elements
const gameHeaderTitle = document.getElementById('gameHeaderTitle');
const leftPlayerCard = document.getElementById('leftPlayerCard');
const rightPlayerCard = document.getElementById('rightPlayerCard');
const leftPlayerAvatar = document.getElementById('leftPlayerAvatar');
const rightPlayerAvatar = document.getElementById('rightPlayerAvatar');
const leftPlayerName = document.getElementById('leftPlayerName');
const rightPlayerName = document.getElementById('rightPlayerName');
const leftPlayerScore = document.getElementById('leftPlayerScore');
const rightPlayerScore = document.getElementById('rightPlayerScore');

const columnsBoard = document.getElementById('columnsBoard');
const activeSetImg = document.getElementById('activeSetImg');
const setPlaceholder = document.getElementById('setPlaceholder');
const setCategory = document.getElementById('setCategory');

const colLeftGuessBox = document.getElementById('colLeftGuessBox');
const leftResponderBadge = document.getElementById('leftResponderBadge');
const leftGuessAvatarContainer = document.getElementById('leftGuessAvatarContainer');
const leftGuessAvatar = document.getElementById('leftGuessAvatar');
const leftGuessName = document.getElementById('leftGuessName');

const colRightGuessBox = document.getElementById('colRightGuessBox');
const rightResponderBadge = document.getElementById('rightResponderBadge');
const rightGuessAvatarContainer = document.getElementById('rightGuessAvatarContainer');
const rightGuessAvatar = document.getElementById('rightGuessAvatar');
const rightGuessName = document.getElementById('rightGuessName');

const colCorrectBox = document.getElementById('colCorrectBox');
const correctOwnerAvatar = document.getElementById('correctOwnerAvatar');
const correctOwnerName = document.getElementById('correctOwnerName');

// Timeline removed per user request

// Socket setup
socket.on('zgadnijStateUpdate', (data) => {
    currentPlayers = data.players || [];
    currentSets = data.sets || [];
    gameState = data.state || {};

    renderOverlay();
});

socket.on('zgadnijSoundTriggered', (data) => {
    playSynthesizedSound(data.type);
});

// Render function
function renderOverlay() {
    // 1. Tytuł gry
    gameHeaderTitle.textContent = gameState.customTitle || "Zgadnij czyj to zestaw?";

    // 2. Karty graczy lewy/prawy
    const leftComp = currentPlayers.find(p => p.name === gameState.competitors.left);
    if (leftComp) {
        leftPlayerCard.style.display = 'flex';
        leftPlayerAvatar.src = leftComp.image;
        leftPlayerName.textContent = leftComp.name;
        leftPlayerScore.textContent = gameState.showPoints ? `${gameState.scores[leftComp.name] || 0} pkt` : '??? pkt';
    } else {
        leftPlayerCard.style.display = 'none';
    }

    const rightComp = currentPlayers.find(p => p.name === gameState.competitors.right);
    if (rightComp) {
        rightPlayerCard.style.display = 'flex';
        rightPlayerAvatar.src = rightComp.image;
        rightPlayerName.textContent = rightComp.name;
        rightPlayerScore.textContent = gameState.showPoints ? `${gameState.scores[rightComp.name] || 0} pkt` : '??? pkt';
    } else {
        rightPlayerCard.style.display = 'none';
    }

    // 3. Centralna plansza z kolumnami
    if (gameState.activeSetId) {
        columnsBoard.style.display = 'flex';
        const activeSet = currentSets.find(s => s.id === gameState.activeSetId);
        
        // Kolumna 1: Zestaw
        if (activeSet) {
            // Zmiana zestawu: najpierw natychmiast rozmyj (bez animacji), dopiero potem podmień zdjęcie,
            // żeby nowy zestaw nie mignął ostry na OBS
            if (activeSetImg.dataset.setId !== String(activeSet.id)) {
                activeSetImg.dataset.setId = String(activeSet.id);
                if (gameState.isBlurred) {
                    activeSetImg.style.transition = 'none';
                    activeSetImg.classList.add('blurred');
                    void activeSetImg.offsetWidth;
                    requestAnimationFrame(() => { activeSetImg.style.transition = ''; });
                }
            }
            activeSetImg.src = activeSet.image;
            activeSetImg.style.display = 'block';
            setPlaceholder.style.display = 'none';
            setCategory.textContent = `KATEGORIA: ${activeSet.category}`;
            
            if (gameState.isBlurred) {
                activeSetImg.classList.add('blurred');
            } else {
                activeSetImg.classList.remove('blurred');
            }
        } else {
            activeSetImg.style.display = 'none';
            setPlaceholder.style.display = 'block';
            setPlaceholder.textContent = "Błąd zestawu!";
            setCategory.textContent = "KATEGORIA: ?";
        }

        // Kolumna 2: Typowanie lewego gracza
        const leftGuess = currentPlayers.find(p => p.name === gameState.guesses.left);
        if (leftGuess) {
            leftGuessAvatar.src = leftGuess.image;
            leftGuessAvatarContainer.style.display = 'block';
            leftGuessName.textContent = leftGuess.name;
        } else {
            leftGuessAvatarContainer.style.display = 'none';
            leftGuessName.textContent = "CZEKAM...";
        }

        // Zaznaczenie aktywnego odpowiadającego (lewy)
        if (gameState.activeResponder && leftComp && gameState.activeResponder === leftComp.name) {
            colLeftGuessBox.classList.add('responder-active');
        } else {
            colLeftGuessBox.classList.remove('responder-active');
        }

        // Kolumna 3: Typowanie prawego gracza
        const rightGuess = currentPlayers.find(p => p.name === gameState.guesses.right);
        if (rightGuess) {
            rightGuessAvatar.src = rightGuess.image;
            rightGuessAvatarContainer.style.display = 'block';
            rightGuessName.textContent = rightGuess.name;
        } else {
            rightGuessAvatarContainer.style.display = 'none';
            rightGuessName.textContent = "CZEKAM...";
        }

        // Zaznaczenie aktywnego odpowiadającego (prawy)
        if (gameState.activeResponder && rightComp && gameState.activeResponder === rightComp.name) {
            colRightGuessBox.classList.add('responder-active');
        } else {
            colRightGuessBox.classList.remove('responder-active');
        }

        // Kolumna 4: Właściciel zestawu (poprawna odpowiedź)
        if (gameState.showAnswers && activeSet) {
            colCorrectBox.classList.remove('hidden');
            const ownerPlayer = currentPlayers.find(p => p.name.toLowerCase() === activeSet.owner.toLowerCase());
            if (ownerPlayer) {
                correctOwnerAvatar.src = ownerPlayer.image;
                correctOwnerAvatar.style.display = 'block';
                correctOwnerName.textContent = ownerPlayer.name;
            } else {
                // Gdyby właściciela nie było w folderze players, pokaż jego imię tekstowo
                correctOwnerAvatar.style.display = 'none';
                correctOwnerName.textContent = activeSet.owner.toUpperCase();
            }
        } else {
            colCorrectBox.classList.add('hidden');
        }

    } else {
        columnsBoard.style.display = 'none';
    }

    // Timeline has been removed per user request
}
