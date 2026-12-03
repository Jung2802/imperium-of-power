// Bot-Gegner (v2). botTurn() ist ein Generator: Jeder Schritt wird von der Oberfläche
// mit kurzer Pause abgespielt; in Tests läuft er einfach durch.
//
// Kern: exakte Kampfwahrscheinlichkeiten (Tabelle per DP, inkl. Mauern, Neuwürfen, Schildwall,
// Sturmangriff), Erwartungswert jedes Angriffs in "Truppen-Äquivalenten", Verstärkung nach
// Grenznutzen (Angriffspotenzial gegen Bedrohung), mehrere Verlegungen, Modus-Ziele
// (Geheimauftrag, Hauptstädte, Eroberungsschlacht). Gewichte per Selbstspiel trainiert (tools/train.mjs).
import { rnd } from './engine.js';

// ---------------- Stufen ----------------
// Grundgewichte; jede Stufe überschreibt einzelne Werte.
const BASE = {
  terr: 1.5,    // Wert eines Gebiets
  card: 1.0,    // Wert der Feldzugkarte für die erste Eroberung im Zug (x nächster Tausch / 3)
  cProg: 2.0,   // Fortschritt in einer Region (x Regionswert)
  cDone: 2.5,   // Region komplett (x Regionswert)
  cHold: 1.2,   // gehaltene Region verteidigen (x Bonus)
  dExp: 0.6,    // Regionswert = Bonus / Grenzgebiete^dExp
  brk: 0.8,     // gegnerischen Regionsbonus brechen (x Bonus)
  elim: 5,      // Gegner vernichten
  elimC: 1.0,   // je erbeuteter Karte (x Kartenwert)
  elimMax: 4,   // bis zu so vielen Restgebieten wird Vernichtung geplant
  lead: 0.4,    // Führenden bevorzugt angreifen
  barbF: 0.7,   // Barbaren-Gebiete
  kill: 0.6,    // Wert einer getöteten Gegnertruppe (eigene = 1)
  thr: 0.3,     // Mindestwert für einen Angriff
  minP: 0.2,    // Mindest-Siegchance
  cont: 0.0,    // weiterwürfeln, solange Erwartungswert darüber
  keepR: 0.5,   // Risiko am Ausgangsgebiet auch bei Sieg
  expo: 0.4,    // neues Gebiet gefährdet
  follow: 0.3,  // Folgeangriffe aus dem neuen Gebiet
  defW: 1.0,    // Gewicht der Verteidigung
  eInc: 0.5,    // Anteil des gegnerischen Nachschubs in der Bedrohung
  eAgg: 0.6,    // Wahrscheinlichkeit, dass ein Gegner wirklich angreift
  pot: 1.0,     // Angriffspotenzial bei der Verstärkung
  potF: 0.4,    // Angriffspotenzial beim Verlegen (nächster Zug)
  front: 0.05,  // Truppen Richtung Front ziehen
  trade: 4,     // freiwillig tauschen ab so vielen Karten
  chain: 3,     // Länge geplanter Angriffsketten
  noise: 0,     // Zufall in den Bewertungen (schwächere Stufen)
  maxAtt: 40, fortN: 6,
  miss: 1.5, missT: 1.5, cap: 6, capH: 4, win: 60,
  conqCap: 12, conqT: 1.0, conqDist: 1.5, urg: 1.0,
  lateR: 35,    // ab dieser Runde aggressiver
  block: 1.0,   // Geheimauftrag: Gegner nahe an zwei Regionen bremsen
  qThrA: 0, qThrD: 0.5, qDefA: 0.6, // Eroberungsschlacht: Angriffsschwelle Angreifer/Verteidiger, Vorsicht Angreifer
};
const lvl = o => ({ ...BASE, ...o });
const TRAINED = {terr: 0.903, card: 1.393, cProg: 2.028, cDone: 2.644, cHold: 1.211, dExp: 0.907, brk: 0.293, elim: 4.702, elimC: 1.153, elimMax: 4, lead: 0.451, kill: 0.576, thr: 1.237, minP: 0.071, cont: 0.435, keepR: 0.436, expo: 0.769, follow: 0.278, defW: 1.164, eInc: 0.276, eAgg: 0.736, pot: 0.949, potF: 0.546, front: 0.002, trade: 4, chain: 3, lateR: 66.962, miss: 2.265, missT: 1.911, cap: 6.737, capH: 5.915};
export const LEVEL = {
  leicht: lvl({ noise: 4, maxAtt: 6, fortN: 1, chain: 1, thr: 1.5, minP: 0.5, defW: 0.3, pot: 0.5, follow: 0, lead: 0, elim: 1, elimC: 0, cDone: 0.8, cProg: 0.8, trade: 5, weak: 1 }),
  mittel: lvl({ noise: 1.5, maxAtt: 20, fortN: 3, chain: 2, thr: 0.8, minP: 0.35, defW: 0.7, follow: 0.1 }),
  schwer: lvl({}),
  // Gewichte aus dem Selbstspiel-Training (tools/train.mjs, 40 Generationen, tools/train-best.json)
  legendaer: lvl({ ...TRAINED, maxAtt: 60, fortN: 8 }),
};
const PERSONA = {
  aggressiv: L => ({ ...L, thr: L.thr - 0.8, minP: Math.max(0.05, L.minP - 0.08), pot: L.pot * 1.2, defW: L.defW * 0.8, kill: L.kill * 1.1 }),
  vorsichtig: L => ({ ...L, thr: L.thr + 0.8, minP: Math.min(0.9, L.minP + 0.1), defW: L.defW * 1.3, eAgg: L.eAgg * 1.15 }),
  gierig: L => ({ ...L, cDone: L.cDone * 1.3, cProg: L.cProg * 1.2, card: L.card * 1.3, elim: L.elim * 1.3, elimC: L.elimC * 1.2 }),
  ausgewogen: L => L,
};
const personaCache = new WeakMap();
function levelFor(p) {
  const L = LEVEL[p.bot] || LEVEL.mittel;
  const f = PERSONA[p.persona];
  if (!f || f === PERSONA.ausgewogen) return L;
  let m = personaCache.get(L); if (!m) personaCache.set(L, m = {});
  return m[p.persona] ||= f(L);
}

// ---------------- Kampfwahrscheinlichkeiten ----------------
const dieCache = new Map();
// Verteilung der absteigend sortierten Würfel (n Würfel, bis zu re Einsen neu gewürfelt, wie engine.rollMod)
function dieDist(n, re) {
  const key = n * 10 + re; let out = dieCache.get(key); if (out) return out;
  const m = new Map();
  const rec = (arr, k, p) => {
    const i = k > 0 ? arr.indexOf(1) : -1;
    if (i < 0) {
      const d = [...arr].sort((a, b) => b - a), kk = d.join('');
      const e = m.get(kk); if (e) e.p += p; else m.set(kk, { d, p });
      return;
    }
    for (let v = 1; v <= 6; v++) { const b = arr.slice(); b[i] = v; rec(b, k - 1, p / 6); }
  };
  const total = 6 ** n;
  for (let c = 0; c < total; c++) { const arr = []; let x = c; for (let j = 0; j < n; j++) { arr.push(1 + x % 6); x = Math.floor(x / 6); } rec(arr, re, 1 / total); }
  out = [...m.values()]; dieCache.set(key, out); return out;
}
// Wahrscheinlichkeit, dass der Verteidiger ld Truppen verliert (0..min(a,d))
function rollDist(a, d, wall, charge, aRe, dRe) {
  const A = dieDist(a, aRe), D = dieDist(d, dRe), m = Math.min(a, d), out = new Float64Array(m + 1);
  for (const x of A) for (const y of D) {
    let ld = 0;
    for (let i = 0; i < m; i++) if (x.d[i] + (i === 0 ? charge : 0) > y.d[i] + (i === 0 ? wall : 0)) ld++;
    out[ld] += x.p * y.p;
  }
  return out;
}
const S = 128, SN = S + 1;
const TBL = [];
// W = Eroberungschance, EA = erwartete Truppen im Ausgangsgebiet am Ende, ED = erwartete Verteidiger am Ende
function getTable(wall, aRe, dRe, shield) {
  wall = Math.min(6, Math.max(0, wall | 0)); aRe = Math.min(3, aRe | 0); dRe = Math.min(3, dRe | 0); shield = shield ? 1 : 0;
  const key = ((wall * 4 + aRe) * 4 + dRe) * 2 + shield;
  let t = TBL[key]; if (t) return t;
  const W = new Float64Array(SN * SN), EA = new Float64Array(SN * SN), ED = new Float64Array(SN * SN);
  const rd = [];
  for (let a = 1; a <= 3; a++) { rd[a] = []; for (let d = 1; d <= 3; d++) rd[a][d] = rollDist(a, d, wall, 0, aRe, dRe); }
  for (let A = 0; A <= S; A++) for (let D = 0; D <= S; D++) {
    const i = A * SN + D;
    if (D === 0) { W[i] = 1; EA[i] = A; continue; }
    if (A <= 1) { EA[i] = A; ED[i] = D; continue; }
    const a = Math.min(3, A - 1), d = Math.min(shield && D >= 4 ? 3 : 2, D), m = Math.min(a, d), pr = rd[a][d];
    let w = 0, ea = 0, ed = 0;
    for (let ld = 0; ld <= m; ld++) {
      const p = pr[ld]; if (!p) continue;
      const j = (A - (m - ld)) * SN + (D - ld);
      w += p * W[j]; ea += p * EA[j]; ed += p * ED[j];
    }
    W[i] = w; EA[i] = ea; ED[i] = ed;
  }
  t = { W, EA, ED, wall, aRe, dRe, shield, rdc: null };
  TBL[key] = t; return t;
}
// Ergebnis in Modulvariablen (keine Objekte im heißen Pfad)
let OW = 0, OLA = 0, OLD = 0, OEW = 0;
function odds(A, D, t, charge) {
  let f = 1;
  if (A > S || D > S) { f = S / Math.max(A, D); A = Math.max(1, Math.round(A * f)); D = Math.max(1, Math.round(D * f)); }
  if (D <= 0) { OW = 1; OLA = 0; OLD = 0; OEW = A; return; }
  if (A <= 1) { OW = 0; OLA = 0; OLD = 0; OEW = 1; return; }
  let w, ea, ed;
  if (!charge) { const i = A * SN + D; w = t.W[i]; ea = t.EA[i]; ed = t.ED[i]; }
  else {
    // erster Wurf mit Sturmangriff (+1 auf den höchsten Angriffswürfel)
    const a = Math.min(3, A - 1), d = Math.min(t.shield && D >= 4 ? 3 : 2, D), m = Math.min(a, d);
    t.rdc ||= [];
    const k = a * 4 + d;
    const pr = t.rdc[k] ||= rollDist(a, d, t.wall, 1, t.aRe, t.dRe);
    w = 0; ea = 0; ed = 0;
    for (let ld = 0; ld <= m; ld++) {
      const p = pr[ld]; if (!p) continue;
      const j = (A - (m - ld)) * SN + (D - ld);
      w += p * t.W[j]; ea += p * t.EA[j]; ed += p * t.ED[j];
    }
  }
  OW = w; OLA = (A - ea) / f; OLD = (D - ed) / f;
  OEW = w > 1e-9 ? ((ea - (1 - w)) / w) / f : 1;
}
// öffentlich für Tests/Oberfläche: Eroberungschance A Truppen (im Gebiet) gegen D
export function winChance(A, D, o = {}) { odds(A, D, getTable(o.wall || 0, o.atkReroll || 0, o.defReroll || 0, o.shieldwall), !!o.charge); return OW; }

// ---------------- Kartenanalyse (pro Karte gecacht) ----------------
const STATIC = new Map();
function staticInfo(g) {
  const s = g.s;
  const key = s.mapId + '|' + (s.blocked || []).join(',') + '|' + JSON.stringify(s.portals || []);
  let st = STATIC.get(key); if (st) return st;
  if (STATIC.size > 64) STATIC.clear();
  const blocked = new Set(s.blocked || []);
  const ids = g.map.territories.map(t => t.id).filter(id => !blocked.has(id));
  const contOf = {}, adj = {}, cval = {};
  for (const id of ids) { contOf[id] = g.contOf(id); adj[id] = g.adj(id).slice(); cval[id] = g.map.cityValues ? (g.T.get(id).val || 1) : 1; }
  const conts = {};
  for (const [c, info] of Object.entries(g.map.continents)) {
    const ts = ids.filter(id => contOf[id] === c);
    if (!ts.length) continue;
    const borders = ts.filter(id => adj[id].some(n => contOf[n] !== c)).length;
    conts[c] = { ids: ts, n: ts.length, bonus: info.bonus, borders: Math.max(1, borders) };
  }
  st = { key, ids, conts, contKeys: Object.keys(conts), contOf, adj, cval, dist: new Map() };
  STATIC.set(key, st);
  return st;
}
function distFrom(st, src) {
  let d = st.dist.get(src); if (d) return d;
  d = {}; d[src] = 0; const q = [src];
  for (let h = 0; h < q.length; h++) { const x = q[h]; for (const n of st.adj[x]) if (d[n] === undefined) { d[n] = d[x] + 1; q.push(n); } }
  st.dist.set(src, d); return d;
}

// ---------------- Lagebild ----------------
function nextTradeValue(g) {
  const m = g.s.settings.cards;
  if (m === 'aus') return 0;
  if (m === 'fest') return 7;
  return g.setValue([]);
}
function mkCtx(g, L) {
  const s = g.s, st = staticInfo(g), me = s.turn, P = s.players;
  const c = { g, s, st, me, L, P, np: P.length, ver: 0, vg: new Map(), vh: new Map(), th: new Map(), chains: new Map(),
    tc: [], tr: [], inc: [], lf: [], elimP: [], full: [], cc: {}, desir: {}, planP: {}, kill: L.kill, cardNow: 0, terrMul: 1 };
  c.myMods = P[me].mods || {};
  c.mode = s.settings.mode; c.q = s.conquest || null;
  c.caps = c.mode === 'hauptstadt' ? Object.values(s.capitals || {}) : [];
  c.mission = P[me].mission;
  c.N = st.ids.length;
  c.thr = L.thr; c.defW = L.defW;
  if (c.q) { c.thr += me === c.q.attacker ? L.qThrA : L.qThrD; if (me === c.q.attacker) c.defW *= L.qDefA; }
  if (c.q) { c.qAll = g.map.territories.length; c.qNeed = Math.ceil(c.qAll * c.q.need); c.qDist = c.q.capital && st.adj[c.q.capital] ? distFrom(st, c.q.capital) : null; }
  refresh(c);
  return c;
}
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
function refresh(c) {
  const { s, st, np, me, L, P } = c;
  c.ver++; c.vg.clear(); c.vh.clear(); c.th.clear(); c.chains.clear();
  const tc = c.tc = new Array(np).fill(0), tr = c.tr = new Array(np).fill(0), wt = new Array(np).fill(0);
  const cc = c.cc;
  for (const k of st.contKeys) cc[k] = new Array(np).fill(0);
  let cnt2 = 0;
  for (const id of st.ids) {
    const o = s.owner[id]; if (o < 0) continue;
    tc[o]++; tr[o] += s.troops[id]; wt[o] += st.cval[id]; cc[st.contOf[id]][o]++;
    if (o === me && s.troops[id] >= 2) cnt2++;
  }
  c.cnt2 = cnt2;
  c.cardUnit = nextTradeValue(c.g) / 3;
  c.cardNow = P[me].conqueredThisTurn ? 0 : L.card * c.cardUnit;
  // Einkommen (nächster Zug) und Stärke
  let alive = 0, sum = 0, n = 0;
  const str = [];
  for (let o = 0; o < np; o++) {
    const p = P[o];
    if (!p.alive || !tc[o]) { c.inc[o] = 0; str[o] = 0; continue; }
    if (p.barb) { c.inc[o] = 1 + (s.round >> 1) + Math.floor(tc[o] / 3); str[o] = 0; continue; }
    alive++;
    let inc = Math.max(s.settings.minIncome ?? 3, Math.floor(wt[o] / 3));
    for (const k of st.contKeys) if (cc[k][o] === st.conts[k].n) inc += st.conts[k].bonus;
    if (p.mods && p.mods.incomeMul !== undefined) inc = Math.max(1, Math.round(inc * p.mods.incomeMul));
    inc += (p.mods && p.mods.reinf) || 0;
    const nc = p.cards.length;
    if (nc >= 3) inc += c.cardUnit * 3 * (nc >= 5 ? 1 : nc === 4 ? 0.75 : 0.4);
    c.inc[o] = inc;
    str[o] = tr[o] + 2 * inc;
    if (o !== me) { sum += str[o]; n++; }
  }
  c.alive = alive;
  // Spätphase: Pattsituationen aufbrechen (Truppen zählen dann wie im Zweikampf)
  c.late = clamp((s.round - L.lateR) / 30, 0, 1);
  c.kill = alive <= 2 ? 1 : L.kill + (1 - L.kill) * c.late;
  const avg = n ? sum / n : 1;
  for (let o = 0; o < np; o++) {
    if (P[o].barb) { c.lf[o] = L.barbF; continue; }
    let f = 1 + L.lead * (str[o] / Math.max(1, avg) - 1);
    // Gefahr nach Spielart: wer dem Sieg nahe ist, wird gebremst
    if (o !== me && P[o].alive) {
      if (c.mode === 'hauptstadt' && c.caps.length) {
        const own = c.caps.filter(id => s.owner[id] === o).length;
        f += L.lead * 2 * (own / c.caps.length) ** 2;
      } else if (c.mode === 'missionen') {
        let full = 0; for (const k of st.contKeys) if (cc[k][o] === st.conts[k].n) full++;
        c.full[o] = full;
        f += L.lead * (0.5 * full + 2 * Math.max(0, tc[o] / c.N - 0.35));
      }
    }
    c.lf[o] = clamp(f, 0.4, 3);
  }
  // Auftrag
  const m = c.mission;
  c.terrMul = 1;
  c.vTarget = -1; c.terrGoal = 0;
  if (c.mode === 'missionen' && m) {
    if (m.kind === 'gebiete') { c.terrGoal = m.n; c.terrMin = m.min; }
    if (m.kind === 'vernichte') {
      const t = P[m.target];
      if (t.alive) c.vTarget = m.target;
      else if (t.killer !== me) { c.terrGoal = Math.round(c.N * 24 / 42); c.terrMin = 1; }
    }
    if (c.terrGoal) {
      const have = c.terrMin > 1 ? cnt2 : tc[me];
      c.terrMul = 1 + L.missT * (have / c.terrGoal) ** 2;
    }
  }
  if (c.q) {
    const q = c.q;
    if (me === q.attacker) {
      const left = Math.max(1, q.maxRounds ? q.maxRounds - s.round + 1 : 10);
      const need = Math.max(0, c.qNeed - tc[me]);
      c.urg = clamp(need / (left * 4), 0, 2);
      c.terrMul = 1 + L.conqT * (1 + c.urg * L.urg);
    } else if (me === q.defender) c.urg = 0;
  }
  // Regionswert
  for (const k of st.contKeys) {
    const C = st.conts[k];
    let mul = 1;
    if (c.mode === 'missionen' && m && m.kind === 'kontinente') mul = m.conts.includes(k) ? 1 + L.miss : m.extra ? 1 + L.miss * 0.3 : 1;
    c.desir[k] = C.bonus * mul / C.borders ** L.dExp;
  }
  // Machbarkeit: Region diesen Zug schließen, Gegner vernichten
  const R = s.phase === 'reinforce' ? s.reinforcements : 0;
  const fC = {}, eC = {}, dC = {};
  const fP = new Array(np).fill(0);
  for (const k of st.contKeys) { fC[k] = 0; eC[k] = 0; dC[k] = 0; }
  for (const id of st.ids) { const o = s.owner[id]; if (o !== me && o >= 0) { const k = st.contOf[id]; eC[k]++; dC[k] += s.troops[id]; } }
  const seenC = new Set(), seenP = new Set();
  for (const id of st.ids) {
    if (s.owner[id] !== me || s.troops[id] < 2) continue;
    seenC.clear(); seenP.clear();
    for (const nb of st.adj[id]) {
      const o = s.owner[nb]; if (o === me || o < 0) continue;
      const k = st.contOf[nb];
      if (!seenC.has(k)) { seenC.add(k); fC[k] += s.troops[id] - 1; }
      if (!seenP.has(o)) { seenP.add(o); fP[o] += s.troops[id] - 1; }
    }
  }
  const t0 = getTable(0, c.myMods.atkReroll || 0, 0, 0);
  for (const k of st.contKeys) {
    if (!eC[k] || !fC[k]) { c.planP[k] = 0; continue; }
    const A = Math.round(fC[k] + R) + 1 - (eC[k] - 1);
    odds(A, dC[k], t0, false); c.planP[k] = OW;
  }
  for (let o = 0; o < np; o++) {
    const p = P[o];
    if (o === me || p.barb || !p.alive || !fP[o]) { c.elimP[o] = 0; continue; }
    const max = o === c.vTarget ? 12 : L.elimMax;
    if (tc[o] > max) { c.elimP[o] = 0; continue; }
    odds(Math.round(fP[o] + R) + 1 - (tc[o] - 1), tr[o], t0, false); c.elimP[o] = OW;
  }
}

// Würde die Eroberung von t das Spiel sofort gewinnen?
function wouldWin(c, t) {
  const { s, me, P } = c, o = s.owner[t];
  if (!P[o].barb && c.alive === 2 && c.tc[o] === 1 && !c.q) return true;
  if (c.q) {
    const q = c.q;
    if (me === q.attacker) {
      if (o === q.defender && c.tc[o] === 1) return true;
      const cap = t === q.capital || s.owner[q.capital] === me;
      return cap && c.tc[me] + 1 >= c.qNeed;
    }
    if (me === q.defender) return o === q.attacker && c.tc[o] === 1;
    return false;
  }
  if (c.mode === 'hauptstadt' && c.caps.length) {
    if (!c.caps.includes(t)) return false;
    return c.caps.every(id => id === t || s.owner[id] === me);
  }
  if (c.mode === 'missionen' && c.mission) {
    const m = c.mission;
    if (m.kind === 'kontinente') {
      const k0 = c.st.contOf[t];
      const full = k => c.cc[k][me] + (k === k0 ? 1 : 0) === c.st.conts[k].n;
      if (!m.conts.every(full)) return false;
      if (!m.extra) return true;
      return c.st.contKeys.filter(full).length >= 3;
    }
    if (c.vTarget >= 0) return o === c.vTarget && c.tc[o] === 1;
    if (c.terrGoal) return (c.terrMin > 1 ? c.cnt2 : c.tc[me]) + 1 >= c.terrGoal;
  }
  return false;
}

// Wert, ein gegnerisches Gebiet zu erobern (Truppen-Äquivalente)
function valGain(c, t) {
  let v = c.vg.get(t); if (v !== undefined) return v;
  const { s, me, L, st, P } = c, o = s.owner[t], k = st.contOf[t], C = st.conts[k];
  v = L.terr * c.terrMul * st.cval[t];
  const mine = c.cc[k][me], n = C.n, d = c.desir[k];
  v += L.cProg * d * ((mine + 1) ** 2 - mine * mine) / (n * n);
  const rest = n - mine;
  if (rest === 1) v += L.cDone * d;
  else v += L.cDone * d * c.planP[k] / rest;
  if (c.cc[k][o] === n) v += L.brk * C.bonus * Math.min(2, c.lf[o]);
  // Geheimauftrag: wer eine Region hält und die nächste fast hat, könnte gleich gewinnen
  if (c.mode === 'missionen' && o !== me && !c.P[o].barb) {
    const fr = c.cc[k][o] / n;
    if (fr >= 0.5) v += L.block * C.bonus * fr * fr * (1 + 2 * (c.full[o] || 0)) * (fr === 1 ? 1.5 : 1);
  }
  const po = P[o];
  if (!po.barb) {
    const max = o === c.vTarget ? 12 : L.elimMax;
    if (c.tc[o] <= max) {
      let E = L.elim + L.elimC * po.cards.length * c.cardUnit;
      if (o === c.vTarget) E += L.miss * 10;
      v += c.tc[o] === 1 ? E : E * c.elimP[o] / c.tc[o];
    }
  }
  if (c.mode === 'hauptstadt' && c.caps.includes(t)) {
    const own = c.caps.filter(id => s.owner[id] === me).length;
    v += L.cap * (1 + own / c.caps.length);
  }
  if (c.q) {
    const q = c.q;
    if (me === q.attacker) {
      if (t === q.capital) v += L.conqCap;
      if (c.qDist) v += L.conqDist * Math.max(0, 1 - (c.qDist[t] ?? 9) / 6);
    } else if (me === q.defender && o === q.attacker) {
      v += L.conqT * (1 + (c.tc[o] >= c.qNeed - 2 ? 2 : 0));
      if (t === q.capital) v += L.conqCap * 2;
      if (c.tc[o] <= 6) v += L.elim * 2 / c.tc[o];
    }
  }
  v *= o >= 0 ? (P[o].barb ? L.barbF : 0.5 + 0.5 * c.lf[o]) : 1;
  if (wouldWin(c, t)) v += L.win;
  c.vg.set(t, v);
  return v;
}
// Wert, ein eigenes Gebiet zu halten
function valHold(c, t) {
  let v = c.vh.get(t); if (v !== undefined) return v;
  const { s, me, L, st } = c, k = st.contOf[t], C = st.conts[k];
  v = L.terr * c.terrMul * st.cval[t];
  const mine = c.cc[k][me], n = C.n, d = c.desir[k];
  v += L.cProg * d * (mine * mine - (mine - 1) ** 2) / (n * n);
  if (mine === n) v += L.cHold * C.bonus + L.cDone * d * 0.3;
  if (c.tc[me] <= 2) v += L.elim * 2 + L.elimC * c.P[me].cards.length * c.cardUnit;
  if (c.mode === 'hauptstadt' && c.caps.includes(t)) {
    v += L.capH;
    // hält jemand alle anderen Hauptstädte? Dann ist diese spielentscheidend
    for (let o = 0; o < c.np; o++) if (o !== me && c.P[o].alive && c.caps.every(id => id === t || s.owner[id] === o)) v += L.win * 0.5;
  }
  if (c.q) {
    const q = c.q;
    if (t === q.capital) v += me === q.defender ? L.conqCap * 2 + (c.tc[q.attacker] >= c.qNeed - 3 ? L.win * 0.5 : 0) : L.conqCap;
    if (me === q.attacker) v += L.conqT * 0.5;
  }
  c.vh.set(t, v);
  return v;
}

// Tabellen aus Sicht "ich greife t an" bzw. "Spieler o greift mein t an"
function atkTable(c, t) {
  const s = c.s, dm = c.P[s.owner[t]]?.mods || {};
  return getTable(c.g.wallOf(t, c.P[c.me]), c.myMods.atkReroll || 0, dm.defReroll || 0, dm.shieldwall);
}
function chargeFor(c, t) { return !!c.myMods.charge && !(c.s.chargeUsed && c.s.chargeUsed[t]); }

// stärkste Bedrohung eines Gebiets (wenn es mir gehört bzw. gehören würde)
const mx = [], sm = [];
function threat(c, t) {
  let th = c.th.get(t); if (th !== undefined) return th;
  const { s, me, np, L, st, P } = c;
  for (let o = 0; o < np; o++) { mx[o] = -1; sm[o] = 0; }
  for (const n of st.adj[t]) {
    const o = s.owner[n]; if (o === me || o < 0 || n === t) continue;
    const v = s.troops[n] - 1; if (v > mx[o]) mx[o] = v; sm[o] += Math.max(0, v);
  }
  let F = 0, bo = -1;
  for (let o = 0; o < np; o++) {
    if (mx[o] < 0) continue;
    const f = mx[o] + 0.5 * (sm[o] - Math.max(0, mx[o])) + L.eInc * c.inc[o];
    if (f > F) { F = f; bo = o; }
  }
  if (bo < 0) { th = null; }
  else {
    const am = P[bo].mods || {}, dm = c.myMods;
    const base = (s.walls && s.walls[t]) || 0;
    const wall = base ? Math.max(0, base + (dm.wallBonus || 0) - (am.siege || 0)) : 0;
    th = { F: Math.round(F), o: bo, t: getTable(wall, am.atkReroll || 0, dm.defReroll || 0, dm.shieldwall), ch: !!am.charge };
  }
  c.th.set(t, th);
  return th;
}
function pLose(c, t, x) {
  const th = threat(c, t); if (!th || th.F <= 0) return 0;
  if (x <= 0) return 1;
  odds(th.F + 1, x, th.t, th.ch);
  return OW * c.L.eAgg;
}
function hRisk(c, t, x) { const p = pLose(c, t, x); return p ? c.defW * p * valHold(c, t) : 0; }

// Angriffsketten ab t (nur Gegnergebiete, gierig verlängert)
function getChains(c, t) {
  let ch = c.chains.get(t); if (ch) return ch;
  const { s, me, st, L } = c;
  ch = [];
  for (const n of st.adj[t]) {
    const o = s.owner[n]; if (o === me || o < 0) continue;
    const seq = [t, n]; let cum = s.troops[n];
    const e = { D: [cum], V: [valGain(c, n)], t: atkTable(c, n), ch: chargeFor(c, n) };
    let last = n;
    for (let k = 1; k < L.chain; k++) {
      let bn = null, bs = -Infinity;
      for (const m of st.adj[last]) {
        const om = s.owner[m]; if (om === me || om < 0 || seq.includes(m)) continue;
        const sc = valGain(c, m) / (s.troops[m] + 1); if (sc > bs) { bs = sc; bn = m; }
      }
      if (!bn) break;
      seq.push(bn); cum += s.troops[bn]; e.D.push(cum); e.V.push(valGain(c, bn)); last = bn;
    }
    ch.push(e);
  }
  c.chains.set(t, ch);
  return ch;
}
function attPot(c, t, x) {
  if (x < 2) return 0;
  const ch = getChains(c, t); if (!ch.length) return 0;
  let best = 0;
  for (const e of ch) {
    let ev = c.cardNow * 0; // Karte zählt im ersten Schritt
    for (let i = 0; i < e.D.length; i++) {
      const A = x - i; if (A < 2) break;
      odds(A, e.D[i], e.t, i === 0 && e.ch);
      ev += OW * (e.V[i] + (i === 0 ? c.cardNow : 0));
      const tot = ev + c.kill * OLD - OLA;
      if (tot > best) best = tot;
    }
  }
  return best;
}
const enemyAdj = (c, t) => c.st.adj[t].some(n => { const o = c.s.owner[n]; return o !== c.me && o >= 0; });

// Nutzen eines eigenen Gebiets mit x Truppen
function util(c, t, x, potW) {
  let u = potW * attPot(c, t, x) - hRisk(c, t, x);
  if (c.terrMin > 1 && x >= c.terrMin) u += c.terrGoal - c.cnt2 <= 2 ? c.L.win * 0.3 : c.L.missT * 0.5;
  return u;
}
const noise = L => L.noise ? (Math.random() - 0.5) * 2 * L.noise : 0;

// ---------------- Verstärkung ----------------
function* trades(c) {
  const { g, s, me, L } = c;
  for (let k = 0; k < 6; k++) {
    const sets = g.sets(me); if (!sets.length) break;
    const p = c.P[me];
    if (!(s.mustTrade || p.cards.length >= L.trade)) break;
    const r = g.trade(sets[0].idx); if (!r) break;
    yield { type: 'trade', val: r.val, bonusOn: r.bonusOn };
  }
}
const STEPS = [1, 2, 3, 5, 8, 12, 18, 27, 40, 60];
function* reinforce(c) {
  const { g, s, me, L, st } = c;
  yield* trades(c);
  if (s.mustTrade || s.reinforcements <= 0) return;
  refresh(c);
  const mine = st.ids.filter(id => s.owner[id] === me);
  const borders = mine.filter(id => enemyAdj(c, id));
  if (!borders.length) {
    while (s.reinforcements > 0) { const id = mine[rnd(mine.length)]; const n = g.place(id, s.reinforcements); if (!n) break; yield { type: 'place', id, n }; }
    return;
  }
  const add = new Map();
  let left = s.reinforcements, guard = 0;
  // Auftrag "Gebiete mit je 2 Truppen": einzelne Truppen aufstocken, wenn das Ziel erreichbar ist
  if (c.terrMin > 1 && c.terrGoal) {
    const deficit = c.terrGoal - c.cnt2;
    const ones = mine.filter(id => s.troops[id] < c.terrMin).sort((a, b) => (enemyAdj(c, a) ? 1 : 0) - (enemyAdj(c, b) ? 1 : 0));
    const cost = id => c.terrMin - s.troops[id];
    let need = 0; for (const id of ones.slice(0, deficit + 1)) need += cost(id);
    if (deficit > 0 && ones.length >= deficit && need <= left) {
      for (const id of ones.slice(0, deficit + 1)) { const k = cost(id); add.set(id, (add.get(id) || 0) + k); left -= k; }
    }
  }
  while (left > 0 && guard++ < 60) {
    let bt = null, bk = 0, br = -Infinity;
    for (const t of borders) {
      const x = s.troops[t] + (add.get(t) || 0);
      const u0 = util(c, t, x, L.pot);
      const nz = noise(L) * 0.2;
      for (const k0 of STEPS) {
        const k = Math.min(k0, left);
        const r = (util(c, t, x + k, L.pot) - u0) / k + nz;
        if (r > br) { br = r; bt = t; bk = k; }
        if (k === left) break;
      }
    }
    if (!bt) break;
    add.set(bt, (add.get(bt) || 0) + bk); left -= bk;
  }
  if (left > 0) { const t = borders[0]; add.set(t, (add.get(t) || 0) + left); }
  const order = [...add.entries()].sort((a, b) => b[1] - a[1]);
  for (const [id, n0] of order) {
    const n = g.place(id, n0); if (n) yield { type: 'place', id, n };
  }
  // Rest (sollte nicht vorkommen)
  while (s.reinforcements > 0) { const n = g.place(borders[0], s.reinforcements); if (!n) break; yield { type: 'place', id: borders[0], n }; }
}

// ---------------- Angriff ----------------
function scoreAttack(c, from, to, startAtt) {
  const { s, L } = c;
  const A = s.troops[from], D = s.troops[to];
  if (A < 2) return -Infinity;
  const tb = atkTable(c, to);
  odds(A, D, tb, chargeFor(c, to));
  const W = OW, LA = OLA, LD = OLD, EW = OEW;
  if (startAtt && W < L.minP) return -Infinity;
  let gain = valGain(c, to) + c.cardNow;
  const moved = Math.max(1, Math.round(EW - 1));
  if (L.expo) gain *= 1 - L.expo * pLose(c, to, moved);
  let sc = W * gain + c.kill * c.lf[c.s.owner[to]] * LD - LA;
  // Risiko am Ausgangsgebiet
  const r1 = hRisk(c, from, 1), r0 = hRisk(c, from, A);
  sc -= (r1 - r0) * (1 - W * (1 - L.keepR));
  if (L.follow) sc += L.follow * W * attPot(c, to, moved);
  return sc;
}
function bestAttack(c) {
  const { s, me, st, L } = c;
  let best = null, bs = -Infinity;
  for (const from of st.ids) {
    if (s.owner[from] !== me || s.troops[from] < 2) continue;
    for (const to of st.adj[from]) {
      const o = s.owner[to]; if (o === me || o < 0) continue;
      const sc = scoreAttack(c, from, to, true) + noise(L);
      if (sc > bs) { bs = sc; best = { from, to, sc }; }
    }
  }
  return best && bs > c.thr - (c.urg || 0) * c.L.urg - c.late * 1.5 ? best : null;
}
function chooseMove(c, from, to) {
  const { s } = c, m = s.pendingMove;
  if (m.max <= m.min) return m.min;
  refresh(c);
  const A = s.troops[from];
  const cand = new Set([m.min, m.max]);
  for (const f of [0.25, 0.5, 0.75]) cand.add(Math.round(m.min + (m.max - m.min) * f));
  const toFront = enemyAdj(c, to), fromFront = enemyAdj(c, from);
  if (!toFront && !fromFront) return m.min;
  if (!fromFront) return m.max;
  if (!toFront) return m.min;
  let bn = m.max, bu = -Infinity;
  for (const n of cand) {
    const u = util(c, from, A - n, 1) + util(c, to, n, 1) + 0.01 * n;
    if (u > bu) { bu = u; bn = n; }
  }
  return bn;
}
function* attack(c) {
  const { g, s, L } = c;
  for (let k = 0; k < L.maxAtt; k++) {
    if (s.phase !== 'attack') return;
    refresh(c);
    const b = bestAttack(c);
    if (!b) return;
    let res = null;
    while (g.canAttack(b.from, b.to)) {
      res = g.roll(b.from, b.to);
      yield { type: 'roll', res };
      if (res.conquered || s.phase === 'over') break;
      if (s.troops[b.from] < 2) break;
      if (scoreAttack(c, b.from, b.to, false) < L.cont) break;
    }
    if (!res) return;
    if (res.conquered && s.pendingMove) {
      const n = s.phase === 'over' ? s.pendingMove.max : chooseMove(c, b.from, b.to);
      g.move(n);
      yield { type: 'move', from: b.from, to: b.to, n };
      if (s.phase === 'over') return;
      if (s.phase === 'reinforce') { // Pflichteintausch nach Vernichtung
        yield* reinforce(c);
        if (!g.toAttack()) return;
      }
    }
  }
}

// ---------------- Verlegen ----------------
function* fortify(c) {
  const { g, s, me, L, st } = c;
  if (!g.toFortify()) return;
  const maxN = Math.min(L.fortN, g.fortifyLeft());
  if (maxN <= 0) return;
  refresh(c);
  const mine = st.ids.filter(id => s.owner[id] === me);
  const front = new Set(mine.filter(id => enemyAdj(c, id)));
  // Abstand zur Front (für schrittweises Verlegen)
  const df = {}; const q = [];
  for (const id of front) { df[id] = 0; q.push(id); }
  for (let h = 0; h < q.length; h++) { const x = q[h]; for (const n of st.adj[x]) if (s.owner[n] === me && df[n] === undefined) { df[n] = df[x] + 1; q.push(n); } }
  const adjOnly = s.settings.fortify === 'angrenzend';
  // Zusammenhangskomponenten eigener Gebiete
  const comp = {}; let ci = 0;
  if (!adjOnly) for (const id of mine) {
    if (comp[id] !== undefined) continue;
    comp[id] = ci; const st2 = [id];
    while (st2.length) { const x = st2.pop(); for (const n of st.adj[x]) if (s.owner[n] === me && comp[n] === undefined) { comp[n] = ci; st2.push(n); } }
    ci++;
  }
  const U = (t, x) => front.has(t) ? util(c, t, x, L.potF) : L.front * x / (1 + (df[t] ?? 9));
  const sent = new Set(), got = new Set();
  for (let k = 0; k < maxN; k++) {
    let best = null, bg = 0.05;
    const base = {};
    for (const t of mine) base[t] = U(t, s.troops[t]);
    for (const from of mine) {
      const A = s.troops[from]; if (A < 2 || got.has(from)) continue;
      const amts = front.has(from) ? [A - 1, Math.ceil((A - 1) / 2), Math.ceil((A - 1) / 4)] : [A - 1];
      const targets = adjOnly ? st.adj[from].filter(n => s.owner[n] === me) : mine.filter(t => t !== from && comp[t] === comp[from]);
      for (const n of amts) {
        if (n <= 0) continue;
        const dS = U(from, A - n) - base[from];
        for (const to of targets) {
          if (sent.has(to)) continue;
          if (!front.has(to) && !adjOnly) continue;
          const gsum = dS + U(to, s.troops[to] + n) - base[to] + noise(L) * 0.1;
          if (gsum > bg) { bg = gsum; best = { from, to, n }; }
        }
      }
    }
    if (!best) break;
    if (!g.fortify(best.from, best.to, best.n)) break;
    sent.add(best.from); got.add(best.to);
    c.th.clear(); c.chains.clear();
    yield { type: 'fortify', ...best };
  }
}

// ---------------- Barbaren ----------------
function* barbarianTurn(g) {
  const s = g.s, me = s.turn;
  const mine = g.owned(me);
  const front = mine.filter(id => g.adj(id).some(n => s.owner[n] !== me && s.owner[n] >= 0));
  const pool = front.length ? front : mine;
  while (s.reinforcements > 0 && pool.length) { const id = pool[rnd(pool.length)]; const n = g.place(id, 1); if (!n) break; yield { type: 'place', id, n }; }
  g.toAttack();
  for (let k = 0; k < 10; k++) {
    let best = null;
    for (const from of g.owned(me)) for (const to of g.targets(from)) {
      if (s.troops[from] - 1 <= s.troops[to]) continue;
      const v = s.troops[from] / s.troops[to] + Math.random();
      if (!best || v > best.v) best = { from, to, v };
    }
    if (!best) break;
    let res;
    while (g.canAttack(best.from, best.to) && s.troops[best.from] > 1) { res = g.roll(best.from, best.to); yield { type: 'roll', res }; if (res.conquered) break; }
    if (res?.conquered) { const n = s.pendingMove.max; g.move(n); yield { type: 'move', from: best.from, to: best.to, n }; if (s.phase === 'over') return; }
  }
}

// Karriere: Reserve aus den Nachbarländern nachziehen. Angreifer wollen gut doppelt so stark sein wie der Rest
// des Verteidigers, Verteidiger ein Drittel stärker als der Angreifer.
function pullReserve(g) {
  const s = g.s, me = s.turn, avail = g.reserve(me);
  if (avail <= 0 || s.phase !== 'reinforce') return;
  const ids = Object.keys(s.owner), sum = pi => ids.reduce((a, id) => a + (s.owner[id] === pi ? s.troops[id] : 0), 0);
  const mine = sum(me) + s.reinforcements, foe = sum(1 - me);
  const att = s.conquest?.attacker === me;
  const want = Math.ceil(foe * (att ? 2.2 : 1.35) - mine);
  if (want > 0) g.pullReserve(Math.min(avail, want));
}

export function* botTurn(g) {
  const p = g.cur();
  if (p.barb) { yield* barbarianTurn(g); return; }
  if (g.s.career) pullReserve(g);
  const L = levelFor(p);
  const c = mkCtx(g, L);
  yield* reinforce(c);
  if (g.s.phase === 'reinforce') { if (!g.toAttack()) return; }
  yield* attack(c);
  if (g.s.phase === 'over') return;
  if (g.s.pendingMove) { g.move(g.s.pendingMove.min); }
  yield* fortify(c);
}
