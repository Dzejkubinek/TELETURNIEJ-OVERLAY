/**
 * Dobiera zdjęcia do haseł Gorących Krzeseł (kategorie tekstowe) i zapisuje je jako hasła ze zdjęciem:
 *   "Harry Potter"  ->  { "text": "Harry Potter", "image": "/img_cache/hasla/harry-potter.jpg" }
 *
 * Źródła (darmowe, bez klucza): Wikipedia (pl/en, miniatura artykułu), okładki Deezer dla piosenek.
 * Pliki trafiają do content/obrazki-pytan/hasla/. Hasła, dla których nie ma sensownego zdjęcia
 * (np. przysłowia), zostają tekstowe. Każdy wynik trzeba obejrzeć (npm run check:images + podgląd) —
 * błędne trafienia poprawia się w HINTS (tytuł artykułu) albo SKIP.
 *
 * Uruchomienie: node scripts/build_hasla_images.js [--force]   (--force pobiera ponownie istniejące)
 */
const fs = require('fs');
const path = require('path');
const https = require('https');

const ROOT = path.join(__dirname, '..');
const HASLA_DIR = path.join(ROOT, 'games', 'gorace-krzeslo', 'content', 'hasla');
const IMG_DIR = path.join(ROOT, 'content', 'obrazki-pytan', 'hasla');
const REPORT = path.join(ROOT, 'data', 'logs', 'hasla_zdjecia.json');
const FORCE = process.argv.includes('--force');
const UA = 'ETPGamesQuiz/2.0 (lokalny teleturniej; skrypt jednorazowy)';

// Kategorie bez zdjęć (nie da się ich sensownie pokazać)
// Muzyka: okładki płyt nie pokazują piosenki, a często mają jej tytuł napisany wprost
const SKIP_CATEGORIES = new Set(['Przysłowia i Powiedzenia', 'Muzyka i Polskie Hity']);

// Sprawdzone ręcznie na podglądzie — BEZ zdjęcia, bo zdjęcie zdradza odpowiedź (tytuł/logo na plakacie
// lub okładce) albo trafienie było błędne. Hasło zostaje tekstowe.
const NO_IMAGE = new Set([
    // plakaty filmów z tytułem
    'SpongeBob', 'Park Jurajski',
    'Pulp Fiction', 'Incepcja', 'Interstellar', 'Gladiator', 'Kiler', 'Chłopaki nie płaczą',
    'Dzień Świra', 'Psy', 'Jak rozpętałem II wojnę światową', 'Miś', 'Sami swoi', 'Znachor',
    // okładki / logo gier z tytułem
    'League of Legends', 'Counter-Strike', 'Grand Theft Auto',
    'Cyberpunk 2077', 'The Sims', 'Roblox', 'Valorant', 'FIFA / EA FC', 'Overwatch', 'World of Warcraft', 'Diablo',
    'Fall Guys', 'Among Us', 'Red Dead Redemption 2', 'Elden Ring', 'Apex Legends',
    'Need for Speed', 'Call of Duty', 'Gothic', 'Heroes of Might and Magic III',
    'Baldur\'s Gate 3', 'Rocket League',
    // plakaty / logo postaci z napisem
    'Kopciuszek',
    // błędne trafienia
    'Złoty Puchar', 'Herbata z cytryną', 'Chytry Miś z Zakopanego',
    // mapy / zdjęcia nie pokazujące hasła
    'Architekt wnętrz', 'Programista komputerowy'
]);

// Plakaty i okładki zdradzają tytuł, więc dla tych haseł wybrany ręcznie plik z Wikimedia Commons
// (cosplay, rekwizyt, plan filmowy, miejsce) — pokazuje hasło bez napisu. Każdy obejrzany na podglądzie.
const COMMONS = {
    'Władca Pierścieni': "File:Hobbiton Movie Set, Matamata.jpg",
    'Harry Potter': "File:Platform934 in 2013.JPG",
    'Gwiezdne Wojny': "File:Darth Vader at Galaxy’s Edge (cropped).jpg",
    'Matrix': "File:Digital rain animation big letters shine.gif",
    'Piraci z Karaibów': "File:Cosplay of Jack Sparrow at GalaxyCon Richmond 2020 (49667267761).jpg",
    'Shrek': "File:Comic-Con 2010 - Shrek and Fiona costumes (4878078665).jpg",
    'Spider-Man': "File:San Diego Comic-Con 2014 (14775082193).jpg",
    'Batman': "File:Cosplay of Batman at Florida Supercon 2013 (9364594115).jpg",
    'Wiedźmin': "File:Cosplay of Geralt of Rivia at AVAExpo.jpg",
    'Gra o Tron': "File:Trono de Hierro, CIFP Carlos III (20200909 085438).jpg",
    'Avatar': "File:MCM Expo - Navii (4651433412).jpg",
    'Szczęki': "File:Bruce Mechanical Shark Universal Studios Hollywood.jpg",
    'Titanic': "File:RMS Titanic 3.jpg",
    'Forrest Gump': "File:TomHanksForrestGump94 chopped.jpg",
    'Avengers': "File:Avengers cosplays Dragon Con 2012.jpg",
    'Ranczo': "File:Jeruzal Kościół.JPG",
    'Świat według Kiepskich': "File:Kiepscy.JPG",
    'Tetris': "File:FixedTetrominoes.png",
    'Pac-Man': "File:Anime Expo 2010 - LA - Pac-Man and ghost (4836634093).jpg",
    'Super Mario Bros': "File:Mario and Luigi.jpg",
    'Minecraft': "File:Creeper Cosplayer at MegaCon 2012.jpg",
    'Portal': "File:Weighted Companion Cube (1996206525).jpg",
    'Half-Life': "File:Gordon Freeman Cosplay 3.jpg",
    'Skyrim': "File:RPC 2012 Day 01 Dovahkiin Cosplayer.jpg",
    'Mortal Kombat': "File:Cosplay of Sub-Zero and Scorpion at San Diego Comic Con 2022.jpg",
    'Fortnite': "File:Fortnite cosplay at E3 2018.jpg",
    'Wiedźmin 3: Dziki Gon': "File:Ciri Cosplay (The Witcher 3 Wild Hunt) • 2.jpg",
    'God of War': "File:Kratos cosplayer.jpg",
    'Dark Souls': "File:London Comic Con 2015 cosplay (18057177341).jpg",
    'Zorro': "File:Two children dressed as Zorro, (1968), Carnival party, Copparo (Ferrara), Italy.jpg",
    'Królewna Śnieżka': "File:Snow White in Disneyland 2012.jpg",
    'Pinokio': "File:Pinocchio - the tale of a puppet (1911) (14576920760).jpg",
    'Piotruś Pan': "File:The Peter Pan Statue in Kensington Gardens, London 2018-10-24.jpg",
    'Tarzan': "File:Johnny Weissmuller Tarzan yell.jpg",
    'Kawa Mrożona': "File:Iced White Mocha in a Glass Jug.jpg",
    'Żurek w chlebku': "File:Żurek w chlebie z jajkiem i białą kiełbasą (4).jpg",
    'Ładowarka do telefonu': "File:Micro USB phone charger.jpg",
    'Kanał Panamski': "File:Container Ship Enters Miraflores Locks - Panama Canal.jpg",
    'Pustynia Sahara': "File:Tunisia-3658 - Here come the rides...... (7847620450).jpg",
    'Biegun Północny': "File:North Pole Expedition by Indian Navy, 9 April 2008.jpg",
    // słabe trafienia z Wikipedii (stary obraz, sędzia zamiast adwokata, mapa) — podmienione
    'Kucharz szef kuchni': "File:Chef Kene.jpg",
    'Prawnik adwokat': "File:1001 Swiss lawyer standing in front of the Federal Supreme Court of Switzerland Photo by Giles Laurent.jpg",
    'Nauczyciel matematyki': "File:Killie Rick and Colin McCabe.jpg",
    'Pan Twardowski': "File:Ignacy Gierdziejewski, Pan Twardowski.jpg",
    'Marynarz': "File:US Navy 051003-N-9866B-002 A Sailor waits for his time to be evaluated during a Service Dress Blues uniform inspection on the flight deck of the amphibious assault ship USS Peleliu (LHA 5).jpg",
    'Smok Wawelski': "File:Krakowdragon.jpg"
};

// Zdjęcia już obecne w bazie (sprawdzone) — zamiast pobierania
const LOCAL = {
    'Wieża Eiffla': '/img_cache/IMG_ZAB01.jpg' // plik z Wikipedii to logo z napisem "LA TOUR EIFFEL"
};

// Źródło i kontekst wyszukiwania per kategoria
const CATEGORY_CFG = {
    'Popkultura i Film':              { langs: ['en', 'pl'], suffix: { en: 'film', pl: 'film' } },
    'Gry i Gaming':                   { langs: ['en', 'pl'], suffix: { en: 'video game', pl: 'gra komputerowa' } },
    'Sławne Postacie i Bajki':        { langs: ['en', 'pl'], suffix: {} },
    'Polski Internet i Memy':         { langs: ['pl', 'en'], suffix: { en: 'meme' } },
    'Muzyka i Polskie Hity':          { deezer: true },
    default:                          { langs: ['pl', 'en'], suffix: {} }
};

// Dokładne tytuły artykułów dla haseł niejednoznacznych / opisowych  ("lang:Tytuł")
const HINTS = {
    'Władca Pierścieni': 'en:The Lord of the Rings: The Fellowship of the Ring',
    'Harry Potter': 'en:Harry Potter and the Philosopher\'s Stone (film)',
    'Gwiezdne Wojny': 'en:Star Wars (film)',
    'Matrix': 'en:The Matrix',
    'Królik Bugs': 'en:Bugs Bunny',
    'Piraci z Karaibów': 'en:Pirates of the Caribbean: The Curse of the Black Pearl',
    'Shrek': 'en:Shrek',
    'Spider-Man': 'en:Spider-Man (2002 film)',
    'Batman': 'en:The Dark Knight',
    'Świat według Kiepskich': 'pl:Świat według Kiepskich',
    'Ranczo': 'pl:Ranczo (serial telewizyjny)',
    'Ojciec Mateusz': 'pl:Ojciec Mateusz',
    'SpongeBob': 'en:SpongeBob SquarePants',
    'Czerwony Kapturek': 'en:Little Red Riding Hood',
    'Wiedźmin': 'en:The Witcher (TV series)',
    'Gra o Tron': 'en:Game of Thrones',
    'Avatar': 'en:Avatar (2009 film)',
    'Park Jurajski': 'en:Jurassic Park (film)',
    'Szczęki': 'en:Jaws (film)',
    'Titanic': 'en:Titanic (1997 film)',
    'Forrest Gump': 'en:Forrest Gump',
    'Pulp Fiction': 'en:Pulp Fiction',
    'Incepcja': 'en:Inception',
    'Interstellar': 'en:Interstellar (film)',
    'Avengers': 'en:The Avengers (2012 film)',
    'Gladiator': 'en:Gladiator (2000 film)',
    'Kiler': 'en:Kiler',
    'Chłopaki nie płaczą': 'en:Boys Don\'t Cry (2000 film)',
    'Dzień Świra': 'en:Day of the Wacko',
    'Psy': 'en:Pigs (1992 film)',
    'Jak rozpętałem II wojnę światową': 'en:How I Unleashed World War II',
    'Miś': 'en:Teddy Bear (1981 film)',
    'Sami swoi': 'en:Sami swoi',
    'Znachor': 'en:The Quack (1982 film)',
    'Minecraft': 'en:Minecraft',
    'League of Legends': 'en:League of Legends',
    'Counter-Strike': 'en:Counter-Strike 2',
    'Fortnite': 'en:Fortnite Battle Royale',
    'Grand Theft Auto': 'en:Grand Theft Auto V',
    'Super Mario Bros': 'en:Super Mario Bros.',
    'Tetris': 'en:Tetris',
    'Pac-Man': 'en:Pac-Man',
    'Cyberpunk 2077': 'en:Cyberpunk 2077',
    'The Sims': 'en:The Sims (video game)',
    'Roblox': 'en:Roblox',
    'Valorant': 'en:Valorant',
    'FIFA / EA FC': 'en:EA Sports FC 24',
    'Dark Souls': 'en:Dark Souls (video game)',
    'Overwatch': 'en:Overwatch (video game)',
    'World of Warcraft': 'en:World of Warcraft',
    'Diablo': 'en:Diablo (video game)',
    'Pokemon': 'en:Pikachu',
    'Fall Guys': 'en:Fall Guys',
    'Among Us': 'en:Among Us',
    'Wiedźmin 3: Dziki Gon': 'en:The Witcher 3: Wild Hunt',
    'Red Dead Redemption 2': 'en:Red Dead Redemption 2',
    'God of War': 'en:God of War (2018 video game)',
    'Elden Ring': 'en:Elden Ring',
    'Apex Legends': 'en:Apex Legends',
    'Need for Speed': 'en:Need for Speed: Most Wanted (2005 video game)',
    'Mortal Kombat': 'en:Mortal Kombat 11',
    'Call of Duty': 'en:Call of Duty: Modern Warfare (2019 video game)',
    'Gothic': 'en:Gothic (video game)',
    'Heroes of Might and Magic III': 'en:Heroes of Might and Magic III',
    'Portal': 'en:Portal (video game)',
    'Half-Life': 'en:Half-Life (video game)',
    'Skyrim': 'en:The Elder Scrolls V: Skyrim',
    'Baldur\'s Gate 3': 'en:Baldur\'s Gate 3',
    'Rocket League': 'en:Rocket League',
    'Myszka Miki': 'en:Mickey Mouse',
    'Kaczor Donald': 'en:Donald Duck',
    'Kubuś Puchatek': 'en:Winnie-the-Pooh',
    'Królowa Elżbieta': 'en:Elizabeth II',
    'Mikołaj Kopernik': 'en:Nicolaus Copernicus',
    'Maria Skłodowska-Curie': 'en:Marie Curie',
    'Napoleon Bonaparte': 'en:Napoleon',
    'Juliusz Cezar': 'en:Julius Caesar',
    'Sherlock Holmes': 'en:Sherlock Holmes',
    'Zorro': 'en:Zorro',
    'Królewna Śnieżka': 'en:Snow White and the Seven Dwarfs (1937 film)',
    'Kopciuszek': 'en:Cinderella (1950 film)',
    'Pinokio': 'en:Pinocchio (1940 film)',
    'Piotruś Pan': 'en:Peter Pan (1953 film)',
    'Tarzan': 'en:Tarzan (1999 film)',
    'Albert Einstein': 'en:Albert Einstein',
    'Leonardo da Vinci': 'en:Leonardo da Vinci',
    'Marilyn Monroe': 'en:Marilyn Monroe',
    'Bolek i Lolek': 'pl:Bolek i Lolek',
    'Reksio': 'en:Reksio',
    'Koziołek Matołek': 'pl:Koziołek Matołek',
    'Miś Uszatek': 'en:Miś Uszatek',
    'Smok Wawelski': 'pl:Smok Wawelski',
    'Pan Twardowski': 'en:Pan Twardowski',
    'Syrenka Warszawska': 'en:Mermaid of Warsaw',
    // Jedzenie
    'Pierogi z mięsem': 'pl:Pierogi',
    'Naleśniki z dżemem': 'pl:Naleśnik',
    'Zapiekanka z pieczarkami': 'en:Zapiekanka',
    'Pizza Pepperoni': 'en:Pepperoni',
    'Frytki z majonezem': 'pl:Frytki',
    'Kotlet Schabowy': 'pl:Kotlet schabowy',
    'Barszcz Czerwony': 'pl:Barszcz czerwony',
    'Zupa Ogórkowa': 'pl:Zupa ogórkowa',
    'Kebab w cienkim cieście': 'en:Dürüm',
    'Lody waniliowe': 'en:Vanilla ice cream',
    'Burger z bekonem': 'en:Bacon cheeseburger',
    'Ramen z jajkiem': 'en:Ramen',
    'Sushi z łososiem': 'en:Sushi',
    'Pączek z różą': 'pl:Pączek',
    'Gofr z bitą śmietaną': 'pl:Gofr',
    'Placki ziemniaczane': 'pl:Placki ziemniaczane',
    'Bigos staropolski': 'pl:Bigos',
    'Szarlotka na ciepło': 'pl:Szarlotka',
    'Kawa Mrożona': 'en:Iced coffee',
    'Herbata z cytryną': 'en:Lemon tea',
    'Oscypek z żurawiną': 'pl:Oscypek',
    'Żurek w chlebku': 'en:Żurek',
    'Gołąbki w sosie pomidorowym': 'en:Cabbage roll',
    'Sernik z rodzynkami': 'pl:Sernik',
    'Krokiety z kapustą': 'en:Croquette',
    'Kluski śląskie': 'pl:Kluski śląskie',
    'Rosół z makaronem': 'pl:Rosół',
    'Tatar wołowy': 'en:Steak tartare',
    'Galareta wieprzowa': 'en:Aspic',
    'Tiramisu': 'en:Tiramisu',
    // Memy
    'Papaj': 'pl:Jan Paweł II',
    'Pieseł': 'en:Doge (meme)',
    'Nosacz Sundajski': 'pl:Nosacz sundajski',
    'Chytry Miś z Zakopanego': 'pl:Zakopane',
    'Kapitan Bomba': 'en:Kapitan Bomba',
    'Paweł i Gaweł': 'pl:Paweł i Gaweł (wiersz)',
    'Testoviron': null, 'Kurvinox': null, 'Dżem z cebuli': null, 'Egzorcysta za 200': null, 'Brak sygnału': null,
    'Dobre pomarańczowe': null, 'Ale urwał': null, 'Gdzie jest krzyż': null, 'Brak słów': null, 'Typowy Janusz': null,
    'Włączamy niskie ceny': null, 'Co tam sąsiedzie': null, 'Jestem hardkorem': null, 'Nie wiem ale się domyślam': null,
    'Pan Paweł': null, 'Magia Świąt': null, 'Grażyna daj spokój': null, 'To uczucie gdy': null, 'Sigma male': null,
    // Sport
    'Piłka Nożna': 'en:Association football', 'Siatkówka': 'pl:Piłka siatkowa', 'Koszykówka': 'en:Basketball',
    'Skoki Narciarskie': 'en:Ski jumping', 'Formuła 1': 'en:Formula One', 'Tenis Ziemny': 'pl:Tenis',
    'Boks zawodowy': 'pl:Boks', 'Pływanie stylem motylkowym': 'en:Butterfly stroke', 'Biegi przełajowe': 'en:Cross country running',
    'Jazda na rowerze': 'en:Cycling', 'Rzut oszczepem': 'pl:Rzut oszczepem', 'Hokej na lodzie': 'en:Ice hockey',
    'Szachy szybkie': 'en:Fast chess', 'Skok wzwyż': 'pl:Skok wzwyż', 'Żeglarstwo': 'en:Sailing', 'Pchnięcie kulą': 'pl:Pchnięcie kulą',
    'Wioślarstwo': 'en:Rowing (sport)', 'Karate': 'en:Karate', 'Judo': 'en:Judo', 'Wspinaczka sportowa': 'en:Sport climbing',
    'Snooker': 'en:Snooker', 'Badminton': 'en:Badminton', 'Tenis stołowy': 'en:Table tennis', 'Bieg maratoński': 'en:Marathon',
    'Łyżwiarstwo figurowe': 'en:Figure skating',
    // Przedmioty
    'Czajnik elektryczny': 'en:Electric kettle', 'Pilot do telewizora': 'en:Remote control', 'Szczoteczka do zębów': 'en:Toothbrush',
    'Klucze do mieszkania': 'en:Key (lock)', 'Ładowarka do telefonu': 'en:Battery charger', 'Parasolka przeciwdeszczowa': 'en:Umbrella',
    'Odkurzacz bezprzewodowy': 'en:Vacuum cleaner', 'Patelnia teflonowa': 'en:Frying pan', 'Korkociąg do wina': 'en:Corkscrew',
    'Latarka kieszonkowa': 'en:Flashlight', 'Żelazko parowe': 'en:Clothes iron', 'Długopis automatyczny': 'en:Ballpoint pen',
    'Nożyczki kuchenne': 'en:Scissors', 'Koc termiczny': 'en:Space blanket', 'Poduszka ortopedyczna': 'en:Pillow',
    'Budzik wskazówkowy': 'en:Alarm clock', 'Okulary przeciwsłoneczne': 'en:Sunglasses', 'Zegarek na rękę': 'en:Watch',
    'Portfel skórzany': 'en:Wallet', 'Kuchenka mikrofalowa': 'en:Microwave oven',
    // Geografia
    'Piramidy w Gizie': 'en:Giza pyramid complex', 'Wieża Eiffla': 'en:Eiffel Tower', 'Wielki Mur Chiński': 'en:Great Wall of China',
    'Koloseum w Rzymie': 'en:Colosseum', 'Statua Wolności': 'en:Statue of Liberty', 'Wodospad Niagara': 'en:Niagara Falls',
    'Wielki Kanion Kolorado': 'en:Grand Canyon', 'Mount Everest': 'en:Mount Everest', 'Kanał Panamski': 'en:Panama Canal',
    'Luwr w Paryżu': 'en:Louvre Pyramid', 'Wawel w Krakowie': 'en:Wawel Castle', 'Kopalnia Soli w Wieliczce': 'en:Wieliczka Salt Mine',
    'Zamek w Malborku': 'en:Malbork Castle', 'Giewont w Tatrach': 'en:Giewont', 'Morskie Oko': 'en:Morskie Oko',
    'Rzeka Wisła': 'en:Vistula', 'Pustynia Sahara': 'en:Sahara', 'Las Amazoński': 'en:Amazon rainforest', 'Biegun Północny': 'en:North Pole',
    'Krzywa Wieża w Pizie': 'en:Leaning Tower of Pisa',
    // Zwierzęta
    'Niedźwiedź brunatny': 'en:Brown bear', 'Wilk szary': 'en:Wolf', 'Żubr puszczański': 'en:European bison', 'Bocian biały': 'en:White stork',
    'Orzeł bielik': 'en:White-tailed eagle', 'Królik europejski': 'en:European rabbit', 'Lis rudy': 'en:Red fox', 'Ryś euroazjatycki': 'en:Eurasian lynx',
    'Delfin butlonosy': 'en:Common bottlenose dolphin', 'Płetwal błękitny': 'en:Blue whale', 'Słoń afrykański': 'en:African bush elephant',
    'Żyrafa sawannowa': 'en:Giraffe', 'Kangur rudy': 'en:Red kangaroo', 'Koala australijski': 'en:Koala', 'Panda wielka': 'en:Giant panda',
    'Kameleon jemeński': 'en:Veiled chameleon', 'Żmija zygzakowata': 'en:Vipera berus', 'Sowa pójdźka': 'en:Little owl',
    'Pingwin cesarski': 'en:Emperor penguin', 'Foka szara': 'en:Grey seal',
    // Zawody
    'Strażak': 'en:Firefighter', 'Policjant': 'en:Police officer', 'Lekarz chirurg': 'en:Surgeon', 'Nauczyciel matematyki': 'en:Teacher',
    'Pilot samolotu': 'en:Aircraft pilot', 'Marynarz': 'en:Sailor', 'Architekt wnętrz': 'en:Interior design', 'Programista komputerowy': 'en:Programmer',
    'Kucharz szef kuchni': 'en:Chef', 'Mechanik samochodowy': 'en:Auto mechanic', 'Kosmonauta': 'en:Astronaut', 'Dentysta': 'en:Dentist',
    'Fryzjer stylista': 'en:Hairdresser', 'Aktor teatralny': 'en:Acting', 'Prawnik adwokat': 'en:Lawyer', 'Fotograf ślubny': 'en:Wedding photography',
    'Dziennikarz śledczy': 'en:Journalist', 'Weterynarz': 'en:Veterinarian', 'Górnik w kopalni': 'en:Miner', 'Kierowca ciężarówki': 'en:Truck driver'
};

// Piosenki: zapytanie do Deezer (wykonawca + tytuł), żeby trafić w polski oryginał
const SONGS = {
    'Autobiografia': 'Perfect Autobiografia', 'Mniej niż zero': 'Lady Pank Mniej niż zero', 'Wehikuł czasu': 'Dżem Wehikuł czasu',
    'Cykady na Cykladach': 'Maanam Cykady na Cykladach', 'Dni których nie znamy': 'Marek Grechuta Dni których nie znamy',
    'Biała armia': 'Bajm Biała armia', 'Kryzysowa narzeczona': 'Lady Pank Kryzysowa narzeczona', 'Jolka Jolka pamiętasz': 'Budka Suflera Jolka Jolka pamiętasz',
    'Sen o Warszawie': 'Czesław Niemen Sen o Warszawie', 'Prawy do lewego': 'Kayah Bregović Prawy do lewego', 'Przez twe oczy zielone': 'Akcent Przez twe oczy zielone',
    'Małomiasteczkowy': 'Dawid Podsiadło Małomiasteczkowy', 'Początek': 'Męskie Granie Orkiestra Początek', 'Czerwone korale': 'Brathanki Czerwone korale',
    'Boso': 'Zakopower Boso', 'Zegarmistrz światła': 'Tadeusz Woźniak Zegarmistrz światła', 'Nie pytaj o Polskę': 'Obywatel GC Nie pytaj o Polskę',
    'Arahja': 'Kult Arahja', 'Baranek': 'Kult Baranek', 'Konik na biegunach': 'Urszula Konik na biegunach'
};

const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// Pobranie z ponowieniami: Wikimedia przy zbyt szybkich zapytaniach odpowiada 429 (czekamy wg Retry-After)
function fetchRaw(url, redirects = 0) {
    return new Promise((resolve, reject) => {
        https.get(url, { headers: { 'User-Agent': UA } }, res => {
            if ([301, 302, 303, 307].includes(res.statusCode) && redirects < 5) { res.resume(); return fetchRaw(res.headers.location, redirects + 1).then(resolve, reject); }
            if (res.statusCode !== 200) {
                res.resume();
                return reject(Object.assign(new Error(`HTTP ${res.statusCode}`), { status: res.statusCode, retryAfter: parseInt(res.headers['retry-after']) || 0 }));
            }
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => resolve({ buf: Buffer.concat(chunks), type: res.headers['content-type'] || '' }));
        }).on('error', reject).setTimeout(20000, function () { this.destroy(new Error('timeout')); });
    });
}
async function withRetry(url) {
    for (let attempt = 0; ; attempt++) {
        try {
            return await fetchRaw(url);
        } catch (e) {
            if (attempt >= 5 || (e.status && e.status !== 429 && e.status < 500)) throw e;
            await sleep(Math.max(e.retryAfter * 1000, 3000 * 2 ** attempt));
        }
    }
}
const getJson = async (url) => JSON.parse((await withRetry(url)).buf.toString('utf8'));

// upload.wikimedia.org (oryginały) szybko blokuje (429, Retry-After 120 s), a thumb.wikimedia.org działa.
// Zamiast oryginału pobieramy więc standardową miniaturę 500 px; oryginał tylko gdy miniatury nie ma.
function wikimediaCandidates(url) {
    const clean = url.split('?')[0];
    const m = /^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/([^/]+)\/(?:thumb\/)?([0-9a-f])\/([0-9a-f]{2})\/([^/]+)/.exec(clean);
    if (!m) return [url];
    const [, project, a, ab, file] = m;
    const thumbName = /\.svg$/i.test(file) ? `${file}.png` : file;
    return [500, 330, 250].map(w => `https://thumb.wikimedia.org/wikipedia/${project}/thumb/${a}/${ab}/${file}/${w}px-${thumbName}`).concat(clean);
}
async function download(url) {
    let lastErr;
    for (const candidate of wikimediaCandidates(url)) {
        // bez długiego czekania: zablokowany host oryginałów pomijamy (hasło dostanie zdjęcie przy kolejnym uruchomieniu)
        try { return await fetchRaw(candidate); }
        catch (e) { lastErr = e; }
    }
    throw lastErr;
}

// Miniatura artykułu Wikipedii (licencja "any" — plakaty filmów i okładki gier są w en Wikipedii jako fair use)
async function wikiThumb(lang, title) {
    const u = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1&prop=pageimages|pageprops&piprop=thumbnail&pithumbsize=960&pilicense=any&ppprop=disambiguation&titles=${encodeURIComponent(title)}`;
    const j = await getJson(u);
    const p = j.query && j.query.pages && j.query.pages[0];
    if (!p || p.missing || (p.pageprops && 'disambiguation' in p.pageprops) || !p.thumbnail) return null;
    return { url: p.thumbnail.source, source: `${lang}:${p.title}` };
}
async function wikiSearch(lang, q) {
    const u = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=3&prop=pageimages|pageprops&piprop=thumbnail&pithumbsize=960&pilicense=any&ppprop=disambiguation`;
    const j = await getJson(u);
    const pages = ((j.query && j.query.pages) || []).sort((a, b) => a.index - b.index);
    const p = pages.find(x => x.thumbnail && !(x.pageprops && 'disambiguation' in x.pageprops));
    return p ? { url: p.thumbnail.source, source: `${lang}:${p.title} (wyszukiwanie)` } : null;
}
// Konkretny plik z Commons (miniatura 960 px; pobieranie i tak schodzi do standardowych 500 px)
async function commonsFile(title) {
    const j = await getJson(`https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2&prop=imageinfo&iiprop=url&iiurlwidth=960&titles=${encodeURIComponent(title)}`);
    const ii = j.query && j.query.pages && j.query.pages[0] && j.query.pages[0].imageinfo;
    return ii ? { url: ii[0].thumburl || ii[0].url, source: `commons:${title}` } : null;
}
async function deezerCover(q) {
    const j = await getJson(`https://api.deezer.com/search?limit=1&q=${encodeURIComponent(q)}`);
    const t = j.data && j.data[0];
    return t && t.album ? { url: t.album.cover_big || t.album.cover_medium, source: `deezer:${t.artist.name} – ${t.title}` } : null;
}

async function findImage(phrase, category) {
    if (NO_IMAGE.has(phrase)) return null;
    if (LOCAL[phrase]) return { local: LOCAL[phrase], source: 'lokalne' };
    if (COMMONS[phrase]) return commonsFile(COMMONS[phrase]);
    if (SONGS[phrase] || (CATEGORY_CFG[category] || {}).deezer) return deezerCover(SONGS[phrase] || phrase);
    if (phrase in HINTS) {
        if (HINTS[phrase] === null) return null; // świadomie bez zdjęcia
        const [lang, ...rest] = HINTS[phrase].split(':');
        return wikiThumb(lang, rest.join(':'));
    }
    const cfg = CATEGORY_CFG[category] || CATEGORY_CFG.default;
    for (const lang of cfg.langs) {
        const r = await wikiThumb(lang, phrase);
        if (r) return r;
    }
    for (const lang of cfg.langs) {
        const r = await wikiSearch(lang, `${phrase} ${cfg.suffix[lang] || ''}`.trim());
        if (r) return r;
    }
    return null;
}

const extFor = (type, url) => (/png/.test(type) ? '.png' : /webp/.test(type) ? '.webp' : /gif/.test(type) ? '.gif' : /\.png($|\?)/i.test(url) ? '.png' : '.jpg');

async function main() {
    fs.mkdirSync(IMG_DIR, { recursive: true });
    fs.mkdirSync(path.dirname(REPORT), { recursive: true });
    const haslaFile = fs.existsSync(path.join(HASLA_DIR, 'hasla.json')) ? path.join(HASLA_DIR, 'hasla.json') : path.join(HASLA_DIR, 'WZOR_HASLA.json');
    const hasla = JSON.parse(fs.readFileSync(haslaFile, 'utf8'));
    const report = {};
    const mapping = {}; // tekst hasła -> /img_cache/hasla/<plik>

    const jobs = [];
    for (const [cat, items] of Object.entries(hasla)) {
        if (cat.startsWith('The Floor') || SKIP_CATEGORIES.has(cat)) continue;
        for (const it of items) {
            const text = typeof it === 'string' ? it : it.text;
            if (NO_IMAGE.has(text)) continue;
            if (LOCAL[text]) { mapping[text] = LOCAL[text]; continue; }
            if (typeof it === 'object' && it.image && !FORCE) { mapping[text] = it.image; continue; }
            jobs.push({ cat, text });
        }
    }

    let done = 0, ok = 0;
    const worker = async () => {
        while (jobs.length) {
            const { cat, text } = jobs.shift();
            try {
                const found = await findImage(text, cat);
                if (found && found.local) {
                    mapping[text] = found.local;
                    report[text] = { category: cat, source: found.source, file: found.local };
                    ok++;
                } else if (found) {
                    const { buf, type } = await download(found.url);
                    const file = slug(text) + extFor(type, found.url);
                    fs.writeFileSync(path.join(IMG_DIR, file), buf);
                    mapping[text] = `/img_cache/hasla/${file}`;
                    report[text] = { category: cat, source: found.source, file };
                    ok++;
                } else {
                    report[text] = { category: cat, source: null };
                }
            } catch (e) {
                report[text] = { category: cat, error: e.message };
            }
            if (++done % 10 === 0) { saveAll(); console.log(`  ${done}/${total} haseł (zapisano postęp)`); }
            await sleep(150);
        }
    };

    // Zapis: hasło ze zdjęciem -> {text, image}; pozostałe bez zmian (co 10 haseł, żeby przerwanie nie traciło postępu)
    function saveAll() {
        const apply = (data) => {
            for (const [cat, items] of Object.entries(data)) {
                if (cat.startsWith('The Floor')) continue;
                data[cat] = items.map(it => {
                    const text = typeof it === 'string' ? it : it.text;
                    // Odrzucone przy przeglądzie / kategorie bez zdjęć -> z powrotem zwykły tekst
                    if (NO_IMAGE.has(text) || SKIP_CATEGORIES.has(cat)) return text;
                    return mapping[text] ? { text, image: mapping[text] } : it;
                });
            }
            return data;
        };
        for (const f of ['hasla.json', 'WZOR_HASLA.json']) {
            const p = path.join(HASLA_DIR, f);
            if (fs.existsSync(p)) fs.writeFileSync(p, JSON.stringify(apply(JSON.parse(fs.readFileSync(p, 'utf8'))), null, 4), 'utf8');
        }
        fs.writeFileSync(REPORT, JSON.stringify(report, null, 2), 'utf8');
    }

    const total = jobs.length;
    await Promise.all([worker(), worker(), worker()]); // 3 wątki — serwer miniatur Wikimedia to wytrzymuje
    saveAll();

    // Usuń z dysku pliki, do których żadne hasło już się nie odwołuje (odrzucone przy przeglądzie)
    const used = new Set(Object.values(mapping).filter(u => u.startsWith('/img_cache/hasla/')).map(u => u.replace('/img_cache/hasla/', '')));
    const removed = fs.readdirSync(IMG_DIR).filter(f => !used.has(f));
    removed.forEach(f => fs.unlinkSync(path.join(IMG_DIR, f)));
    if (removed.length) console.log(`Usunięto ${removed.length} nieużywanych plików z content/obrazki-pytan/hasla`);
    const failed = Object.entries(report).filter(([, r]) => !r.file);
    console.log(`[OK] Pobrano ${ok} nowych zdjęć. Bez zdjęcia: ${failed.length}${failed.length ? ' — ' + failed.map(([t, r]) => t + (r.error ? ` (${r.error})` : '')).join(', ') : ''}`);
    console.log(`Raport: ${path.relative(ROOT, REPORT)}`);
}

main().catch(e => { console.error(e); process.exit(1); });
