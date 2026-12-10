/**
 * Styl mapy ve vzhledu Posilky (MapLibre, vektorové podklady OpenFreeMap – zdarma, bez klíče, data © OpenStreetMap).
 * Skládá se z `colors` v okamžiku volání → světlý i tmavý režim. Barvy podkladu jsou tlumené, aby vynikly oranžové posilovny.
 * Vrstvy a pole odpovídají schématu OpenMapTiles z https://tiles.openfreemap.org/planet (ověřeno 10. 12. 2026).
 * Změna stylu je jen JS → dorazí aktualizací bez nového APK.
 */
import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import { colors, isDark } from '@/theme';

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
/** české jméno, jinak místní */
const NAME = ['coalesce', ['get', 'name:cs'], ['get', 'name']] as const;
const LINE = ['match', ['geometry-type'], ['LineString', 'MultiLineString'], true, false] as const;
const POLY = ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false] as const;

/** Šířka silnice podle přiblížení: [zoom, šířka] … */
const width = (...stops: number[]) => ['interpolate', ['exponential', 1.5], ['zoom'], ...stops] as const;

export function gymMapStyle(): StyleSpecification {
  const dark = isDark();
  // podklad: o stupeň tlumenější než karty, ať se posilovny neztratí
  const p = dark
    ? { land: '#141618', park: '#18201B', wood: '#17201A', water: '#122029', waterLine: '#1B3140', residential: '#17191C',
        building: '#1E2125', buildingLine: '#25292E', road: '#2B2F34', roadMinor: '#22262A', roadMajor: '#3A3F45', motorway: '#5A3A28',
        casing: '#0F1012', rail: '#33373C', boundary: '#4A4F56', label: '#A3A8AF', labelStrong: '#E6E6E2', halo: '#0F1012' }
    : { land: colors.bg, park: '#E3EBDD', wood: '#DCE6D5', water: '#CFDCE3', waterLine: '#B7CBD6', residential: '#EDEDE8',
        building: '#E2E2DC', buildingLine: '#D6D6CF', road: '#FFFFFF', roadMinor: '#FBFBF9', roadMajor: '#FFFFFF', motorway: '#FFD9C4',
        casing: '#D3D3CD', rail: '#C9C9C2', boundary: '#A9AAA3', label: colors.muted, labelStrong: colors.ink, halo: colors.bg };

  return {
    version: 8,
    name: dark ? 'Posilka tmavá' : 'Posilka',
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    layers: [
      { id: 'background', type: 'background', paint: { 'background-color': p.land } },
      { id: 'landuse-residential', type: 'fill', source: 'omt', 'source-layer': 'landuse', filter: ['all', POLY, ['==', ['get', 'class'], 'residential']],
        paint: { 'fill-color': p.residential } },
      { id: 'landcover-wood', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['all', POLY, ['==', ['get', 'class'], 'wood']],
        paint: { 'fill-color': p.wood, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.6, 12, 1] } },
      { id: 'landcover-grass', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: ['all', POLY, ['==', ['get', 'class'], 'grass']],
        paint: { 'fill-color': p.park, 'fill-opacity': 0.7 } },
      { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', filter: POLY as never, paint: { 'fill-color': p.park } },
      { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', filter: ['all', POLY, ['!=', ['get', 'brunnel'], 'tunnel']],
        paint: { 'fill-color': p.water } },
      { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', filter: LINE as never,
        paint: { 'line-color': p.waterLine, 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.5, 14, 2] } },
      { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13,
        paint: { 'fill-color': p.building, 'fill-outline-color': p.buildingLine } },
      { id: 'boundary-country', type: 'line', source: 'omt', 'source-layer': 'boundary',
        filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
        paint: { 'line-color': p.boundary, 'line-width': 1.2, 'line-dasharray': [3, 2] } },
      // silnice: obrys, pak výplň; dálnice jemně oranžové (značka), ostatní bílé / tmavě šedé
      { id: 'road-minor', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 12,
        filter: ['all', LINE, ['match', ['get', 'class'], ['minor', 'service', 'track'], true, false]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.roadMinor, 'line-width': width(12, 0.8, 18, 10) } },
      { id: 'road-path', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 14,
        filter: ['all', LINE, ['==', ['get', 'class'], 'path']],
        paint: { 'line-color': p.casing, 'line-width': 1, 'line-dasharray': [2, 2] } },
      { id: 'road-major-casing', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 8,
        filter: ['all', LINE, ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'trunk'], true, false]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.casing, 'line-width': width(8, 1, 18, 22) } },
      { id: 'road-major', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 8,
        filter: ['all', LINE, ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'trunk'], true, false]],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.roadMajor, 'line-width': width(8, 0.5, 18, 18) } },
      { id: 'road-motorway', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 5,
        filter: ['all', LINE, ['==', ['get', 'class'], 'motorway']],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': p.motorway, 'line-width': width(5, 0.6, 18, 24) } },
      { id: 'railway', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 10,
        filter: ['all', LINE, ['==', ['get', 'class'], 'rail'], ['!', ['has', 'service']]],
        paint: { 'line-color': p.rail, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 0.6, 16, 2] } },
      // popisky
      { id: 'road-label', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 14,
        filter: ['match', ['get', 'class'], ['primary', 'secondary', 'tertiary', 'trunk', 'minor'], true, false],
        layout: { 'symbol-placement': 'line', 'text-field': NAME as never, 'text-font': FONT, 'text-size': 11 },
        paint: { 'text-color': p.label, 'text-halo-color': p.halo, 'text-halo-width': 1.2 } },
      { id: 'place-village', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 11,
        filter: ['match', ['get', 'class'], ['village', 'suburb', 'quarter'], true, false],
        layout: { 'text-field': NAME as never, 'text-font': FONT, 'text-size': 12 },
        paint: { 'text-color': p.label, 'text-halo-color': p.halo, 'text-halo-width': 1.5 } },
      { id: 'place-town', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 8,
        filter: ['==', ['get', 'class'], 'town'],
        layout: { 'text-field': NAME as never, 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 8, 11, 14, 15] },
        paint: { 'text-color': p.labelStrong, 'text-halo-color': p.halo, 'text-halo-width': 1.5 } },
      { id: 'place-city', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 5,
        filter: ['==', ['get', 'class'], 'city'],
        layout: { 'text-field': NAME as never, 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 12, 12, 20],
                  'text-transform': 'uppercase', 'text-letter-spacing': 0.06 },
        paint: { 'text-color': p.labelStrong, 'text-halo-color': p.halo, 'text-halo-width': 2 } },
    ],
  } as StyleSpecification;
}

/** Střed a přiblížení na celou ČR */
export const CZ_VIEW = { center: [15.47, 49.82] as [number, number], zoom: 6.2 };
