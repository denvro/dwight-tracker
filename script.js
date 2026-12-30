// script.js

const STIP_TOT = 36;                    // kleiner dan 36 pixels op het scherm = stip in plaats van lijn
const DETAIL_NA = 3.5;                  // zoveel zoomniveaus na de overgang naar een lijn verschijnen dagen en passen
const NIEUWE_DAG_NA = 5 * 3600 * 1000;  // pauze van 5 uur of langer = nieuwe rijdag
const RIJDAG_VANAF = 3;                 // minder dan 3 km op een dag = stilgestaan, telt niet als rijdag
const GAT_IN_OPNAME = 1000;             // sprong van meer dan 1 km = niet opgenomen ...
const TUNNEL = 10 * 60 * 1000;          // ... behalve als het binnen 10 minuten was: dan was het een tunnel of slecht signaal

// Deze velden meet de pagina zelf uit het GPX-bestand
const GEMETEN_VELDEN = ['Afstand', 'Hoogteverschil', 'Duur'];

const rustig = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobiel = window.matchMedia('(max-width: 768px)').matches;
const getal = n => Math.round(n).toLocaleString('nl-NL');

// ===================================
// GPX lezen
// ===================================

function mediaan(waarden) {
    const s = [...waarden].sort((a, b) => a - b);
    return s[s.length >> 1];
}

function leesGpx(tekst) {
    const xml = new DOMParser().parseFromString(tekst, 'text/xml');
    const punten = [];
    const blokken = [];                 // aaneengesloten stukken tussen twee lange pauzes
    let km = 0;
    let vorige = null;

    for (const segment of xml.getElementsByTagName('trkseg')) {
        let begin = true;
        for (const trkpt of segment.getElementsByTagName('trkpt')) {
            const ele = trkpt.getElementsByTagName('ele')[0];
            const time = trkpt.getElementsByTagName('time')[0];
            const p = {
                plek: new maplibregl.LngLat(+trkpt.getAttribute('lon'), +trkpt.getAttribute('lat')),
                hoogte: ele ? parseFloat(ele.textContent) : null,
                tijd: time ? Date.parse(time.textContent) : null
            };
            if (vorige) {
                const meters = vorige.plek.distanceTo(p.plek);
                p.gat = meters > GAT_IN_OPNAME && !(p.tijd && vorige.tijd && p.tijd - vorige.tijd < TUNNEL);
                if (!p.gat) km += meters / 1000;
            }
            p.km = km;
            if (!vorige || (p.tijd && vorige.tijd && p.tijd - vorige.tijd > NIEUWE_DAG_NA)) blokken.push([]);
            blokken[blokken.length - 1].push(p);

            p.nieuweLijn = begin || p.gat;
            begin = false;
            punten.push(p);
            vorige = p;
        }
    }
    if (!punten.length) throw new Error('geen track in dit bestand');

    const gereden = blok => blok[blok.length - 1].km - blok[0].km >= RIJDAG_VANAF;
    const dagStart = blokken.filter(gereden).map(blok => blok[0]);
    if (!dagStart.length) dagStart.push(punten[0]);
    let dag = 0;
    for (const blok of blokken) {
        if (blok[0] === dagStart[dag]) dag++;
        blok.forEach(p => { p.dag = Math.max(1, dag); });
    }

    // GPS-hoogtes bevatten flinke uitschieters: middel ze weg over ongeveer 800 meter
    const heeftHoogte = punten.every(p => p.hoogte !== null);
    if (heeftHoogte) {
        const half = Math.min(20, Math.round(0.4 / (km / punten.length)) || 0);
        const ruw = punten.map(p => p.hoogte);
        punten.forEach((p, i) => { p.hoogte = mediaan(ruw.slice(Math.max(0, i - half), i + half + 1)); });
    }

    return stukVan({ punten, dagStart, heeftHoogte, heeftTijd: punten.some(p => p.tijd) }, 1, Infinity);
}

// Een deel van de reis, van dag tot en met dag. De hele reis is ook zo'n stuk.
function stukVan(gpx, vanDag, totDag) {
    const punten = gpx.punten.filter(p => p.dag >= vanDag && p.dag <= totDag);
    if (!punten.length) return null;
    const lijnen = [];
    for (const p of punten) {
        if (p.nieuweLijn || !lijnen.length) lijnen.push([]);
        lijnen[lijnen.length - 1].push([p.plek.lng, p.plek.lat]);
    }
    return {
        punten,
        lijnen: lijnen.filter(l => l.length > 1),
        dagStart: gpx.dagStart.filter(p => p.dag >= vanDag && p.dag <= totDag),
        beginKm: punten[0].km,
        km: punten[punten.length - 1].km - punten[0].km,
        heeftHoogte: gpx.heeftHoogte,
        heeftTijd: gpx.heeftTijd,
        top: gpx.heeftHoogte ? punten.reduce((a, b) => (b.hoogte > a.hoogte ? b : a)) : null
    };
}

// ===================================
// Lijst met reizen
// ===================================

function el(tag, klasse, tekst) {
    const e = document.createElement(tag);
    if (klasse) e.className = klasse;
    if (tekst !== undefined) e.textContent = tekst;
    return e;
}

const jaarVan = reis => (/\d{4}/.exec(reis.datum) || ['Zonder jaartal'])[0];

function maakLijst(reizen) {
    const houder = document.getElementById('reizen');
    const jaren = [...new Set(reizen.map(jaarVan))].sort().reverse();

    for (const jaar of jaren) {
        const lijst = el('ul', 'lijst');
        for (const reis of reizen.filter(r => jaarVan(r) === jaar)) {
            const rij = el('li', 'reis');
            const knop = el('button', 'reis-knop');
            knop.type = 'button';
            knop.setAttribute('aria-expanded', 'false');
            reis.kmLabel = el('span', 'reis-km');
            knop.append(el('span', 'reis-titel', reis.titel), reis.kmLabel, el('span', 'reis-datum', reis.datum));

            reis.profiel = el('div', 'profiel');
            reis.aflezing = el('p', 'aflezing');
            reis.details = el('div', 'details');
            rij.append(knop, reis.profiel, reis.aflezing, reis.details);

            rij.addEventListener('click', e => {
                if (gekozen !== reis) kies(reis);
                else if (e.target.closest('.reis-knop')) kies(null);
            });
            reis.rij = rij;
            reis.knop = knop;
            lijst.append(rij);
        }
        houder.append(el('h2', 'jaar', jaar), lijst);
    }
}

function vulDetails(reis) {
    const info = reis.info || {};
    if (info.Opmerkingen) reis.details.append(el('p', '', info.Opmerkingen));
    reis.feiten = el('dl');
    reis.details.append(reis.feiten);
    if (!reis.landen.length) return;

    // Knoppen om de reis per land te bekijken
    reis.details.append(el('h3', 'landen-kop', 'Landen'));
    const lijst = el('div', 'landen');
    for (const land of [null, ...reis.landen]) {
        const knop = el('button', 'land-knop');
        knop.type = 'button';
        knop.append(el('span', '', land ? land.naam : 'Hele reis'), el('span', '', `${getal((land ? land.gpx : reis.gpx).km)} km`));
        knop.addEventListener('click', () => kies(reis, land));
        lijst.append(knop);
        if (land) land.knop = knop; else reis.heleReisKnop = knop;
    }
    reis.details.append(lijst);
}

// Feiten van wat er nu getoond wordt: de hele reis of één land
function vulFeiten(reis, stuk) {
    const feiten = [];
    if (stuk.top) feiten.push(['Hoogste punt', `${getal(stuk.top.hoogte)} m`]);
    if (stuk.heeftTijd) {
        const n = stuk.dagStart.length;
        const welke = stuk === reis.gpx || !n ? '' : ` (dag ${stuk.dagStart[0].dag}${n > 1 ? ` t/m ${stuk.dagStart[n - 1].dag}` : ''})`;
        feiten.push(['Rijdagen', n + welke]);
    }
    for (const [naam, waarde] of Object.entries(reis.info || {})) {
        if (waarde && naam !== 'Opmerkingen' && !GEMETEN_VELDEN.includes(naam)) feiten.push([naam, waarde]);
    }
    reis.feiten.replaceChildren(...feiten.flatMap(([naam, waarde]) => [el('dt', '', naam), el('dd', '', waarde)]));
}

// ===================================
// Hoogteprofiel
// Alle reizen delen dezelfde hoogteschaal en hoogtekleuren, zodat je ze kunt vergelijken
// ===================================

const HOOGTEKLEUREN = [[0, '#6f9f6a'], [600, '#a9bd74'], [1200, '#dcc981'], [1800, '#c4935a'], [2400, '#93705c'], [3000, '#a9a7ab'], [3600, '#e3e7ea']];

let maxHoogte = 1000;

function tekenProfiel(reis, stuk) {
    reis.getoond = stuk;
    vulFeiten(reis, stuk);
    const { punten, km, beginKm, dagStart, heeftHoogte, top } = stuk;
    if (!heeftHoogte || !km) return;

    const nr = reizen.indexOf(reis);
    const deel = p => (p.km - beginKm) / km;

    const B = 1000, H = 100;
    const y = h => H - (Math.max(0, h) / maxHoogte) * H;
    const stap = Math.max(1, Math.floor(punten.length / 500));
    const pad = punten.filter((p, i) => i % stap === 0 || i === punten.length - 1 || p === top)
        .map(p => `${(deel(p) * B).toFixed(1)},${y(p.hoogte).toFixed(1)}`).join(' L');
    const stops = HOOGTEKLEUREN
        .map(([h, kleur]) => `<stop offset="${h / 3600}" stop-color="${kleur}"/>`).join('');

    reis.profiel.innerHTML = `
        <svg viewBox="0 0 ${B} ${H}" preserveAspectRatio="none" role="img" aria-label="Hoogteprofiel, hoogste punt ${getal(top.hoogte)} meter">
            <defs><linearGradient id="hoogte${nr}" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${H}" y2="${H - 3600 / maxHoogte * H}">${stops}</linearGradient></defs>
            <path class="vlak" fill="url(#hoogte${nr})" d="M0,${H} L${pad} L${B},${H} Z"/>
            <path class="rand" d="M${pad}"/>
        </svg>`;

    // Bij lange reizen niet elke dag tekenen, maar alleen waar het nummer past
    let laatste = 0;
    dagStart.slice(1).forEach(p => {
        if (deel(p) - laatste < 0.07) return;
        laatste = deel(p);
        const streep = el('div', 'dag-streep');
        streep.style.left = `${deel(p) * 100}%`;
        streep.append(el('span', '', p.dag));
        reis.profiel.append(streep);
    });

    reis.wijzer = el('div', 'wijzer');
    reis.profiel.append(reis.wijzer);
    reis.aflezing.textContent = UITLEG;
}

const UITLEG = 'Beweeg over het profiel om de plek op de kaart te zien.';

function volgProfiel(reis) {
    const volg = e => {
        if (gekozen !== reis || !reis.wijzer) return;
        const { punten, km, beginKm } = reis.getoond;
        const vak = reis.profiel.getBoundingClientRect();
        const deel = Math.min(1, Math.max(0, (e.clientX - vak.left) / vak.width));
        const p = puntOp(punten, beginKm + deel * km);
        reis.wijzer.style.left = `${deel * 100}%`;
        reis.wijzer.classList.add('actief');
        wijzerOpKaart.setLngLat(p.plek).addTo(map);
        reis.aflezing.textContent = `Dag ${p.dag}, km ${getal(p.km - beginKm)}, ${getal(p.hoogte)} m hoog`;
    };
    reis.profiel.addEventListener('pointermove', volg);
    reis.profiel.addEventListener('pointerdown', volg);
    reis.profiel.addEventListener('pointerleave', () => stopVolgen(reis));
}

function stopVolgen(reis) {
    wijzerOpKaart.remove();
    if (!reis.wijzer) return;
    reis.wijzer.classList.remove('actief');
    reis.aflezing.textContent = UITLEG;
}

function puntOp(punten, km) {
    let a = 0, b = punten.length - 1;
    while (a < b) {
        const m = (a + b) >> 1;
        if (punten[m].km < km) a = m + 1; else b = m;
    }
    return punten[a];
}

// ===================================
// Routes op de kaart
// ===================================

let reizen = [];
let gekozen = null;
let gekozenLand = null;

const wijzerOpKaart = new maplibregl.Marker({ element: el('div', 'plek-marker') });

const kader = lijnen => lijnen.flat().reduce((k, p) => k.extend(p), new maplibregl.LngLatBounds());

// Vanaf welk zoomniveau is de route groot genoeg om als lijn te tekenen?
function lijnVanaf(grenzen) {
    const a = maplibregl.MercatorCoordinate.fromLngLat(grenzen.getSouthWest());
    const b = maplibregl.MercatorCoordinate.fromLngLat(grenzen.getNorthEast());
    const grootte = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y), 1e-7);
    return Math.ceil(Math.log2(STIP_TOT / (grootte * 512)) * 2) / 2;
}

// Vloeiende versie van de route voor één zoomniveau: bochten die daar maar een paar
// pixels groot zijn, verdwijnen. Elke rijdag apart, zodat de dagnummers op de lijn blijven.
const VOLLEDIG = 10;                    // vanaf dit zoomniveau zie je de track zoals hij is opgenomen
const EERSTE_NIVEAU = 3;

function vloeiend(gpx, niveau) {
    const schaal = 512 * 2 ** niveau;   // wereldbreedte in pixels
    const naarPixels = ({ plek: { lng, lat } }) => [
        (lng + 180) / 360 * schaal,
        (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * schaal
    ];
    const naarGraden = ([x, y]) => [
        x / schaal * 360 - 180,
        Math.atan(Math.sinh(Math.PI * (1 - 2 * y / schaal))) * 180 / Math.PI
    ];

    // Knip in stukken: per dag, en bij gaten die op dit niveau zichtbaar zijn
    const stukken = [];
    let vorige = null, vorigeDag = 0;
    for (const p of gpx.punten) {
        const q = naarPixels(p);
        const gat = !vorige || (p.gat && Math.hypot(q[0] - vorige[0], q[1] - vorige[1]) > 8);
        if (gat) stukken.push([q]);
        else if (p.dag !== vorigeDag) stukken.push([vorige, q]);
        else stukken[stukken.length - 1].push(q);
        vorige = q;
        vorigeDag = p.dag;
    }
    return stukken.map(stuk => gladstrijken(stuk).map(naarGraden)).filter(l => l.length > 1);
}

function gladstrijken(stuk) {
    // Punten op gelijke afstand (1 pixel)
    const pad = [stuk[0]];
    let rest = 0;
    for (let i = 1; i < stuk.length; i++) {
        const [ax, ay] = stuk[i - 1], [bx, by] = stuk[i];
        const lengte = Math.hypot(bx - ax, by - ay);
        for (let d = 1 - rest; d <= lengte; d += 1) pad.push([ax + (bx - ax) * d / lengte, ay + (by - ay) * d / lengte]);
        rest = (rest + lengte) % 1;
    }
    pad.push(stuk[stuk.length - 1]);

    // Gewogen gemiddelde over de buren; begin en eind blijven op hun plek
    const n = pad.length - 1, BEREIK = 12, SIGMA = 4;
    const op = (i, as) => i < 0 ? 2 * pad[0][as] - pad[Math.min(n, -i)][as]
        : i > n ? 2 * pad[n][as] - pad[Math.max(0, 2 * n - i)][as] : pad[i][as];
    const uit = [];
    for (let i = 0; i <= n; i++) {
        let x = 0, y = 0, som = 0;
        for (let j = -BEREIK; j <= BEREIK; j++) {
            const g = Math.exp(-j * j / (2 * SIGMA * SIGMA));
            x += g * op(i + j, 0); y += g * op(i + j, 1); som += g;
        }
        uit.push([x / som, y / som]);
    }
    return uit;
}

// Laat iets in- of uitfaden rond het zoomniveau waarop een reis van stip naar lijn gaat
function rondOvergang(voor, na, grens = 'vanaf') {
    const stops = [];
    for (let z = 1; z <= 14; z += 0.5) stops.push(z, ['case', ['>=', z, ['get', grens]], na, voor]);
    return ['interpolate', ['linear'], ['zoom'], ...stops];
}

const staat = (naam, ja, nee) => ['case', ['boolean', ['feature-state', naam], false], ja, nee];

function tekenRoutes() {
    const lijnen = [], stippen = [], dagen = [], passen = [];
    reizen.forEach((reis, nr) => {
        if (!reis.gpx) return;
        reis.grenzen = kader(reis.gpx.lijnen);
        const vanaf = lijnVanaf(reis.grenzen);
        const naamTot = Math.max(vanaf + 2, 6.5);
        const eigenschappen = { nr, vanaf, naamTot, titel: reis.titel };
        // Elk land is een eigen lijn, zodat je het apart kunt laten oplichten
        reis.stukken = reis.landen.length ? reis.landen.map((land, i) => ({ id: nr * 100 + i, land, gpx: land.gpx })) : [{ id: nr * 100, land: null, gpx: reis.gpx }];
        const voegToe = (gpx, extra) => {
            for (let niveau = EERSTE_NIVEAU; niveau <= VOLLEDIG; niveau++) {
                const coordinates = niveau === VOLLEDIG ? gpx.lijnen : vloeiend(gpx, niveau);
                lijnen.push({ type: 'Feature', properties: { ...extra, niveau }, geometry: { type: 'MultiLineString', coordinates } });
            }
        };
        reis.stukken.forEach(({ id, gpx }) => voegToe(gpx, { ...eigenschappen, id }));
        const midden = puntOp(reis.gpx.punten, reis.gpx.km / 2).plek;
        stippen.push({ type: 'Feature', properties: eigenschappen, geometry: { type: 'Point', coordinates: midden.toArray() } });

        const punt = (plek, extra) => ({
            type: 'Feature',
            properties: { nr, detailVanaf: Math.round(vanaf + DETAIL_NA), ...extra },
            geometry: { type: 'Point', coordinates: plek }
        });
        const { dagStart, punten } = reis.gpx;
        dagen.push(punt(punten[punten.length - 1].plek.toArray(), { icoon: 'einde', volgorde: 0, dag: punten[punten.length - 1].dag }));
        dagStart.forEach((p, i) => {
            const icoon = `dag-${i + 1}`;
            if (!map.hasImage(icoon)) map.addImage(icoon, dagSymbool(String(i + 1)), { pixelRatio: 2 });
            dagen.push(punt(p.plek.toArray(), { icoon, volgorde: i + 1, dag: i + 1 }));
        });
        // Passen die je gereden hebt (gemaakt met passen.py)
        for (const p of reis.passen || []) {
            const plek = new maplibregl.LngLat(p.lon, p.lat);
            let dag = 1, dichtst = Infinity;
            for (let i = 0; i < punten.length; i += 3) {
                const d = Math.hypot(punten[i].plek.lng - plek.lng, punten[i].plek.lat - plek.lat);
                if (d < dichtst) { dichtst = d; dag = punten[i].dag; }
            }
            passen.push(punt([p.lon, p.lat], { dag, tekst: p.hoogte ? `${p.naam}\n${getal(p.hoogte)} m` : p.naam, hoogte: p.hoogte || 0 }));
        }

        (reis.aanrij || []).forEach(gpx => voegToe(gpx, { nr, id: nr * 100 + 99, aanrij: true, vanaf: lijnVanaf(kader(gpx.lijnen)) }));
    });

    const verzameling = features => ({ type: 'FeatureCollection', features });
    map.addSource('routes', { type: 'geojson', data: verzameling(lijnen), promoteId: 'id', maxzoom: 12 });
    map.addSource('stippen', { type: 'geojson', data: verzameling(stippen), promoteId: 'nr' });

    const rond = { 'line-cap': 'round', 'line-join': 'round' };
    const breedte = extra => ['interpolate', ['linear'], ['zoom'],
        3, staat('gekozen', 2.8 + extra, 2.2 + extra), 8, staat('gekozen', 4.2 + extra, 3 + extra), 13, staat('gekozen', 5.5 + extra, 4.5 + extra)];
    const ditNiveau = ['==', ['get', 'niveau'], ['max', EERSTE_NIVEAU, ['min', VOLLEDIG, ['floor', ['zoom']]]]];
    const eigen = ['all', ditNiveau, ['!', ['has', 'aanrij']]];
    const aanrij = ['all', ditNiveau, ['has', 'aanrij']];

    map.addLayer({
        id: 'aanrijroutes', type: 'line', source: 'routes', filter: aanrij, layout: { 'line-join': 'round' },
        paint: {
            'line-color': KLEUR.aanrijroute, 'line-width': verloop(3, 1.4, 8, 2, 13, 3), 'line-dasharray': [2.5, 2],
            'line-opacity': rondOvergang(0, staat('vaag', 0.25, 0.9))
        }
    }, 'dorpen');
    map.addLayer({
        id: 'routes-rand', type: 'line', source: 'routes', filter: eigen, layout: rond,
        paint: { 'line-color': '#fff', 'line-width': breedte(3), 'line-opacity': rondOvergang(0, staat('vaag', 0, 0.9)) }
    }, 'dorpen');
    map.addLayer({
        id: 'routes', type: 'line', source: 'routes', filter: eigen, layout: rond,
        paint: { 'line-color': KLEUR.route, 'line-width': breedte(0), 'line-opacity': rondOvergang(0, staat('vaag', 0.3, 1)) }
    }, 'dorpen');
    // Onzichtbaar en breed, zodat je een route makkelijk aanklikt
    map.addLayer({ id: 'routes-raak', type: 'line', source: 'routes', filter: eigen, paint: { 'line-width': 18, 'line-opacity': 0 } });

    map.addLayer({
        id: 'stippen', type: 'circle', source: 'stippen',
        paint: {
            'circle-radius': 6, 'circle-color': KLEUR.route, 'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
            'circle-opacity': rondOvergang(staat('vaag', 0.4, 1), 0), 'circle-stroke-opacity': rondOvergang(1, 0)
        }
    });
    map.addLayer({
        id: 'reisnamen', type: 'symbol', source: 'stippen',
        layout: {
            'text-field': ['get', 'titel'], 'text-font': LETTER_VET, 'text-size': 15,
            'text-variable-anchor': ['left', 'right', 'top', 'bottom'], 'text-radial-offset': 0.9, 'text-justify': 'auto', 'text-padding': 4
        },
        paint: {
            'text-color': KLEUR.inkt, 'text-halo-color': KLEUR.land, 'text-halo-width': 2,
            'text-opacity': rondOvergang(staat('gekozen', 0, staat('vaag', 0.4, 1)), 0, 'naamTot')
        }
    });

    map.addImage('einde', dagSymbool(''), { pixelRatio: 2 });
    map.addSource('dagen', { type: 'geojson', data: verzameling(dagen) });
    map.addSource('passen', { type: 'geojson', data: verzameling(passen) });
    map.addLayer({
        id: 'mijn-passen', type: 'symbol', source: 'passen',
        layout: {
            ...BERGNAAM, 'icon-image': 'pas', 'text-font': LETTER_VET, 'text-size': 14,
            'text-variable-anchor': ['bottom', 'left', 'right', 'top'],
            'text-field': ['get', 'tekst'], 'symbol-sort-key': ['-', 0, ['get', 'hoogte']]
        },
        paint: { ...BERGKLEUR, 'text-halo-width': 2 }
    });
    map.addLayer({
        id: 'dagen', type: 'symbol', source: 'dagen',
        layout: {
            // Nummers die elkaar zouden raken, wachten tot je verder inzoomt
            'icon-image': ['get', 'icoon'], 'icon-padding': 1, 'symbol-sort-key': ['get', 'volgorde']
        }
    });
    map.moveLayer('landen');
    toonDetails(null);
    zetLandnamen();

    map.on('click', e => {
        const raak = map.queryRenderedFeatures(e.point, { layers: ['stippen', 'reisnamen', 'dagen', 'routes-raak'] })[0];
        if (!raak) return;
        const reis = reizen[raak.properties.nr];
        // Eerste klik kiest de reis, een volgende klik het land
        const { id, dag } = raak.properties;
        const land = reis !== gekozen ? null : dag
            ? reis.landen.find(l => dag >= l.dagen[0] && dag <= l.dagen[1])
            : (reis.stukken.find(d => d.id === id) || {}).land;
        kies(reis, land || null);
    });
    for (const laag of ['stippen', 'reisnamen', 'dagen', 'routes-raak']) {
        map.on('mouseenter', laag, () => { map.getCanvas().style.cursor = 'pointer'; });
        map.on('mouseleave', laag, () => { map.getCanvas().style.cursor = ''; });
    }
}

// Zet elke landnaam op een plek in (of net naast) het land waar zo min mogelijk route loopt.
// De mogelijke plekken staan in kaart/namen.json.
async function zetLandnamen() {
    const namen = await fetch('kaart/namen.json').then(a => a.json());
    const punten = [];
    for (const reis of reizen.filter(r => r.gpx)) {
        for (const gpx of [reis.gpx, ...(reis.aanrij || [])]) {
            const stap = Math.max(1, Math.floor(gpx.punten.length / (gpx.km / 5 || 1)));
            for (let i = 0; i < gpx.punten.length; i += stap) punten.push(gpx.punten[i].plek);
        }
    }
    // In graden; een naam is breder dan hoog, dus afstand opzij telt minder mee
    const afstand = ([x, y], p) => Math.hypot((p.lng - x) * Math.cos(y * Math.PI / 180) * 0.45, p.lat - y);
    const GENOEG = 0.6;
    for (const f of namen.features) {
        if (!f.properties.plekken) continue;
        const midden = f.geometry.coordinates;
        const score = plek => {
            const vrij = punten.reduce((m, p) => Math.min(m, afstand(plek, p)), GENOEG);
            return vrij - 0.15 * Math.hypot(plek[0] - midden[0], plek[1] - midden[1]);
        };
        f.geometry.coordinates = [midden, ...f.properties.plekken].reduce((a, b) => (score(b) > score(a) ? b : a));
        delete f.properties.plekken;
    }
    map.getSource('namen').setData(namen);
}

// Dagnummers en gereden passen: van de gekozen reis altijd. Is er geen reis gekozen,
// dan van elke reis zodra je er ver genoeg op bent ingezoomd.
function toonDetails(reis, land) {
    const [van, tot] = land ? land.dagen : [1, 9999];
    const filter = reis
        ? ['all', ['==', ['get', 'nr'], reizen.indexOf(reis)], ['>=', ['get', 'dag'], van], ['<=', ['get', 'dag'], tot]]
        : ['>=', ['zoom'], ['get', 'detailVanaf']];
    map.setFilter('dagen', filter);
    map.setFilter('mijn-passen', filter);
}

function toon(grenzen, maxZoom, direct = false) {
    if (grenzen.isEmpty()) return;
    map.fitBounds(grenzen, { padding: mobiel ? { top: 60, bottom: 40, left: 36, right: 36 } : 64, maxZoom, duration: direct || rustig ? 0 : 1200 });
}

// Alle reizen samen: niet verder inzoomen dan Europa-niveau
const toonAlles = direct => toon(
    reizen.filter(r => r.gpx).reduce((k, r) => k.extend(r.grenzen), new maplibregl.LngLatBounds()), 4.6, direct);

function kies(reis, land = null, direct = false) {
    if (!map.getSource('routes') || (reis && !reis.gpx)) return;
    if (gekozen) stopVolgen(gekozen);
    const zelfdeReis = reis === gekozen;
    gekozen = reis;
    gekozenLand = land;

    reizen.forEach((r, nr) => {
        const actief = r === reis;
        r.rij.classList.toggle('gekozen', actief);
        r.knop.setAttribute('aria-expanded', actief);
        if (!r.gpx) return;

        const vaag = Boolean(reis) && !actief;
        map.setFeatureState({ source: 'stippen', id: nr }, { gekozen: actief, vaag });
        for (const stuk of r.stukken) {
            const licht = actief && (!land || stuk.land === land);
            map.setFeatureState({ source: 'routes', id: stuk.id }, { gekozen: licht, vaag: Boolean(reis) && !licht });
        }
        map.setFeatureState({ source: 'routes', id: nr * 100 + 99 }, { vaag: vaag || (actief && Boolean(land)) });

        const stuk = actief && land ? land.gpx : r.gpx;
        if (r.getoond !== stuk) tekenProfiel(r, stuk);
        if (r.heleReisKnop) {
            r.heleReisKnop.setAttribute('aria-pressed', !(actief && land));
            r.landen.forEach(l => l.knop.setAttribute('aria-pressed', actief && l === land));
        }
    });
    toonDetails(reis, land);
    document.getElementById('alles').hidden = !reis;

    if (reis) {
        toon(land ? kader(land.gpx.lijnen) : reis.grenzen, 12, direct);
        const inBeeld = land ? land.knop : zelfdeReis ? null : reis.rij;
        if (inBeeld) inBeeld.scrollIntoView({ block: 'nearest', behavior: rustig ? 'auto' : 'smooth' });
    } else {
        toonAlles(direct);
    }
    // Zet de keuze in het adres, zodat je er een link naar kunt delen
    const adres = reis && `#${reis.id}${land ? `/${encodeURIComponent(land.naam)}` : ''}`;
    history.replaceState(null, '', adres || location.pathname + location.search);
}

// ===================================
// Start
// ===================================

async function haalGpx(bestand) {
    const antwoord = await fetch(bestand);
    if (!antwoord.ok) throw new Error(`${bestand}: bestand niet gevonden`);
    try {
        return leesGpx(await antwoord.text());
    } catch (fout) {
        throw new Error(`${bestand}: ${fout.message}`);
    }
}

async function laadReis(reis) {
    try {
        reis.gpx = await haalGpx(reis.gpxBestand);
        reis.kmLabel.textContent = `${getal(reis.gpx.km)} km`;
        reis.landen = (reis.landen || [])
            .map(land => ({ ...land, gpx: stukVan(reis.gpx, land.dagen[0], land.dagen[1]) }))
            .filter(land => land.gpx);
        vulDetails(reis);
        volgProfiel(reis);
        reis.aanrij = await Promise.all((reis.aanrijroutes || []).map(haalGpx));
    } catch (fout) {
        console.error(fout);
        reis.rij.append(el('p', 'reis-fout', fout.message));
    }
}

async function start() {
    const totaal = document.getElementById('totaal');
    try {
        const antwoord = await fetch('reizen.json');
        reizen = (await antwoord.json()).filter(r => r.gpxBestand);
    } catch (fout) {
        console.error(fout);
        totaal.textContent = 'reizen.json kon niet worden gelezen. Controleer of het geldige JSON is.';
        return;
    }
    reizen.forEach(r => { r.id = r.gpxBestand.split('/').pop().replace(/\.gpx$/i, ''); });
    maakLijst(reizen);
    // passen.json is optioneel: zonder dat bestand werkt de rest gewoon
    const passen = await fetch('passen.json').then(a => (a.ok ? a.json() : {})).catch(() => ({}));
    reizen.forEach(r => { r.passen = (passen[r.gpxBestand] || {}).passen; });
    await Promise.all([kaartKlaar, ...reizen.map(laadReis)]);
    tekenRoutes();

    const geladen = reizen.filter(r => r.gpx);
    maxHoogte = Math.max(1000, ...geladen.filter(r => r.gpx.top).map(r => r.gpx.top.hoogte)) * 1.05;
    geladen.forEach(r => tekenProfiel(r, r.gpx));

    const km = geladen.reduce((som, r) => som + r.gpx.km, 0);
    totaal.textContent = `${geladen.length} ${geladen.length === 1 ? 'reis' : 'reizen'}, ${getal(km)} km opgenomen`;

    document.getElementById('alles').addEventListener('click', () => kies(null));
    document.addEventListener('keydown', e => { if (e.key === 'Escape' && gekozen) kies(gekozenLand ? gekozen : null); });

    const [linkReis, linkLand] = decodeURIComponent(location.hash.slice(1)).split('/');
    const uitLink = geladen.find(r => r.id === linkReis);
    if (uitLink) kies(uitLink, uitLink.landen.find(l => l.naam === linkLand) || null, true);
    else toonAlles(true);
}

start();
