// Karriere "Weg zur Weltherrschaft": Weltkampagne über viele Jahre. Reine Logik ohne DOM.
// Auf der Weltkarte stehen Garnisonen; jeder Angriff auf ein Land ist eine eigene, lange
// Eroberungsschlacht auf der Länderkarte (Stadt um Stadt), siehe setupBattle().
import { MAPS } from './map-data.js';
import { Game, registerMaps, rnd, shuffle, MAX_WALL } from './engine.js';
import { botTurn } from './ai.js';
import { LAENDER, loadLand } from './laender/index.js';

export const WORLD = MAPS.welt;
const T = new Map(WORLD.territories.map(t => [t.id, t]));
export const terrName = id => T.get(id)?.name || id;
const adjW = id => T.get(id).adj;
const pick = a => a[rnd(a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export const SEASONS = ['Frühling', 'Sommer', 'Herbst', 'Winter'];
export const ORDER = ['rom', 'germanen', 'karthago', 'sparta', 'mongolen', 'ritter', 'samurai', 'azteken', 'inka', 'frei'];

// ---------- Schwierigkeit ----------
export const DIFF = {
  legat:     { name: 'Legat',     sub: 'Entspannt, für den Einstieg',       ai: 'mittel',    defMul: .5,  grow: .7,  aggro: .6, gold: 260, tech: 14, attacks: 1 },
  konsul:    { name: 'Konsul',    sub: 'Ausgewogen, die empfohlene Stufe', ai: 'schwer',    defMul: .6,  grow: 1,   aggro: 1,  gold: 180, tech: 10, attacks: 1 },
  caesar:    { name: 'Cäsar',     sub: 'Harte Gegner, wenig Fehler erlaubt', ai: 'schwer',  defMul: .7,  grow: 1.25, aggro: 1.3, gold: 130, tech: 7, attacks: 2 },
  imperator: { name: 'Imperator', sub: 'Für Legenden. Die Welt schlägt zurück', ai: 'legendaer', defMul: .8, grow: 1.5, aggro: 1.6, gold: 90, tech: 5, attacks: 2 },
};

// ---------- Völker der Kampagne ----------
export const START = {
  rom: ['suedeuropa'],
  germanen: ['nordeuropa', 'skandinavien'],
  karthago: ['nordafrika', 'aegypten'],
  sparta: ['nahost', 'afghanistan'],
  mongolen: ['mongolei', 'irkutsk', 'sibirien'],
  ritter: ['westeuropa', 'britannien'],
  samurai: ['japan', 'china'],
  azteken: ['mittelamerika', 'westusa'],
  inka: ['peru', 'argentinien'],
};
export const PERSONA = { germanen: 'aggressiv', karthago: 'gierig', sparta: 'vorsichtig', mongolen: 'aggressiv', ritter: 'ausgewogen', samurai: 'vorsichtig', azteken: 'aggressiv', inka: 'vorsichtig' };
export const LEADER = {
  germanen: { title: 'Kriegsfürst Arminor', img: 'f_germanen' },
  karthago: { title: 'Feldherr Hamilkar', img: 'f_karthago' },
  sparta: { title: 'König Leonidar', img: 'f_sparta' },
  mongolen: { title: 'Khan Temur', img: 'f_mongolen' },
  ritter: { title: 'Großmeister Godefroy', img: 'f_ritter' },
  samurai: { title: 'Shōgun Takeda', img: 'f_samurai' },
  azteken: { title: 'Herrscher Itzcoatl', img: 'f_azteken' },
  inka: { title: 'Sapa Inka Pachacu', img: 'f_inka' },
  frei: { title: 'Freie Stämme', img: 'f_barbaren' },
};

// ---------- Schmiede (Ausrüstung der Legionen) ----------
export const FORGE = {
  waffen:    { name: 'Waffen',      icon: 'schwert', steps: ['Eisengladius', 'Gehärteter Gladius', 'Damaszener Klinge'], cost: [120, 260, 480],
    text: l => `Beim Angriff werden bis zu ${l} Einsen neu gewürfelt.` },
  ruestung:  { name: 'Rüstung',     icon: 'helm', steps: ['Kettenhemd', 'Schienenpanzer', 'Prunkpanzer'], cost: [110, 240, 450],
    text: l => `Bei der Verteidigung werden bis zu ${l} Einsen neu gewürfelt.` },
  belagerung:{ name: 'Belagerung',  icon: 'katapult', steps: ['Rammbock', 'Onager', 'Belagerungsturm'], cost: [140, 300, 520],
    text: l => `Feindliche Mauern verlieren ${l} Stufe${l > 1 ? 'n' : ''}.` },
  reiterei:  { name: 'Reiterei',    icon: 'pferd', steps: ['Kundschafter', 'Equites', 'Kataphrakten'], cost: [100, 230, 420],
    text: l => ['', 'Sturmangriff: der erste Wurf auf jede Stadt erhält +1.', 'Sturmangriff und +1 Nachschub pro Zug.', 'Sturmangriff und +2 Nachschub pro Zug.'][l] },
  feldzeichen:{ name: 'Feldzeichen', icon: 'standarte', steps: ['Signum', 'Vexillum', 'Goldener Adler'], cost: [90, 200, 400],
    text: l => `+${l * 10} % Ruhm und +${l * 5} % Truppen zu Schlachtbeginn.` },
};

// ---------- Talente des Feldherrn ----------
export const TALENTS = {
  logistik:     { tree: 'Feldherr', name: 'Logistik', max: 3, text: l => `+${l} Nachschub pro Zug in jeder Schlacht.` },
  kartenkunde:  { tree: 'Feldherr', name: 'Kartenkunde', max: 2, text: l => `Jede Schlacht beginnt mit ${l} Feldzugkarte${l > 1 ? 'n' : ''}.` },
  gewaltmarsch: { tree: 'Feldherr', name: 'Gewaltmarsch', max: 1, text: () => 'Zwei Feldzüge pro Jahreszeit.' },
  winter:       { tree: 'Feldherr', name: 'Winterfeldzug', max: 1, text: () => 'Im Winter keine verkürzten Schlachten und keine Erfrierungen.' },
  geduld:       { tree: 'Feldherr', name: 'Belagerungsgeduld', max: 2, text: l => `Schlachten dauern ${l * 4} Runden länger, bevor der Winter kommt.` },
  sturm:        { tree: 'Krieger', name: 'Sturmangriff', max: 1, text: () => 'Der erste Wurf auf jede Stadt erhält +1.' },
  schildwall:   { tree: 'Krieger', name: 'Schildwall', max: 1, text: () => 'Verteidigung mit 3 Würfeln, sobald 4 Truppen stehen.' },
  pioniere:     { tree: 'Krieger', name: 'Pioniere', max: 2, text: l => `Feindliche Mauern verlieren ${l} weitere Stufe${l > 1 ? 'n' : ''}.` },
  veteranen:    { tree: 'Krieger', name: 'Veteranen', max: 3, text: l => `+${l * 8} % Truppen zu Beginn jeder Schlacht.` },
  steuern:      { tree: 'Imperator', name: 'Steuerwesen', max: 3, text: l => `+${l * 12} % Gold pro Jahreszeit.` },
  verwaltung:   { tree: 'Imperator', name: 'Verwaltung', max: 2, text: l => `Unruhe sinkt pro Jahreszeit um ${l * 5} mehr.` },
  rekruten:     { tree: 'Imperator', name: 'Aushebung', max: 2, text: l => `Legionen kosten ${l * 2} Gold weniger, +${l} freie Truppe je Provinz.` },
  diplomatie:   { tree: 'Imperator', name: 'Diplomatie', max: 2, text: l => `Pakte kosten ${l * 25} % weniger und gelingen leichter.` },
  sammler:      { tree: 'Imperator', name: 'Sammler', max: 1, text: () => 'Ein vierter Platz für Artefakte.' },
};

// ---------- Bauwerke in eigenen Ländern ----------
export const BUILD = {
  kaserne: { name: 'Kaserne', max: 2, cost: [90, 200], text: l => `+${l * 3} Truppen pro Jahreszeit, Legionen 2 Gold billiger.` },
  festung: { name: 'Festung', max: 2, cost: [110, 240], text: l => `Alle Städte erhalten +${l} Mauerstufe bei Verteidigung.` },
  markt:   { name: 'Markt',   max: 2, cost: [80, 180], text: l => `+${l * 40} % Gold aus diesem Land.` },
  tempel:  { name: 'Tempel',  max: 2, cost: [70, 160], text: l => `Unruhe sinkt um ${l * 6} mehr, +${l * 3} Ruhm pro Jahreszeit.` },
};

// ---------- Artefakte ----------
export const RARITY = {
  gewoehnlich: { name: 'Gewöhnlich', color: '#a9a294', w: 50 },
  selten:      { name: 'Selten',     color: '#5b8fd1', w: 30 },
  episch:      { name: 'Episch',     color: '#a565d6', w: 15 },
  legendaer:   { name: 'Legendär',   color: '#e2a93b', w: 5 },
};
export const ARTIFACTS = {
  dolch:      { name: 'Dolch des Brutus', r: 'gewoehnlich', icon: 'dolch', fx: { atkReroll: 1 }, lore: 'Klein, scharf und für Verräter gemacht.' },
  sandalen:   { name: 'Marschsandalen', r: 'gewoehnlich', icon: 'helm', fx: { reinf: 1 }, lore: 'Dreißig Meilen am Tag, jeden Tag.' },
  muenzbeutel:{ name: 'Beutel des Crassus', r: 'gewoehnlich', icon: 'muenze', fx: { goldPct: 10 }, lore: 'Er ist nie leer. Fragt nicht warum.' },
  amulett:    { name: 'Amulett der Vesta', r: 'gewoehnlich', icon: 'amulett', fx: { unrest: 3 }, lore: 'Das ewige Feuer beruhigt die Herzen.' },
  schild:     { name: 'Scutum der Zehnten', r: 'gewoehnlich', icon: 'schild', fx: { defReroll: 1 }, lore: 'Gezeichnet von hundert Pfeilen.' },
  helm:       { name: 'Maskenhelm des Kommandanten', r: 'selten', icon: 'helm', fx: { ruhmPct: 15, reinf: 1 }, lore: 'Das Gesicht, das die Feinde fürchten.' },
  karte:      { name: 'Karte des Ptolemaios', r: 'selten', icon: 'karte', fx: { startCards: 1, armyPct: 5 }, lore: 'Jeder Weg, jede Furt, jeder Pass.' },
  ring:       { name: 'Siegelring des Hannibal', r: 'selten', icon: 'ring', fx: { atkReroll: 1, charge: 1 }, lore: 'Er überquerte die Alpen. Du schaffst das auch.' },
  speer:      { name: 'Speer des Longinus', r: 'selten', icon: 'speer', fx: { siege: 1 }, lore: 'Er durchdringt jede Mauer.' },
  horn:       { name: 'Kriegshorn der Kimbern', r: 'selten', icon: 'horn', fx: { armyPct: 10 }, lore: 'Sein Klang ruft Männer aus allen Tälern.' },
  kelch:      { name: 'Kelch des Dionysos', r: 'selten', icon: 'kelch', fx: { unrest: 6, goldPct: 5 }, lore: 'Wer feiert, rebelliert nicht.' },
  adler:      { name: 'Adlerstandarte der Neunten', r: 'episch', icon: 'standarte', fx: { reinf: 2, armyPct: 10 }, lore: 'Verloren im Nebel Britanniens, nun wieder gefunden.' },
  lorbeer:    { name: 'Lorbeerkranz des Triumphators', r: 'episch', icon: 'lorbeer', fx: { ruhmPct: 30, unrest: 4 }, lore: 'Gedenke, dass du sterblich bist.' },
  brennus:    { name: 'Schwert des Brennus', r: 'episch', icon: 'schwert', fx: { atkReroll: 2, lootPct: 25 }, lore: 'Wehe den Besiegten.' },
  aegis:      { name: 'Schild des Achilleus', r: 'episch', icon: 'schild', fx: { defReroll: 2, shieldwall: 1 }, lore: 'Von Hephaistos geschmiedet, von Göttern bewundert.' },
  orakel:     { name: 'Stimme des Orakels', r: 'episch', icon: 'auge', fx: { startCards: 2 }, lore: 'Sie kennt deinen nächsten Zug vor dir.' },
  goldvlies:  { name: 'Goldenes Vlies', r: 'episch', icon: 'muenze', fx: { goldPct: 25 }, lore: 'Der Schatz der Argonauten.' },
  caesar:     { name: 'Mantel des Cäsar', r: 'legendaer', icon: 'mantel', fx: { reinf: 3, ruhmPct: 20, charge: 1 }, lore: 'Er kam, sah und siegte.' },
  alexander:  { name: 'Diadem Alexanders', r: 'legendaer', icon: 'krone', fx: { armyPct: 20, atkReroll: 1, siege: 1 }, lore: 'Mit dreiunddreißig besaß er die Welt.' },
  zeus:       { name: 'Blitz des Zeus', r: 'legendaer', icon: 'blitz', fx: { atkReroll: 2, defReroll: 2, reinf: 2 }, lore: 'Der Himmel selbst kämpft an deiner Seite.' },
};
const FX_TEXT = {
  atkReroll: v => `Angriff: ${v}× Eins neu würfeln`, defReroll: v => `Verteidigung: ${v}× Eins neu würfeln`, reinf: v => `+${v} Nachschub pro Zug`,
  siege: v => `Mauern −${v}`, charge: () => 'Sturmangriff', shieldwall: () => 'Schildwall', startCards: v => `+${v} Startkarte${v > 1 ? 'n' : ''}`,
  armyPct: v => `+${v} % Truppen bei Schlachtbeginn`, goldPct: v => `+${v} % Gold`, ruhmPct: v => `+${v} % Ruhm`, unrest: v => `Unruhe −${v} pro Jahreszeit`, lootPct: v => `+${v} % Beute`,
};
export const fxText = fx => Object.entries(fx).map(([k, v]) => FX_TEXT[k]?.(v)).filter(Boolean).join(' · ');

// ---------- Hilfen ----------
export const seasonIndex = C => (C.year - 1) * 4 + C.season;
export const dateText = C => `${SEASONS[C.season]} · Jahr ${C.year}`;
export const levelNeed = l => 40 * l * (l + 1);            // Ruhm für Stufe l+1 (gesamt)
export const owned = (C, f = 'rom') => Object.keys(C.owner).filter(id => C.owner[id] === f);
export const wealth = id => { const L = LAENDER[id]; return L ? 6 + Math.round(L.cities * 0.9) : 10; };
export const cities = id => LAENDER[id]?.cities || 12;
export const isWinter = C => C.season === 3;
export const talent = (C, k) => C.talents[k] || 0;
export const equippedFx = C => {
  const out = {};
  for (const id of C.equipped) { const a = ARTIFACTS[id]; if (!a) continue; for (const [k, v] of Object.entries(a.fx)) out[k] = (out[k] || 0) + v; }
  return out;
};
export const slots = C => 3 + talent(C, 'sammler');
// Besatzungen: ein Reich hält einzelne Städte in einem fremden Land
export const occTroops = o => o ? Object.values(o.cities).reduce((a, b) => a + b, 0) : 0;
export const occOf = (C, f) => Object.entries(C.occ || {}).filter(([, o]) => o.by === f).map(([id]) => id);
const factionTroops = (C, f) => owned(C, f).reduce((a, id) => a + C.garrison[id], 0) + occOf(C, f).reduce((a, id) => a + occTroops(C.occ[id]), 0);
export const strength = factionTroops;

// ---------- Schätze: Gold liegt in den Ländern ----------
// C.gold ist die Summe, C.vault verteilt sie auf Roms Länder. Einnahmen landen in der Hauptkasse (C.depot).
export const vaultOf = (C, id) => Math.round(C.vault?.[id] || 0);
function takeVault(C, n, first) {
  const order = [first, C.depot, ...Object.keys(C.vault).sort((a, b) => C.vault[b] - C.vault[a])];
  for (const id of order) {
    if (n <= 0) break; if (!id || !C.vault[id]) continue;
    const d = Math.min(n, C.vault[id]); C.vault[id] -= d; n -= d;
    if (C.vault[id] <= 0) delete C.vault[id];
  }
}
export function syncVault(C) {
  if (!C.vault) return;
  // Gold in Ländern, die nicht mehr Rom gehören, ist verloren
  for (const id of Object.keys(C.vault)) if (C.owner[id] !== 'rom') { C.gold -= C.vault[id]; delete C.vault[id]; }
  if (C.owner[C.depot] !== 'rom') C.depot = owned(C).sort((a, b) => C.garrison[b] - C.garrison[a])[0] || C.depot;
  C.gold = Math.max(0, Math.round(C.gold));
  for (const id of Object.keys(C.vault)) C.vault[id] = Math.round(C.vault[id]);
  const diff = C.gold - Object.values(C.vault).reduce((a, b) => a + b, 0);
  if (diff > 0 && C.owner[C.depot] === 'rom') C.vault[C.depot] = (C.vault[C.depot] || 0) + diff;
  else if (diff < 0) takeVault(C, -diff, C.depot);
}
// Ausgaben: zuerst aus dem Land, in dem gebaut oder ausgehoben wird, dann aus der Hauptkasse
export function spend(C, n, at) { syncVault(C); n = Math.round(n); C.gold -= n; takeVault(C, n, at); }
export function deposit(C, n, at) { syncVault(C); n = Math.round(n); if (n <= 0) return; C.gold += n; const to = C.owner[at] === 'rom' ? at : C.depot; if (C.owner[to] === 'rom') C.vault[to] = (C.vault[to] || 0) + n; }
export function loseVault(C, id) { syncVault(C); const v = C.vault[id] || 0; delete C.vault[id]; C.gold -= v; return v; }
export function moveVault(C, from, to, n) {
  syncVault(C); n = Math.min(Math.round(n), C.vault[from] || 0);
  if (n <= 0 || C.owner[to] !== 'rom') return false;
  C.vault[from] -= n; if (!C.vault[from]) delete C.vault[from]; C.vault[to] = (C.vault[to] || 0) + n; return true;
}
// Alles neu verteilen: 'kasse' (alles in die Hauptkasse), 'gleich' (gleichmäßig), 'truppen' (nach Truppenstärke)
export function distributeVault(C, how) {
  syncVault(C); const ids = owned(C); if (!ids.length) return;
  const w = id => how === 'kasse' ? (id === C.depot ? 1 : 0) : how === 'truppen' ? C.garrison[id] : 1;
  const W = ids.reduce((a, id) => a + w(id), 0) || 1;
  C.vault = {}; let rest = C.gold;
  for (const id of ids) { const n = Math.floor(C.gold * w(id) / W); if (n) C.vault[id] = n; rest -= n; }
  if (rest) C.vault[C.depot] = (C.vault[C.depot] || 0) + rest;
}
// Beute in fremden Ländern: wächst nach Plünderungen langsam nach
export const lootFull = (C, id) => { const f = C.owner[id]; const cap = f !== 'frei' && f !== 'rom' && C.factions[f]?.capital === id; return Math.round((wealth(id) * 9 + 30) * (cap ? 1.6 : 1)); };
export const lootLeft = (C, id) => Math.max(0, Math.round(C.loot?.[id] ?? lootFull(C, id)));
// Aufstellung in eigenen Ländern, wenn sie angegriffen werden
export const DEPLOY = {
  verteilt: { name: 'Verteilt', text: 'Truppen und Schatz über alle Städte, Schwerpunkt Hauptstadt und Grenze.' },
  zentral: { name: 'Festung', text: 'Schatz und 60 % der Truppen in der Hauptstadt. Sie ist kaum zu knacken, die übrigen Städte fallen schnell.' },
  grenze: { name: 'Grenze', text: 'Truppen an die Grenze zum Angreifer, der Schatz bleibt in der Hauptstadt.' },
};
// Truppen kehren in ein eigenes Nachbarland zurück (oder gehen verloren, wenn keins da ist)
export function returnHome(C, f, X, from, n) {
  if (n <= 0) return null;
  let to = from && from !== X && C.owner[from] === f ? from : null;
  if (!to) to = adjW(X).filter(id => C.owner[id] === f).sort((a, b) => C.garrison[b] - C.garrison[a])[0] || null;
  if (to) C.garrison[to] += n;
  return to;
}
// Besatzung räumen: Truppen ziehen in ein eigenes Nachbarland
export function withdrawOcc(C, X, factor = 1) {
  const o = C.occ[X]; if (!o) return null;
  const to = returnHome(C, o.by, X, null, Math.round(occTroops(o) * factor));
  delete C.occ[X]; return to;
}
// Land per Vertrag übergeben
export function cedeLand(C, X, to) {
  const from = C.owner[X]; if (from === to) return;
  const o = C.occ[X], n = o && o.by === to ? occTroops(o) : 0;
  returnHome(C, from, X, null, C.garrison[X]);
  if (from === 'rom') { syncVault(C); const v = C.vault[X] || 0; if (v) { delete C.vault[X]; C.vault[C.depot] = (C.vault[C.depot] || 0) + v; } delete C.unrest[X]; delete C.deploy[X]; }
  C.owner[X] = to; C.garrison[X] = Math.max(3, n); delete C.occ[X]; C.buildings[X] = {};
  if (to === 'rom') { C.unrest[X] = 40; delete C.loot[X]; }
  syncVault(C);
}
export const alive = (C, f) => owned(C, f).length > 0;
// Andere Reiche haben keine Kasse: was sie zahlen, fehlt ihnen als Krieger (10 Gold je Mann, wie umgekehrt)
export function aiPay(C, f, gold) {
  let n = Math.round(gold / 10);
  for (const id of owned(C, f).sort((a, b) => C.garrison[b] - C.garrison[a])) { if (n <= 0) break; const d = Math.min(n, C.garrison[id] - 2); if (d > 0) { C.garrison[id] -= d; n -= d; } }
}
export const tech = (C, f) => f === 'frei' ? 0 : Math.min(3, Math.floor(seasonIndex(C) / DIFF[C.diff].tech) + (C.factions[f]?.techBonus || 0));
export const relText = v => v >= 50 ? 'Verbündet' : v >= 15 ? 'Freundlich' : v > -15 ? 'Neutral' : v > -50 ? 'Feindselig' : 'Todfeind';
export const hasPact = (C, f) => (C.factions[f]?.pact || 0) > seasonIndex(C);
function annal(C, text, kind = 'info') { C.annals.push({ y: C.year, s: C.season, text, kind }); if (C.annals.length > 400) C.annals.shift(); }
export const note = annal;
export const neighbors = adjW;

// ---------- Neue Karriere ----------
export function newCareer({ name = 'Imperator', diff = 'konsul' }) {
  const D = DIFF[diff];
  const C = {
    v: 2, name, diff, year: 1, season: 0, gold: D.gold, ruhm: 0, level: 1, points: 1,
    talents: {}, forge: { waffen: 0, ruestung: 0, belagerung: 0, reiterei: 0, feldzeichen: 0 },
    artifacts: ['helm'], equipped: ['helm'],
    owner: {}, garrison: {}, buildings: {}, unrest: {},
    occ: {}, vault: { suedeuropa: D.gold }, depot: 'suedeuropa', deploy: {}, loot: {},
    factions: {}, quests: [], annals: [], queue: [], buffs: {},
    campaignsLeft: 1, marches: 3, battle: null, over: null,
    stats: { battles: 0, won: 0, lost: 0, cities: 0, gold: 0, conquered: 0, defended: 0, artifacts: 1, history: [] },
  };
  for (const t of WORLD.territories) { C.owner[t.id] = 'frei'; C.garrison[t.id] = 5 + rnd(4) + Math.round(wealth(t.id) / 3); }
  for (const [f, ids] of Object.entries(START)) ids.forEach((id, i) => {
    C.owner[id] = f; C.garrison[id] = f === 'rom' ? 32 : Math.round((20 + rnd(6)) * (i ? .8 : 1) * (.85 + D.grow * .15));
  });
  for (const f of ORDER) if (f !== 'rom') C.factions[f] = { capital: START[f]?.[0] || null, rel: {}, relRome: 0, pact: 0, tribute: null, techBonus: 0, persona: PERSONA[f] || 'ausgewogen' };
  for (const f of ORDER) if (f !== 'rom' && f !== 'frei') {
    const near = START[f].some(id => adjW(id).some(n => C.owner[n] === 'rom'));
    C.factions[f].relRome = near ? -25 : 0;
  }
  C.buildings.suedeuropa = { kaserne: 1, festung: 1 };
  C.unrest.suedeuropa = 0;
  annal(C, `${name} übernimmt den Befehl über die Legionen Roms.`, 'gold');
  newQuest(C);
  recordHistory(C);
  return C;
}
// ältere Spielstände auf den neuen Stand bringen
export function migrate(C) {
  if (!C) return C;
  C.occ ||= {}; C.deploy ||= {}; C.loot ||= {};
  if (!C.vault) { C.depot = C.owner.suedeuropa === 'rom' ? 'suedeuropa' : owned(C)[0]; C.vault = C.depot ? { [C.depot]: C.gold } : {}; }
  C.v = 2; syncVault(C);
  return C;
}

// Einfluss aller Boni auf die Legionen in einer Schlacht
// Stellschrauben der Länderschlachten (gemessen mit tools/staerke.mjs)
// fromPool: die Grundbesatzung jeder Stadt (1 Mann) kommt aus der Garnison statt als unsichtbare Miliz obendrauf.
// Gemessen (Konsul, Bot gegen Bot): 20:20 → 34 % Sieg des Angreifers, 30:20 → 84 %, 40:20 → 97 %, 60:20 → 100 %;
// gegen Rüstung 1 + Festung: 40:20 → 53 %, 80:22 → 91 %. Vorher: 20:20 → 4 %, 40:20 → 63 %, 80:22 mit Festung → 50–67 %.
export const BAL = { reserve: true, militia: 1, bigCity: 1, capital: 2, fromPool: true, defInc: 1, festCapOnly: false };

export function romeMods(C, defending = false) {
  const fx = equippedFx(C), F = C.forge, b = C.buffs || {};
  const m = {
    atkReroll: F.waffen + (fx.atkReroll || 0) + (b.atkReroll || 0),
    defReroll: F.ruestung + (fx.defReroll || 0),
    siege: F.belagerung + talent(C, 'pioniere') + (fx.siege || 0),
    charge: (F.reiterei >= 1 || talent(C, 'sturm') || fx.charge) ? 1 : 0,
    shieldwall: (talent(C, 'schildwall') || fx.shieldwall) ? 1 : 0,
    reinf: (defending ? 1 : 3) + talent(C, 'logistik') + (F.reiterei >= 2 ? F.reiterei - 1 : 0) + (fx.reinf || 0) + (b.reinf || 0),
  };
  if (defending) m.incomeMul = .85 * BAL.defInc;
  return m;
}
export const armyPct = C => (equippedFx(C).armyPct || 0) + talent(C, 'veteranen') * 8 + C.forge.feldzeichen * 5;
export const ruhmMul = C => 1 + ((equippedFx(C).ruhmPct || 0) + C.forge.feldzeichen * 10) / 100;
export const startCards = C => talent(C, 'kartenkunde') + (equippedFx(C).startCards || 0);
function aiMods(C, f, defending) {
  const t = tech(C, f), D = DIFF[C.diff];
  const m = { atkReroll: t >= 1 ? 1 : 0, defReroll: t >= 2 ? 1 : 0, siege: t >= 3 ? 1 : 0, reinf: defending ? 0 : 3 };
  if (defending) m.incomeMul = (f === 'frei' ? D.defMul * .8 : D.defMul) * BAL.defInc;
  if (t >= 3 && defending) m.shieldwall = 1;
  return m;
}
export function maxRounds(C) {
  let r = 18 + talent(C, 'geduld') * 4;
  if (isWinter(C) && !talent(C, 'winter')) r -= 6;
  return r;
}

// Länderkarte laden und bekannt machen (auch beim Fortsetzen einer gespeicherten Schlacht)
export async function prepareMap(target) {
  const map = await loadLand(target);
  registerMaps({ [map.id]: map });
  return map;
}

// ---------- Schlacht vorbereiten ----------
// Drei Arten: 'eroberung' (Angriff auf ein Land), 'fortsetzen' (der Besatzer greift weiter an),
// 'befreiung' (der Landesherr will Besatzer vertreiben). Besetzte Städte stehen schon fest.
export async function setupBattle(C, { target, from, army = 0, attacker, defender, human = true }) {
  const map = await prepareMap(target);
  const ids = map.territories.map(t => t.id);
  const Tm = new Map(map.territories.map(t => [t.id, t]));
  const capital = (map.territories.find(t => t.capital) || map.territories[0]).id;
  const lo = C.owner[target];
  const occ = C.occ?.[target] && C.occ[target].by !== lo ? C.occ[target] : null;
  const kind = occ && occ.by === attacker ? 'fortsetzen' : occ && occ.by === defender ? 'befreiung' : 'eroberung';
  const occIds = kind !== 'eroberung' ? Object.keys(occ.cities).filter(id => Tm.has(id)) : [];
  const loSide = lo === attacker ? 0 : 1;
  const owner = {}, troops = {};
  for (const id of ids) { owner[id] = loSide; troops[id] = 0; }
  for (const id of occIds) { owner[id] = 1 - loSide; troops[id] = Math.max(1, occ.cities[id]); }

  // neues Heer aus dem Nachbarland: Brückenköpfe, solange der Angreifer im Land noch nichts hält
  let entry = [];
  if (!ids.some(id => owner[id] === 0)) {
    entry = ((map.entry && map.entry[from]) || []).filter(id => Tm.has(id));
    if (!entry.length) entry = [ids[rnd(ids.length)]];
    if (entry.includes(capital) && entry.length > 1) entry = entry.filter(id => id !== capital);
    if (entry.includes(capital)) entry = [map.territories.find(t => t.id !== capital && t.adj.length).id];
    for (const id of entry) { owner[id] = 0; troops[id] = 1; }
  }
  const atkIsRome = attacker === 'rom';
  let A = 0;
  if (army > 0) {
    A = Math.round(army * (1 + (atkIsRome ? armyPct(C) : 0) / 100));
    if (isWinter(C) && atkIsRome && !talent(C, 'winter')) A = Math.round(A * .9);
  }
  if (entry.length) A = Math.max(entry.length + 1, A);

  // Truppen des Landesherrn: Miliz in jeder Stadt plus Garnison nach Aufstellung
  const loCities = ids.filter(id => owner[id] === loSide);
  const src = ids.filter(id => owner[id] !== loSide);
  const dist = {}; const q = [...src]; src.forEach(id => dist[id] = 0);
  while (q.length) { const c = q.shift(); for (const n of Tm.get(c).adj) if (dist[n] === undefined) { dist[n] = dist[c] + 1; q.push(n); } }
  const G = C.garrison[target];
  let pool = G;
  for (const id of loCities) {
    const t = Tm.get(id); let m = (t.val >= 3 ? BAL.bigCity : 0) + (id === capital ? BAL.capital : 0);
    if (BAL.fromPool && pool > 0) { pool--; m += 1; } else m += BAL.militia;   // jede Stadt braucht mindestens einen Mann
    troops[id] = Math.max(1, m);
  }
  const dep = lo === 'rom' ? (C.deploy?.[target] || 'verteilt') : 'verteilt';
  const weight = id => {
    const t = Tm.get(id), d = dist[id] ?? 4, v = t.val || 1;
    if (dep === 'grenze') return v * .5 + (id === capital ? 1 : 0) + Math.max(0, 4 - d) * 2.5;
    return v + (id === capital ? 4 : 0) + Math.max(0, 3 - d);
  };
  if (dep === 'zentral' && loCities.includes(capital)) { const c = Math.round(G * .6); troops[capital] += c; pool -= c; }
  const W = loCities.reduce((a, id) => a + weight(id), 0) || 1;
  let rest = pool;
  for (const id of loCities) { const n = Math.floor(pool * weight(id) / W); troops[id] += n; rest -= n; }
  while (rest-- > 0 && loCities.length) troops[loCities[rnd(loCities.length)]]++;

  // Mauern: Karte + Festung bzw. Technik des Landesherrn (nur in seinen Städten)
  const walls = {};
  const fest = lo === 'rom' ? (C.buildings[target]?.festung || 0) : (lo !== 'frei' && tech(C, lo) >= 2 ? 1 : 0);
  for (const t of map.territories) { const own = owner[t.id] === loSide; const w = Math.min(MAX_WALL, (t.walls || 0) + (own && (BAL.festCapOnly ? t.capital : (t.val >= 2 || t.capital)) ? fest : 0)); if (w) walls[t.id] = w; }

  // Schätze in den Städten des Landesherrn: wer eine Stadt erobert, nimmt ihren Schatz mit
  const treasure = {};
  const tot = lo === 'rom' ? vaultOf(C, target) : lootLeft(C, target);
  if (tot > 0 && loCities.length) {
    if (lo === 'rom' && dep !== 'verteilt' && loCities.includes(capital)) treasure[capital] = tot;
    else {
      const w = id => (Tm.get(id).val || 1) + (id === capital ? 3 : 0);
      const Wt = loCities.reduce((a, id) => a + w(id), 0); let r = tot;
      for (const id of loCities) { const n = Math.floor(tot * w(id) / Wt); if (n) treasure[id] = n; r -= n; }
      if (r > 0) { const c = loCities.includes(capital) ? capital : loCities[0]; treasure[c] = (treasure[c] || 0) + r; }
    }
  }

  const D = DIFF[C.diff];
  const mk = (f, pi) => f === 'rom'
    ? { name: C.name, faction: 'rom', human, bot: human ? undefined : 'mittel', mods: romeMods(C, pi === 1), startCards: pi === 0 ? startCards(C) : 0 }
    : { name: f === 'frei' ? 'Freie Stämme' : factionName(f), faction: f === 'frei' ? 'barbaren' : f, bot: f === 'frei' ? 'mittel' : D.ai, persona: PERSONA[f], mods: aiMods(C, f, pi === 1) };
  const players = [mk(attacker, 0), mk(defender, 1)];
  const occCap = occIds.slice().sort((a, b) => troops[b] - troops[a])[0];
  const conquest = kind === 'befreiung'
    ? { attacker: 0, defender: 1, capital: occCap, need: 1, maxRounds: maxRounds(C) }
    : { attacker: 0, defender: 1, capital, need: .5, maxRounds: maxRounds(C) };
  const g = Game.createBattle({ mapId: map.id, players, owner, troops, walls, first: 0,
    settings: { mode: 'eroberung', cards: 'steigend', fortify: 'verbunden', mods: { fog: false }, minIncome: 2 }, conquest });
  if (A > entry.length) g.s.reinforcements += A - entry.length;   // das neue Heer wird zu Beginn gesetzt
  const sumSide = pi => ids.filter(id => owner[id] === pi).reduce((a, id) => a + troops[id], 0);
  const occN = occTroops(occ);
  // Weltstärken, die in die Schlacht gehen: danach kehrt höchstens so viel zurück (Milizen und Nachschub bleiben im Land)
  const atkWorld = A + (kind === 'fortsetzen' ? occN : kind === 'befreiung' ? G : 0);
  const defWorld = kind === 'befreiung' ? occN : G;
  g.s.treasure = treasure; g.s.booty = [0, 0];
  // Reserven: angrenzende eigene Länder können Truppen nachschicken. Rom lässt 2 Mann daheim (du entscheidest selbst),
  // die Bots behalten gut ein Drittel zur eigenen Verteidigung.
  const resOf = f => {
    if (f === 'frei' || !BAL.reserve) return null;
    const lands = {};
    for (const n of adjW(target)) if (n !== target && C.owner[n] === f && !(C.occ[n] && C.occ[n].by !== f)) {
      const g0 = C.garrison[n] || 0, keep = f === 'rom' ? 2 : Math.max(4, Math.round(g0 * .35));
      if (g0 - keep > 0) lands[n] = g0 - keep;
    }
    return { lands, used: 0 };
  };
  g.s.career = { target, from, army, A: Math.max(1, atkWorld), G: defWorld, D0: sumSide(1), attacker, defender, entry, capital, landOwner: lo, kind,
    vals: Object.fromEntries(map.territories.map(t => [t.id, t.val || 1])), occBy: occ?.by || null, res: [resOf(attacker), resOf(defender)] };
  return g;
}
export const factionName = f => ({ rom: 'Rom', germanen: 'Germanen', karthago: 'Karthago', sparta: 'Sparta', mongolen: 'Mongolen', ritter: 'Kreuzritter', samurai: 'Samurai', azteken: 'Azteken', inka: 'Inka', frei: 'Freie Stämme' }[f] || f);

// ---------- Feldzug starten / abschließen ----------
export function canCampaign(C, from, target) {
  const occ = C.occ[target], own = C.owner[target] === 'rom';
  const expel = own && occ && occ.by !== 'rom';
  if (own && !expel) return 'Kein gültiges Ziel.';
  if (!own && occ && occ.by !== 'rom') return `Dort kämpfen schon die ${factionName(occ.by)}.`;
  if (C.campaignsLeft <= 0) return 'In dieser Jahreszeit ist kein Feldzug mehr möglich.';
  if (from === target) {
    if (expel) return C.garrison[target] >= 3 ? null : 'Zu wenige Legionäre im Land.';
    if (occ && occ.by === 'rom') return occTroops(occ) >= 3 ? null : 'Die Besatzung ist zu schwach.';
    return 'Kein gültiges Ziel.';
  }
  if (C.owner[from] !== 'rom') return 'Kein gültiges Ziel.';
  if (!adjW(from).includes(target)) return 'Das Ziel grenzt nicht an dieses Land.';
  if (C.garrison[from] < 6) return 'Für einen Feldzug braucht das Land mindestens 6 Truppen.';
  return null;
}
export function beginCampaign(C, from, target, army) {
  army = from === target ? 0 : clamp(Math.floor(army), 4, C.garrison[from] - 2);
  if (army) C.garrison[from] -= army;
  C.campaignsLeft--;
  const occ = C.occ[target];
  const f = C.owner[target] === 'rom' ? occ.by : C.owner[target];
  if (f !== 'frei' && hasPact(C, f)) breakPact(C, f);
  return { from, target, army, attacker: 'rom', defender: f };
}

// Ergebnis einer Schlacht in die Kampagne übernehmen. Gibt einen Bericht zurück.
// outcome (optional): 'hold' (Stellungen bleiben), 'withdraw' (der Besatzer zieht geordnet ab), 'flee' (Rückzug)
export function applyBattle(C, s, { auto = false, outcome = null } = {}) {
  syncVault(C);
  const k = s.career, T = k.target, lo = k.landOwner ?? k.defender;
  const fac = [k.attacker, k.defender], loSide = fac[0] === lo ? 0 : 1, ocSide = 1 - loSide;
  const ids = Object.keys(s.owner);
  const mine = pi => ids.filter(id => s.owner[id] === pi);
  const sum = pi => mine(pi).reduce((a, id) => a + s.troops[id], 0);
  const reason = s.winReason, booty = s.booty || [0, 0];
  // nachgezogene Truppen: aus den Nachbarländern abziehen (größte Reserve zuerst) und dem Heer zurechnen
  for (const pi of [0, 1]) {
    const r = k.res?.[pi]; if (!r?.used || r.booked) continue;
    let left = r.used;
    for (const [id, sp] of Object.entries(r.lands).sort((a, b) => b[1] - a[1])) { const t = Math.min(left, sp, Math.max(0, (C.garrison[id] || 0) - 1)); C.garrison[id] -= t; left -= t; if (!left) break; }
    if (pi === 0) k.A += r.used; else { k.G += r.used; k.D0 += r.used; }
    r.booked = true;
  }
  let how = outcome;
  if (!how) {
    if (reason === 'eroberung' || reason === 'vernichtung') how = 'conquer';
    else if (reason === 'abgewehrt') how = 'wiped';
    else if (reason === 'rueckzug') how = fac[0] === lo ? 'hold' : 'flee';
    else if (reason === 'halten') how = 'hold';
    else how = fac[0] === lo || mine(0).length >= 2 ? 'hold' : 'withdraw';   // Winter: wer mindestens zwei Städte hält, bleibt
  }
  const attN = how === 'wiped' ? 0 : Math.min(sum(0), k.A);
  const defN = sum(1) > 0 ? Math.max(1, Math.round(k.G * Math.min(1, sum(1) / Math.max(1, k.D0)))) : 0;
  const side = Object.fromEntries(ids.map(id => [id, s.owner[id]]));
  if (how === 'conquer') for (const id of ids) side[id] = 0;
  let home = null;
  if (how === 'flee' || how === 'withdraw') {
    for (const id of ids) if (side[id] === ocSide) side[id] = loSide;
    home = { f: fac[ocSide], n: Math.round((ocSide === 0 ? attN : defN) * (how === 'flee' ? .75 : 1)) };
  }
  const loN = loSide === 0 ? attN : defN, ocN = ocSide === 0 ? attN : defN;
  const loC = ids.filter(id => side[id] === loSide), ocC = ids.filter(id => side[id] === ocSide);
  const vals = k.vals || {}, vTot = ids.reduce((a, id) => a + (vals[id] || 1), 0);
  const spread = (total, cs) => { const t = Math.max(total, cs.length); const w = cs.reduce((a, id) => a + Math.max(1, s.troops[id]), 0); const out = {}; let r = t;
    for (const id of cs) { out[id] = Math.max(1, Math.floor(t * Math.max(1, s.troops[id]) / w)); r -= out[id]; } if (r > 0) out[cs[0]] += r; return out; };
  const newOwner = loC.length ? lo : fac[ocSide];
  const rep = { target: T, romeAtt: k.attacker === 'rom', attacker: k.attacker, defender: k.defender, landOwner: lo, kind: k.kind, how, reason, rounds: s.round, auto,
    gold: 0, lostGold: 0, ruhm: 0, artifact: null, levelUp: 0, back: 0, newOwner, all: ids.length, occ: null };
  const romeSide = fac.indexOf('rom');
  const romeCities = (romeSide === loSide ? loC : romeSide === ocSide ? ocC : []).length;
  rep.romeCities = romeCities;
  const fx = equippedFx(C);

  // Beute: der Schatz eroberter Städte gehört dem Heer, das sie genommen hat (außer es wird vernichtet)
  for (const pi of [0, 1]) {
    let b = Math.round(booty[pi] || 0); if (!b) continue;
    if (pi === 0 && how === 'wiped') continue;              // vernichtetes Heer: die Beute fällt zurück
    if (fac[pi] === lo) continue;                            // eigene Städte zurückerobert: dort lag nichts mehr
    if (lo === 'rom') { const t = Math.min(b, C.vault[T] || 0); rep.lostGold += t; C.gold -= t; C.vault[T] = (C.vault[T] || 0) - t; if (C.vault[T] <= 0) delete C.vault[T]; }
    else C.loot[T] = Math.max(0, lootLeft(C, T) - b);
    if (fac[pi] === 'rom') rep.gold += Math.round(b * (1 + (fx.lootPct || 0) / 100));
    else rep.aiBooty = (rep.aiBooty || 0) + b;
  }
  // Ein ganzes Land fällt: der restliche Schatz gehört dem Sieger
  if (newOwner !== lo) {
    if (lo === 'rom') rep.lostGold += loseVault(C, T);
    else if (newOwner === 'rom') rep.gold += Math.round(lootLeft(C, T) * (1 + (fx.lootPct || 0) / 100));
  }

  // Weltkarte aktualisieren
  if (newOwner !== lo) {
    C.owner[T] = newOwner; C.garrison[T] = Math.max(2, ocN); C.buildings[T] = {};
    delete C.occ[T]; delete C.loot[T];
    if (newOwner === 'rom') C.unrest[T] = 55; else { delete C.unrest[T]; delete C.deploy[T]; }
  } else {
    C.garrison[T] = Math.max(1, loN);
    if (ocC.length) {
      const share = ocC.reduce((a, id) => a + (vals[id] || 1), 0) / vTot;
      C.occ[T] = { by: fac[ocSide], cities: spread(ocN, ocC), share: Math.round(share * 100) / 100, since: seasonIndex(C) };
      rep.occ = { by: fac[ocSide], n: ocC.length, troops: occTroops(C.occ[T]) };
    } else delete C.occ[T];
  }
  if (home && home.n > 0) { home.to = returnHome(C, home.f, T, k.from, home.n); if (home.f === 'rom') rep.back = home.to ? home.n : 0; }
  // erbeutetes Gold der KI wird zu Kriegern
  if (rep.aiBooty) { const f = fac.find(x => x !== 'rom'); const at = C.owner[T] === f ? T : home?.f === f && home.to ? home.to : null; if (at) C.garrison[at] += Math.round(rep.aiBooty / 10); }

  // Ruhm, Gold, Statistik aus Roms Sicht
  C.stats.battles++;
  const mul = ruhmMul(C) * (auto ? .5 : 1);
  const other = fac.find(x => x !== 'rom');
  if (k.attacker === 'rom') {
    if (newOwner === 'rom' && lo !== 'rom') {
      rep.result = 'sieg';
      const capFall = lo !== 'frei' && C.factions[lo].capital === T;
      rep.ruhm = Math.round((30 + romeCities * 4 + (capFall ? 40 : 0) + (lo === 'frei' ? 0 : 15)) * mul);
      C.stats.won++; C.stats.conquered++; C.stats.cities += romeCities;
      annal(C, `${terrName(T)} erobert${lo === 'frei' ? '' : ' (' + factionName(lo) + ')'}. ${romeCities} Städte gefallen.`, 'gold');
      const chance = (auto ? .18 : .38) + (capFall ? .3 : 0) + (lo === 'frei' ? -.08 : 0);
      if (Math.random() < chance) rep.artifact = dropArtifact(C, capFall ? 1 : 0);
      if (lo !== 'frei') { C.factions[lo].relRome -= 15; if (capFall) rep.collapse = capitalFell(C, lo); }
      checkQuests(C, rep);
    } else if (lo === 'rom' && !C.occ[T]) {
      rep.result = 'sieg'; rep.ruhm = Math.round(20 * mul); C.stats.won++;
      annal(C, `Die ${factionName(other)} sind aus ${terrName(T)} vertrieben.`, 'gold');
    } else if (romeCities && (how === 'hold')) {
      rep.result = 'teil';
      const capHeld = lo !== 'rom' && ocC.includes(k.capital);
      rep.ruhm = lo === 'rom' ? Math.round(6 * mul) : Math.round((romeCities * 4 + (capHeld ? 20 : 0)) * mul * .6);
      C.stats.cities += lo === 'rom' ? 0 : romeCities;
      if (lo !== 'rom' && Math.random() < (auto ? .06 : .12)) rep.artifact = dropArtifact(C);
      if (lo !== 'rom' && lo !== 'frei') C.factions[lo].relRome -= 10;
      annal(C, lo === 'rom' ? `Der Kampf um ${terrName(T)} geht weiter, Rom hält ${romeCities} Städte.` : `Rom hält ${romeCities} von ${ids.length} Städten in ${terrName(T)}.`, 'gold');
    } else {
      rep.result = how === 'wiped' ? 'niederlage' : 'rueckzug';
      rep.ruhm = how === 'wiped' || (how === 'flee' && s.round < 3) ? 0 : Math.round(8 * mul);
      C.stats.lost++;
      annal(C, `Der Feldzug gegen ${terrName(T)} ist gescheitert${rep.back ? `, ${rep.back} Legionäre kehren heim` : ''}.`, 'bad');
    }
  } else { // Rom verteidigt (eigenes Land oder eigene Besatzung)
    if (newOwner !== lo && lo === 'rom') {
      rep.result = 'verloren'; C.stats.lost++;
      annal(C, `${factionName(other)} erobern ${terrName(T)}.`, 'bad');
      if (T === 'suedeuropa') { C.ruhm = Math.max(0, C.ruhm - 80); for (const id of owned(C)) C.unrest[id] = clamp((C.unrest[id] || 0) + 20, 0, 100); annal(C, 'Rom ist gefallen! Das Reich ist in Aufruhr.', 'bad'); rep.romeFell = true; }
    } else if (lo !== 'rom' && !C.occ[T]) {
      rep.result = 'verloren'; C.stats.lost++;
      annal(C, `Die Besatzung in ${terrName(T)} ist verloren.`, 'bad');
    } else if (lo === 'rom' && C.occ[T]) {
      rep.result = 'teilverlust'; C.stats.lost++;
      annal(C, `Die ${factionName(other)} halten ${ocC.length} Städte in ${terrName(T)}.`, 'bad');
    } else {
      rep.result = 'gehalten'; C.stats.won++; C.stats.defended++;
      rep.ruhm = Math.round((lo === 'rom' ? 25 : 15) * mul);
      if (lo === 'rom') rep.gold += 20 + wealth(T) * 3;
      annal(C, `${terrName(T)} gegen ${factionName(other)} gehalten.`, 'gold');
      if (other !== 'frei') C.factions[other].relRome -= 5;
    }
  }
  rep.attWon = rep.result === 'sieg' ? rep.romeAtt : !rep.romeAtt && (rep.result === 'verloren' || rep.result === 'teilverlust');
  if (rep.gold) deposit(C, rep.gold, C.owner[T] === 'rom' ? T : (k.from && C.owner[k.from] === 'rom' ? k.from : C.depot));
  C.stats.gold += rep.gold;
  rep.levelUp = addRuhm(C, rep.ruhm);
  C.buffs = {};
  C.battle = null;
  syncVault(C);
  checkEnd(C);
  return rep;
}

export function addRuhm(C, n) {
  C.ruhm += n; let up = 0;
  while (C.ruhm >= levelNeed(C.level)) { C.level++; C.points++; up++; }
  if (up) annal(C, `${C.name} steigt auf Rang ${C.level}.`, 'gold');
  return up;
}

function capitalFell(C, f) {
  const rest = owned(C, f);
  annal(C, `Die Hauptstadt der ${factionName(f)} ist gefallen!`, 'gold');
  if (!rest.length) { annal(C, `Das Reich der ${factionName(f)} ist vernichtet.`, 'gold'); return { destroyed: true, f }; }
  // ein Land fällt ab und wird frei, die Hauptstadt zieht um
  const defect = rest.length > 1 ? pick(rest) : null;
  if (defect) { C.owner[defect] = 'frei'; C.garrison[defect] = Math.max(3, Math.round(C.garrison[defect] * .6)); }
  const left = owned(C, f);
  C.factions[f].capital = left.sort((a, b) => C.garrison[b] - C.garrison[a])[0] || null;
  return { destroyed: !left.length, f, defect, newCap: C.factions[f].capital };
}

export function dropArtifact(C, bonus = 0) {
  const have = new Set(C.artifacts);
  const pool = Object.entries(ARTIFACTS).filter(([id]) => !have.has(id));
  if (!pool.length) { C.gold += 150; return null; }
  const w = ([, a]) => RARITY[a.r].w * (bonus && a.r !== 'gewoehnlich' ? 2 : 1);
  let r = Math.random() * pool.reduce((s, p) => s + w(p), 0);
  for (const p of pool) { r -= w(p); if (r <= 0) { C.artifacts.push(p[0]); C.stats.artifacts++; if (C.equipped.length < slots(C)) C.equipped.push(p[0]); annal(C, `Artefakt gefunden: ${p[1].name}.`, 'gold'); return p[0]; } }
  return null;
}

// ---------- Verwaltung ----------
export const troopCost = (C, id) => Math.max(3, 8 - talent(C, 'rekruten') * 2 - (C.buildings[id]?.kaserne ? 2 : 0));
export function recruit(C, id, n) {
  const cost = troopCost(C, id) * n;
  if (C.owner[id] !== 'rom' || n <= 0 || C.gold < cost) return false;
  spend(C, cost, id); C.garrison[id] += n; return true;
}
export function build(C, id, key) {
  const lvl = C.buildings[id]?.[key] || 0, B = BUILD[key];
  if (C.owner[id] !== 'rom' || lvl >= B.max || C.gold < B.cost[lvl]) return false;
  spend(C, B.cost[lvl], id); (C.buildings[id] ||= {})[key] = lvl + 1;
  annal(C, `${B.name} in ${terrName(id)} errichtet.`); return true;
}
export function forgeUp(C, key) {
  const l = C.forge[key], F = FORGE[key];
  if (l >= 3 || C.gold < F.cost[l]) return false;
  C.gold -= F.cost[l]; C.forge[key] = l + 1;
  annal(C, `Die Schmiede liefert: ${F.steps[l]}.`, 'gold'); return true;
}
export function learn(C, key) {
  const l = talent(C, key), M = TALENTS[key];
  if (C.points <= 0 || l >= M.max) return false;
  C.points--; C.talents[key] = l + 1;
  if (key === 'gewaltmarsch') C.campaignsLeft++;
  return true;
}
export function march(C, from, to, n) {
  if (C.marches <= 0 || C.owner[from] !== 'rom' || C.owner[to] !== 'rom' || !adjW(from).includes(to)) return false;
  n = Math.min(n, C.garrison[from] - 1); if (n <= 0) return false;
  C.garrison[from] -= n; C.garrison[to] += n; C.marches--; return true;
}
export function toggleEquip(C, id) {
  const i = C.equipped.indexOf(id);
  if (i >= 0) { C.equipped.splice(i, 1); return true; }
  if (C.equipped.length >= slots(C)) return false;
  C.equipped.push(id); return true;
}
export function games(C) { // Brot und Spiele
  const n = owned(C).length, cost = 30 + n * 8;
  if (C.gold < cost) return false;
  C.gold -= cost; for (const id of owned(C)) C.unrest[id] = clamp((C.unrest[id] || 0) - 20, 0, 100);
  annal(C, 'Brot und Spiele für das Volk.'); return true;
}
export const gamesCost = C => 30 + owned(C).length * 8;

// ---------- Diplomatie ----------
export const pactCost = (C, f) => Math.round((60 + owned(C, f).length * 25 + factionTroops(C, f)) * (1 - talent(C, 'diplomatie') * .25));
export function offerPact(C, f) {
  const cost = pactCost(C, f); if (C.gold < cost) return { ok: false, text: 'Nicht genug Gold.' };
  const F = C.factions[f];
  const ratio = (factionTroops(C, 'rom') + 1) / (factionTroops(C, f) + 1);
  const chance = clamp(.35 + F.relRome / 120 + (ratio - 1) * .25 + talent(C, 'diplomatie') * .12 - (F.persona === 'aggressiv' ? .15 : 0), .05, .95);
  const yes = Math.random() < chance;
  C.gold -= Math.round(cost * (yes ? 1 : .3));
  if (yes) {
    F.pact = seasonIndex(C) + 8; F.relRome = Math.max(F.relRome, 20);
    annal(C, `Nichtangriffspakt mit ${factionName(f)} für zwei Jahre.`);
    return { ok: true, text: `${LEADER[f].title} nimmt den Pakt an. Zwei Jahre Frieden.` };
  }
  F.relRome -= 5;
  return { ok: false, text: `${LEADER[f].title} lehnt ab und behält einen Teil des Goldes.` };
}
export function gift(C, f) {
  if (C.gold < 60) return false; C.gold -= 60; C.factions[f].relRome = clamp(C.factions[f].relRome + 20, -100, 100); return true;
}
export function demandTribute(C, f) {
  const F = C.factions[f];
  const ratio = (factionTroops(C, 'rom') + 1) / (factionTroops(C, f) + 1);
  if (ratio > 2.2 && Math.random() < .4 + (ratio - 2.2) * .2) {
    const amount = 15 + owned(C, f).length * 10;
    F.tribute = { amount, until: seasonIndex(C) + 8 }; F.relRome -= 15;
    annal(C, `${factionName(f)} zahlt Tribut: ${amount} Gold pro Jahreszeit.`, 'gold');
    return { ok: true, text: `${LEADER[f].title} beugt sich und zahlt ${amount} Gold pro Jahreszeit.` };
  }
  F.relRome -= 25;
  return { ok: false, text: `${LEADER[f].title} lacht über deine Forderung. Die Beziehungen sind vergiftet.` };
}
// Ab welchem Kräfteverhältnis ein Reich einen Vertrag mit Rom bricht
export const BREACH = { aggressiv: 1.9, gierig: 2.3, ausgewogen: 2.8, vorsichtig: 3.6 };
export function aiBreak(C, f) {
  const F = C.factions[f]; F.pact = 0; F.treaty = null; F.relRome -= 20;
  annal(C, `Die ${factionName(f)} brechen den Vertrag mit Rom!`, 'bad');
}
export function breakPact(C, f) {
  C.factions[f].pact = 0; C.factions[f].treaty = null; C.factions[f].relRome -= 60;
  for (const o of ORDER) if (C.factions[o] && o !== f) C.factions[o].relRome -= 10;
  C.ruhm = Math.max(0, C.ruhm - 20);
  annal(C, `Rom bricht den Pakt mit ${factionName(f)}.`, 'bad');
}

// ---------- Senatsaufträge ----------
function newQuest(C) {
  if (C.quests.filter(q => !q.done && !q.failed).length >= 2) return;
  const now = seasonIndex(C), mine = owned(C);
  const border = [...new Set(mine.flatMap(adjW))].filter(id => C.owner[id] !== 'rom');
  const opts = [];
  if (border.length) { const t = pick(border); opts.push({ kind: 'erobere', target: t, text: `Erobere ${terrName(t)}.`, due: now + 6, gold: 120 + wealth(t) * 6, ruhm: 50 }); }
  const foes = ORDER.filter(f => f !== 'rom' && f !== 'frei' && alive(C, f) && owned(C, f).some(id => border.includes(id)));
  if (foes.length) { const f = pick(foes); opts.push({ kind: 'vernichte', f, text: `Vernichte das Reich der ${factionName(f)}.`, due: now + 20, gold: 300, ruhm: 160, art: true }); }
  const conts = Object.keys(WORLD.continents).filter(c => { const ts = WORLD.territories.filter(t => t.cont === c); const n = ts.filter(t => C.owner[t.id] === 'rom').length; return n > 0 && n < ts.length; });
  if (conts.length) { const c = pick(conts); opts.push({ kind: 'kontinent', c, text: `Bringe ganz ${WORLD.continents[c].name} unter römische Herrschaft.`, due: now + 24, gold: 400, ruhm: 220, art: true }); }
  opts.push({ kind: 'bauen', key: 'tempel', n: 2 + Math.floor(mine.length / 4), text: `Errichte Tempel in ${2 + Math.floor(mine.length / 4)} Ländern.`, due: now + 10, gold: 140, ruhm: 60 });
  const fl = Object.values(C.forge).reduce((a, b) => a + b, 0);
  opts.push({ kind: 'schmiede', n: fl + 2, text: `Rüste die Legionen auf (Schmiede: ${fl + 2} Stufen gesamt).`, due: now + 10, gold: 100, ruhm: 70 });
  const q = pick(opts.filter(o => !C.quests.some(x => !x.done && !x.failed && x.kind === o.kind)));
  if (q) C.quests.push({ ...q, from: now });
}
function questDone(C, q) {
  if (q.kind === 'erobere') return C.owner[q.target] === 'rom';
  if (q.kind === 'vernichte') return !alive(C, q.f);
  if (q.kind === 'kontinent') return WORLD.territories.filter(t => t.cont === q.c).every(t => C.owner[t.id] === 'rom');
  if (q.kind === 'bauen') return owned(C).filter(id => C.buildings[id]?.[q.key]).length >= q.n;
  if (q.kind === 'schmiede') return Object.values(C.forge).reduce((a, b) => a + b, 0) >= q.n;
  return false;
}
export function checkQuests(C, rep) {
  const done = [];
  for (const q of C.quests) {
    if (q.done || q.failed) continue;
    if (questDone(C, q)) {
      q.done = true; C.gold += q.gold; const up = addRuhm(C, q.ruhm);
      let art = null; if (q.art) art = dropArtifact(C, 1);
      annal(C, `Der Senat ehrt dich: ${q.text}`, 'gold');
      done.push({ q, art, up });
    } else if (seasonIndex(C) > q.due) {
      q.failed = true; C.ruhm = Math.max(0, C.ruhm - 25);
      annal(C, `Der Senat ist enttäuscht: ${q.text}`, 'bad');
      done.push({ q, failed: true });
    }
  }
  if (rep) rep.quests = (rep.quests || []).concat(done);
  if (done.length) newQuest(C);
  return done;
}

// ---------- Ereignisse ----------
// Jedes Ereignis: Bild, Text, zwei oder drei Entscheidungen. ctx enthält zufällige Ziele.
export const EVENTS = {
  pest: { img: 'ev_pest', title: 'Die Seuche', when: C => owned(C).length >= 2,
    make: C => ({ t: pick(owned(C).filter(id => C.garrison[id] > 6)) || owned(C)[0] }),
    text: (C, x) => `In ${terrName(x.t)} wütet eine Seuche. Die Ärzte verlangen Gold, sonst sterben viele Legionäre.`,
    opts: [
      { label: x => `Ärzte bezahlen (${40} Gold)`, can: C => C.gold >= 40, run: (C, x) => { C.gold -= 40; const l = Math.ceil(C.garrison[x.t] * .05); C.garrison[x.t] -= l; return `Nur ${l} Männer sterben.`; } },
      { label: () => 'Die Götter entscheiden lassen', run: (C, x) => { const l = Math.ceil(C.garrison[x.t] * .25); C.garrison[x.t] = Math.max(1, C.garrison[x.t] - l); return `${l} Legionäre sterben an der Seuche.`; } },
    ] },
  ernte: { img: 'ev_ernte', title: 'Reiche Ernte', when: () => true, make: () => ({}),
    text: () => 'Die Felder tragen wie seit Jahren nicht mehr. Die Speicher sind voll.',
    opts: [
      { label: () => 'Verkaufen', run: C => { const g = 40 + owned(C).length * 12; C.gold += g; return `+${g} Gold.`; } },
      { label: () => 'An das Volk verteilen', run: C => { for (const id of owned(C)) C.unrest[id] = clamp((C.unrest[id] || 0) - 15, 0, 100); addRuhm(C, 10); return 'Das Volk jubelt. Unruhe sinkt überall, +10 Ruhm.'; } },
    ] },
  haendler: { img: 'ev_haendler', title: 'Händler aus dem Osten', when: C => Object.keys(ARTIFACTS).some(a => !C.artifacts.includes(a)),
    make: C => { const pool = Object.keys(ARTIFACTS).filter(a => !C.artifacts.includes(a) && ARTIFACTS[a].r !== 'legendaer'); if (!pool.length) return null; const a = pick(pool); return { a, price: { gewoehnlich: 80, selten: 160, episch: 300 }[ARTIFACTS[a].r] }; },
    text: (C, x) => `Eine Karawane bietet ein seltenes Stück an: ${ARTIFACTS[x.a].name} (${RARITY[ARTIFACTS[x.a].r].name}). ${fxText(ARTIFACTS[x.a].fx)}.`,
    opts: [
      { label: (x) => `Kaufen (${x.price} Gold)`, can: (C, x) => C.gold >= x.price, run: (C, x) => { C.gold -= x.price; C.artifacts.push(x.a); C.stats.artifacts++; if (C.equipped.length < slots(C)) C.equipped.push(x.a); return `${ARTIFACTS[x.a].name} gehört dir.`; } },
      { label: () => 'Weiterziehen lassen', run: () => 'Die Karawane verschwindet im Staub.' },
    ] },
  soeldner: { img: 'ev_soeldner', title: 'Söldner bieten Dienste an', when: () => true,
    make: C => ({ t: pick(owned(C)), n: 10 + rnd(8) }),
    text: (C, x) => `Ein Söldnerhauptmann bietet ${x.n} kampferprobte Männer für ${terrName(x.t)} an.`,
    opts: [
      { label: x => `Anheuern (${x.n * 5} Gold)`, can: (C, x) => C.gold >= x.n * 5, run: (C, x) => { C.gold -= x.n * 5; C.garrison[x.t] += x.n; return `${x.n} Söldner stehen in ${terrName(x.t)}.`; } },
      { label: () => 'Ablehnen', run: () => 'Die Söldner suchen sich einen anderen Herrn.' },
    ] },
  orakel: { img: 'ev_orakel', title: 'Das Orakel spricht', when: () => true, make: () => ({}),
    text: () => 'Die Priesterin von Delphi sieht deinen nächsten Feldzug. Ein Opfer würde die Götter gnädig stimmen.',
    opts: [
      { label: () => 'Opfer bringen (50 Gold)', can: C => C.gold >= 50, run: C => { C.gold -= 50; C.buffs = { ...C.buffs, atkReroll: 1, reinf: 2 }; return 'Die Götter sind mit dir: nächste Schlacht +1 Neuwurf und +2 Nachschub.'; } },
      { label: () => 'Den Göttern misstrauen', run: C => { addRuhm(C, 5); return 'Ein Römer vertraut seinem Schwert. +5 Ruhm.'; } },
    ] },
  aufstand: { img: 'ev_aufstand', title: 'Unruhe in den Provinzen', when: C => owned(C).some(id => (C.unrest[id] || 0) >= 45),
    make: C => ({ t: owned(C).sort((a, b) => (C.unrest[b] || 0) - (C.unrest[a] || 0))[0] }),
    text: (C, x) => `In ${terrName(x.t)} gärt es. Unruhe ${C.unrest[x.t]} von 100. Ohne Gegenmaßnahmen droht ein Aufstand.`,
    opts: [
      { label: () => 'Brot und Spiele (60 Gold)', can: C => C.gold >= 60, run: (C, x) => { C.gold -= 60; C.unrest[x.t] = clamp(C.unrest[x.t] - 35, 0, 100); return 'Die Menge beruhigt sich.'; } },
      { label: () => 'Hart durchgreifen', run: (C, x) => { const l = Math.ceil(C.garrison[x.t] * .15); C.garrison[x.t] = Math.max(1, C.garrison[x.t] - l); C.unrest[x.t] = clamp(C.unrest[x.t] - 25, 0, 100); return `Der Aufruhr wird niedergeschlagen. ${l} Legionäre fallen.`; } },
      { label: () => 'Abwarten', run: (C, x) => { C.unrest[x.t] = clamp(C.unrest[x.t] + 10, 0, 100); return 'Die Lage verschärft sich.'; } },
    ] },
  intrige: { img: 'senat', title: 'Intrige im Senat', when: C => C.ruhm > 60, make: () => ({}),
    text: () => 'Neidische Senatoren streuen Gerüchte über deine Feldzüge. Ein paar Geschenke könnten sie verstummen lassen.',
    opts: [
      { label: () => 'Bestechen (70 Gold)', can: C => C.gold >= 70, run: C => { C.gold -= 70; return 'Die Gerüchte verstummen.'; } },
      { label: () => 'Erhobenen Hauptes ertragen', run: C => { C.ruhm = Math.max(0, C.ruhm - 30); return '−30 Ruhm.'; } },
    ] },
  kriegspartei: { img: 'senat', title: 'Die Kriegspartei im Senat', when: C => pactsOf(C).length > 0,
    make: C => { const f = pick(pactsOf(C)); return { f, g: 40 + owned(C, f).length * 15 }; },
    text: (C, x) => `Senatoren hetzen gegen den Vertrag mit den ${factionName(x.f)}. Sie verlangen Krieg und drohen, dir die Legionen zu entziehen.`,
    opts: [
      { label: () => 'Dem Senat folgen: Vertrag brechen', run: (C, x) => { const F = C.factions[x.f]; F.pact = 0; F.treaty = null; F.relRome -= 35; addRuhm(C, 10); annal(C, `Auf Druck des Senats bricht Rom den Vertrag mit den ${factionName(x.f)}.`, 'bad'); return `Der Vertrag ist gebrochen. Die ${factionName(x.f)} sind empört, der Senat jubelt (+10 Ruhm).`; } },
      { label: () => 'Den Senat beschwichtigen (−25 Ruhm)', run: C => { C.ruhm = Math.max(0, C.ruhm - 25); return 'Der Vertrag hält, dein Ansehen leidet.'; } },
      { label: x => `Neu verhandeln: Geschenk (${x.g} Gold)`, can: (C, x) => C.gold >= x.g, run: (C, x) => { C.gold -= x.g; const F = C.factions[x.f]; F.pact = Math.max(F.pact, seasonIndex(C) + 4); if (F.treaty) F.treaty.until = F.pact; F.relRome += 10; return `Die ${factionName(x.f)} bekräftigen den Vertrag, er gilt nun mindestens ein weiteres Jahr. Der Senat verstummt.`; } },
    ] },
  thronstreit: { img: 'ev_gesandter', title: 'Thronstreit', when: C => pactsOf(C).length > 0,
    make: C => { const f = pick(pactsOf(C)); return { f, g: 50 + owned(C, f).length * 12 }; },
    text: (C, x) => `Bei den ${factionName(x.f)} ist ein neuer Herrscher an der Macht. Er erkennt den Vertrag mit Rom nicht an, solange er nicht neu besiegelt wird.`,
    opts: [
      { label: x => `Gesandte mit Geschenken (${x.g} Gold)`, can: (C, x) => C.gold >= x.g, run: (C, x) => { C.gold -= x.g; C.factions[x.f].relRome += 5; return 'Der neue Herrscher besiegelt den Vertrag.'; } },
      { label: () => 'Neu verhandeln ohne Geschenke', run: (C, x) => { const F = C.factions[x.f]; if (Math.random() < clamp(.45 + F.relRome / 150, .1, .85)) return 'Er lässt sich überzeugen. Der Vertrag gilt weiter.'; F.pact = 0; F.treaty = null; annal(C, `Der Vertrag mit den ${factionName(x.f)} ist hinfällig.`, 'bad'); return 'Er lehnt ab. Der Vertrag ist hinfällig, ein Angriff ist wieder möglich.'; } },
      { label: () => 'Hinnehmen', run: (C, x) => { const F = C.factions[x.f]; F.pact = 0; F.treaty = null; F.relRome -= 10; annal(C, `Der Vertrag mit den ${factionName(x.f)} ist hinfällig.`, 'bad'); return 'Der Vertrag ist hinfällig.'; } },
    ] },
  volkszorn: { img: 'ev_aufstand', title: 'Volkszorn', when: C => volkszornCtx(C) !== null,
    make: C => volkszornCtx(C),
    text: (C, x) => `Das Volk von ${terrName(x.t)} gibt den ${factionName(x.f)} die Schuld an seiner Not und verlangt, den Vertrag zu brechen. Unruhe ${C.unrest[x.t]} von 100.`,
    opts: [
      { label: () => 'Brot und Spiele (60 Gold)', can: C => C.gold >= 60, run: (C, x) => { C.gold -= 60; C.unrest[x.t] = clamp(C.unrest[x.t] - 25, 0, 100); return 'Das Volk beruhigt sich, der Vertrag hält.'; } },
      { label: () => 'Dem Volk nachgeben: Vertrag brechen', run: (C, x) => { const F = C.factions[x.f]; F.pact = 0; F.treaty = null; F.relRome -= 30; C.unrest[x.t] = clamp(C.unrest[x.t] - 30, 0, 100); annal(C, `Unter dem Druck des Volkes bricht Rom den Vertrag mit den ${factionName(x.f)}.`, 'bad'); return 'Die Menge jubelt. Der Vertrag ist gebrochen.'; } },
    ] },
  schatz: { img: 'schatz', title: 'Ein vergessener Schatz', when: () => true, make: () => ({}),
    text: () => 'Bauern stoßen beim Pflügen auf ein uraltes Grab voller Beigaben.',
    opts: [
      { label: () => 'Bergen lassen', run: C => { const a = Math.random() < .55 ? dropArtifact(C) : null; if (a) return `Darin: ${ARTIFACTS[a].name}!`; C.gold += 90; return 'Nur Gold, aber viel davon: +90 Gold.'; } },
    ] },
  verrat: { img: 'ev_verrat', title: 'Ein Überläufer', when: C => ORDER.some(f => f !== 'rom' && f !== 'frei' && alive(C, f)),
    make: C => ({ f: pick(ORDER.filter(f => f !== 'rom' && f !== 'frei' && alive(C, f))), t: pick(owned(C)) }),
    text: (C, x) => `Ein Hauptmann der ${factionName(x.f)} läuft mit seinen Männern zu dir über und verrät die Pläne seines Herrn.`,
    opts: [
      { label: () => 'Aufnehmen', run: (C, x) => { const n = 6 + rnd(6); C.garrison[x.t] += n; const v = owned(C, x.f); if (v.length) { const id = pick(v); C.garrison[id] = Math.max(2, C.garrison[id] - n); } return `${n} Krieger verstärken ${terrName(x.t)}, der Feind ist geschwächt.`; } },
      { label: () => 'Dem Feind ausliefern', run: (C, x) => { C.factions[x.f].relRome += 25; return 'Ein Zeichen des guten Willens. Die Beziehungen bessern sich.'; } },
    ] },
  winter: { img: 'ev_winter', title: 'Ein harter Winter', when: C => C.season === 3 && !talent(C, 'winter'), make: () => ({}),
    text: () => 'Schnee bedeckt die Pässe. In den nördlichen Ländern erfrieren Männer in den Lagern.',
    opts: [
      { label: () => 'Pelze kaufen (50 Gold)', can: C => C.gold >= 50, run: C => { C.gold -= 50; return 'Die Lager halten durch.'; } },
      { label: () => 'Durchhalten', run: C => { let l = 0; for (const id of owned(C)) if (T.get(id).cy < 170) { const n = Math.floor(C.garrison[id] * .1); C.garrison[id] -= n; l += n; } return `${l} Männer erfrieren.`; } },
    ] },
  brand: { img: 'ev_brand', title: 'Feuer in Rom', when: C => C.owner.suedeuropa === 'rom' && C.gold > 80, make: () => ({}),
    text: () => 'Ein Großbrand wütet in der Hauptstadt. Wohin mit den Legionen?',
    opts: [
      { label: () => 'Löschen helfen', run: C => { C.gold = Math.round(C.gold * .9); C.garrison.suedeuropa = Math.max(1, C.garrison.suedeuropa - 3); return 'Die Stadt ist gerettet, der Schaden hält sich in Grenzen.'; } },
      { label: () => 'Die Schatzkammer retten', run: C => { C.unrest.suedeuropa = clamp((C.unrest.suedeuropa || 0) + 25, 0, 100); return 'Das Gold ist sicher, das Volk ist wütend.'; } },
    ] },
};

const pactsOf = C => ORDER.filter(f => f !== 'rom' && f !== 'frei' && alive(C, f) && hasPact(C, f));
function volkszornCtx(C) {
  for (const t of owned(C)) { if ((C.unrest[t] || 0) < 55) continue; const f = adjW(t).map(n => C.owner[n]).find(o => o !== 'rom' && o !== 'frei' && hasPact(C, o)); if (f) return { t, f }; }
  return null;
}
function rollEvent(C) {
  if (Math.random() > .55) return null;
  const keys = shuffle(Object.keys(EVENTS)).filter(k => EVENTS[k].when(C) && k !== C.lastEvent);
  for (const k of keys) {
    const ctx = EVENTS[k].make(C); if (!ctx) continue;
    if (Object.values(ctx).some(v => v === undefined)) continue;
    C.lastEvent = k; return { type: 'event', key: k, ctx };
  }
  return null;
}

// ---------- Kampf ohne Länderkarte (KI gegen KI, Aufstände) ----------
export function quickBattle(A, D, wall = 0, am = {}, dm = {}) {
  const r = (n, rr) => { const a = Array.from({ length: n }, () => 1 + rnd(6)); for (let k = 0; k < rr; k++) { const i = a.indexOf(1); if (i < 0) break; a[i] = 1 + rnd(6); } return a.sort((x, y) => y - x); };
  while (A > 0 && D > 0) {
    const ra = r(Math.min(3, A), am.atkReroll || 0), rd = r(Math.min(2, D), dm.defReroll || 0);
    if (wall) rd[0] += wall;
    for (let i = 0; i < Math.min(ra.length, rd.length); i++) { if (ra[i] > rd[i]) D--; else A--; }
  }
  return { attWon: D <= 0, A: Math.max(0, A), D: Math.max(0, D) };
}

// ---------- Jahreszeit beenden ----------
export function income(C) {
  const fx = equippedFx(C);
  let g = 0;
  for (const id of owned(C)) {
    const unrest = C.unrest[id] || 0;
    g += wealth(id) * 2.2 * (1 + (C.buildings[id]?.markt || 0) * .4) * (1 - unrest / 200) * (1 - (C.occ[id]?.share || 0));
  }
  for (const id of occOf(C, 'rom')) g += wealth(id) * 2.2 * C.occ[id].share * .7;   // besetzte Städte zahlen widerwillig
  g *= 1 + talent(C, 'steuern') * .12 + (fx.goldPct || 0) / 100;
  let trib = 0;
  let pays = 0;
  for (const f of ORDER) {
    const F = C.factions[f]; if (!F || !alive(C, f)) continue;
    if (F.tribute && F.tribute.until > seasonIndex(C)) trib += F.tribute.amount;
    if (F.romePays && F.romePays.until > seasonIndex(C)) pays += F.romePays.amount;
  }
  return { gold: Math.round(g), tribute: trib, upkeep: Math.floor(factionTroops(C, 'rom') / 25), pays };
}

export function endSeason(C) {
  const D = DIFF[C.diff], rep = { lines: [], battles: [] };
  const inc = income(C);
  syncVault(C);
  const net = inc.gold + inc.tribute - inc.upkeep - inc.pays;
  C.gold += net; C.stats.gold += Math.max(0, net);
  rep.lines.push(`Steuern +${inc.gold} Gold${inc.tribute ? `, Tribut +${inc.tribute}` : ''}${inc.upkeep ? `, Sold −${inc.upkeep}` : ''}${inc.pays ? `, Zahlungen an andere Reiche −${inc.pays}` : ''}.`);
  for (const f of ORDER) { const F = C.factions[f]; if (F?.tribute && F.tribute.until > seasonIndex(C) && alive(C, f)) aiPay(C, f, F.tribute.amount); }
  for (const f of ORDER) { const F = C.factions[f]; if (F?.romePays && F.romePays.until > seasonIndex(C)) { const cap = F.capital && C.owner[F.capital] === f ? F.capital : owned(C, f)[0]; if (cap) C.garrison[cap] += Math.round(F.romePays.amount / 10); } }
  if (C.gold < 0) { // Sold kann nicht bezahlt werden: Legionäre desertieren
    let n = Math.ceil(-C.gold / 2); C.gold = 0; const lost = n;
    for (const id of owned(C).sort((a, b) => C.garrison[b] - C.garrison[a])) { if (n <= 0) break; const d = Math.min(n, C.garrison[id] - 1); C.garrison[id] -= d; n -= d; }
    rep.lines.push(`Die Kasse ist leer: ${lost - n} Legionäre desertieren.`); annal(C, `Kein Sold: ${lost - n} Legionäre desertieren.`, 'bad');
  }

  // Aushebung in Roms Ländern
  for (const id of owned(C)) C.garrison[id] += 1 + talent(C, 'rekruten') + (C.buildings[id]?.kaserne || 0) * 3;
  // Unruhe
  const fx = equippedFx(C);
  for (const id of owned(C)) {
    let u = (C.unrest[id] || 0) - 7 - talent(C, 'verwaltung') * 5 - (C.buildings[id]?.tempel || 0) * 6 - (fx.unrest || 0);
    if (C.garrison[id] < 4) u += 8;
    if (id === 'suedeuropa') u -= 5;
    C.unrest[id] = clamp(Math.round(u), 0, 100);
    if (C.unrest[id] >= 70 && Math.random() < (C.unrest[id] - 55) / 70) {
      const rebels = 5 + Math.round(wealth(id) * .8);
      const r = quickBattle(rebels, C.garrison[id], 0);
      if (r.attWon) { const lostG = loseVault(C, id); if (lostG) rep.lines.push(`Der Schatz von ${terrName(id)} (${lostG} Gold) ist verloren.`); C.owner[id] = 'frei'; C.garrison[id] = Math.max(3, r.A); delete C.unrest[id]; delete C.deploy[id]; rep.lines.push(`Aufstand! ${terrName(id)} fällt an die Aufständischen.`); annal(C, `Aufstand in ${terrName(id)}: das Land ist verloren.`, 'bad'); }
      else { C.garrison[id] = Math.max(1, r.D); C.unrest[id] = 30; rep.lines.push(`Aufstand in ${terrName(id)} niedergeschlagen.`); annal(C, `Aufstand in ${terrName(id)} niedergeschlagen.`); }
    }
  }
  const tempelRuhm = owned(C).reduce((a, id) => a + (C.buildings[id]?.tempel || 0) * 3, 0);
  if (tempelRuhm) addRuhm(C, tempelRuhm);

  // Die anderen Reiche wachsen
  for (const id of WORLD.territories.map(t => t.id)) {
    const f = C.owner[id]; if (f === 'rom') continue;
    if (f === 'frei') { if (C.garrison[id] < 8 + wealth(id)) C.garrison[id] += 1; continue; }
    const capB = C.factions[f].capital === id ? 3 : 0;
    C.garrison[id] += Math.round((2 + wealth(id) / 5 + capB) * D.grow * (1 - (C.occ[id]?.share || 0) * .7));
  }
  // Pakte, Beziehungen
  for (const f of ORDER) { const F = C.factions[f]; if (!F) continue; F.relRome = clamp(Math.round(F.relRome * .97), -100, 100); }

  // Feldzüge der KI (nicht im Winter, außer aggressiv)
  const atks = [];
  for (const f of shuffle(ORDER.filter(f => f !== 'rom' && f !== 'frei' && alive(C, f)))) {
    const F = C.factions[f];
    if (isWinter(C) && F.persona !== 'aggressiv') continue;
    const per = { aggressiv: 1.25, gierig: 1.05, ausgewogen: 1, vorsichtig: .8 }[F.persona] || 1;
    let n = D.attacks + (F.persona === 'aggressiv' && seasonIndex(C) > 8 ? 1 : 0);
    const moves = [];
    const pact = hasPact(C, f);
    for (const from of owned(C, f)) {
      const g = C.garrison[from];
      // Befreiung: römische Besatzung im eigenen Land vertreiben
      const ro = C.occ[from];
      if (ro && ro.by === 'rom' && g >= 6 && (!pact || Math.random() < .25)) {
        const ratio = g / (occTroops(ro) * 1.4 + 2);
        if (ratio >= 1.2 / Math.sqrt(D.aggro * per) && (!pact || ratio >= BREACH[F.persona])) moves.push({ from, to: from, score: ratio * per * D.aggro + .4, army: 0, breach: pact });
      }
      if (g < 8) continue;
      for (const to of adjW(from)) {
        const o = C.owner[to]; if (o === f) continue;
        const oc = C.occ[to];
        if (oc && !(o === 'rom' && oc.by === f)) continue;   // fremde Besatzungen: nicht einmischen
        if (o === 'rom' && seasonIndex(C) < 2) continue;
        const breach = o === 'rom' && pact;
        if (o !== 'rom' && o !== 'frei' && C.factions[o].pact > seasonIndex(C) && Math.random() < .5) continue;
        const own = oc ? occTroops(oc) : 0;
        const defS = C.garrison[to] + cities(to) * .7 * (1 - (oc?.share || 0)) + (o === 'rom' ? (C.buildings[to]?.festung || 0) * 4 + 3 : 0);
        const ratio = (g - 4 + own) / defS;
        if (breach && (ratio < BREACH[F.persona] || Math.random() > .3)) continue;   // Vertragsbruch nur bei großem Vorteil
        let score = ratio * per * D.aggro + (o === 'frei' ? .25 : 0) + (o === 'rom' ? (-C.factions[f].relRome / 150) + vaultOf(C, to) / 400 : 0) + Math.random() * .3;
        if (ratio >= 1.35 / Math.sqrt(D.aggro * per)) moves.push({ from, to, score, army: g - 4, breach });
      }
    }
    moves.sort((a, b) => b.score - a.score);
    const used = new Set();
    for (const m of moves) { if (n <= 0) break; if (used.has(m.from) || used.has(m.to)) continue; used.add(m.from); used.add(m.to); n--; atks.push({ f, ...m }); }
  }
  for (const a of atks) {
    if (a.from === a.to) {   // Befreiung
      if (C.owner[a.to] === a.f && C.occ[a.to]?.by === 'rom') { if (a.breach) aiBreak(C, a.f); C.queue.push({ type: 'verteidigung', f: a.f, from: a.to, target: a.to, army: 0, kind: 'befreiung', breach: a.breach }); }
      continue;
    }
    if (C.owner[a.from] !== a.f || C.garrison[a.from] < 8) continue;
    const army = Math.min(a.army, C.garrison[a.from] - 4);
    const o = C.owner[a.to];
    if (o === a.f) continue;
    C.garrison[a.from] -= army;
    if (o === 'rom') {
      if (a.breach) aiBreak(C, a.f);
      C.queue.push({ type: 'verteidigung', f: a.f, from: a.from, target: a.to, army, breach: a.breach, kind: C.occ[a.to]?.by === a.f ? 'fortsetzen' : 'eroberung' });
      continue;
    }
    const D2 = Math.round(C.garrison[a.to] + 2);   // wie in den Länderschlachten: nur Hauptstadt und große Städte haben Extra-Wachen
    const r = quickBattle(army, D2, o !== 'frei' && C.factions[o].capital === a.to ? 1 : 0, aiMods(C, a.f), o === 'frei' ? {} : aiMods(C, o, true));
    if (r.attWon) {
      C.owner[a.to] = a.f; C.garrison[a.to] = Math.max(2, r.A);
      rep.battles.push({ f: a.f, to: a.to, from: o, won: true });
      if (o !== 'frei' && C.factions[o].capital === a.to) { const cf = capitalFell(C, o); rep.lines.push(`Die ${factionName(a.f)} erobern die Hauptstadt der ${factionName(o)}!${cf.destroyed ? ` Das Reich der ${factionName(o)} ist untergegangen.` : ''}`); }
      else rep.lines.push(`${factionName(a.f)} erobern ${terrName(a.to)}${o === 'frei' ? '' : ' von ' + factionName(o)}.`);
    } else {
      C.garrison[a.to] = Math.max(2, Math.round(r.D * C.garrison[a.to] / Math.max(1, D2)));
      rep.battles.push({ f: a.f, to: a.to, from: o, won: false });
    }
  }
  // Tribut-Ende, Pakt-Ende
  for (const f of ORDER) {
    const F = C.factions[f]; if (!F) continue;
    if (F.tribute && F.tribute.until <= seasonIndex(C)) F.tribute = null;
    if (F.romePays && F.romePays.until <= seasonIndex(C)) F.romePays = null;
    if (F.treaty && F.treaty.until <= seasonIndex(C)) { annal(C, `Der Vertrag mit den ${factionName(f)} ist ausgelaufen.`); F.treaty = null; }
  }
  for (const id of Object.keys(C.loot)) {
    if (C.owner[id] === 'rom') { delete C.loot[id]; continue; }
    const full = lootFull(C, id); C.loot[id] = Math.min(full, C.loot[id] + full * .15);
    if (C.loot[id] >= full) delete C.loot[id];
  }

  // Jahreszeit weiter
  C.season++; if (C.season > 3) { C.season = 0; C.year++; }
  C.campaignsLeft = 1 + talent(C, 'gewaltmarsch');
  C.marches = 3;
  const qd = checkQuests(C);
  rep.quests = qd;
  if (!C.quests.some(q => !q.done && !q.failed)) newQuest(C);
  else if (Math.random() < .3) newQuest(C);
  const ev = rollEvent(C); if (ev) C.queue.push(ev);
  recordHistory(C);
  syncVault(C);
  checkEnd(C);
  return rep;
}

export function recordHistory(C) {
  const row = { y: C.year, s: C.season };
  for (const f of ORDER) row[f] = owned(C, f).length;
  C.stats.history.push(row);
  if (C.stats.history.length > 600) C.stats.history.shift();
}

export function checkEnd(C) {
  const n = owned(C).length;
  if (n === WORLD.territories.length) { C.over = 'sieg'; annal(C, `${C.name} herrscht über die ganze Welt.`, 'gold'); }
  else if (n === 0) { C.over = 'niederlage'; annal(C, 'Das Reich ist untergegangen.', 'bad'); }
  return C.over;
}

// Ereignis-Entscheidung ausführen
export function resolveEvent(C, item, optIdx) {
  const E = EVENTS[item.key]; const o = E.opts[optIdx];
  if (o.can && !o.can(C, item.ctx)) return null;
  const text = o.run(C, item.ctx);
  syncVault(C);
  annal(C, `${E.title}: ${text}`);
  checkEnd(C);
  return text;
}

// Verteidigung ohne eigenes Eingreifen: die Garnison kämpft auf der Länderkarte mit Bots
export async function autoBattle(C, g) {
  let steps = 0;
  while (g.s.phase !== 'over' && steps < 5e5) {
    for (const _ of botTurn(g)) { if (++steps > 5e5) break; }
    if (g.s.phase !== 'over') g.endTurn();
  }
  if (g.s.phase !== 'over') { g.s.winner = 1; g.s.winReason = 'winter'; g.s.phase = 'over'; }
  return applyBattle(C, g.s, { auto: true });
}

// Ist ein angekündigter Angriff auf Rom noch möglich? Sonst kehrt das Heer heim.
export function defenseValid(C, it) {
  if (it.kind === 'befreiung') return C.owner[it.target] === it.f && C.occ[it.target]?.by === 'rom';
  return C.owner[it.target] === 'rom' && (!C.occ[it.target] || C.occ[it.target].by === it.f) && !(hasPact(C, it.f) && !it.breach);
}
export function cancelAttack(C, it) { if (it.army && C.owner[it.from] === it.f) C.garrison[it.from] += it.army; }

// Probeschlachten mit Bots: Wie oft gewinnt der Angreifer? (Prognosen vor Entscheidungen, Verhandlungen)
function runBots(g, max = 2e5) {
  let steps = 0;
  while (g.s.phase !== 'over' && steps < max) { for (const _ of botTurn(g)) { if (++steps > max) break; } if (g.s.phase !== 'over') g.endTurn(); }
  if (g.s.phase !== 'over') { g.s.winner = 1; g.s.winReason = 'winter'; g.s.phase = 'over'; }
}
const tally = (out, g) => {
  const ids = Object.keys(g.s.owner), a = ids.filter(id => g.s.owner[id] === 0).length;
  if (g.s.winner === 0 && (g.s.winReason === 'eroberung' || g.s.winReason === 'vernichtung')) out.att++;
  else if (g.s.winReason === 'abgewehrt' || a === 0) out.def++;
  else out.mixed++;
  out.share += a / ids.length;
};
export async function simulate(C, opts, n = 12) {
  const out = { att: 0, def: 0, mixed: 0, share: 0, n };
  for (let i = 0; i < n; i++) { const g = await setupBattle(C, { ...opts, human: false }); runBots(g); tally(out, g); }
  return { pAtt: out.att / n, pDef: out.def / n, pMixed: out.mixed / n, share: out.share / n, n };
}
// laufende Schlacht vom aktuellen Stand aus mehrfach zu Ende spielen lassen
export function simulateFrom(state, n = 10) {
  const out = { att: 0, def: 0, mixed: 0, share: 0, n };
  for (let i = 0; i < n; i++) {
    const s = JSON.parse(JSON.stringify(state));
    s.players.forEach(p => { p.human = false; p.bot ||= 'mittel'; });
    const g = new Game(s);
    if (g.s.pendingMove) g.move(g.s.pendingMove.max);
    runBots(g, 1.2e5); tally(out, g);
  }
  return { pAtt: out.att / n, pDef: out.def / n, pMixed: out.mixed / n, share: out.share / n, n };
}

// Grobe Einschätzung für die Vorschau eines Feldzugs
export function forecast(C, from, target, army) {
  const A = army * (1 + armyPct(C) / 100);
  // gemessen mit tools/calib.mjs: bei A/D um 0,8 gewinnt ein Bot-Heer etwa jede zweite Schlacht
  const D = C.garrison[target] + cities(target) * 1.45;
  const r = A / D;
  return r > 1.3 ? 'Überlegen' : r > 1 ? 'Günstig' : r > .75 ? 'Ausgeglichen' : r > .55 ? 'Riskant' : 'Tollkühn';
}
