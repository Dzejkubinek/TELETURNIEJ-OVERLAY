# Release Notes — ETP Games v2.0.0

Wydanie 2.0.0 stanowi gruntowną modernizację architektury systemu teleturniejowego ETP Games. Wprowadzono nowy standard wizualny ETP Design System, zaimplementowano dwa nowe moduły rozgrywki, zoptymalizowano warstwę komunikacji WebSocket oraz wdrożono zaawansowane mechanizmy sterowania nakładkami transmisyjnymi w OBS Studio.

---

## 1. System Wizualny i Interfejs (ETP Design System)

* **Jednolita paleta kolorystyczna:** Wdrożono spójny motyw ciemny oparty na barwach Onyx (`#161A23`, `#1F2430`, `#2A303F`) z akcentami funkcjonalnymi Mint (`#17D9A0`), Amber Gold (`#FFB300`) oraz Crimson (`#D91A2A`).
* **Nowoczesna typografia:** Standaryzacja krojów pisma (Inter, Syne, Space Grotesk, JetBrains Mono) zapewniająca wysoką czytelność na ekranach podglądu i w transmisji wideo.
* **Integracja biblioteki Lucide Icons:** Zastąpienie dotychczasowych symboli systemowych wektorowymi ikonami SVG.
* **Stopka integracyjna OBS:** Każdy panel administracyjny został wyposażony w dedykowany moduł szybkiego kopiowania adresów URL i bezpośredniego podglądu nakładek transmisyjnych.

---

## 2. Moduł: Zgadnij Czyje

* **Zarządzanie zestawami multimedialnymi:** Obsługa dynamicznego skanowania i wczytywania zestawów graficznych z dysku.
* **Mechanizm typowania na żywo:** Interaktywne formularze wyboru typów dla zawodników z blokadą uniemożliwiającą wytypowanie samego siebie.
* **Dwuetapowa ochrona danych na transmisji:**
  * W trakcie trwania rundy nakładka historii prezentuje wyłącznie rozegrane pozycje z ukrytą tożsamością właściciela (`Właściciel: Ukryte`) oraz neutralnym statusem typowań, eliminując ryzyko ujawnienia podpowiedzi uczestnikom.
  * Po wywołaniu akcji ujawnienia odpowiedzi, nakładka płynnie odkrywa autorów zestawów oraz oznacza trafienia i pomyłki odpowiednimi znacznikami weryfikacyjnymi.
* **Paginacja i automatyczna rotacja:**
  * Podział historii na zoptymalizowane strony po 5 pełnowymiarowych kart, co eliminuje konieczność przewijania (scrollowania) w źródłach przeglądarkowych OBS.
  * Opcjonalny tryb automatycznej rotacji stron co 5 sekund, synchronizowany po stronie serwera.
* **Nakładka stanu graczy (`zgadnij-players-overlay.html`):** Wizualne wyróżnienie aktywnych graczy i ich bieżących wyborów na dynamicznej liście.

---

## 3. Moduł: Gorące Krzesło

* **Format pojedynków 1v1:** Konfiguracja starć bezpośrednich z wyborem zawodników i precyzyjnym limitem czasowym tury.
* **Zsynchronizowany zegar turniejowy:** Centralnie kontrolowany licznik czasu z płynną zmianą aktywnej tury i obsługą stanów pauzy/resetu.
* **Katalog haseł tematycznych:** Losowanie, pomijanie i zarządzanie pulą haseł z podziałem na kategorie.
* **Dedykowana nakładka transmisyjna (`gorace-krzeslo-overlay.html`):** Pasek pojedynku z animowanym wskaźnikiem czasu i podglądem aktualnego hasła.

---

## 4. Moduł: Siatka Pytań 5x5 (Grid Jeopardy)

* **Korekta mapowania danych:** Poprawiono odczyt struktury kafelków oraz renderowanie nominalnych wartości punktowych (5, 10, 15, 25, 40) na nakładkach OBS.
* **Prezentacja poprawnej odpowiedzi:** Wdrożono zdarzenie `showGridCorrectAnswer` umożliwiające prowadzącemu natychmiastowe wyświetlenie poprawnej odpowiedzi na środku ekranu transmisyjnego.
* **Zarządzanie drużynami i historia:** Wizualizacja składów drużyn w panelu administracyjnym oraz funkcja cofania ostatnio zarejestrowanej akcji punktowej.

---

## 5. Moduł: Familiada

* **Refaktoryzacja kontrolera WebSocket:** Wyeliminowano błędy desynchronizacji stanu między panelem prowadzącego a nakładką transmisyjną.
* **System puli punktów:** Usprawniono gromadzenie punktów z odkrywanych odpowiedzi oraz ich jednorazowy transfer do salda wybranej drużyny.
* **Wizualizacja błędów:** Pełna synchronizacja trzystopniowego systemu błędów (krzyżyków) wraz z przypisanymi sygnałami dźwiękowymi.

---

## 6. Moduł: 1 z 10 (Teleturniej Klasyczny)

* **Podświetlanie wariantu odpowiedzi:** Wprowadzono zdarzenie `showCorrectAnswerClassic`, podświetlające poprawną opcję (A/B/C/D) na zielono bezpośrednio na nakładce pytania (`question.html`).
* **Zarządzanie listą uczestników:** Nieaktywni zawodnicy są automatycznie przenoszeni na koniec listy w formie uproszczonych, kompaktowych kart statusowych.
* **Wydajność bazy pytań:** Zoptymalizowano rekurencyjne wczytywanie i filtrowanie bazy pytań według kategorii i poziomów trudności.

---

## 7. Architektura, Bezpieczeństwo i Repozytorium

* **Konfiguracja .gitignore:** 
  * Wyizolowano prywatne avatary graczy, lokalne bazy pytań oraz pliki sesji JSON, zachowując w repozytorium wzorce szablonowe (`WZOR_*.json`) oraz zestawy testowe.
  * Wykluczono pliki makiet projektowych i dokumentacji roboczej.
* **Weryfikacja jakościowa:**
  * 100% poprawności składniowej kodu JavaScript potwierdzone procedurą `node --check`.
  * Pełna dostępność wszystkich 22 endpointów HTTP i nakładek OBS (kody odpowiedzi HTTP 200).

---

## 8. Zestawienie Adresów Transmisyjnych (OBS Browser Source)

| Moduł | Ścieżka | Rozdzielczość bazowa |
| :--- | :--- | :--- |
| Karta Gracza | `/overlay.html?player=ID` | 320x160 |
| Pytanie Klasyczne | `/question.html` | 1920x1080 |
| Siatka 5x5 (Środek) | `/grid-overlay.html` | 1920x1080 |
| Siatka 5x5 (Prawa strona) | `/grid-overlay-right.html` | 1920x1080 |
| Familiada | `/familiada-overlay.html` | 1920x1080 |
| Zgadnij Czyje (Kadr główny) | `/zgadnij-overlay.html` | 1920x1080 |
| Zgadnij Czyje (Historia) | `/zgadnij-history-overlay.html` | 1920x1080 |
| Zgadnij Czyje (Gracze) | `/zgadnij-players-overlay.html` | 1920x1080 |
| Gorące Krzesło | `/gorace-krzeslo-overlay.html` | 1920x1080 |
| Odtwarzacz Dźwięków | `/audio.html` | 100x100 (źródło ukryte) |
| Belka Tytułowa | `/title-overlay.html` | 1920x1080 |
