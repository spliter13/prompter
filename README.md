# Prompter sterowany głosem

Teleprompter na telefon jako strona internetowa. Rozpoznawanie mowy działa w przeglądarce, dźwięk nie jest nigdzie wysyłany.

- `index.html`, `css/`, `js/`: strona, bez budowania i bez zależności
- `engine/`: silnik mowy Vosk i polski model (45 MB, pobierane raz)
- `lib/`: pdf.js, wczytywany tylko przy imporcie PDF
- `tools/`: skrypty, które tworzą `engine/`, oraz `build-sw.py`, który po każdej zmianie odświeża `sw.js`
- `manifest.webmanifest`, `sw.js`, `js/install.js`: ikona na ekranie telefonu i praca bez internetu
- `tests/`: `node --test tests/*.test.mjs`

Uruchomienie u siebie: dowolny serwer plików z HTTPS (przeglądarki dają mikrofon tylko na HTTPS i localhost), na przykład `python3 -m http.server` w tym folderze i adres `http://localhost:8000`.

Najważniejsze pliki: `js/commands.js` (polecenia), `js/follow.js` (śledzenie głosu), `js/player.js` (przewijanie), `js/prompter.js` (ekran promptera).

## Aplikacja Claude

Aplikacja Claude na telefon nie daje stronom mikrofonu ani kamery. `js/where.js` to rozpoznaje, a prompter jedzie tam stałym tempem, bez przycisków głosu i kamery.
