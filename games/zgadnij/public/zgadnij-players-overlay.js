const socket = io();

// State variables
let currentPlayers = [];
let gameState = {};

// DOM Element
const playersGrid = document.getElementById('playersGrid');

// Socket setup
socket.on('zgadnijStateUpdate', (data) => {
    currentPlayers = data.players || [];
    gameState = data.state || {};

    renderPlayers();
});

function renderPlayers() {
    playersGrid.innerHTML = '';

    if (!currentPlayers || currentPlayers.length === 0) {
        return;
    }

    currentPlayers.filter(p => p.visible !== false).forEach(player => {
        const card = document.createElement('div');
        card.className = 'player-card';
        
        // 1. Is this player currently playing? (competitor left or right)
        const isLeftComp = gameState.competitors?.left === player.name;
        const isRightComp = gameState.competitors?.right === player.name;
        
        if (isLeftComp || isRightComp) {
            card.classList.add('is-playing');
        }

        // 2. Is this player picked by anyone?
        const guessedByLeft = gameState.guesses?.left === player.name;
        const guessedByRight = gameState.guesses?.right === player.name;

        if (guessedByLeft && guessedByRight) {
            card.classList.add('guess-both');
        } else if (guessedByLeft) {
            card.classList.add('guess-left');
        } else if (guessedByRight) {
            card.classList.add('guess-right');
        }

        card.innerHTML = `
            <div class="avatar-container">
                <img src="${player.image}" class="player-avatar" alt="${player.name}">
            </div>
            <div class="player-name">${player.name}</div>
        `;

        playersGrid.appendChild(card);
    });
}
