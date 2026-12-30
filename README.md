# dwight-tracker

http://denvro.github.io/dwight-tracker

## Een reis toevoegen

1. Zet het GPX-bestand in de map `gpx`.
2. Voeg een blok toe aan `reizen.json`:

```json
{
  "titel": "",
  "datum": "juni 2025",
  "gpxBestand": "gpx/...",
  "info": {
    "Weer": "",
    "Opmerkingen": ""
  }
}
```

- `datum`: het jaartal hierin bepaalt onder welk jaar de reis staat.
- `info`: extra velden mag je zelf verzinnen; ze verschijnen bij de reis.
- Afstand, hoogste punt, rijdagen en het hoogteprofiel komen uit het GPX-bestand. De velden `Afstand`, `Hoogteverschil` en `Duur` in `info` worden daarom niet getoond.

### Aanrijroutes

Ritten naar en van het gebied komen als dunne donkergrijze stippellijn op de kaart en tellen niet mee in de kilometers:

```json
"gpxBestand": "gpx/balkan.gpx",
"aanrijroutes": ["gpx/balkan-heen.gpx", "gpx/balkan-terug.gpx"]
```

### Landen

Een reis door meerdere landen kun je per land laten bekijken. Geef per land de eerste en laatste rijdag op, met de dagnummers die je op de kaart ziet:

```json
"landen": [
  { "naam": "Italië", "dagen": [1, 10] },
  { "naam": "Griekenland", "dagen": [11, 16] }
]
```

### Bergpassen

`passen.py` zoekt in OpenStreetMap op langs welke bergpassen een reis komt en zet ze in `passen.json`. Voer het uit nadat je een reis hebt toegevoegd:

```bash
py passen.py
```

Met `py passen.py --alles` worden alle reizen opnieuw opgezocht. Je kunt `passen.json` ook met de hand aanvullen of opschonen.

Bij de sabbatical zijn `sabbatical_2025_overtocht.gpx` en `sabbatical_2025_niet_opgenomen.gpx` geschetst, niet opgenomen. Haal ze uit `aanrijroutes` als je ze niet wilt tonen.

## De kaart

De pagina gebruikt [MapLibre GL JS](https://maplibre.org). Kleuren en zoomniveaus stel je in in `kaart.js`.

- `kaart/`: land, grenzen, reliëf en namen van landen, eilanden, meren en bekende bergen, gemaakt van [Natural Earth](https://www.naturalearthdata.com) (publiek domein)
- [Mapterhorn](https://mapterhorn.com): reliëf bij inzoomen
- [OpenFreeMap](https://openfreemap.org): wegen, dorpen, water, passen en bergtoppen op detailniveau
- Esri World Imagery: satellietbeeld

## Lokaal bekijken

```bash
py -m http.server 8000
```

Open daarna http://localhost:8000.
