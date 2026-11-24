// Wspólna nawigacja paneli: zakładki budowane z listy zainstalowanych gier (/api/games).
// Gra usunięta z folderu games/ znika z menu bez edycji żadnego pliku HTML.
// window.ETP_GAMES — Promise z listą gier (używane np. przez sekcję OBS w panelu głównym).
(function () {
    const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    window.ETP_GAMES = fetch('/api/games')
        .then(r => r.json())
        .then(d => d.games || [])
        .catch(() => []);

    window.ETP_GAMES.then(games => {
        // Elementy oznaczone data-game="<id>" (np. przyciski przypisania do drużyn) ukrywamy, gdy gry nie ma
        const hideRule = `[data-game]${games.map(g => `:not([data-game="${esc(g.id)}"])`).join('')}{display:none!important}`;
        const style = document.createElement('style');
        style.textContent = hideRule;
        document.head.appendChild(style);

        const tabs = document.querySelector('.appnav .tabs');
        if (!tabs) return;
        const here = location.pathname === '/' ? '/admin.html' : location.pathname;
        const links = [
            { name: 'Admin Graczy', admin: '/admin.html' },
            ...games.filter(g => g.admin),
            { name: 'Edytor Pytań', admin: '/editor.html', special: true }
        ];
        tabs.innerHTML = links.map(l => {
            const cls = [l.admin === here ? 'active' : '', l.special ? 'special' : ''].filter(Boolean).join(' ');
            return `<a href="${esc(l.admin)}" class="${cls}">${esc(l.name)}</a>`;
        }).join('');
    });
})();
