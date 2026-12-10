# Vlaggen van de wereld

Een interactieve 3D-wereldbol waarop elk land is beschilderd met zijn eigen vlag.

- **Draaien** door te slepen, **zoomen** met scrollen of knijpen.
- **Klik op een land** voor een kaart met de vlag, hoofdstad, inwonertal, een korte intro en een link naar Wikipedia.
- **EN/NL-schakelaar** rechtsboven: Wikipedia-links, namen, intro's en alle tekst in het Engels of Nederlands.
- **Zoeken** op landnaam (Engels of Nederlands) en een knop voor een willekeurig land.

## Lokaal draaien

**Windows:** dubbelklik op `start.bat`. Er opent een venster en je browser toont de wereldbol.
Laat dat venster open zolang je hem gebruikt; sluit het om te stoppen.
Je kunt `start.bat` ook naar je bureaublad kopiëren. Het vindt de map dan zelf terug in
`%USERPROFILE%\Projects\flag-globe`.

**Andere systemen:** `python serve.py` (of `python -m http.server 8000` en dan <http://localhost:8000>).

Direct `index.html` openen werkt niet: browsers laden geen data- en scriptbestanden via `file://`.
`serve.py` start daarom een kleine webserver die alleen op je eigen computer bereikbaar is.

## Op een website zetten

Het is een volledig statische site: kopieer `index.html`, `app.js`, `data/` en `lib/` naar een webserver.
Er is geen backend nodig. Dat werkt bijvoorbeeld als *Static Site* op Render of met GitHub Pages.

## Mappen

| Pad | Inhoud |
| --- | --- |
| `index.html` | Pagina, opmaak en vaste teksten |
| `app.js` | De wereldbol (three.js), interactie, zoeken, taalwissel |
| `data/world.json` | Landsgrenzen, namen (EN/NL), Wikipedia-titels, hoofdstad, inwoners, intro's |
| `data/flags.json` | De vlaggen als SVG |
| `lib/` | three.js r170, OrbitControls, fat lines en earcut (ongewijzigd, alleen importpaden aangepast) |
| `start.bat`, `serve.py` | Starten met een dubbelklik (Windows) |
| `tools/build.mjs` | Bouwt `data/` opnieuw op uit de bronpakketten en `tools/meta.json` |
| `tools/meta.json` | Momentopname (december 2026) van Wikidata/Wikipedia: artikeltitels, hoofdsteden, inwoners, intro's |

### Data opnieuw bouwen

```bash
npm install
npm run build-data
```

## Keuzes

- Vlaggen houden hun eigen verhouding (maximaal 15% vervorming) en bedekken het land zoals een foto
  met "cover". Wat niet past, valt buiten het land. Bij vlaggen met een kanton of driehoek aan de stokzijde
  blijft dat deel zichtbaar (zie `FOCUS` in `app.js`).
- Verafgelegen delen van een land (Alaska, Frans-Guyana) krijgen hun eigen vlag.
- Noord-Cyprus valt onder Cyprus en Somaliland onder Somalië, volgens de ISO-norm die vlaggensets
  volgen. Kosovo heeft een eigen vlag. De betwiste Siachen-gletsjer is grijs en niet klikbaar.

## Bronnen en licenties

- Vlaggen: [flag-icons](https://github.com/lipis/flag-icons) (MIT)
- Grenzen: [Natural Earth](https://www.naturalearthdata.com/) via [world-atlas](https://github.com/topojson/world-atlas) (publiek domein / ISC)
- Teksten: Wikipedia (CC BY-SA 4.0), feiten van Wikidata (CC0)
- Code-bibliotheken: [three.js](https://threejs.org/) (MIT), [earcut](https://github.com/mapbox/earcut) (ISC)
