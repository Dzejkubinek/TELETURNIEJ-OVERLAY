const socket = io();

// State variables
let currentPlayers = [];
let currentSets = [];
let gameState = {};

// DOM Elements
const historyTitle = document.getElementById('historyTitle');
const historyTableBody = document.getElementById('historyTableBody');
const tableContainer = document.querySelector('.table-container');

// Socket setup
socket.on('zgadnijStateUpdate', (data) => {
    currentPlayers = data.players || [];
    currentSets = data.sets || [];
    gameState = data.state || {};

    renderHistory();
});

// Render function
function renderHistory() {
    if (gameState.customTitle) {
        historyTitle.textContent = gameState.customTitle + " - OSTATNIE RUNDY";
    }

    // Dynamically replace headers with actual player names
    const thLeft = document.getElementById('thLeftGuess');
    const thRight = document.getElementById('thRightGuess');
    if (thLeft) {
        thLeft.textContent = gameState.competitors?.left 
            ? `TYP ${gameState.competitors.left.toUpperCase()}` 
            : 'TYP LEWEGO';
    }
    if (thRight) {
        thRight.textContent = gameState.competitors?.right 
            ? `TYP ${gameState.competitors.right.toUpperCase()}` 
            : 'TYP PRAWIEGO';
    }

    historyTableBody.innerHTML = '';

    if (!gameState.roundHistory || gameState.roundHistory.length === 0) {
        historyTableBody.innerHTML = '<tr><td colspan="6" style="color: #888; font-size: 30px; padding: 50px;">Brak rozegranych rund.</td></tr>';
        return;
    }

    gameState.roundHistory.forEach((round, index) => {
        const row = document.createElement('tr');
        
        const lPick = round.guessLeft ? round.guessLeft : '-';
        const rPick = round.guessRight ? round.guessRight : '-';

        // Check if correct
        const lCorrect = lPick.toLowerCase() === round.owner.toLowerCase();
        const rCorrect = rPick.toLowerCase() === round.owner.toLowerCase();

        const lPickHtml = lCorrect && gameState.showAnswers 
            ? `<span class="correct-pick-badge">${lPick}</span>` 
            : lPick;
        const rPickHtml = rCorrect && gameState.showAnswers 
            ? `<span class="correct-pick-badge">${rPick}</span>` 
            : rPick;

        const correctAnswerHtml = gameState.showAnswers 
            ? `<span class="correct-cell">${round.owner}</span>`
            : '<span style="color: #555;">???</span>';

        row.innerHTML = `
            <td class="round-num">#${index + 1}</td>
            <td>
                <img src="${round.image}" class="table-image" alt="Zestaw">
            </td>
            <td>
                <div class="category-text">${round.category}</div>
            </td>
            <td class="pick-cell">${lPickHtml}</td>
            <td class="pick-cell">${rPickHtml}</td>
            <td>${correctAnswerHtml}</td>
        `;

        historyTableBody.appendChild(row);
    });

    // Dynamic scaling if there are more than 7 rows
    const maxVisibleRows = 6;
    const rowCount = gameState.roundHistory.length;
    if (rowCount > maxVisibleRows) {
        const scale = maxVisibleRows / rowCount;
        // Make sure it doesn't get too small, but it must fit the screen
        const finalScale = Math.max(0.4, scale); 
        tableContainer.style.transform = `scale(${finalScale})`;
        tableContainer.style.transformOrigin = 'top center';
    } else {
        tableContainer.style.transform = 'scale(1)';
    }
}
