let famRowCount = 0;

function switchMode() {
    document.querySelectorAll('.dynamic-section').forEach(el => el.classList.remove('active'));
    let mode = document.getElementById('gameMode').value;
    document.getElementById('section-' + mode).classList.add('active');
}

function toggleClassicType() {
    let type = document.querySelector('input[name="c-type"]:checked').value;
    if (type === 'abcd') {
        document.getElementById('classic-abcd-wrapper').style.display = 'block';
        document.getElementById('classic-open-wrapper').style.display = 'none';
    } else {
        document.getElementById('classic-abcd-wrapper').style.display = 'none';
        document.getElementById('classic-open-wrapper').style.display = 'block';
    }
}

function addFamiliadaRow() {
    famRowCount++;
    const container = document.getElementById('f-answers-container');
    const row = document.createElement('div');
    row.className = 'fam-row';
    row.innerHTML = `
        <div class="fam-num">#${famRowCount}</div>
        <input type="text" class="q-select f-text" placeholder="Ukryte Słowo / Fraza" style="margin:0; flex:1;">
        <input type="number" class="q-select f-points" placeholder="Punkty" value="10" style="margin:0; width:100px;">
    `;
    container.appendChild(row);
}

// Inicjalizacja paru na start
window.onload = () => {
    for (let i=0; i<3; i++) addFamiliadaRow();
    if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function saveJson() {
    const mode = document.getElementById('gameMode').value;
    let payload = { mode: mode, questionData: {} };

    if (mode === 'classic') {
        let qText = document.getElementById('c-question').value;
        if(!qText) return alert("Pytanie Klasyczne nie może być puste!");
        
        let type = document.querySelector('input[name="c-type"]:checked').value;

        if (type === 'abcd') {
            let correctLetter = document.querySelector('input[name="c-correct"]:checked').value;
            payload.questionData = {
                id: 'custom_c_' + Date.now(),
                kategoria: document.getElementById('c-category').value,
                trudnosc: document.getElementById('c-difficulty').value,
                pytanie: qText,
                warianty: {
                    A: document.getElementById('c-optA').value,
                    B: document.getElementById('c-optB').value,
                    C: document.getElementById('c-optC').value,
                    D: document.getElementById('c-optD').value
                },
                poprawna: correctLetter
            };
        } else {
            // Otwarte
            let openAns = document.getElementById('c-openAns').value;
            payload.questionData = {
                id: 'custom_c_open_' + Date.now(),
                kategoria: document.getElementById('c-category').value,
                trudnosc: document.getElementById('c-difficulty').value,
                pytanie: qText,
                warianty: {}, 
                poprawna: openAns
            };
        }
    } else if (mode === 'grid') {
        let qText = document.getElementById('g-question').value;
        if(!qText) return alert("Pytanie Siatki nie może być puste!");
        
        payload.questionData = {
            id: 'custom_g_' + Date.now(),
            kategoria: document.getElementById('g-category').value,
            trudnosc: document.getElementById('g-difficulty').value,
            pytanie: qText,
            poprawna: document.getElementById('g-answer').value
        };
    } else if (mode === 'familiada') {
        let qText = document.getElementById('f-question').value;
        if(!qText) return alert("Wpisz hasło ankietowanych Familiady!");
        
        let answersData = [];
        let rows = document.querySelectorAll('#f-answers-container .fam-row');
        rows.forEach(r => {
            let t = r.querySelector('.f-text').value;
            let p = parseInt(r.querySelector('.f-points').value) || 0;
            if (t.trim() !== '') {
                answersData.push({ text: t, points: p });
            }
        });
        
        if(answersData.length === 0) return alert("Familiada wymaga zbudowania chociaż jednej odpowiedzi!");

        payload.questionData = {
            id: 'custom_f_' + Date.now(),
            pytanie: qText,
            mnoznik: parseInt(document.getElementById('f-multiplier').value) || 1,
            odpowiedzi: answersData
        };
    }

    try {
        const response = await fetch('/api/save-question', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const result = await response.json();
        
        if(result.success) {
            let status = document.getElementById('saveStatus');
            status.style.color = "var(--mint)";
            status.innerHTML = "<i data-lucide='check-circle'></i> Sukces! Pytanie zapisane.";
            if (typeof lucide !== 'undefined') lucide.createIcons();
            
            if (typeof io !== 'undefined') {
                const socket = io();
                socket.emit('playSound', 'good');
            }

            setTimeout(() => { status.innerHTML = "" }, 6000);
            
            if(mode === 'classic') { 
                document.getElementById('c-question').value = ''; 
                document.getElementById('c-openAns').value = '';
            }
            if(mode === 'grid') { document.getElementById('g-question').value = ''; document.getElementById('g-answer').value = ''; }
            if(mode === 'familiada') { 
                document.getElementById('f-question').value = ''; 
                document.querySelectorAll('.f-text').forEach(t=>t.value=''); 
            }
        } else {
            alert("Wystąpił błąd po stronie serwera!");
        }
    } catch (e) {
        alert("Błąd połączenia z serwerem: " + e.message);
    }
}