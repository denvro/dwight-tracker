// kaart.js
// De ondergrond. Wat je ziet hangt af van het zoomniveau:
//   Europa  (tot ~6): land, zee, grenzen, landnamen en zacht reliëf (Natural Earth, uit de map kaart/)
//   Regio   (6 tot 9): scherper reliëf (Mapterhorn), grotere plaatsen, eilanden, meren en bekende bergen
//   Detail  (vanaf 9): wegen, dorpen, rivieren, passen en bergtoppen (OpenFreeMap)

const KLEUR = {
    route: '#c4004f',
    aanrijroute: '#2f3d38',
    land: '#fafaf6',
    water: '#d2e1e8',
    waternaam: '#467a90',
    grens: '#a9b5b1',
    weg: '#c9cfca',
    berg: '#6b5237',
    inkt: '#17302a',
    zacht: '#566a63'
};

// Overpass wordt als webfont geladen; "SemiBold" vertelt MapLibre alleen het gewicht
const LETTER = ['Overpass Variable'];
const LETTER_VET = ['Overpass Variable SemiBold', 'Overpass Variable'];

const lokaal = pad => new URL(pad, location.href).href;
const verloop = (...stops) => ['interpolate', ['linear'], ['zoom'], ...stops];
const halo = { 'text-halo-color': KLEUR.land, 'text-halo-width': 1.6 };

const NAAM = ['coalesce', ['get', 'name:nl'], ['get', 'name:latin'], ['get', 'name']];
const MET_HOOGTE = ['case', ['has', 'ele'],
    ['concat', NAAM, '\n', ['number-format', ['get', 'ele'], { locale: 'nl-NL', 'max-fraction-digits': 0 }], ' m'], NAAM];
const BERGNAAM = {
    'text-font': LETTER, 'text-size': 13, 'text-line-height': 1.15, 'text-max-width': 9,
    'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.7, 'text-justify': 'auto'
};
const BERGKLEUR = { 'text-color': KLEUR.berg, ...halo };

const MEERNAAM = {
    'text-font': LETTER, 'text-size': 13, 'text-letter-spacing': 0.03, 'text-max-width': 7, 'text-padding': 2
};
const MEERKLEUR = { 'text-color': KLEUR.waternaam, 'text-halo-color': '#e6eff3', 'text-halo-width': 1.4 };

const stijl = {
    version: 8,
    sources: {
        relief: {
            type: 'image',
            url: lokaal('kaart/relief.webp'),
            coordinates: [[-26, 72.5], [50, 72.5], [50, 27], [-26, 27]]
        },
        hoogte: { type: 'raster-dem', url: 'https://tiles.mapterhorn.com/tilejson.json' },
        water: { type: 'geojson', data: lokaal('kaart/water.json'), attribution: 'Natural Earth' },
        grenzen: { type: 'geojson', data: lokaal('kaart/grenzen.json') },
        namen: { type: 'geojson', data: lokaal('kaart/namen.json') },
        osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
        satelliet: {
            type: 'raster',
            tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
            tileSize: 256,
            maxzoom: 18,
            attribution: 'Esri, Maxar, Earthstar Geographics'
        }
    },
    layers: [
        { id: 'land', type: 'background', paint: { 'background-color': KLEUR.land } },

        // Reliëf: getekende versie voor Europa, gaat bij inzoomen over in echte hoogtedata
        {
            id: 'relief', type: 'raster', source: 'relief', maxzoom: 8,
            paint: { 'raster-opacity': verloop(6, 1, 7.5, 0), 'raster-fade-duration': 0 }
        },
        {
            id: 'bergschaduw', type: 'hillshade', source: 'hoogte', minzoom: 6,
            paint: {
                'hillshade-exaggeration': verloop(6, 0, 7.5, 0.26, 11, 0.2),
                'hillshade-shadow-color': '#5f6f6b',
                'hillshade-highlight-color': '#ffffff',
                'hillshade-accent-color': '#8d9a96'
            }
        },

        // Water
        {
            id: 'zee', type: 'fill', source: 'water', filter: ['!', ['has', 'meer']],
            paint: { 'fill-color': KLEUR.water, 'fill-opacity': verloop(8.5, 1, 9.5, 0) }
        },
        {
            id: 'meren', type: 'fill', source: 'water', filter: ['has', 'meer'], minzoom: 4,
            paint: { 'fill-color': KLEUR.water, 'fill-opacity': verloop(4, 0, 4.5, 1, 8.5, 1, 9.5, 0) }
        },
        {
            id: 'osm-water', type: 'fill', source: 'osm', 'source-layer': 'water', minzoom: 8,
            paint: { 'fill-color': KLEUR.water, 'fill-opacity': verloop(8, 0, 8.5, 1) }
        },
        {
            id: 'rivieren', type: 'line', source: 'osm', 'source-layer': 'waterway', minzoom: 9,
            paint: { 'line-color': KLEUR.water, 'line-width': verloop(9, 0.8, 14, 2.5) }
        },

        { id: 'satelliet', type: 'raster', source: 'satelliet', layout: { visibility: 'none' } },

        {
            id: 'grenzen', type: 'line', source: 'grenzen',
            layout: { 'line-join': 'round' },
            paint: { 'line-color': KLEUR.grens, 'line-width': verloop(3, 0.7, 8, 1.4), 'line-opacity': verloop(8.5, 1, 9.5, 0) }
        },
        {
            id: 'osm-grenzen', type: 'line', source: 'osm', 'source-layer': 'boundary', minzoom: 8,
            filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
            layout: { 'line-join': 'round' },
            paint: { 'line-color': KLEUR.grens, 'line-width': 1.4, 'line-opacity': verloop(8.5, 0, 9.5, 1) }
        },

        // Wegen: pas op detailniveau en zonder contrast
        {
            id: 'wegen-klein', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 11.5,
            filter: ['match', ['get', 'class'], ['minor', 'service', 'track', 'path'], true, false],
            paint: {
                'line-color': KLEUR.weg,
                'line-width': verloop(11.5, 0.5, 16, 2.5),
                'line-opacity': verloop(11.5, 0, 12.5, 1)
            }
        },
        {
            id: 'wegen', type: 'line', source: 'osm', 'source-layer': 'transportation', minzoom: 8.5,
            filter: ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'], true, false],
            layout: { 'line-cap': 'round', 'line-join': 'round' },
            paint: {
                'line-color': KLEUR.weg,
                'line-width': verloop(
                    9, ['match', ['get', 'class'], ['motorway', 'trunk'], 1.6, 0.8],
                    15, ['match', ['get', 'class'], ['motorway', 'trunk'], 7, 4]
                ),
                'line-opacity': verloop(8.5, 0, 9.5, 1)
            }
        },

        // Namen (de routes komen onder 'dorpen')
        {
            id: 'eilanden', type: 'symbol', source: 'namen', minzoom: 4,
            filter: ['all', ['==', ['get', 'soort'], 'eiland'], ['>=', ['zoom'], ['get', 'van']], ['<', ['zoom'], ['get', 'tot']]],
            layout: {
                'text-field': ['get', 'naam'], 'text-font': LETTER, 'text-size': verloop(4, 12, 8, 16),
                'text-letter-spacing': 0.04, 'text-max-width': 7, 'symbol-sort-key': ['get', 'rang'], 'text-padding': 6
            },
            paint: { 'text-color': '#74837e', ...halo }
        },
        {
            id: 'eilanden-klein', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 8,
            filter: ['==', ['get', 'class'], 'island'],
            layout: {
                'text-field': NAAM, 'text-font': LETTER, 'text-size': 15,
                'text-letter-spacing': 0.04, 'text-max-width': 7, 'symbol-sort-key': ['get', 'rank'], 'text-padding': 10
            },
            paint: { 'text-color': '#74837e', ...halo }
        },

        // Bergen: bekende toppen op regioniveau, daarna passen en toppen uit OpenStreetMap
        {
            id: 'bergen', type: 'symbol', source: 'namen', minzoom: 6, maxzoom: 9,
            filter: ['all', ['==', ['get', 'soort'], 'top'], ['>=', ['zoom'], ['get', 'van']]],
            layout: { ...BERGNAAM, 'icon-image': 'top', 'text-field': ['get', 'naam'], 'symbol-sort-key': ['get', 'rang'] },
            paint: BERGKLEUR
        },
        {
            id: 'toppen', type: 'symbol', source: 'osm', 'source-layer': 'mountain_peak', minzoom: 9,
            filter: ['all',
                ['match', ['get', 'class'], ['peak', 'volcano'], true, false],
                ['has', 'name'],
                ['<=', ['get', 'rank'], ['step', ['zoom'], 1, 11, 2, 12, 3, 13, 9]]
            ],
            layout: { ...BERGNAAM, 'icon-image': 'top', 'text-field': MET_HOOGTE, 'symbol-sort-key': ['get', 'rank'], 'text-padding': 12 },
            paint: BERGKLEUR
        },
        {
            id: 'passen', type: 'symbol', source: 'osm', 'source-layer': 'mountain_peak', minzoom: 9,
            filter: ['all', ['==', ['get', 'class'], 'saddle'], ['has', 'name']],
            layout: { ...BERGNAAM, 'icon-image': 'pas', 'text-field': MET_HOOGTE, 'symbol-sort-key': ['get', 'rank'], 'text-padding': 8 },
            paint: BERGKLEUR
        },
        {
            id: 'dorpen', type: 'symbol', source: 'osm', 'source-layer': 'place', minzoom: 9,
            filter: ['any',
                ['match', ['get', 'class'], ['city', 'town'], true, false],
                ['all', ['==', ['get', 'class'], 'village'], ['>=', ['zoom'], 11]]
            ],
            layout: {
                'text-field': NAAM,
                'text-font': LETTER,
                'text-size': ['match', ['get', 'class'], 'city', 16, 'town', 14, 13],
                'symbol-sort-key': ['get', 'rank'],
                'text-padding': 14
            },
            paint: { 'text-color': KLEUR.zacht, ...halo }
        },
        {
            id: 'steden', type: 'symbol', source: 'namen', minzoom: 5.5, maxzoom: 9,
            filter: ['all',
                ['==', ['get', 'soort'], 'plaats'],
                ['<=', ['get', 'rang'], ['step', ['zoom'], 2, 6, 4, 7, 6, 8, 7]]
            ],
            layout: {
                'text-field': ['get', 'naam'], 'text-font': LETTER, 'text-size': 14,
                'symbol-sort-key': ['get', 'rang'], 'text-padding': 16
            },
            paint: { 'text-color': KLEUR.zacht, ...halo }
        },

        // Meren (als laatste, zodat hun naam voorrang krijgt op toppen en dorpen): grote op regioniveau, de rest uit OpenStreetMap; langgerekte meren krijgen hun naam in de lengte
        {
            id: 'meernamen', type: 'symbol', source: 'namen', minzoom: 5, maxzoom: 9,
            filter: ['all', ['==', ['get', 'soort'], 'meer'], ['>=', ['zoom'], ['get', 'van']]],
            layout: { ...MEERNAAM, 'text-field': ['get', 'naam'], 'symbol-sort-key': ['get', 'rang'] },
            paint: MEERKLEUR
        },
        {
            id: 'meernamen-punt', type: 'symbol', source: 'osm', 'source-layer': 'water_name', minzoom: 9,
            filter: ['all', ['==', ['get', 'class'], 'lake'], ['==', ['geometry-type'], 'Point']],
            layout: { ...MEERNAAM, 'text-field': NAAM },
            paint: MEERKLEUR
        },
        {
            id: 'meernamen-lijn', type: 'symbol', source: 'osm', 'source-layer': 'water_name', minzoom: 9,
            filter: ['all', ['==', ['get', 'class'], 'lake'], ['==', ['geometry-type'], 'LineString']],
            layout: { ...MEERNAAM, 'symbol-placement': 'line-center', 'text-max-angle': 60, 'text-field': NAAM },
            paint: MEERKLEUR
        },

        // Landnamen; script.js zet deze laag boven de routes en de dagnummers
        {
            id: 'landen', type: 'symbol', source: 'namen', maxzoom: 7.5,
            filter: ['all',
                ['==', ['get', 'soort'], 'land'],
                ['<=', ['get', 'rang'], ['step', ['zoom'], 3, 4, 5, 5, 6, 7, 7]]
            ],
            layout: {
                'text-field': ['get', 'naam'], 'text-font': LETTER, 'text-size': verloop(3, 12, 6, 17),
                'text-letter-spacing': 0.06, 'text-max-width': 7, 'symbol-sort-key': ['get', 'rang'], 'text-padding': 8
            },
            paint: { 'text-color': '#74837e', 'text-halo-color': KLEUR.land, 'text-halo-width': 2.2 }
        }
    ]
};

// Kaartnamen pas tekenen als het lettertype er is, anders houdt MapLibre het reservelettertype vast
const namenLagen = stijl.layers.filter(l => l.type === 'symbol');
namenLagen.forEach(l => { l.layout.visibility = 'none'; });
const letterKlaar = Promise.race([
    Promise.all([400, 600, 700].map(dikte => document.fonts.load(`${dikte} 16px "Overpass Variable"`, 'aéžő'))).catch(() => {}),
    new Promise(klaar => setTimeout(klaar, 3000))
]);

const map = new maplibregl.Map({
    container: 'map',
    style: stijl,
    center: [9, 50],
    zoom: 3.8,
    minZoom: 2,
    maxZoom: 16,
    dragRotate: false,
    pitchWithRotate: false,
    attributionControl: { compact: true },
    locale: {
        'NavigationControl.ZoomIn': 'Inzoomen',
        'NavigationControl.ZoomOut': 'Uitzoomen',
        'AttributionControl.ToggleAttribution': 'Bronnen tonen of verbergen'
    }
});
const stijlKlaar = new Promise(klaar => map.once('style.load', klaar));
// Symbolen: driehoek voor een top, twee boogjes voor een pas
function tekenSymbool(teken) {
    const maat = 28, doek = document.createElement('canvas');
    doek.width = doek.height = maat;
    const c = doek.getContext('2d');
    c.lineCap = c.lineJoin = 'round';
    for (const [kleur, dikte] of [[KLEUR.land, 8], [KLEUR.berg, 3.5]]) {
        c.strokeStyle = c.fillStyle = kleur;
        c.lineWidth = dikte;
        teken(c);
    }
    return c.getImageData(0, 0, maat, maat);
}
stijlKlaar.then(() => {
    map.addImage('top', tekenSymbool(c => { c.beginPath(); c.moveTo(14, 7); c.lineTo(21, 20); c.lineTo(7, 20); c.closePath(); c.fill(); c.stroke(); }), { pixelRatio: 2 });
    map.addImage('pas', tekenSymbool(c => {
        c.beginPath(); c.arc(1, 14, 9, -0.9, 0.9); c.stroke();
        c.beginPath(); c.arc(27, 14, 9, Math.PI - 0.9, Math.PI + 0.9); c.stroke();
    }), { pixelRatio: 2 });
});
// Rondje met dagnummer, en een open rondje voor het einde van de reis
function dagSymbool(tekst) {
    const maat = 52, doek = document.createElement('canvas');
    doek.width = doek.height = maat;
    const c = doek.getContext('2d');
    const rond = (straal, kleur) => { c.beginPath(); c.arc(maat / 2, maat / 2, straal, 0, 7); c.fillStyle = kleur; c.fill(); };
    rond(tekst ? 26 : 21, '#fff');
    rond(tekst ? 22 : 18, KLEUR.route);
    if (tekst) {
        c.fillStyle = '#fff';
        c.font = '700 27px "Overpass Variable", sans-serif';
        c.textAlign = 'center';
        const m = c.measureText(tekst);
        c.fillText(tekst, maat / 2, (maat + m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    } else {
        rond(8, '#fff');
    }
    return c.getImageData(0, 0, maat, maat);
}

const kaartKlaar = Promise.all([stijlKlaar, letterKlaar]);
kaartKlaar.then(() => namenLagen.forEach(l => map.setLayoutProperty(l.id, 'visibility', 'visible')));
map.touchZoomRotate.disableRotation();
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');

// Zonder OpenFreeMap blijven zee en grenzen van Natural Earth ook op detailniveau staan
map.on('error', e => {
    console.warn('Kaart:', e.error && e.error.message);
    if (e.sourceId === 'osm' && !e.tile) {
        map.setPaintProperty('zee', 'fill-opacity', 1);
        map.setPaintProperty('meren', 'fill-opacity', 1);
        map.setPaintProperty('grenzen', 'line-opacity', 1);
    }
});

const satelliet = document.getElementById('satelliet');
satelliet.addEventListener('click', () => {
    const aan = satelliet.getAttribute('aria-pressed') !== 'true';
    satelliet.setAttribute('aria-pressed', aan);
    map.setLayoutProperty('satelliet', 'visibility', aan ? 'visible' : 'none');
});
