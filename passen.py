"""Zoekt bij elke reis de bergpassen waar je langs reed en zet ze in passen.json.

Gebruik:
    py passen.py            alleen reizen die nog niet zijn opgezocht
    py passen.py --alles    alle reizen opnieuw

De gegevens komen van OpenStreetMap, via de gratis Overpass-dienst.
"""
import json
import math
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date
from pathlib import Path
from statistics import median

MAP = Path(__file__).resolve().parent
UITVOER = MAP / "passen.json"
OVERPASS = "https://overpass-api.de/api/interpreter"
MAX_AFSTAND = 300        # meter tussen de route en de pas
MAX_HOOGTEVERSCHIL = 120  # meter; zo valt een pas hoog boven een tunnel af
PER_VRAAG = 40           # aantal vakjes per vraag aan Overpass
CEL = 0.25               # graden; de route wordt in vakjes van deze grootte opgevraagd


def lees_gpx(bestand):
    tekst = bestand.read_text(encoding="utf-8")
    punten = []
    for kenmerken, inhoud in re.findall(r"<trkpt\s([^>]*?)(?:/>|>(.*?)</trkpt>)", tekst, re.S):
        lat = float(re.search(r'lat="([^"]+)"', kenmerken)[1])
        lon = float(re.search(r'lon="([^"]+)"', kenmerken)[1])
        ele = re.search(r"<ele>\s*([^<\s]+)", inhoud)
        punten.append((lat, lon, float(ele[1]) if ele else None))
    return punten


def maak_vragen(punten):
    """Een lange route gaat in porties, zodat Overpass per vraag weinig werk heeft."""
    cellen = {(math.floor(lat / CEL), math.floor(lon / CEL)) for lat, lon, _ in punten}
    rand = 0.005
    delen = []
    for y, x in sorted(cellen):
        vak = f"({y * CEL - rand:.3f},{x * CEL - rand:.3f},{(y + 1) * CEL + rand:.3f},{(x + 1) * CEL + rand:.3f})"
        delen.append(f"node[name][mountain_pass=yes]{vak};node[name][natural=saddle]{vak};")
    return [f"[out:json][timeout:90];({''.join(delen[i:i + PER_VRAAG])});out;" for i in range(0, len(delen), PER_VRAAG)]


def zoek_passen(punten):
    knopen = {}
    for nr, vraag in enumerate(maak_vragen(punten)):
        if nr:
            time.sleep(10)
        for knoop in vraag_overpass(vraag):
            knopen[knoop["id"]] = knoop
    return langs_route(knopen.values(), punten)


def vraag_overpass(vraag):
    verzoek = urllib.request.Request(
        OVERPASS,
        data=urllib.parse.urlencode({"data": vraag}).encode(),
        headers={"User-Agent": "dwight-tracker (https://github.com/denvro/dwight-tracker)"},
    )
    with urllib.request.urlopen(verzoek, timeout=120) as antwoord:
        return json.load(antwoord)["elements"]


def getal(tekst):
    gevonden = re.match(r"\s*(\d+(?:\.\d+)?)", tekst or "")
    return round(float(gevonden[1])) if gevonden else None


def langs_route(knopen, punten):
    gevonden = {}
    for knoop in knopen:
        lat, lon, tags = knoop["lat"], knoop["lon"], knoop["tags"]
        kx, ky = 111320 * math.cos(math.radians(lat)), 110570
        afstanden = [math.hypot((p[1] - lon) * kx, (p[0] - lat) * ky) for p in punten]
        i = min(range(len(punten)), key=afstanden.__getitem__)
        if afstanden[i] > MAX_AFSTAND:
            continue
        hoogte = getal(tags.get("ele"))
        # GPS-hoogtes hebben uitschieters, dus neem het midden van de buren binnen 400 meter
        rond = [punten[j][2] for j in range(max(0, i - 20), min(len(punten), i + 21))
                if punten[j][2] is not None and abs(afstanden[j] - afstanden[i]) < 400]
        if hoogte and rond and abs(median(rond) - hoogte) > MAX_HOOGTEVERSCHIL:
            continue
        naam = tags.get("name:nl") or tags["name"]
        if naam not in gevonden or afstanden[i] < gevonden[naam][0]:
            gevonden[naam] = (afstanden[i], i, {"naam": naam, "hoogte": hoogte, "lat": round(lat, 5), "lon": round(lon, 5)})
    return [pas for _, _, pas in sorted(gevonden.values(), key=lambda v: v[1])]


def bewaar(alles):
    UITVOER.write_text(json.dumps(alles, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def main():
    opnieuw = "--alles" in sys.argv
    reizen = json.loads((MAP / "reizen.json").read_text(encoding="utf-8"))
    alles = json.loads(UITVOER.read_text(encoding="utf-8")) if UITVOER.exists() else {}
    te_doen = [r for r in reizen if r.get("gpxBestand") and (opnieuw or not alles.get(r["gpxBestand"], {}).get("bijgewerkt"))]
    if not te_doen:
        print("Alle reizen zijn al opgezocht. Gebruik --alles om ze te verversen.")
        return

    for nr, reis in enumerate(te_doen):
        bestand = reis["gpxBestand"]
        if not (MAP / bestand).exists():
            print(f"{reis['titel']}: {bestand} niet gevonden, overgeslagen")
            continue
        if nr:
            time.sleep(10)  # Overpass is gratis en gedeeld: rustig aan
        punten = lees_gpx(MAP / bestand)
        if not punten:
            print(f"{reis['titel']}: geen track in {bestand}, overgeslagen")
            continue
        try:
            passen = zoek_passen(punten)
        except (urllib.error.URLError, TimeoutError, ValueError, KeyError) as fout:
            sys.exit(f"{reis['titel']}: Overpass gaf geen bruikbaar antwoord ({fout}).\n"
                     "Wat al gevonden was, is bewaard. Probeer het over een kwartier opnieuw.")
        alles[bestand] = {"bijgewerkt": date.today().isoformat(), "passen": passen}
        bewaar(alles)
        print(f"{reis['titel']}: {len(passen)} passen")
        for pas in passen:
            print(f"  {pas['naam']}" + (f" ({pas['hoogte']} m)" if pas["hoogte"] else ""))


if __name__ == "__main__":
    main()
