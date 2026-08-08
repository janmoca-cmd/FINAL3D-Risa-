# Ríša: Block Adventure 3D – v2.4 MUSIC RETURN FIX

Navazuje na v2.3 GUIDED BUILD + VOICE.

## Opraveno
- `Ricardo Na Pláži` se po každém důležitém hlasovém dialogu spolehlivě vrátí.
- Při dialogu se MP3 na mobilu technicky nepauzuje. Hlasitost se stáhne na 0 a po domluvení se vrátí na 42 %.
  Tím se obejde blokování automatického `play()` v mobilních prohlížečích.
- Po kliknutí na HRÁT nejdřív krátce zazní hudba a až potom začne první hlas.
- Vyšší dvojitý skok zůstává funkční, ale hra už ho při použití nijak nehlásí ani nepípá.
- Tlačítko 🔊/🔇 má robustnější dotykové ovládání přes `pointerup`.

## Stavba domečku
Zůstává vedená ve 4 jasných krocích:
1. 9 kamenů – základ
2. 7 dřev – spodní stěny + otvor na dveře
3. 8 dřev – horní stěny
4. 9 hlín – střecha

Vždy svítí další žlutá kostka a správný materiál se zvýrazní v hotbaru.

## Spuštění ve Windows
1. Rozbal celý ZIP.
2. Neotvírej `index.html` dvojklikem.
3. Spusť `START_HRU.bat`.
4. Nech černé okno serveru otevřené.
5. V prohlížeči můžeš použít `TEST HLASŮ`.
6. Klikni `HRÁT 3D`.

## GitHub Pages
Obsah ZIPu nahraj do rootu repozitáře.
Settings → Pages → Deploy from a branch → main → /(root)
