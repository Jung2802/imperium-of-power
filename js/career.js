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
const factionTroops = (C, f) => owned(C, f).reduce((a, id) => a + C.garrison[id], 0);
export const strength = factionTroops;
export const alive = (C, f) => owned(C, f).length > 0;
export const tech = (C, f) => f === 'frei' ? 0 : Math.min(3, Math.floor(seasonIndex(C) / DIFF[C.diff].tech) + (C.factions[f]?.techBonus || 0));
export const relText = v => v >= 50 ? 'Verbündet' : v >= 15 ? 'Freundlich' : v > -15 ? 'Neutral' : v > -50 ? 'Feindselig' : 'Todfeind';
export const hasPact = (C, f) => (C.factions[f]?.pact || 0) > seasonIndex(C);
function annal(C, text, kind = 'info') { C.annals.push({ y: C.year, s: C.season, text, kind }); if (C.annals.length > 400) C.annals.shift(); }

// ---------- Neue Karriere ----------
export function newCareer({ name = 'Imperator', diff = 'konsul' }) {
  const D = DIFF[diff];
  const C = {
    v: 1, name, diff, year: 1, season: 0, gold: D.gold, ruhm: 0, level: 1, points: 1,
    talents: {}, forge: { waffen: 0, ruestung: 0, belagerung: 0, reiterei: 0, feldzeichen: 0 },
    artifacts: ['helm'], equipped: ['helm'],
    owner: {}, garrison: {}, buildings: {}, unrest: {},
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

// Einfluss aller Boni auf die Legionen in einer Schlacht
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
  if (defending) m.incomeMul = .85;
  return m;
}
export const armyPct = C => (equippedFx(C).armyPct || 0) + talent(C, 'veteranen') * 8 + C.forge.feldzeichen * 5;
export const ruhmMul = C => 1 + ((equippedFx(C).ruhmPct || 0) + C.forge.feldzeichen * 10) / 100;
export const startCards = C => talent(C, 'kartenkunde') + (equippedFx(C).startCards || 0);
function aiMods(C, f, defending) {
  const t = tech(C, f), D = DIFF[C.diff];
  const m = { atkReroll: t >= 1 ? 1 : 0, defReroll: t >= 2 ? 1 : 0, siege: t >= 3 ? 1 : 0, reinf: defending ? 0 : 3 };
  if (defending) m.incomeMul = f === 'frei' ? D.defMul * .8 : D.defMul;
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
// side: 'angriff' (Rom greift an) oder 'verteidigung' (KI greift Rom an)
export async function setupBattle(C, { target, from, army, attacker, defender, human = true }) {
  const map = await prepareMap(target);
  const ids = map.territories.map(t => t.id);
  const Tm = new Map(map.territories.map(t => [t.id, t]));
  let entry = (map.entry && map.entry[from]) || [];
  entry = entry.filter(id => Tm.has(id));
  if (!entry.length) entry = [ids[rnd(ids.length)]];
  const capital = (map.territories.find(t => t.capital) || map.territories[0]).id;
  if (entry.includes(capital) && entry.length > 1) entry = entry.filter(id => id !== capital);
  if (entry.includes(capital)) entry = [map.territories.find(t => t.id !== capital && t.adj.length).id];

  const atkIsRome = attacker === 'rom';
  const pct = atkIsRome ? armyPct(C) : 0;
  let A = Math.round(army * (1 + pct / 100));
  if (isWinter(C) && atkIsRome && !talent(C, 'winter')) A = Math.round(A * .9);
  A = Math.max(entry.length + 1, A);

  // Verteidiger: Garnison plus Miliz der Städte, Schwerpunkt Hauptstadt und Grenzen zum Angreifer
  const G = C.garrison[target];
  const owner = {}, troops = {};
  for (const id of ids) { owner[id] = 1; troops[id] = 1; }
  for (const id of entry) { owner[id] = 0; troops[id] = 1; }
  const dist = {}; const q = [...entry]; entry.forEach(id => dist[id] = 0);
  while (q.length) { const c = q.shift(); for (const n of Tm.get(c).adj) if (dist[n] === undefined) { dist[n] = dist[c] + 1; q.push(n); } }
  const def = ids.filter(id => owner[id] === 1);
  for (const id of def) { const t = Tm.get(id); if (t.val >= 3) troops[id] += 1; if (id === capital) troops[id] += 2; }
  const weight = id => (Tm.get(id).val || 1) + (id === capital ? 4 : 0) + Math.max(0, 3 - (dist[id] ?? 4));
  const W = def.reduce((a, id) => a + weight(id), 0);
  let pool = G;
  for (const id of def) { const n = Math.floor(G * weight(id) / W); troops[id] += n; pool -= n; }
  while (pool-- > 0) troops[def[rnd(def.length)]]++;

  // Mauern: Karte + Festung des Verteidigers (falls Rom verteidigt)
  const walls = {};
  const fest = defender === 'rom' ? (C.buildings[target]?.festung || 0) : (tech(C, defender) >= 2 ? 1 : 0) * (defender === 'frei' ? 0 : 1);
  for (const t of map.territories) { const w = Math.min(MAX_WALL, (t.walls || 0) + (t.val >= 2 || t.capital ? fest : 0)); if (w) walls[t.id] = w; }

  const D = DIFF[C.diff];
  const romeP = (side) => ({ name: C.name, faction: 'rom', human, bot: human ? undefined : 'mittel', mods: romeMods(C, side === 'def'), startCards: side === 'att' ? startCards(C) : 0 });
  const aiP = (f, side) => ({ name: f === 'frei' ? `Freie Stämme` : factionName(f), faction: f === 'frei' ? 'barbaren' : f, bot: f === 'frei' ? 'mittel' : D.ai, persona: PERSONA[f], mods: aiMods(C, f, side === 'def') });
  const players = [atkIsRome ? romeP('att') : aiP(attacker, 'att'), defender === 'rom' ? romeP('def') : aiP(defender, 'def')];
  const g = Game.createBattle({
    mapId: map.id, players, owner, troops, walls, first: 0,
    settings: { mode: 'eroberung', cards: 'steigend', fortify: 'verbunden', mods: { fog: false }, minIncome: 2 },
    conquest: { attacker: 0, defender: 1, capital, need: .5, maxRounds: maxRounds(C) },
  });
  g.s.reinforcements += A - entry.length;   // das Invasionsheer wird zu Beginn auf die Brückenköpfe gesetzt
  const D0 = def.reduce((a, id) => a + troops[id], 0);
  g.s.career = { target, from, army, A, attacker, defender, entry, capital, G, D0 };
  return g;
}
export const factionName = f => ({ rom: 'Rom', germanen: 'Germanen', karthago: 'Karthago', sparta: 'Sparta', mongolen: 'Mongolen', ritter: 'Kreuzritter', samurai: 'Samurai', azteken: 'Azteken', inka: 'Inka', frei: 'Freie Stämme' }[f] || f);

// ---------- Feldzug starten / abschließen ----------
export function canCampaign(C, from, target) {
  if (C.owner[from] !== 'rom' || C.owner[target] === 'rom') return 'Kein gültiges Ziel.';
  if (!adjW(from).includes(target)) return 'Das Ziel grenzt nicht an dieses Land.';
  if (C.campaignsLeft <= 0) return 'In dieser Jahreszeit ist kein Feldzug mehr möglich.';
  if (C.garrison[from] < 6) return 'Für einen Feldzug braucht das Land mindestens 6 Truppen.';
  return null;
}
export function beginCampaign(C, from, target, army) {
  army = clamp(Math.floor(army), 4, C.garrison[from] - 2);
  C.garrison[from] -= army; C.campaignsLeft--;
  const f = C.owner[target];
  if (f !== 'frei' && hasPact(C, f)) { breakPact(C, f); }
  return { from, target, army, attacker: 'rom', defender: f };
}

// Ergebnis einer Schlacht in die Kampagne übernehmen. Gibt einen Bericht zurück.
export function applyBattle(C, s, { auto = false } = {}) {
  const k = s.career; const att = k.attacker, def = k.defender;
  const sum = pi => Object.keys(s.owner).filter(id => s.owner[id] === pi).reduce((a, id) => a + s.troops[id], 0);
  const attWon = s.winner === 0;
  // Nur das eigentliche Heer bzw. die Garnison kehrt in die Weltkarte zurück, nicht Milizen und Nachschub der Schlacht
  const D0 = k.D0 || Math.max(1, k.G);
  const attLeft = () => Math.min(sum(0), k.A);
  const defLeft = () => Math.max(1, Math.round(k.G * Math.min(1, sum(1) / D0)));
  const all = Object.keys(s.owner).length;
  const romeSide = att === 'rom' ? 0 : 1;
  const romeCities = Object.keys(s.owner).filter(id => s.owner[id] === romeSide).length;
  const rep = { target: k.target, attWon, attacker: att, defender: def, reason: s.winReason, rounds: s.round, gold: 0, ruhm: 0, artifact: null, levelUp: 0, auto, lostA: 0 };
  C.stats.battles++;
  const mul = ruhmMul(C) * (auto ? .5 : 1);
  if (att === 'rom') {
    if (attWon) {
      const surv = Math.max(1, attLeft());
      C.owner[k.target] = 'rom'; C.garrison[k.target] = surv; C.unrest[k.target] = 55; C.buildings[k.target] = {};
      const capFall = def !== 'frei' && C.factions[def].capital === k.target;
      rep.gold = Math.round((wealth(k.target) * 9 + 30) * (1 + (equippedFx(C).lootPct || 0) / 100) * (capFall ? 1.6 : 1));
      rep.ruhm = Math.round((30 + romeCities * 4 + (capFall ? 40 : 0) + (def === 'frei' ? 0 : 15)) * mul);
      C.stats.won++; C.stats.conquered++; C.stats.cities += romeCities;
      annal(C, `${terrName(k.target)} erobert${def === 'frei' ? '' : ' (' + factionName(def) + ')'}. ${romeCities} Städte gefallen.`, 'gold');
      const chance = (auto ? .18 : .38) + (capFall ? .3 : 0) + (def === 'frei' ? -.08 : 0);
      if (Math.random() < chance) rep.artifact = dropArtifact(C, capFall ? 1 : 0);
      if (def !== 'frei') { C.factions[def].relRome -= 15; if (capFall) rep.collapse = capitalFell(C, def); }
      checkQuests(C, rep);
    } else {
      const back = s.winReason === 'rueckzug' || s.winReason === 'winter' ? Math.round(attLeft() * .75) : 0;
      C.garrison[k.from] += back;
      C.garrison[k.target] = Math.max(3, defLeft());
      rep.ruhm = s.winReason === 'rueckzug' && s.round < 3 ? 0 : Math.round(8 * mul); rep.back = back;
      C.stats.lost++;
      annal(C, `Der Feldzug gegen ${terrName(k.target)} ist gescheitert${back ? `, ${back} Legionäre kehren heim` : ''}.`, 'bad');
    }
  } else { // Rom verteidigt
    if (attWon) {
      C.owner[k.target] = att; C.garrison[k.target] = Math.max(2, attLeft());
      delete C.unrest[k.target]; C.buildings[k.target] = {};
      rep.ruhm = 0; C.stats.lost++;
      annal(C, `${factionName(att)} erobert ${terrName(k.target)}.`, 'bad');
      if (k.target === 'suedeuropa') { C.ruhm = Math.max(0, C.ruhm - 80); for (const id of owned(C)) C.unrest[id] = clamp((C.unrest[id] || 0) + 20, 0, 100); annal(C, 'Rom ist gefallen! Das Reich ist in Aufruhr.', 'bad'); rep.romeFell = true; }
    } else {
      C.garrison[k.target] = defLeft();
      rep.ruhm = Math.round(25 * mul); rep.gold = 20 + wealth(k.target) * 3; C.stats.won++; C.stats.defended++;
      annal(C, `${terrName(k.target)} gegen ${factionName(att)} gehalten.`, 'gold');
      if (att !== 'frei') C.factions[att].relRome -= 5;
    }
  }
  C.gold += rep.gold; C.stats.gold += rep.gold;
  rep.levelUp = addRuhm(C, rep.ruhm);
  C.buffs = {};
  C.battle = null;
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
  C.gold -= cost; C.garrison[id] += n; return true;
}
export function build(C, id, key) {
  const lvl = C.buildings[id]?.[key] || 0, B = BUILD[key];
  if (C.owner[id] !== 'rom' || lvl >= B.max || C.gold < B.cost[lvl]) return false;
  C.gold -= B.cost[lvl]; (C.buildings[id] ||= {})[key] = lvl + 1;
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
export function breakPact(C, f) {
  C.factions[f].pact = 0; C.factions[f].relRome -= 60;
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
  gesandter: { img: 'ev_gesandter', title: 'Ein Gesandter', when: C => ORDER.some(f => f !== 'rom' && f !== 'frei' && alive(C, f) && !hasPact(C, f)),
    make: C => ({ f: pick(ORDER.filter(f => f !== 'rom' && f !== 'frei' && alive(C, f) && !hasPact(C, f))) }),
    text: (C, x) => `${LEADER[x.f].title} der ${factionName(x.f)} schickt einen Gesandten und bietet Frieden für zwei Jahre an.`,
    opts: [
      { label: () => 'Frieden schließen', run: (C, x) => { C.factions[x.f].pact = seasonIndex(C) + 8; C.factions[x.f].relRome = Math.max(20, C.factions[x.f].relRome); annal(C, `Frieden mit ${factionName(x.f)}.`); return 'Der Pakt ist besiegelt.'; } },
      { label: () => 'Den Gesandten verjagen', run: (C, x) => { C.factions[x.f].relRome -= 20; addRuhm(C, 15); return 'Rom verhandelt nicht. +15 Ruhm.'; } },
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
    g += wealth(id) * 2.2 * (1 + (C.buildings[id]?.markt || 0) * .4) * (1 - unrest / 200);
  }
  g *= 1 + talent(C, 'steuern') * .12 + (fx.goldPct || 0) / 100;
  let trib = 0;
  for (const f of ORDER) { const F = C.factions[f]; if (F?.tribute && F.tribute.until > seasonIndex(C) && alive(C, f)) trib += F.tribute.amount; }
  return { gold: Math.round(g), tribute: trib, upkeep: Math.floor(factionTroops(C, 'rom') / 25) };
}

export function endSeason(C) {
  const D = DIFF[C.diff], rep = { lines: [], battles: [] };
  const inc = income(C);
  const net = inc.gold + inc.tribute - inc.upkeep;
  C.gold += net; C.stats.gold += Math.max(0, net);
  rep.lines.push(`Steuern +${inc.gold} Gold${inc.tribute ? `, Tribut +${inc.tribute}` : ''}${inc.upkeep ? `, Sold −${inc.upkeep}` : ''}.`);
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
      if (r.attWon) { C.owner[id] = 'frei'; C.garrison[id] = Math.max(3, r.A); delete C.unrest[id]; rep.lines.push(`Aufstand! ${terrName(id)} fällt an die Aufständischen.`); annal(C, `Aufstand in ${terrName(id)}: das Land ist verloren.`, 'bad'); }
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
    C.garrison[id] += Math.round((2 + wealth(id) / 5 + capB) * D.grow);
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
    for (const from of owned(C, f)) {
      const g = C.garrison[from]; if (g < 8) continue;
      for (const to of adjW(from)) {
        const o = C.owner[to]; if (o === f) continue;
        if (o === 'rom' && (hasPact(C, f) || seasonIndex(C) < 2)) continue;
        if (o !== 'rom' && o !== 'frei' && C.factions[o].pact > seasonIndex(C) && Math.random() < .5) continue;
        const defS = C.garrison[to] + cities(to) * .7 + (o === 'rom' ? (C.buildings[to]?.festung || 0) * 4 + 3 : 0);
        const ratio = (g - 4) / defS;
        let score = ratio * per * D.aggro + (o === 'frei' ? .25 : 0) + (o === 'rom' ? (-C.factions[f].relRome / 150) : 0) + Math.random() * .3;
        if (ratio >= 1.35 / Math.sqrt(D.aggro * per)) moves.push({ from, to, score, army: g - 4 });
      }
    }
    moves.sort((a, b) => b.score - a.score);
    const used = new Set();
    for (const m of moves) { if (n <= 0) break; if (used.has(m.from) || used.has(m.to)) continue; used.add(m.from); used.add(m.to); n--; atks.push({ f, ...m }); }
  }
  for (const a of atks) {
    if (C.owner[a.from] !== a.f || C.garrison[a.from] < 8) continue;
    const army = Math.min(a.army, C.garrison[a.from] - 4);
    const o = C.owner[a.to];
    if (o === a.f) continue;
    C.garrison[a.from] -= army;
    if (o === 'rom') { C.queue.push({ type: 'verteidigung', f: a.f, from: a.from, target: a.to, army }); continue; }
    const D2 = Math.round(C.garrison[a.to] + cities(a.to) * .7);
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
  for (const f of ORDER) { const F = C.factions[f]; if (F?.tribute && F.tribute.until <= seasonIndex(C)) F.tribute = null; }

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

// Grobe Einschätzung für die Vorschau eines Feldzugs
export function forecast(C, from, target, army) {
  const A = army * (1 + armyPct(C) / 100);
  // gemessen mit tools/calib.mjs: bei A/D um 0,8 gewinnt ein Bot-Heer etwa jede zweite Schlacht
  const D = C.garrison[target] + cities(target) * 1.45;
  const r = A / D;
  return r > 1.3 ? 'Überlegen' : r > 1 ? 'Günstig' : r > .75 ? 'Ausgeglichen' : r > .55 ? 'Riskant' : 'Tollkühn';
}
