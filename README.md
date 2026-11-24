# 🎮 ETP GAMES v2.0 — Interaktywny System Teleturniejowy & OBS Overlays

Kompletny, zaawansowany ekosystem do prowadzenia interaktywnych teleturniejów i streamów na żywo. Aplikacja oparta na **Node.js, Express i Socket.IO** oferuje prowadzącemu dedykowane panele sterowania w czasie rzeczywistym oraz zsynchronizowane, estetyczne nakładki wizualne (Overlays) do **OBS Studio**.

Całość została zaprojektowana w nowoczesnym stylu **ETP Design System v4** (ciemny motyw Onyx, wyraziste akcenty Mint `#17D9A0`, Amber `#FFB300`, Crimson `#D91A2A` oraz ikony Lucide).

---

## 🚀 Szybki Start

### Wymagania
* [Node.js](https://nodejs.org/) (wersja 20.12+ lub nowsza — wymagane do wczytywania `.env`)
* OBS Studio / Streamlabs OBS

### Instalacja i uruchomienie
1. Sklonuj repozytorium lub pobierz pliki.
2. Zainstaluj zależności:
   ```bash
   npm install
   ```
3. Skopiuj `.env.example` jako `.env` i wpisz swój klucz `GROQ_API_KEY` (z https://console.groq.com/keys).
   Bez klucza wszystko działa, tylko pytania z Open Trivia DB nie będą tłumaczone na polski.
   Plik `.env` jest w `.gitignore` i nigdy nie trafia do repozytorium.
4. Uruchom serwer:
   ```bash
   npm start
   ```
   *W Windows wystarczy dwuklik na `start.bat`: sprawdzi Node.js, przy pierwszym uruchomieniu zainstaluje zależności, utworzy folder **Z palca** i otworzy panel.*
5. Serwer wystartuje pod adresem: **`http://localhost:3000`**

---

## 🕹️ Moduły i Tryby Rozgrywki

### 1. 🏆 1 z 10 / Teleturniej Klasyczny (`/admin.html`)
* **Baza Pytań**: Rekurencyjne ładowanie tysięcy pytań z folderu `content/pytania/`, filtrowanie po kategoriach i trudności.
* **Sterowanie Odpowiedziami**: Podświetlanie prawidłowej opcji (`A/B/C/D`) w kolorze miętowym na nakładce OBS.
* **Zarządzanie Graczami**: Dodawanie zawodników, naliczanie punktów, odejmowanie żyć z automatycznymi dźwiękami.
* **Ukrywanie Graczy**: Nieaktywni/odpadający gracze są przenoszeni na koniec listy w formie kompaktowych kafelków z ikonami Lucide.
* **Ruletka i Efekty**: Losowanie aktywnego gracza, wyzwalanie fanfar i dźwięków turniejowych.

### 2. 🔲 Siatka 5x5 / Grid Jeopardy (`/grid-admin.html`)
* **Dynamiczna Siatka**: 5 kategorii x 5 pytań o wartościach punktowych `5, 10, 15, 25, 40`.
* **Przełączanie Drużyn**: Przypisywanie kafelków do Drużyny 1 (Czerwona) lub Drużyny 2 (Niebieska) z aktualizacją wyników.
* **Podgląd i OBS**: Wyświetlanie pytań i odkrywanie poprawnych odpowiedzi w nakładce środkowej (`/grid-overlay.html`) lub bocznej (`/grid-overlay-right.html`).
* **Historia i Cofanie**: Możliwość cofania ostatnio podjętych akcji na siatce jednym kliknięciem.

### 3. 👨‍👩‍👧‍👦 Familiada (`/familiada-admin.html`)
* **Tablica Haseł**: Wczytywanie pytań z listy z ukrytymi odpowiedziami i przypisaną punktacją.
* **Pula Punktów & Przekazywanie**: Odkrywanie haseł dodaje punkty do puli, którą host jednym kliknięciem przelewa wybranej drużynie.
* **System ❌ Błędów**: Trzystopniowe błędy z dźwiękiem i animacją krzyżyków na OBS (`/familiada-overlay.html`).
* **Zarządzanie Składami**: Przypisywanie zawodników do lewej i prawej drużyny.

### 4. 🕵️ Zgadnij Czyje (`/zgadnij-admin.html`)
* **Zestawy Graczy**: Wczytywanie zestawów tematycznych ze zdjęciami z folderu `games/zgadnij/content/zestawy/` (podfolder = kategoria, plik = `Właściciel__opis.jpg`).
* **Typowanie w Czasie Rzeczywistym**: Wybór zawodników i ich typów bez możliwości wybrania samego siebie.
* **Bezpieczna Historia OBS**: 
  - W trakcie gry nakładka historii pokazuje rundy i typy z ukrytym właścicielem (`Właściciel: Ukryte`).
  - Po kliknięciu *"Wyświetl wszystkie poprawne odpowiedzi"* nakładka ujawnia właścicieli w kolorze złotym oraz podświetla trafienia (`✓ Dobrze`) i pomyłki (`✗ Źle`).
* **Paginacja & Auto-Rotacja**: Obsługa stron historii (po 5 czytelnych kart na stronę) z możliwością włączenia automatycznej rotacji co 5 sekund na OBS.
* **Nakładka Graczy**: Wyróżnienie aktywnych graczy i ich aktualnych typów z wyrazistymi obramowaniami (`/zgadnij-players-overlay.html`).

### 5. 🔥 Gorące Krzesło (`/gorace-krzeslo-admin.html`)
* **Pojedynki 1v1**: Wybór Gracza A i Gracza B, ustawianie limitu czasu tury.
* **Zsynchronizowany Timer**: Licznik czasu z płynną zmianą aktywnej tury (`/gorace-krzeslo-overlay.html`).
* **Baza Haseł**: Losowanie kolejnych haseł z wybranej kategorii, pomijanie i reset.

### 6. 🎵 Zgadnij Melodię — Polskie Hity (`/muzyka-admin.html`)
* **Tylko polscy wykonawcy**: ok. 100 artystów w 5 kategoriach (Klasyka PRL, Lata 90 i 2000, Współczesny pop, Polski rap, Disco polo). Fragmenty 30 s z darmowego API Deezer (bez klucza).
* **Odpowiedzi ABCD**: „Wykonawca – Tytuł”, każda od innego artysty z wybranych kategorii. Overlay nie dostaje poprawnej odpowiedzi, dopóki nie klikniesz „Odkryj”.
* **Punkty** liczone w grze i dopisywane do globalnej puli graczy. Skróty: `N` losuj, `Spacja` odtwórz/stop, `R` odkryj.
* **Overlay** (`/muzyka-overlay.html`): w OBS zaznacz *„Steruj dźwiękiem przez OBS”*, żeby fragmenty trafiły na stream.
* Listę artystów edytujesz w `scripts/build_music_db.js`, potem `npm run build:music` (z `-- --check` pokaże, jakie utwory wejdą do gry).

### 7. ✏️ Kreator Pytań / Edytor (`/editor.html`)
* Narzędzie do szybkiego tworzenia, edycji i testowania własnych zestawów pytań z podglądem na żywo.

---

## 📺 Przewodnik po Nakładkach OBS Studio

W OBS Studio dodaj źródło **Browser Source (Źródło Przeglądarki)** i ustaw rozdzielczość **1920x1080**:

| Nakładka | Adres URL | Zastosowanie |
| :--- | :--- | :--- |
| **Karty Gracza** | `http://localhost:3000/overlay.html?player=ID` | Licznik punktów, życia i nick nad kamerkę gracza |
| **Pytanie 1 z 10** | `http://localhost:3000/question.html` | Wyświetlanie aktualnego pytania testowego z opcjami ABCD |
| **Grid Środek** | `http://localhost:3000/grid-overlay.html` | Główna tablica 5x5 siatki pytań na środku ekranu |
| **Grid Prawa Strona**| `http://localhost:3000/grid-overlay-right.html` | Boczna tablica siatki pytań |
| **Familiada Tablica**| `http://localhost:3000/familiada-overlay.html` | Tablica familiady z odpowiedziami i krzyżykami błędów |
| **Zgadnij Zestaw** | `http://localhost:3000/zgadnij-overlay.html` | Główny kadr z prezentacją zestawu zdjęć |
| **Zgadnij Historia** | `http://localhost:3000/zgadnij-history-overlay.html`| Panel historii rund ze stronicowaniem i rotacją |
| **Zgadnij Gracze** | `http://localhost:3000/zgadnij-players-overlay.html`| Lista graczy ze statusem typowania w rundzie |
| **Gorące Krzesło** | `http://localhost:3000/gorace-krzeslo-overlay.html`| Pasek pojedynku 1v1 z timerem i aktualnym hasłem |
| **Zgadnij Melodię** | `http://localhost:3000/muzyka-overlay.html` | Płyta, odpowiedzi ABCD i wyniki; odtwarza fragmenty (włącz „Steruj dźwiękiem przez OBS”) |
| **Dźwięki (Audio)** | `http://localhost:3000/audio.html` | Niewidoczne źródło do odtwarzania efektów SFX |
| **Logo / Branding** | `http://localhost:3000/title-overlay.html` | Przezroczysty pasek tytułowy ETP Games |

*Wskazówka: Na dole każdego panelu administracyjnego znajduje się sekcja **Integracja OBS** z gotowymi przyciskami do kopiowania linków i otwierania podglądu jednym kliknięciem.*

---

## 📁 Struktura projektu

```
TELETURNIEJ OVERLAY/
├── Z palca/                 ← skróty do folderów, które uzupełniasz ręcznie + "CO GDZIE WRZUCAĆ.txt"
├── start.bat                ← uruchomienie jednym kliknięciem
│
├── src/                     KOD RDZENIA
│   ├── server.js            gracze, quiz 1 z 10, edytor pytań, dźwięki, ładowanie gier
│   ├── lib/                 imageCache (zdjęcia z Wikimedia), triviaApi (Open Trivia DB + Groq)
│   └── public/              panele i overlaye rdzenia, global.css, nav.js, Images/
│
├── content/                 TREŚCI RDZENIA
│   ├── gracze/              zdjęcia graczy (plik = nick, np. Marvo.jpg)
│   ├── pytania/             pytania 1 z 10 (.json, ABCD i TAK/NIE)
│   ├── obrazki-pytan/       zdjęcia do pytań (adres w pytaniu: /img_cache/<plik>)
│   └── dzwieki/             efekty dźwiękowe
│
├── games/                   MODUŁY GIER — każdy folder to kompletna gra
│   ├── familiada/           index.js · manifest.json · public/ · content/pytania/
│   ├── grid/                index.js · manifest.json · public/ · content/pytania/
│   ├── zgadnij/             index.js · manifest.json · public/ · content/zestawy/
│   ├── gorace-krzeslo/      index.js · manifest.json · public/ · content/hasla/
│   └── muzyka/              index.js · manifest.json · public/ · content/ · musicApi.js
│
├── data/                    stan gier i logi (tworzone w trakcie działania, poza repo)
├── scripts/                 testy, generatory baz, skróty "Z palca"
└── docs/                    makiety i notatki (poza repo)
```

### 📂 Folder „Z palca”
Skróty do wszystkich folderów, do których wrzucasz pliki ręcznie: zdjęcia graczy, pytania 1 z 10 i obrazki do nich, dźwięki, pytania Familiady i Gridu, hasła Gorących Krzeseł, zestawy Zgadnij Czyje i listę artystów. W środku jest też `CO GDZIE WRZUCAĆ.txt` z gotowymi wzorami plików.
Folder tworzy się sam przy każdym starcie `start.bat` (albo `npm run skroty`). Skróty gier biorą się z pola `content` w `games/<gra>/manifest.json`, więc nowa gra sama doda swoje.
Po dodaniu zdjęć graczy kliknij **Skanuj folder** w Admin Graczy. Nowe pytania i hasła widać po odświeżeniu panelu (F5).

### Wydawanie w częściach
* **Wyłączenie gry:** usuń jej folder z `games/` albo ustaw listę gier, np. `set ETP_GAMES=familiada,muzyka` w `start.bat`. Gra znika z menu, z sekcji OBS i z serwera, a reszta działa bez zmian.
* **Paczka „rdzeń + wybrane gry”:** `src/`, `content/`, `scripts/`, `package.json`, `start.bat` i wybrane foldery `games/<gra>/` (gra zabiera ze sobą swoje treści z `content/`).
* **Nowa gra:** folder `games/<id>/` z `manifest.json` (`id`, `name`, `order`, `admin`, `overlays`, `content`), `index.js` (`module.exports = function (ctx) {...}`), `public/` i `content/`. Kontekst `ctx` udostępnia: `app`, `io`, `bus` (zdarzenia `players:changed`, `player:removed`, `player:unassigned`), `players` (`all`, `addPoints`, `idFromName`), `questions` (`loadDir`, `verifyImages`, `markUsed`), `images` (`ensureCached`, `localPath`), `serveStatic`, `loadJson` / `saveJson`, `dataDir`, `rootDir` i `onRequestState`.
* **Testy:** `npm test` sprawdza m.in. porządek w katalogu głównym, manifesty, brak odwołań między grami, nieużywane pliki i uruchomienie rdzenia z jedną grą. `npm run test:games` sprawdza zachowanie każdej gry przez socket.io.

---

## 🛡️ Prywatność danych
Do repozytorium trafiają tylko kod, wzory i przykłady. Poza repo zostają: zdjęcia graczy, Twoje pytania, hasła i zestawy, obrazki do pytań, stan gier (`data/`), folder `Z palca`, `docs/` oraz `.env` z kluczami.

---

## 📜 Licencja
Projekt stworzony dla ekosystemu **ETP Games**. Wszelkie prawa zastrzeżone.