# 🚀 Wersja 2.0.0 — ETP Games (Wydanie Główne)

Data wydania: **18 sierpnia 2026**

Wydanie **v2.0.0** to kompleksowy redesign i rozbudowa całego ekosystemu teleturniejowego ETP Games. Wprowadzono ujednolicony design system, dwa zupełnie nowe moduły gier, pełną integrację OBS, zaawansowane mechanizmy paginacji oraz gruntowny audyt stabilności.

---

## 🌟 Najważniejsze Nowości i Zmiany

### 🎨 1. Ujednolicony Design System ETP v4
* Nowoczesny, ciemny motyw oparty na barwach Onyx (`#161A23`, `#1F2430`, `#2A303F`) z neonowymi akcentami Mint (`#17D9A0`), Amber Gold (`#FFB300`) oraz Crimson (`#D91A2A`).
* Globalna typografia oparta na nowoczesnych krojach (`Inter`, `Syne`, `Space Grotesk`, `JetBrains Mono`).
* Wprowadzenie ikon SVG z biblioteki **Lucide Icons** we wszystkich panelach i kartach graczy.
* Spójna stopka we wszystkich panelach z gotowymi linkami i funkcją kopiowania adresów do OBS Browser Source.

### 🕵️ 2. Nowy Moduł: Zgadnij Czyje (`zgadnij-admin.html`)
* Sterowanie zestawami zdjęć z folderu `public/sets/`.
* Blokada uniemożliwiająca aktywnym graczom typowanie samych siebie.
* Wyróżnienie aktywnych graczy i ich wyborów z wyrazistymi ramkami (`zgadnij-players-overlay.html`).
* **Nakładka Historii Rund (`zgadnij-history-overlay.html`)**:
  - Domyślnie w trakcie gry nazwy właścicieli są ukryte (`Właściciel: Ukryte`), a ramki typowań zachowują neutralny wygląd.
  - Dopiero po kliknięciu przycisku ujawnienia odpowiedzi, nakładka odkrywa prawdziwych autorów i oznacza trafienia (`✓`) lub błędy (`✗`).
  - **Paginacja i Auto-Rotacja**: Możliwość ręcznego przełączania stron z panelu oraz automatyczna rotacja widoku na OBS co 5 sekund (po 5 pełnowymiarowych kart na stronę bez konieczności używania scrollbara).

### 🔥 3. Nowy Moduł: Gorące Krzesło (`gorace-krzeslo-admin.html`)
* Tryb pojedynków 1 na 1 z wyborem zawodników.
* Zsynchronizowane timery i automatyczne przekazywanie tury po kliknięciu.
* Baza haseł z możliwością pomijania, losowania i resetu.
* Dynamiczna nakładka pojedynku z paskiem czasu (`gorace-krzeslo-overlay.html`).

### 🔲 4. Poprawki w Module Siatki 5x5 (Grid Jeopardy)
* Poprawny odczyt i renderowanie wartości punktowych (`5, 10, 15, 25, 40`) na nakładkach OBS (środkowa i boczna).
* Nowy mechanizm odkrywania poprawnej odpowiedzi z poziomu panelu z natychmiastowym wyświetleniem na strumieniu OBS (`showGridCorrectAnswer`).
* Panel podglądu graczy w drużynach oraz funkcja cofania ostatniej akcji.

### 👨‍👩‍👧‍👦 5. Poprawki w Familiadzie
* Nowy, stabilny kontroler WebSocket eliminujący błędy synchronizacji stanu.
* Poprawne naliczanie i przelewanie puli punktów do salda drużyny.
* Pełna synchronizacja 3 krzyżyków błędów z animacjami i dźwiękami na OBS.

### 🏆 6. Poprawki w 1 z 10 (Teleturniej Klasyczny)
* Bezpośrednie podświetlanie poprawnej odpowiedzi ABCD na nakładce OBS (`question.html`) w kolorze miętowym (`#17D9A0`).
* Nowy sposób wyświetlania nieaktywnych graczy (przenoszenie na koniec listy w formie minimalistycznych kart ze statusem).
* Bezpieczne usuwanie zbędnych akcji z kafelków graczy.

### 🛡️ 7. Git & Bezpieczeństwo Danych
* Rozbudowane reguły `.gitignore` chroniące prywatne awatary graczy, bazy pytań i zrzuty danych sesji przy zachowaniu zestawów testowych.
* Usunięcie zbędnych makiet i plików roboczych z repozytorium.
* Przeprowadzony pełny audyt składni JS (`node --check`) oraz dostępności wszystkich endpointów (100% testów zdanych).

---

## 📦 Skrót Endpointów i Stron v2.0
* **Panele Sterowania**:
  - `http://localhost:3000/admin.html`
  - `http://localhost:3000/grid-admin.html`
  - `http://localhost:3000/familiada-admin.html`
  - `http://localhost:3000/zgadnij-admin.html`
  - `http://localhost:3000/gorace-krzeslo-admin.html`
  - `http://localhost:3000/editor.html`
* **Nakładki OBS Studio**:
  - `http://localhost:3000/overlay.html`
  - `http://localhost:3000/question.html`
  - `http://localhost:3000/grid-overlay.html`
  - `http://localhost:3000/grid-overlay-right.html`
  - `http://localhost:3000/familiada-overlay.html`
  - `http://localhost:3000/zgadnij-overlay.html`
  - `http://localhost:3000/zgadnij-history-overlay.html`
  - `http://localhost:3000/zgadnij-players-overlay.html`
  - `http://localhost:3000/gorace-krzeslo-overlay.html`
  - `http://localhost:3000/audio.html`
  - `http://localhost:3000/title-overlay.html`
