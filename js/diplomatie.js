// Diplomatie der Karriere: Friedensverträge zwischen Rom und den anderen Reichen.
// Jedes Reich bewertet einen Vertrag in Gold-Gegenwert: was es bekommt oder abgibt, wie viel Sicherheit der Frieden
// bringt (und welche eigenen Eroberungen er verhindert) und was es aufgibt, wenn der laufende Kampf endet.
// Es nimmt nur an, was ihm genug nützt, und bietet selbst den Vertrag an, der ihm am meisten bringt und den Rom
// voraussichtlich annimmt. Die Gewichte in P sind per Simulation abgestimmt (tools/peace-train.mjs).
import * as K from './career.js';

export const P = {   // abgestimmt mit tools/peace-train.mjs (160 Lagen, je 4 Zukünfte über 3 Jahre), 2026-12-03
  troop: 8.84, horizon: 10.75, hazard: .9, margin: 5.3, noise: 20, trust: .15, fight: 1.11,
  persona: {
    vorsichtig: { peace: 2.2, gold: .75, margin: .54, greed: .6 },
    ausgewogen: { peace: 2.2, gold: .81, margin: .58, greed: 1.02 },
    gierig: { peace: 1.23, gold: 1.47, margin: 1.14, greed: .62 },
    aggressiv: { peace: 2.2, gold: 1.31, margin: 1.31, greed: .65 },
  },
};
export function setParams(np) {
  for (const [k, v] of Object.entries(np)) {
    if (k === 'persona') for (const [pk, pv] of Object.entries(v)) Object.assign(P.persona[pk], pv);
    else P[k] = v;
  }
}

const W = K.WORLD.territories;
const sig = x => 1 / (1 + Math.exp(-x));
const perOf = (C, x) => x === 'rom' ? P.persona.ausgewogen : (P.persona[C.factions[x]?.persona] || P.persona.ausgewogen);
// gemessen mit tools/calib.mjs: bei A/D um 0,8 gewinnt ein Bot-Heer etwa jede zweite Länderschlacht
export const pWin = (A, D) => A <= 0 ? 0 : 1 / (1 + Math.pow(.8 / Math.max(.02, A / Math.max(1, D)), 4));
export const landVal = id => K.wealth(id) * (2.2 * P.horizon + 9) + 30;
const shareOf = (C, f, id) => C.owner[id] === f ? 1 - (C.occ[id]?.share || 0) : C.occ[id]?.by === f ? C.occ[id].share : 0;
const defS = (C, id) => C.garrison[id] + K.cities(id) * 1.45 * (1 - (C.occ[id]?.share || 0)) + (C.owner[id] === 'rom' ? (C.buildings[id]?.festung || 0) * 3 : 0);

// Gefahren für Reich f: Länder, die es an Rom verlieren könnte (threat), und Länder, die es Rom abnehmen
// könnte (opp), jeweils [Wahrscheinlichkeit pro Jahreszeit, Wert]
function risks(C, f) {
  const threat = [], opp = [];
  for (const t of W) {
    const id = t.id;
    const mine = shareOf(C, f, id);
    if (mine > 0) {
      let atk = 0;
      for (const n of t.adj) if (C.owner[n] === 'rom') atk = Math.max(atk, C.garrison[n] - 2);
      if (C.occ[id]?.by === 'rom') atk = Math.max(atk, K.occTroops(C.occ[id]) * 1.3);
      if (atk) threat.push([pWin(atk, defS(C, id)) * P.hazard, landVal(id) * mine]);
    }
    const romeShare = shareOf(C, 'rom', id);
    if (romeShare > 0) {
      let atk = 0;
      for (const n of t.adj) if (C.owner[n] === f) atk = Math.max(atk, C.garrison[n] - 4);
      if (C.occ[id]?.by === f) atk = Math.max(atk, K.occTroops(C.occ[id]) * 1.3);
      if (atk) opp.push([pWin(atk, defS(C, id)) * P.hazard, landVal(id) * romeShare]);
    }
  }
  return { threat, opp };
}
// erwarteter Verlust über d Jahreszeiten: jedes Land kann nur einmal fallen, pro Jahreszeit gibt es wenige Feldzüge
function exposure(list, d) {
  if (d <= 0 || !list.length) return 0;
  const c = list.map(([q, v]) => v * (1 - Math.pow(1 - Math.min(.95, q), d))).sort((a, b) => b - a);
  return (c[0] || 0) + .5 * (c[1] || 0) + .25 * (c[2] || 0);
}
const risksFor = (C, x, f) => { const r = risks(C, f); return x === 'rom' ? { threat: r.opp, opp: r.threat } : r; };

// Anteil, den eine Seite im umkämpften Land gerade hält (in einer laufenden Schlacht: die aktuellen Stellungen)
const heldNow = (C, x, X, ctx) => ctx?.now && x in ctx.now ? ctx.now[x] : shareOf(C, x, X);

// erwarteter Ertrag, wenn der laufende Kampf weitergeht
function warValue(C, x, ctx) {
  if (!ctx || !ctx.target || !ctx.attacker) return 0;
  const lv = landVal(ctx.target);
  const nowA = heldNow(C, ctx.attacker, ctx.target, ctx);
  const exp = ctx.expShare ?? Math.min(1, nowA + (ctx.pAtt ?? .5) * (1 - nowA));
  const gain = (exp - nowA) * lv;
  const losses = P.troop * P.fight * Math.min(ctx.att || 0, ctx.def || 0);
  if (x === ctx.attacker) return gain - losses;
  if (x === ctx.defender) return -gain - losses;
  return 0;
}

// Wert eines Vertrags für Seite x (Rom oder ein Reich). t.* ist aus Roms Sicht formuliert.
export function value(C, x, t, ctx) {
  const per = perOf(C, x), sgn = x === 'rom' ? 1 : -1, gw = x === 'rom' ? 1 : per.gold;
  let v = 0;
  if (t.romeGold) v += sgn * t.romeGold * gw;
  if (t.romeTrib) v += sgn * t.romeTrib * t.tribN * .8 * gw;
  if (t.cede) {
    const { id, to } = t.cede, lv = landVal(id);
    if (to === x) v += lv * (1 - heldNow(C, x, id, ctx)) * per.greed;
    else v -= lv * heldNow(C, x, id, ctx);
  }
  if (t.withdraw) {
    const lv = landVal(t.X), sh = heldNow(C, t.withdraw, t.X, ctx);
    const occSide = C.owner[t.X] !== t.withdraw;   // nur Besatzer können abziehen
    if (occSide) v += (t.withdraw === x ? -1 : 1) * lv * sh;
  }
  // Frieden zählt nur für die Jahreszeiten, die ein bestehender Vertrag nicht schon abdeckt
  const now = K.seasonIndex(C), dEff = Math.max(0, now + t.d - Math.max(now, C.factions[t.f]?.pact || 0));
  const r = risksFor(C, x, t.f);
  v += exposure(r.threat, dEff) * per.peace - exposure(r.opp, dEff) * per.greed;
  v -= warValue(C, x, ctx);
  return v;
}

// Wie wahrscheinlich nimmt Reich f an? (Gesandte schätzen das für Rom ein)
// Schwelle, ab der Reich f einen Vertrag will (Vertrauen in Rom senkt sie)
const thrOf = (C, f) => P.margin * perOf(C, f).margin - (C.factions[f]?.relRome || 0) * P.trust;
export function chance(C, t, ctx) {
  const u = value(C, t.f, t, ctx);
  return { p: sig((u - thrOf(C, t.f)) / P.noise), u };
}
// wie ein Reich Roms Bereitschaft einschätzt
export const romeChance = (C, t, ctx) => { const u = value(C, 'rom', t, ctx); return { p: sig((u - P.margin * .5) / P.noise), u }; };
export const outlook = p => p < .08 ? 'Keine Chance' : p < .3 ? 'Unwahrscheinlich' : p < .6 ? 'Offen' : p < .85 ? 'Wahrscheinlich' : 'Fast sicher';

// ---------- Vertragsvorlagen ----------
export const TPL = {
  waffenstillstand: 'Waffenstillstand', frieden: 'Frieden', abzug_rom: 'Frieden, Rom zieht ab', abzug_feind: 'Frieden, sie ziehen ab',
  abzug_gold: 'Abzug gegen Gold', gold_rom: 'Frieden gegen Gold', loesegeld: 'Frieden gegen Lösegeld', tribut_rom: 'Tribut an Rom',
  tribut_feind: 'Rom zahlt Tribut', abtretung_rom: 'Land an Rom', abtretung_feind: 'Land an die Feinde',
};
// umkämpftes Land zwischen Rom und f (wenn kein Kampf läuft)
export function defaultTarget(C, f) {
  const ro = K.occOf(C, 'rom').find(id => C.owner[id] === f); if (ro) return ro;
  const fo = K.occOf(C, f).find(id => C.owner[id] === 'rom'); if (fo) return fo;
  let best = null, bs = -1;
  for (const t of W) if (C.owner[t.id] === f && t.adj.some(n => C.owner[n] === 'rom')) { const sc = landVal(t.id) / defS(C, t.id); if (sc > bs) { bs = sc; best = t.id; } }
  return best;
}
export function treaties(C, f, ctx = {}) {
  const X = ctx.target || null, out = [];
  const occ = X ? C.occ[X] : null;
  const romeIn = !!X && C.owner[X] !== 'rom' && (occ?.by === 'rom' || (ctx.attacker === 'rom' && heldNow(C, 'rom', X, ctx) > 0));
  const fIn = !!X && C.owner[X] === 'rom' && (occ?.by === f || (ctx.attacker === f && heldNow(C, f, X, ctx) > 0));
  const lv = X ? landVal(X) : 260;
  const base = Math.max(30, Math.round((30 + lv * .09) / 10) * 10);
  const trib = Math.max(10, Math.round((K.wealth(X || K.owned(C, f)[0] || 'suedeuropa') * 1.4 + K.owned(C, f).length * 3) / 5) * 5);
  const add = (key, x = {}) => out.push({ key, f, X, d: key === 'waffenstillstand' ? 4 : 8, inBattle: !!ctx.inBattle, ...x });
  add('waffenstillstand'); add('frieden');
  if (romeIn) add('abzug_rom', { withdraw: 'rom' });
  if (fIn) { add('abzug_feind', { withdraw: f }); add('abzug_gold', { withdraw: f, romeGold: -base }); }
  add('gold_rom', { romeGold: -base }); add('gold_rom', { romeGold: -base * 2 });
  add('loesegeld', { romeGold: base }); add('loesegeld', { romeGold: base * 2 });
  add('tribut_rom', { romeTrib: trib, tribN: 8 });
  add('tribut_feind', { romeTrib: -trib, tribN: 8 });
  if (X && C.owner[X] === f) add('abtretung_rom', { cede: { id: X, to: 'rom' } });
  if (X && C.owner[X] === 'rom' && (occ?.by === f || ctx.attacker === f)) add('abtretung_feind', { cede: { id: X, to: f } });
  return out;
}
export const affordable = (C, t) => !(t.romeGold < 0) || C.gold >= -t.romeGold;
export function describe(C, t) {
  const fn = K.factionName(t.f), give = [], get = [];
  if (t.romeGold < 0) give.push(`${-t.romeGold} Gold`); if (t.romeGold > 0) get.push(`${t.romeGold} Gold`);
  if (t.romeTrib < 0) give.push(`${-t.romeTrib} Gold je Jahreszeit, ${t.tribN / 4} Jahre`);
  if (t.romeTrib > 0) get.push(`${t.romeTrib} Gold je Jahreszeit, ${t.tribN / 4} Jahre`);
  if (t.cede) (t.cede.to === 'rom' ? get : give).push(`das ganze Land ${K.terrName(t.cede.id)}`);
  if (t.withdraw === 'rom') give.push(`Abzug aus ${K.terrName(t.X)}`);
  if (t.withdraw && t.withdraw !== 'rom') get.push(`Abzug der ${fn} aus ${K.terrName(t.X)}`);
  const title = t.romeGold && /gold|loesegeld/.test(t.key) ? `${TPL[t.key]} (${Math.abs(t.romeGold)})` : TPL[t.key];
  const note = !t.withdraw && !t.cede && t.X && (C.occ[t.X] || t.inBattle) ? 'Besetzte Städte bleiben in der Hand ihres Besatzers.' : '';
  return { title, give, get, d: `${t.d / 4} Jahr${t.d > 4 ? 'e' : ''} kein Angriff auf beiden Seiten`, note };
}

// ---------- Abschluss ----------
// battle: true, wenn eine Schlacht durch den Vertrag endet (Abzug und Stellungen regelt dann applyBattle)
export function applyTreaty(C, t, { battle = false } = {}) {
  const F = C.factions[t.f], now = K.seasonIndex(C), D = describe(C, t);
  F.pact = Math.max(F.pact || 0, now + t.d);
  F.treaty = { key: t.key, title: D.title, since: now, until: now + t.d };
  F.relRome = Math.max((F.relRome || 0) + 10, 5);
  if (t.romeGold > 0) { K.deposit(C, t.romeGold, C.depot); K.aiPay(C, t.f, t.romeGold); }
  if (t.romeGold < 0) K.spend(C, -t.romeGold, C.depot);
  if (t.romeTrib > 0) F.tribute = { amount: t.romeTrib, until: now + t.tribN };
  if (t.romeTrib < 0) F.romePays = { amount: -t.romeTrib, until: now + t.tribN };
  if (t.withdraw && !battle && C.occ[t.X]?.by === t.withdraw) K.withdrawOcc(C, t.X);
  if (t.cede) K.cedeLand(C, t.cede.id, t.cede.to);
  K.note(C, `Vertrag mit den ${K.factionName(t.f)}: ${D.title}.`, 'gold');
  K.syncVault(C);
}
// Rom schlägt einen Vertrag vor
export function propose(C, t, ctx) {
  const F = C.factions[t.f], who = K.LEADER[t.f]?.title || K.factionName(t.f);
  if (!affordable(C, t)) return { ok: false, text: 'Dafür fehlt das Gold.' };
  const { p } = chance(C, t, ctx);
  const ok = Math.random() < p;
  if (!ok) F.relRome = (F.relRome || 0) - 3;
  return { ok, p, text: ok ? `${who} nimmt an.` : `${who} lehnt ab.` };
}
// Das beste Angebot aus Sicht von Reich f, das Rom voraussichtlich annimmt
export function aiPick(C, f, ctx, filter = () => true) {
  let best = null;
  const thr = thrOf(C, f) + P.noise;   // eigene Angebote hält das Reich auch, wenn Rom sie selbst vorschlägt
  for (const t of treaties(C, f, ctx)) {
    if (!filter(t) || !affordable(C, t)) continue;
    const u = value(C, f, t, ctx);
    if (u < thr) continue;   // nur Verträge, die dem Reich wirklich nützen
    const pr = romeChance(C, t, ctx).p;
    const e = u * pr;
    if (!best || e > best.e) best = { t, e, u, pr };
  }
  return best;
}

// ---------- Lagen ----------
export function attackCtx(C, it, sim = null) {
  const X = it.target, occ = C.occ[X];
  const own = occ?.by === it.f ? K.occTroops(occ) : 0;
  const att = it.kind === 'befreiung' ? C.garrison[X] : it.army + own;
  const def = it.kind === 'befreiung' ? K.occTroops(occ) : defS(C, X);
  const pAtt = sim ? sim.pAtt : pWin(att, def);
  return { target: X, attacker: it.f, defender: 'rom', pAtt, expShare: sim ? sim.share : undefined, att, def: it.kind === 'befreiung' ? def : C.garrison[X] };
}
export const worldCtx = (C, f) => ({ target: defaultTarget(C, f) });
// Lage in einer laufenden Länderschlacht (sim: Ergebnis von K.simulateFrom)
export function battleCtx(C, s, sim = null) {
  const k = s.career, ids = Object.keys(s.owner), vals = k.vals || {};
  const vTot = ids.reduce((a, id) => a + (vals[id] || 1), 0);
  const val = pi => ids.filter(id => s.owner[id] === pi).reduce((a, id) => a + (vals[id] || 1), 0) / vTot;
  const sum = pi => ids.filter(id => s.owner[id] === pi).reduce((a, id) => a + s.troops[id], 0);
  const now = { [k.attacker]: val(0), [k.defender]: val(1) };
  return { target: k.target, attacker: k.attacker, defender: k.defender, now, inBattle: true,
    pAtt: sim ? sim.pAtt : pWin(sum(0), sum(1)), expShare: sim ? sim.share : undefined, att: sum(0), def: sum(1) };
}

// ---------- nach jeder Jahreszeit: Ultimaten und Friedensangebote der KI ----------
export function afterSeason(C) {
  for (const it of C.queue) {
    if (it.type !== 'verteidigung' || it.demand !== undefined) continue;
    it.demand = null;
    const F = C.factions[it.f]; if (!F || it.breach) continue;
    if (Math.random() > ({ aggressiv: .2, gierig: .55, ausgewogen: .35, vorsichtig: .4 }[F.persona] ?? .35)) continue;
    const b = aiPick(C, it.f, attackCtx(C, it), t => t.romeGold < 0 || t.romeTrib < 0 || t.cede?.to === it.f || t.key === 'frieden');
    if (b) it.demand = b.t;
  }
  const cands = [];
  for (const f of K.ORDER) {
    if (f === 'rom' || f === 'frei' || !K.alive(C, f) || K.hasPact(C, f) || C.queue.some(q => q.f === f)) continue;
    const ctx = worldCtx(C, f); if (!ctx.target) continue;
    const b = aiPick(C, f, ctx);
    if (b && b.pr > .35) cands.push({ f, ...b, ctx });
  }
  if (cands.length && Math.random() < .45) {
    const c = cands.sort((a, b) => b.e - a.e)[0];
    C.queue.push({ type: 'frieden', f: c.f, t: c.t, target: c.ctx.target });
  }
}
