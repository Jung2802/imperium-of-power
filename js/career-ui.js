// Oberfläche der Karriere: Weltkarte, Verwaltung, Feldzüge, Ereignisse, Berichte.
import { Game } from './engine.js';
import { FACTIONS, emblemSVG } from './config.js';
import { sound } from './audio.js';
import {
  hooks, show, loading, openMenu, startGame, getG, getUI, render, toast, sheet, closeSheet, sheetHead, dock, playIntro, pop, floatText,
  mark, clearMarks, focusOn, finish,
} from './ui.js';
import * as K from './career.js';
import * as Dp from './diplomatie.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const KEY = 'imp.karriere';
const store = {
  get() { try { const v = localStorage.getItem(KEY); return v ? JSON.parse(v) : null; } catch { return null; } },
  set(v) { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { console.warn('Speichern fehlgeschlagen', e); } },
  del() { try { localStorage.removeItem(KEY); } catch {} },
};
const IMG = n => `assets/img/${n}.webp`;
const FKEY = f => f === 'frei' ? 'barbaren' : f;
const fColor = f => FACTIONS[FKEY(f)].color;
const leaderImg = f => FACTIONS[FKEY(f)].leader || FACTIONS.rom.portrait;

let C = null;          // Karriere-Zustand
let sel = null;        // gewähltes Land auf der Weltkarte
let decision = null;   // offene Entscheidung (Angriff oder Friedensangebot), liegt vorne in C.queue
let prep = false;      // Entscheidung eingeklappt: der Spieler sieht sich die Karte an und bereitet sich vor
let simCache = null;   // Probeschlachten zur offenen Entscheidung
let battleDeal = null; // Vertrag, der die laufende Schlacht beendet
const save = () => { if (C) { K.syncVault(C); store.set(C); } };
const romeLands = () => K.owned(C);
const adjOf = id => K.WORLD.territories.find(t => t.id === id).adj;
const pct = x => Math.round(x * 100) + ' %';
// Wie viele Gesandte noch zuhören (je Reich und Jahreszeit drei Vorschläge)
function talks(f) { C.talks ||= {}; const s = K.seasonIndex(C); if (C.talks[f]?.s !== s) C.talks[f] = { s, n: 0 }; return C.talks[f]; }
// Länder, die einem starken Nachbarn gegenüberstehen
function threatOf(id) {
  const D = C.garrison[id] + K.cities(id) * 1.45 + (C.buildings[id]?.festung || 0) * 3;
  let worst = null;
  for (const n of adjOf(id)) {
    const f = C.owner[n]; if (f === 'rom' || f === 'frei' || K.hasPact(C, f)) continue;
    const p = Dp.pWin(C.garrison[n] - 4, D); if (p > .45 && (!worst || p > worst.p)) worst = { f, from: n, p, n: C.garrison[n] };
  }
  const o = C.occ[id]; if (o && o.by !== 'rom') { const p = Dp.pWin(K.occTroops(o) * 1.3, D); if (!worst || p > worst.p) worst = { f: o.by, from: id, p, n: K.occTroops(o) }; }
  return worst;
}

// ---------- Hauptmenü ----------
hooks.menu = () => {
  const has = !!store.get();
  $('#btnCareer').textContent = has ? 'Karriere fortsetzen' : 'Karriere';
};
$('#btnCareer').onclick = () => { renderCareerSetup(); show('csetup'); };

// ---------- Spielstand auf ein anderes Gerät übertragen (ohne Konto, ohne Server) ----------
// Alles unter "imp.*" wird gepackt (gzip, Base64url) und hinter "#stand=" an die Adresse gehängt.
// Der Teil nach "#" wird vom Browser nie an den Server geschickt.
const XFER = '#stand=';
const impKeys = () => { const a = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^imp\.[A-Za-z]+$/.test(k)) a.push(k); } return a; };
async function gz(bytes, dir) {
  const S = dir ? CompressionStream : DecompressionStream;
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new S('gzip'))).arrayBuffer());
}
async function packState() {
  const data = {}; for (const k of impKeys()) data[k] = localStorage.getItem(k);
  let out = new TextEncoder().encode(JSON.stringify({ v: 1, data })), tag = 'IMP0';
  if (window.CompressionStream) { out = await gz(out, true); tag = 'IMP1'; }
  let s = ''; for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode(...out.subarray(i, i + 0x8000));
  return tag + '.' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// Prüft den ENTSCHLÜSSELTEN Wert: jeder Text (auch Schlüssel) ohne < > und nur endliche Zahlen.
// So hilft auch "<" im JSON nicht, HTML einzuschleusen.
function cleanJSON(x, depth = 0) {
  if (depth > 40) return false;
  if (x === null || typeof x === 'boolean') return true;
  if (typeof x === 'number') return Number.isFinite(x);
  if (typeof x === 'string') return !/[<>]/.test(x);
  if (typeof x !== 'object') return false;
  for (const [k, v] of Object.entries(x)) if (/[<>]/.test(k) || !cleanJSON(v, depth + 1)) return false;
  return true;
}
async function unpackState(text) {
  const m = String(text).match(/IMP([01])\.([A-Za-z0-9_-]{20,})/); if (!m) throw new Error('kein Code');
  let bytes = Uint8Array.from(atob(m[2].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  if (m[1] === '1') { if (!window.DecompressionStream) throw new Error('alt'); bytes = await gz(bytes, false); }
  const o = JSON.parse(new TextDecoder().decode(bytes));
  if (o?.v !== 1 || !o.data || typeof o.data !== 'object') throw new Error('ungültig');
  const data = {};
  for (const [k, v] of Object.entries(o.data)) {
    // nur eigene Schlüssel, nur Text, kein HTML: ein fremder Link darf nichts ins Spiel einschleusen
    if (!/^imp\.[A-Za-z]+$/.test(k) || typeof v !== 'string' || v.length > 2e6) throw new Error('ungültig');
    if (!cleanJSON(JSON.parse(v))) throw new Error('ungültig');
    data[k] = v;
  }
  return data;
}
function careerLine(sv) {
  try { return `<b>${esc(sv.name)}</b> · Rang ${+sv.level || 1} · ${esc(K.dateText(sv))} · ${K.owned(sv).length} von ${K.WORLD.territories.length} Ländern`; }
  catch { return 'eine Karriere'; }
}
async function importFlow(text) {
  let data;
  try { data = await unpackState(text); } catch {
    await modal({ img: 'karriere', eyebrow: 'Spielstand übernehmen', title: 'Das hat nicht geklappt', text: '<p>Der Link oder Code ist unvollständig oder beschädigt. Kopiere ihn auf dem anderen Gerät noch einmal ganz.</p>', btns: [{ label: 'Schließen', primary: true }] });
    return;
  }
  let sv = null; try { sv = data['imp.karriere'] ? JSON.parse(data['imp.karriere']) : null; } catch {}
  const cur = store.get();
  const i = await modal({ img: 'karriere', eyebrow: 'Spielstand übernehmen', title: 'Auf dieses Gerät übernehmen?',
    text: `<p>${sv ? careerLine(sv) : 'Der Spielstand enthält keine Karriere, nur Einstellungen' + (data['imp.save'] ? ' und ein schnelles Spiel' : '') + '.'}</p>
      ${cur ? `<p class="note">Der Spielstand auf diesem Gerät (${careerLine(cur)}) wird dabei ersetzt.</p>` : ''}`,
    btns: [{ label: 'Abbrechen' }, { label: 'Übernehmen', primary: true }] });
  if (i !== 1) return;
  for (const k of impKeys()) localStorage.removeItem(k);
  for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  location.reload();
}
async function openTransfer() {
  let url = '';
  try { url = location.origin + location.pathname + XFER + await packState(); } catch {}
  const has = !!store.get() || impKeys().includes('imp.save');
  let take = null;
  const p = modal({ img: 'karriere', eyebrow: 'Auf einem anderen Gerät weiterspielen', title: 'Spielstand übertragen',
    text: `<p>Dein Spielstand passt in einen Link. Schick ihn dir selbst, etwa per WhatsApp oder E-Mail, und öffne ihn auf dem anderen Gerät. Du brauchst kein Konto, und der Spielstand läuft über keinen Server.</p>
      ${has && url ? `<div class="xfer"><button class="btn btn--primary btn--sm" id="xSend">Link senden</button><button class="btn btn--sm" id="xCopy">Link kopieren</button></div>
      <p class="note">Ist das Spiel dort als App installiert, kopiere den Link, öffne die App und füge ihn unten unter „Hierher holen“ ein.</p>`
        : '<p class="note">Auf diesem Gerät gibt es noch keinen Spielstand zum Senden.</p>'}
      <p class="xfer__head">Hierher holen</p>
      <textarea id="xIn" class="xfer__in" rows="3" placeholder="Link oder Code hier einfügen" spellcheck="false" autocapitalize="off" aria-label="Link oder Code einfügen"></textarea>
      <div class="xfer">${navigator.clipboard?.readText ? '<button class="btn btn--sm" id="xPaste">Aus Zwischenablage</button>' : ''}<button class="btn btn--sm" id="xTake">Übernehmen</button></div>
      <p class="note" id="xMsg" aria-live="polite"></p>`,
    btns: [{ label: 'Schließen' }] });
  const msg = t => { $('#xMsg').textContent = t; };
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); msg('Link kopiert.'); }
    catch { const ta = $('#xIn'); ta.value = url; ta.select(); msg('Link markiert: jetzt kopieren.'); }
  };
  const close = () => $('#modalBtns button')?.click();
  $('#xSend')?.addEventListener('click', async () => {
    if (!navigator.share) return copy();
    try { await navigator.share({ title: 'Imperium of Power', text: 'Mein Spielstand für Imperium of Power', url }); } catch (e) { if (e?.name !== 'AbortError') copy(); }
  });
  $('#xCopy')?.addEventListener('click', copy);
  $('#xPaste')?.addEventListener('click', async () => {
    try { $('#xIn').value = await navigator.clipboard.readText(); msg(''); } catch { msg('Kein Zugriff auf die Zwischenablage. Füge den Link von Hand ein.'); }
  });
  $('#xTake').addEventListener('click', () => {
    const v = $('#xIn').value.trim();
    if (!/IMP[01]\./.test(v)) { msg('Das ist kein Imperium-Link. Füge den ganzen Link ein.'); return; }
    take = v; close();
  });
  await p;
  if (take) importFlow(take);
}
$('#btnTransfer').onclick = openTransfer;
if (location.hash.startsWith(XFER)) {
  const code = location.hash.slice(XFER.length);
  history.replaceState(null, '', location.pathname + location.search);
  setTimeout(() => importFlow(code), 2700);   // nach dem Ladebild
}
$$('#csetup [data-back]').forEach(b => b.onclick = openMenu);

function renderCareerSetup() {
  const sv = store.get();
  const slot = $('#careerSlot');
  if (sv) {
    slot.innerHTML = `<div class="cslot">
      <img src="${FACTIONS.rom.portrait}" alt="" width="52" height="52">
      <div><b>${esc(sv.name)} · Rang ${sv.level}</b><small>${K.dateText(sv)} · ${K.owned(sv).length} von ${K.WORLD.territories.length} Ländern · ${K.DIFF[sv.diff].name}</small></div>
      <button class="btn btn--primary btn--sm" id="cCont">${sv.battle ? 'Schlacht fortsetzen' : 'Fortsetzen'}</button></div>
      <button class="linkbtn" id="cNewToggle">Neue Karriere beginnen</button>`;
    $('#careerNew').hidden = true;
    $('#cCont').onclick = () => { C = K.migrate(sv); decision = null; prep = false; loading('Der Feldzug geht weiter', 1600, resume); };
    $('#cNewToggle').onclick = () => { $('#careerNew').hidden = false; $('#cNewToggle').hidden = true; };
  } else { slot.innerHTML = ''; $('#careerNew').hidden = false; }
  const box = $('#cDiff');
  let diff = 'konsul';
  box.innerHTML = Object.entries(K.DIFF).map(([k, d]) => `<button data-v="${k}" aria-pressed="${k === diff}">${d.name}<small>${d.sub}</small></button>`).join('');
  box.onclick = e => { const b = e.target.closest('button'); if (!b) return; diff = b.dataset.v; $$('button', box).forEach(x => x.setAttribute('aria-pressed', String(x === b))); };
  $('#cStart').onclick = () => {
    if (sv && !confirm('Die bisherige Karriere wird überschrieben. Wirklich neu beginnen?')) return;
    C = K.newCareer({ name: $('#cName').value.trim() || 'Imperator', diff });
    decision = null; prep = false;
    save(); sound.march();
    loading('Rom ruft seine Legionen', 2600, () => { openWorld(); intro(); });
  };
}
function intro() {
  modal({
    img: 'karriere', eyebrow: K.dateText(C), title: 'Ave, ' + C.name,
    text: `<p>Der Senat legt das Schicksal Roms in deine Hände. Neun Reiche teilen sich die Welt, dazwischen freie Stämme.</p>
      <p><b>So geht's:</b> Tippe auf ein Nachbarland und starte einen <b>Feldzug</b>. Jede Eroberung ist eine eigene Schlacht um die Städte des Landes. Mit Gold hebst du Legionen aus, baust und rüstest in der <b>Schmiede</b> auf. Beende die Jahreszeit, wenn du fertig bist.</p>
      <p>Du musst kein Land ganz nehmen: Eroberte Städte kannst du jederzeit <b>halten</b>, ihr Schatz gehört deinem Heer. Mit den Reichen kannst du <b>verhandeln</b>, auch mitten im Krieg. Unter <b>Reich</b> siehst du alle Truppen, Schätze und Gefahren.</p>`,
    btns: [{ label: 'Für Rom', primary: true }],
  });
}

async function resume() {
  if (C.battle) {
    try { await K.prepareMap(C.battle.career.target); }
    catch (e) { console.warn(e); C.battle = null; save(); openWorld(); toast('Die Schlacht konnte nicht geladen werden.'); return; }
    const g = new Game(C.battle);
    startBattle(g, false);
    return;
  }
  openWorld();
  processQueue();
}

// ---------- Weltkarte ----------
function worldGame() {
  const idx = Object.fromEntries(K.ORDER.map((f, i) => [f, i]));
  const players = K.ORDER.map((f, i) => ({
    name: f === 'rom' ? C.name : K.factionName(f), faction: FKEY(f), human: f === 'rom', barb: f === 'frei', idx: i,
    alive: f === 'frei' || K.alive(C, f), cards: [], mods: {}, stats: {},
  }));
  const owner = {}, troops = {}, walls = {}, capitals = {};
  for (const id of Object.keys(C.owner)) {
    owner[id] = idx[C.owner[id]]; troops[id] = C.garrison[id];
    const fl = C.owner[id] === 'rom' ? (C.buildings[id]?.festung || 0) : 0; if (fl) walls[id] = fl;
  }
  for (const f of K.ORDER) { const cap = f === 'rom' ? 'suedeuropa' : C.factions[f]?.capital; if (cap && C.owner[cap] === f) capitals[idx[f]] = cap; }
  const s = { v: 2, mapId: 'welt', settings: { mode: 'karriere', mods: {}, cards: 'aus', fortify: 'verbunden' }, round: C.year, turn: 0, phase: 'karriere',
    reinforcements: 0, owner, troops, walls, capitals, blocked: [], portals: [], deck: [], discard: [], players, log: [], winner: null, pendingMove: null };
  return new Game(s);
}
function openWorld() {
  sel = null;
  startGame(worldGame(), { mode: 'karriere' });
  refresh();
}
function refresh() {
  const g = getG(); if (!g || getUI().mode !== 'karriere') return;
  const fresh = worldGame(); g.s.owner = fresh.s.owner; g.s.troops = fresh.s.troops; g.s.walls = fresh.s.walls; g.s.capitals = fresh.s.capitals; g.s.players = fresh.s.players; g.s.round = C.year;
  render();
}
const inWorld = () => getUI().mode === 'karriere';

hooks.tap = id => {
  if (!inWorld()) return false;
  sel = id && sel !== id ? id : null;
  render();
  if (sel) openLand(sel);
  return true;
};
hooks.afterRender = () => {
  if (!inWorld()) return;
  const g = getG();
  const targets = new Set(sel && C.owner[sel] === 'rom' ? g.adj(sel).filter(n => C.owner[n] !== 'rom') : []);
  for (const t of g.map.territories) {
    const p = document.querySelector(`.terr[data-id="${t.id}"]`); if (!p) continue;
    p.classList.toggle('is-sel', t.id === sel);
    p.classList.toggle('is-target', targets.has(t.id));
    const u = C.unrest[t.id] || 0;
    p.classList.toggle('is-unrest', C.owner[t.id] === 'rom' && u >= 50);
    p.classList.toggle('is-threat', C.owner[t.id] === 'rom' && !!threatOf(t.id));
  }
};
// Besatzungen: kleiner Punkt in der Farbe des Besatzers neben der Truppenzahl
hooks.chip = (id, ch) => {
  let b = ch.g.querySelector('.occb');
  const o = inWorld() && C ? C.occ[id] : null;
  if (!o) { b?.remove(); return; }
  if (!b) { b = document.createElementNS('http://www.w3.org/2000/svg', 'circle'); b.setAttribute('class', 'occb'); b.setAttribute('r', 3.4); b.setAttribute('cx', 7.4); b.setAttribute('cy', -6.2); ch.g.appendChild(b); }
  b.setAttribute('fill', fColor(o.by));
};
// in der Länderschlacht: Truppen beider Seiten und Beute im Kopf
hooks.hudExtra = () => {
  const g = getG(); const k = g?.s.career; if (!k || getUI().mode !== 'schlacht') return '';
  const ri = k.attacker === 'rom' ? 0 : 1, s = g.s;
  const sum = pi => Object.keys(s.owner).reduce((a, id) => a + (s.owner[id] === pi ? s.troops[id] : 0), 0);
  const b = Math.round(s.booty?.[ri] || 0);
  const res = pi => s.phase === 'reinforce' && g.cur().idx === pi ? s.reinforcements || 0 : 0;   // noch nicht gesetzte Truppen zählen mit
  const rv = g.reserve(ri);
  return ` · Du ${sum(ri) + res(ri)} : ${sum(1 - ri) + res(1 - ri)} Feind${rv ? ` · Reserve ${rv}` : ''}${b ? ` · Beute ${b} G` : ''}`;
};
// Zugbeginn in der Länderschlacht: auf bereitstehende Reserven hinweisen
hooks.turnStart = g => {
  const k = g?.s.career; if (!k || getUI().mode !== 'schlacht') return;
  const ri = k.attacker === 'rom' ? 0 : 1, rv = g.reserve(ri);
  if (rv > 0 && g.s.turn === ri && g.s.phase === 'reinforce' && !g.s.mustTrade) setTimeout(() => toast(`${rv} Legionäre warten in den Nachbarländern. Über „Lage“ kannst du sie nachziehen.`), 1600);
};
hooks.hud = () => {
  if (!inWorld()) {
    $('#btnPlayers').hidden = false; $('#careerBar')?.remove();
    // Länderschlacht der Karriere: Knopf für Verhandeln und Städte halten
    let db = $('#btnDiplo');
    if (getUI().mode === 'schlacht' && getG()?.s.career) {
      if (!db) {
        db = document.createElement('button'); db.id = 'btnDiplo'; db.className = 'iconbtn iconbtn--diplo'; db.setAttribute('aria-label', 'Verhandeln oder Städte halten');
        db.innerHTML = `${ICON.rolle}<span>Lage</span>`; db.onclick = openBattleDiplo;
        $('#btnMenu').before(db);
      }
    } else db?.remove();
    return false;
  }
  $('#btnDiplo')?.remove();
  $('#btnCards').hidden = true; $('#btnMission').hidden = true; $('#btnPlayers').hidden = true;
  const need = K.levelNeed(C.level), prev = K.levelNeed(C.level - 1) || 0;
  $('#hudPlayer').innerHTML = `<div class="pchip pchip--career"><span class="av" style="--c:${FACTIONS.rom.color}"><img src="${FACTIONS.rom.portrait}" alt=""></span>
    <div><b>${esc(C.name)} · Rang ${C.level}</b><small>${K.dateText(C)}</small>
    <span class="xpbar" title="Ruhm"><i style="width:${Math.min(100, (C.ruhm - prev) / (need - prev) * 100).toFixed(0)}%"></i></span></div>
    <span class="res"><b>${C.gold}</b><small>Gold</small></span><span class="res"><b>${K.strength(C, 'rom')}</b><small>Legion</small></span><span class="res res--ruhm"><b>${C.ruhm}</b><small>Ruhm</small></span></div>`;
  let bar = $('#careerBar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'careerBar'; bar.className = 'cbar';
    bar.innerHTML = [['empire', 'Reich', ICON.karte], ['forge', 'Schmiede', ICON.amboss], ['hero', 'Feldherr', ICON.lorbeer], ['treasure', 'Schatz', ICON.truhe],
      ['senate', 'Senat', ICON.saeule], ['realms', 'Reiche', ICON.krone], ['annals', 'Annalen', ICON.rolle]]
      .map(([k, l, ic]) => `<button class="cbtn" data-k="${k}" aria-label="${l}">${ic}<span>${l}</span>${k === 'hero' ? '<i class="badge" id="ptsBadge" hidden></i>' : k === 'empire' ? '<i class="badge" id="thrBadge" hidden></i>' : ''}</button>`).join('');
    $('.hud__actions').prepend(bar);
    bar.onclick = e => { const b = e.target.closest('button'); if (!b) return; ({ empire: openEmpire, forge: openForge, hero: openHero, treasure: openTreasure, senate: openSenate, realms: openRealms, annals: openAnnals })[b.dataset.k](); };
  }
  const nThr = romeLands().filter(id => threatOf(id)).length, tb = $('#thrBadge');
  tb.hidden = !nThr; tb.textContent = nThr;
  const pb = $('#ptsBadge'); pb.hidden = !C.points; pb.textContent = C.points;
  return true;
};
hooks.dock = () => {
  if (!inWorld()) return false;
  if (decision) { decisionDock(); return true; }
  const d = dock(`<div class="dock__row"><div class="dock__info"><b>${K.owned(C).length} von ${K.WORLD.territories.length} Ländern</b>
    <small>Feldzüge übrig: ${C.campaignsLeft} · Märsche: ${C.marches} · Tippe auf ein Land</small></div>
    <button class="btn btn--primary btn--sm" id="cEnd">Jahreszeit beenden</button></div>`);
  $('#cEnd', d).onclick = endSeasonFlow;
  return true;
};
hooks.pause = () => {
  if (!inWorld()) return false;
  const S = sheet(`${sheetHead('Karriere')}<div class="menu__nav" style="width:100%;margin-top:0">
    <button class="btn" id="kRes">Weiterspielen</button><button class="btn" id="kSound">Ton ${sound.on ? 'aus' : 'an'}</button>
    <button class="btn" id="kMenu">Zum Hauptmenü</button></div><p class="note" style="margin-top:16px">Die Karriere wird nach jeder Aktion gespeichert.</p>`);
  $('#kRes', S).onclick = closeSheet;
  $('#kSound', S).onclick = () => { sound.toggle(); closeSheet(); };
  $('#kMenu', S).onclick = () => { closeSheet(); save(); openMenu(); };
  return true;
};
hooks.leave = mode => { // aus einer laufenden Schlacht zurück: Schlacht bleibt gespeichert
  save();
  if (mode === 'schlacht') { toast('Die Schlacht wartet auf dich. Du kannst sie in der Karriere fortsetzen.'); openMenu(); }
  else openMenu();
};

// ---------- Land-Blatt ----------
function pips(n, max) { return `<span class="pips">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`; }
function openLand(id) {
  const o = C.owner[id], L = K.wealth(id), name = K.terrName(id);
  const meta = (window.__LAENDER || {})[id];
  const occ = C.occ[id];
  if (o === 'rom') {
    const B = C.buildings[id] || {}, u = C.unrest[id] || 0;
    const enemies = adjOf(id).filter(n => C.owner[n] !== 'rom');
    const friends = adjOf(id).filter(n => C.owner[n] === 'rom');
    const cost = K.troopCost(C, id);
    K.syncVault(C);
    const v = K.vaultOf(C, id), isDepot = C.depot === id, other = C.gold - v;
    const dep = C.deploy[id] || 'verteilt';
    const foe = occ && occ.by !== 'rom' ? occ : null;
    const thr = threatOf(id);
    const S = sheet(`${sheetHead(esc(name))}
      <div class="landhead landhead--4" style="--c:${fColor('rom')}"><div><b>${C.garrison[id]}</b><small>Legionäre</small></div><div><b class="gold">${v}</b><small>Schatz</small></div><div><b>${L}</b><small>Wohlstand</small></div><div><b class="${u >= 50 ? 'warn' : ''}">${u}</b><small>Unruhe</small></div></div>
      ${foe ? `<div class="occbox occbox--foe" style="--c:${fColor(foe.by)}"><b>Besetzt von den ${K.factionName(foe.by)}</b><small>${Object.keys(foe.cities).length} Städte, ${K.occTroops(foe)} Krieger, ${pct(foe.share)} des Landes. Diese Städte zahlen dir nichts.</small>
        <div class="dock__row"><button class="btn btn--sm btn--primary" id="lExpel">Besatzer vertreiben</button><button class="btn btn--sm btn--ghost" id="lTalkFoe">Verhandeln</button></div></div>` : ''}
      ${thr && !foe ? `<p class="note warn">Bedroht: Die ${K.factionName(thr.f)} stehen mit ${thr.n} Mann in ${esc(K.terrName(thr.from))}.</p>` : ''}
      ${u >= 50 ? '<p class="note warn">Hohe Unruhe! Ab 70 droht ein Aufstand. Tempel, Truppen oder Brot und Spiele helfen.</p>' : ''}
      <h3 class="label">Aufstellung bei einem Angriff</h3>
      <div class="seg seg--3" id="lDep">${Object.entries(K.DEPLOY).map(([k, d]) => `<button data-d="${k}" aria-pressed="${k === dep}">${d.name}</button>`).join('')}</div>
      <p class="note" style="margin-top:8px">${K.DEPLOY[dep].text}</p>
      <h3 class="label" style="margin-top:18px">Schatz <span class="muted">${isDepot ? 'Hauptkasse · ' : ''}${v} von ${C.gold} Gold liegen hier</span></h3>
      <p class="note">Wer eine Stadt erobert, nimmt ihren Anteil am Schatz mit. Alles an einem Ort lässt sich gut schützen, aber ein Verlust trifft hart.</p>
      ${other > 0 ? `<div class="dock__row"><input type="range" class="range" id="vN" min="1" max="${other}" value="${other}"><button class="btn btn--sm" id="vGo">Hierher <span id="vV"></span></button></div>` : ''}
      ${!isDepot ? `<div class="dock__row" style="margin-top:8px"><button class="btn btn--sm btn--ghost" id="vDepot">Hauptkasse hierher</button>${v ? '<button class="btn btn--sm btn--ghost" id="vAway">Schatz zur Hauptkasse</button>' : ''}</div>` : ''}
      <h3 class="label" style="margin-top:18px">Legionen ausheben <span class="muted">${cost} Gold je Mann</span></h3>
      <div class="dock__row"><input type="range" class="range" id="rN" min="1" max="${Math.max(1, Math.min(60, Math.floor(C.gold / cost)))}" value="${Math.min(10, Math.max(1, Math.floor(C.gold / cost)))}" ${C.gold < cost ? 'disabled' : ''}>
        <button class="btn btn--sm" id="rGo" ${C.gold < cost ? 'disabled' : ''}>+<span id="rV"></span></button></div>
      <h3 class="label" style="margin-top:18px">Bauwerke</h3>
      <div class="blist">${Object.entries(K.BUILD).map(([k, b]) => { const l = B[k] || 0; return `<div class="bitem"><div><b>${b.name} ${pips(l, b.max)}</b><small>${b.text(Math.max(1, l))}</small></div>
        ${l < b.max ? `<button class="btn btn--sm btn--ghost" data-b="${k}" ${C.gold < b.cost[l] ? 'disabled' : ''}>${b.cost[l]} G</button>` : '<span class="muted">fertig</span>'}</div>`; }).join('')}</div>
      ${enemies.length ? `<h3 class="label" style="margin-top:18px">Feldzug von hier</h3><div class="tlist">${enemies.map(n => `<button class="titem" data-t="${n}"><span class="dot" style="background:${fColor(C.owner[n])}"></span><span>${esc(K.terrName(n))}<small>${K.factionName(C.owner[n])} · ${C.garrison[n]} Mann · ${K.cities(n)} Städte${C.occ[n]?.by === 'rom' ? ' · teils römisch' : ''}</small></span><span class="go">›</span></button>`).join('')}</div>` : ''}
      ${friends.length && C.marches ? `<h3 class="label" style="margin-top:18px">Marschieren <span class="muted">${C.marches} Märsche übrig</span></h3><div class="tlist">${friends.map(n => `<button class="titem" data-m="${n}"><span class="dot" style="background:${fColor('rom')}"></span><span>nach ${esc(K.terrName(n))}<small>dort ${C.garrison[n]} Mann${threatOf(n) ? ' · bedroht' : ''}</small></span><span class="go">›</span></button>`).join('')}</div>` : ''}`);
    const r = $('#rN', S), rv = $('#rV', S);
    const upd = () => { rv.textContent = `${r.value} für ${r.value * cost} G`; r.style.setProperty('--p', ((r.value - r.min) / Math.max(1, r.max - r.min) * 100) + '%'); };
    if (r) { r.oninput = upd; upd(); }
    $('#rGo', S).onclick = () => { if (K.recruit(C, id, +r.value)) { sound.drum(0, .5); save(); refresh(); pop(id); floatText(id, '+' + r.value, '#e2c27a'); openLand(id); } };
    const vr = $('#vN', S);
    if (vr) {
      const vu = () => { $('#vV', S).textContent = vr.value + ' G'; vr.style.setProperty('--p', ((vr.value - 1) / Math.max(1, vr.max - 1) * 100) + '%'); }; vr.oninput = vu; vu();
      $('#vGo', S).onclick = () => { pullVault(id, +vr.value); sound.drum(0, .4); save(); refresh(); floatText(id, `+${vr.value} G`, '#e2c27a'); openLand(id); };
    }
    if ($('#vDepot', S)) $('#vDepot', S).onclick = () => { C.depot = id; save(); toast(`Die Hauptkasse liegt jetzt in ${esc(name)}. Einnahmen fließen hierher.`, true); openLand(id); };
    if ($('#vAway', S)) $('#vAway', S).onclick = () => { K.moveVault(C, id, C.depot, v); save(); refresh(); openLand(id); };
    $$('[data-d]', S).forEach(b => b.onclick = () => { C.deploy[id] = b.dataset.d; if (b.dataset.d === 'verteilt') delete C.deploy[id]; simCache = null; save(); openLand(id); });
    $$('[data-b]', S).forEach(b => b.onclick = () => { if (K.build(C, id, b.dataset.b)) { sound.drum(); save(); refresh(); openLand(id); } });
    $$('[data-t]', S).forEach(b => b.onclick = () => openCampaign(id, b.dataset.t));
    $$('[data-m]', S).forEach(b => b.onclick = () => openMarch(id, b.dataset.m));
    if (foe) { $('#lExpel', S).onclick = () => openCampaign(id, id); $('#lTalkFoe', S).onclick = () => openTreaty(foe.by, { target: id }, { tries: talks(foe.by) }); }
  } else {
    const froms = adjOf(id).filter(n => C.owner[n] === 'rom').sort((a, b) => C.garrison[b] - C.garrison[a]);
    const F = C.factions[o];
    const isCap = o !== 'frei' && F?.capital === id;
    const mine = occ?.by === 'rom' ? occ : null, third = occ && occ.by !== 'rom' ? occ : null;
    const loot = K.lootLeft(C, id);
    const S = sheet(`${sheetHead(esc(name))}
      <div class="owner"><img src="${leaderImg(o)}" alt=""><div><b>${K.factionName(o)}</b><small>${o === 'frei' ? 'Freie Stämme, ohne Herrscher' : `${K.LEADER[o].title} · ${K.relText(F.relRome)}${K.hasPact(C, o) ? ` · ${esc(F.treaty?.title || 'Pakt')} bis ${untilText(F.pact)}` : ''}`}</small></div></div>
      <div class="landhead" style="--c:${fColor(o)}"><div><b>${C.garrison[id]}</b><small>Krieger</small></div><div><b>${K.cities(id)}</b><small>Städte</small></div><div><b class="gold">${loot}</b><small>Reichtum</small></div></div>
      <p class="note">Jede eroberte Stadt bringt deinem Heer ihren Anteil an den Reichtümern. Du kannst jederzeit aufhören und nur einzelne Städte halten.</p>
      ${mine ? `<div class="occbox" style="--c:${fColor('rom')}"><b>Römische Besatzung</b><small>${Object.keys(mine.cities).length} von ${K.cities(id)} Städten · ${K.occTroops(mine)} Legionäre · ${pct(mine.share)} des Landes. Die Städte zahlen widerwillig Steuern an Rom.</small>
        <div class="dock__row"><button class="btn btn--sm btn--primary" id="oGo">Feldzug fortsetzen</button><button class="btn btn--sm btn--ghost" id="oOut">Abziehen</button></div></div>` : ''}
      ${third ? `<p class="note warn">Die ${K.factionName(third.by)} halten hier ${Object.keys(third.cities).length} Städte. Solange sie kämpfen, kann Rom nicht angreifen.</p>` : ''}
      ${meta ? `<p class="note">Hauptstadt des Landes: <b>${esc(meta.capital)}</b>${isCap ? ` · Sitz der ${K.factionName(o)}: Fällt sie, zerbricht das Reich.` : ''}</p>` : ''}
      ${o !== 'frei' && K.alive(C, o) ? `<button class="btn btn--sm btn--ghost" id="lTalk" style="margin-top:6px">Mit den ${K.factionName(o)} verhandeln</button>` : ''}
      ${third ? '' : froms.length ? `<h3 class="label" style="margin-top:14px">${mine ? 'Verstärkung schicken von' : 'Feldzug starten von'}</h3><div class="tlist">${froms.map(n => `<button class="titem" data-f="${n}"><span class="dot" style="background:${fColor('rom')}"></span><span>${esc(K.terrName(n))}<small>${C.garrison[n]} Legionäre bereit</small></span><span class="go">›</span></button>`).join('')}</div>`
        : mine ? '' : '<p class="note">Kein römisches Land grenzt hier an.</p>'}`);
    $$('[data-f]', S).forEach(b => b.onclick = () => openCampaign(b.dataset.f, id));
    if ($('#lTalk', S)) $('#lTalk', S).onclick = () => openTreaty(o, { target: id }, { tries: talks(o) });
    if (mine) {
      $('#oGo', S).onclick = () => openCampaign(id, id);
      $('#oOut', S).onclick = async () => {
        closeSheet();
        const i = await modal({ img: 'karriere', eyebrow: name, title: 'Besatzung abziehen?', text: `<p>Die ${K.occTroops(mine)} Legionäre räumen ihre Städte und ziehen in ein römisches Nachbarland. Grenzt keins an, lösen sie sich auf.</p>`, btns: [{ label: 'Bleiben' }, { label: 'Abziehen', primary: true }] });
        if (i !== 1) return openLand(id);
        const to = K.withdrawOcc(C, id); K.note(C, `Rom räumt seine Städte in ${name}.`);
        save(); refresh(); toast(to ? `Die Legionen sind in ${esc(K.terrName(to))} angekommen.` : 'Die Besatzung hat sich aufgelöst.');
      };
    }
  }
}
// Schatz aus anderen Ländern zusammenziehen (die reichsten zuerst)
function pullVault(to, n) {
  K.syncVault(C);
  for (const s of Object.keys(C.vault).filter(x => x !== to).sort((a, b) => C.vault[b] - C.vault[a])) {
    if (n <= 0) break; const d = Math.min(n, C.vault[s]); K.moveVault(C, s, to, d); n -= d;
  }
}
const untilText = si => `${K.SEASONS[si % 4]} Jahr ${Math.floor(si / 4) + 1}`;

function openMarch(from, to) {
  const max = C.garrison[from] - 1; if (max < 1) return toast('Hier steht nur ein Mann.');
  const S = sheet(`${sheetHead('Marschieren')}<p class="note">${esc(K.terrName(from))} nach ${esc(K.terrName(to))}</p>
    <div class="dock__row"><input type="range" class="range" id="mN" min="1" max="${max}" value="${Math.ceil(max / 2)}"><span class="big" id="mV"></span></div>
    <div class="dock__row" style="margin-top:12px"><button class="btn btn--sm btn--ghost" id="mBack">Zurück</button><span style="flex:1"></span><button class="btn btn--primary btn--sm" id="mGo">Marschieren</button></div>`);
  const r = $('#mN', S); const upd = () => { $('#mV', S).textContent = r.value; r.style.setProperty('--p', ((r.value - 1) / Math.max(1, max - 1) * 100) + '%'); }; r.oninput = upd; upd();
  $('#mBack', S).onclick = () => openLand(from);
  $('#mGo', S).onclick = () => { if (K.march(C, from, to, +r.value)) { save(); refresh(); pop(to); closeSheet(); } };
}

// ---------- Feldzug ----------
function openCampaign(from, target) {
  if (decision) { toast('Entscheide zuerst über die offene Meldung unten.'); return; }
  const err = K.canCampaign(C, from, target);
  if (err) { toast(err); return; }
  const self = from === target, o = C.owner[target], occ = C.occ[target];
  const expel = self && o === 'rom';
  const foe = expel ? occ.by : o;
  const max = self ? 0 : C.garrison[from] - 2;
  const own = self ? (expel ? C.garrison[target] : K.occTroops(occ)) : 0;
  const enemyN = expel ? K.occTroops(occ) : C.garrison[target];
  const loot = expel ? 0 : K.lootLeft(C, target);
  const S = sheet(`${sheetHead(expel ? 'Befreiung' : self ? 'Feldzug fortsetzen' : 'Feldzug')}
    <div class="campaign"><img src="${IMG('belagerung')}" alt="">
      <div><p class="eyebrow">${self ? esc(K.terrName(target)) : `${esc(K.terrName(from))} gegen ${esc(K.terrName(target))}`}</p>
      <p class="note">${expel ? `Deine ${own} Legionäre greifen die ${enemyN} Besatzer der ${K.factionName(foe)} an. Fällt ihre stärkste Stadt, ist das Land frei.`
        : self ? `Deine Besatzung (${own} Legionäre in ${Object.keys(occ.cities).length} Städten) greift die übrigen Städte an: ${enemyN} ${o === 'frei' ? 'Krieger' : 'Mann der ' + K.factionName(o)} plus Stadtmilizen.`
        : `${K.cities(target)} Städte, ${enemyN} ${o === 'frei' ? 'Krieger der Stämme' : 'Mann der ' + K.factionName(o)} plus Stadtmilizen. Große Städte haben Mauern.${occ?.by === 'rom' ? ` Deine Besatzung (${K.occTroops(occ)} Mann) kämpft mit.` : ''}`}</p></div></div>
    ${foe !== 'frei' && K.hasPact(C, foe) ? `<p class="note warn">Mit den ${K.factionName(foe)} besteht ein Vertrag. Ein Angriff bricht ihn: Ruhm −20, alle Reiche misstrauen dir.</p>` : ''}
    ${loot ? `<p class="note">Reichtümer im Land: <b class="gold">ca. ${loot} Gold</b>. Jede Stadt, die du nimmst, bringt ihren Anteil. Über <b>Lage</b> kannst du in der Schlacht jederzeit aufhören und die eroberten Städte halten.</p>` : ''}
    ${self ? '' : `<h3 class="label">Heeresstärke</h3>
    <div class="dock__row"><input type="range" class="range" id="aN" min="4" max="${max}" value="${max}"><span class="big" id="aV"></span></div>
    <p class="note" id="aF"></p>`}
    <p class="note simline" id="aSim">Probeschlachten laufen …</p>
    <p class="note">Dauer bis zum Winter: ${K.maxRounds(C)} Runden${K.isWinter(C) && !K.talent(C, 'winter') ? ' (Winterfeldzug: verkürzt, 10 % Erfrierungen)' : ''}. Nachschub: +${K.romeMods(C).reinf} pro Zug.</p>
    <div class="dock__row" style="margin-top:14px"><button class="btn btn--sm btn--ghost" id="aAuto">Legat schicken</button><span style="flex:1"></span><button class="btn btn--primary btn--sm" id="aGo">Selbst führen</button></div>
    <p class="note muted" style="margin-top:8px">Der Legat kämpft ohne dich: schneller, aber nur halber Ruhm und seltener Beute.</p>`);
  const r = $('#aN', S);
  const army = () => r ? +r.value : 0;
  let timer = 0;
  const sim = () => {
    clearTimeout(timer);
    const e = $('#aSim', S); e.textContent = 'Probeschlachten laufen …';
    timer = setTimeout(async () => {
      const res = await K.simulate(C, { target, from, army: army(), attacker: 'rom', defender: foe }, 20);
      if (e.isConnected) e.innerHTML = simText(res, true);
    }, 250);
  };
  if (r) {
    const upd = () => { $('#aV', S).textContent = r.value; r.style.setProperty('--p', ((r.value - 4) / Math.max(1, max - 4) * 100) + '%');
      $('#aF', S).innerHTML = K.armyPct(C) ? `Mit Boni ${Math.round(r.value * (1 + K.armyPct(C) / 100))} Mann` : ''; };
    r.oninput = upd; r.onchange = sim; upd();
  }
  sim();
  $('#aGo', S).onclick = () => launch(from, target, army(), false);
  $('#aAuto', S).onclick = () => launch(from, target, army(), true);
}
// Ergebnis von Probeschlachten in Worten
function simText(r, romeAtt) {
  const win = romeAtt ? r.pAtt : r.pDef, lose = romeAtt ? r.pDef : r.pAtt;
  const word = win > .8 ? 'Überlegen' : win > .6 ? 'Günstig' : win > .4 ? 'Offen' : win > .2 ? 'Riskant' : 'Kaum zu schaffen';
  return `Lage: <b>${word}</b>. Probeschlachten (${r.n}): <b class="${win >= .5 ? 'gold' : win < .25 ? 'warn' : ''}">${romeAtt ? 'Sieg' : 'Gehalten'} ${pct(win)}</b> · ${romeAtt ? 'Teilerfolg' : 'Teilverlust'} ${pct(r.pMixed)} · ${romeAtt ? 'Scheitern' : 'Verloren'} ${pct(lose)}. Am Ende hält ${romeAtt ? 'dein Heer' : 'der Angreifer'} im Schnitt ${pct(r.share)} der Städte.`;
}

async function launch(from, target, army, auto) {
  closeSheet();
  const c = K.beginCampaign(C, from, target, army);
  save();
  const g = await K.setupBattle(C, { target, from, army: c.army, attacker: 'rom', defender: c.defender, human: !auto });
  if (auto) {
    loading(`Der Legat zieht nach ${K.terrName(target)}`, 1600, async () => {
      const rep = await K.autoBattle(C, g); save(); openWorld(); showReport(rep);
    });
    return;
  }
  C.battle = g.s; save();
  sound.march();
  loading(`Die Legionen marschieren nach ${K.terrName(target)}`, 2200, () => startBattle(g, true));
}

function startBattle(g, fresh) {
  startGame(g, { mode: 'schlacht', onEnd: battleOver, save: gg => { C.battle = gg.s; save(); } });
  if (fresh) {
    const k = g.s.career;
    const att = g.s.players[0], def = g.s.players[1];
    playIntro(`${att.name} gegen ${def.name}`, `Schlacht um ${g.map.name}`, `${k.A} gegen ${Object.values(g.s.troops).reduce((a, b) => a + b, 0) - k.entry.length} · Hauptstadt ${g.T.get(k.capital).name}`, IMG('belagerung'))
      .then(() => toast(k.attacker === 'rom' ? `Erobere <b>${esc(g.T.get(k.capital).name)}</b> und die Hälfte der Städte. Über <b>Lage</b> kannst du jederzeit verhandeln oder die eroberten Städte halten.` : `Halte <b>${esc(g.T.get(k.capital).name)}</b> und überstehe ${g.s.conquest.maxRounds} Runden, oder vernichte den Angreifer.`, true));
  }
}

async function battleOver(g) {
  const s = g.s, k = s.career;
  const deal = battleDeal; battleDeal = null;
  let outcome = null;
  if (deal) outcome = deal.withdraw ? 'withdraw' : 'hold';
  else if (s.winReason === 'winter' && k.attacker === 'rom' && k.landOwner !== 'rom') {
    const ids = Object.keys(s.owner), held = ids.filter(id => s.owner[id] === 0).length;
    if (held) {
      const i = await modal({ img: 'ev_winter', eyebrow: K.terrName(k.target), title: 'Der Winter kommt',
        text: `<p>Dein Heer hält <b>${held} von ${ids.length}</b> Städten. Sollen die Legionen dort überwintern und die Städte als Besatzung halten, oder geordnet heimkehren?</p><p class="note">Gehaltene Städte zahlen Steuern an Rom, aber der Gegner wird versuchen, sie zurückzuholen.</p>`,
        btns: [{ label: 'Städte halten', primary: true }, { label: 'Heimkehren' }] });
      outcome = i === 0 ? 'hold' : 'withdraw';
    }
  }
  const rep = K.applyBattle(C, s, { outcome });
  if (deal) { Dp.applyTreaty(C, deal, { battle: true }); rep.treaty = Dp.describe(C, deal).title; }
  save();
  openWorld();
  showReport(rep);
}

// ---------- Lage in der Länderschlacht: verhandeln oder Städte halten ----------
function openBattleDiplo() {
  const g = getG(), s = g?.s, k = s?.career; if (!k) return;
  const ri = k.attacker === 'rom' ? 0 : 1, foe = ri === 0 ? k.defender : k.attacker;
  const ids = Object.keys(s.owner), mineIds = ids.filter(id => s.owner[id] === ri);
  const sum = pi => ids.reduce((a, id) => a + (s.owner[id] === pi ? s.troops[id] : 0), 0) + (s.phase === 'reinforce' && g.cur().idx === pi ? s.reinforcements || 0 : 0);
  const myTurn = s.phase !== 'over' && g.cur().human && !getUI().busy;
  const booty = Math.round(s.booty?.[ri] || 0);
  const canHold = ri === 0 && mineIds.length > 0;
  const tries = (s.talks ||= { n: 0 });
  const resv = g.reserve(ri), foeRes = g.reserve(1 - ri);
  const resFrom = Object.keys(k.res?.[ri]?.lands || {}).map(id => K.terrName(id)).join(', ');
  const canPull = myTurn && s.phase === 'reinforce' && g.cur().idx === ri && !s.mustTrade;
  const S = sheet(`${sheetHead('Lage der Schlacht')}
    <div class="landhead landhead--4" style="--c:${fColor('rom')}"><div><b>${sum(ri)}</b><small>Dein Heer</small></div><div><b>${sum(1 - ri)}</b><small>Feind</small></div><div><b>${mineIds.length}/${ids.length}</b><small>Städte</small></div><div><b class="gold">${booty}</b><small>Beute</small></div></div>
    <p class="note simline" id="bSim">Probeschlachten laufen …</p>
    ${resv ? `<div class="bitem bitem--col"><div><b>Truppen nachziehen</b><small>In den Nachbarländern stehen ${resv} Legionäre bereit (${resFrom}, je 2 bleiben daheim). Sie kommen sofort als Nachschub dazu und werden wie gewohnt auf deine Städte gesetzt.${foeRes ? ` Auch der Feind hat noch ${foeRes} Mann in Reserve.` : ''}</small></div>
      ${canPull ? `<div class="dock__row"><input type="range" class="range" id="bN" min="1" max="${resv}" value="${resv}"><span class="big" id="bV">${resv}</span><button class="btn btn--sm btn--primary" id="bPull">Nachziehen</button></div>` : '<small class="muted">Nachziehen geht zu Beginn deines Zuges, bevor du Truppen setzt.</small>'}</div>`
      : foeRes ? `<p class="note">Der Feind hat noch ${foeRes} Mann in Reserve in seinen Nachbarländern.</p>` : ''}
    ${foe !== 'frei' ? `<div class="bitem"><div><b>Friedensverhandlung</b><small>Die ${K.factionName(foe)} prüfen jedes Angebot nach ihrem Vorteil und rechnen dagegen, was sie im Kampf noch gewinnen könnten.${tries.n >= 3 ? ' Die Gesandten sind abgereist.' : ''}</small></div><button class="btn btn--sm btn--ghost" id="bTalk" ${myTurn && tries.n < 3 ? '' : 'disabled'}>Verhandeln</button></div>` : '<p class="note">Mit freien Stämmen gibt es keine Verträge.</p>'}
    ${canHold ? `<div class="bitem"><div><b>Städte halten</b><small>Der Feldzug endet jetzt. Deine ${mineIds.length} Städte bleiben als Besatzung römisch, mit bis zu ${Math.min(sum(0), k.A)} Legionären. Die Beute (${booty} G) gehört Rom, die übrigen Städte bleiben beim Gegner.</small></div><button class="btn btn--sm btn--primary" id="bHold" ${myTurn ? '' : 'disabled'}>Halten</button></div>` : ''}
    ${myTurn ? '' : '<p class="note muted">Entscheiden kannst du in deinem Zug.</p>'}
    ${ri === 0 ? '<p class="note muted">Ganz abbrechen: „Rückzug befehlen“ im Menü. Drei Viertel des Heeres kehren heim, die Städte gehen verloren.</p>' : ''}`);
  let sim = null;
  setTimeout(() => { const e = $('#bSim', S); if (!e || s.phase === 'over') return; sim = K.simulateFrom(s, 16); e.innerHTML = simText(sim, ri === 0); }, 40);
  if ($('#bTalk', S)) $('#bTalk', S).onclick = () => {
    sim ||= K.simulateFrom(s, 16);
    openTreaty(foe, Dp.battleCtx(C, s, sim), { tries, apply: false,
      onAccept: t => { battleDeal = t; g.settle('frieden'); render(); finish(); } });
  };
  if ($('#bHold', S)) $('#bHold', S).onclick = () => { closeSheet(); g.settle('halten'); render(); finish(); };
  const bn = $('#bN', S);
  if (bn) {
    const upd = () => { $('#bV', S).textContent = bn.value; bn.style.setProperty('--p', ((bn.value - 1) / Math.max(1, resv - 1) * 100) + '%'); };
    bn.oninput = upd; upd();
    $('#bPull', S).onclick = () => { const n = g.pullReserve(+bn.value); closeSheet(); if (n) { sound.march?.(); toast(`${n} Legionäre rücken nach. Setze sie auf deine Städte.`, true); } render(); };
  }
}

// ---------- Verhandeln ----------
// ctx: Lage (umkämpftes Land, laufender Kampf). apply: Vertrag sofort umsetzen (in Schlachten erst danach).
function openTreaty(f, ctx, { tries = { n: 0 }, apply = true, onAccept } = {}) {
  const F = C.factions[f], left = 3 - tries.n;
  const list = Dp.treaties(C, f, ctx);
  const rows = list.map((t, i) => {
    const D = Dp.describe(C, t), { p } = Dp.chance(C, t, ctx), aff = Dp.affordable(C, t);
    const cls = p < .3 ? 'bad' : p < .6 ? 'mid' : 'good';
    return `<div class="treaty"><div class="treaty__top"><b>${esc(D.title)}</b><span class="odds odds--${cls}">${Dp.outlook(p)}</span></div>
      ${D.give.length ? `<small>Du gibst: ${esc(D.give.join(', '))}</small>` : ''}${D.get.length ? `<small class="gold">Du bekommst: ${esc(D.get.join(', '))}</small>` : ''}
      <small>${D.d}</small>${D.note ? `<small class="muted">${D.note}</small>` : ''}
      <button class="btn btn--sm ${p >= .6 ? 'btn--primary' : 'btn--ghost'}" data-i="${i}" ${aff && left > 0 ? '' : 'disabled'}>${aff ? 'Vorschlagen' : 'Zu wenig Gold'}</button></div>`;
  }).join('');
  const S = sheet(`${sheetHead('Verhandeln')}
    <div class="owner"><img src="${leaderImg(f)}" alt=""><div><b>${K.factionName(f)}</b><small>${K.LEADER[f].title} · ${F.persona} · ${K.relText(F.relRome)}${F.treaty && K.hasPact(C, f) ? ` · ${esc(F.treaty.title)} bis ${untilText(F.pact)}` : ''}</small></div></div>
    <p class="note">${ctx.target ? `Es geht vor allem um <b>${esc(K.terrName(ctx.target))}</b>. ` : ''}Sie nehmen nur an, was ihnen mehr bringt als ${ctx.attacker ? 'weiterzukämpfen' : 'ihre jetzige Lage'}. ${left > 0 ? `Noch ${left} Vorschl${left === 1 ? 'ag' : 'äge'}, dann reisen die Gesandten ab.` : '<b>Die Gesandten sind abgereist.</b>'}</p>
    <div class="treaties">${rows}</div>`);
  $$('[data-i]', S).forEach(b => b.onclick = () => {
    const t = list[+b.dataset.i];
    const r = Dp.propose(C, t, ctx); tries.n++;
    if (r.ok) {
      if (apply) Dp.applyTreaty(C, t);
      sound.horn(); save(); closeSheet(); refresh();
      toast(`${esc(r.text)} <b>${esc(Dp.describe(C, t).title)}</b>.`, true);
      onAccept?.(t);
    } else { sound.drum(0, .5); save(); toast(esc(r.text)); openTreaty(f, ctx, { tries, apply, onAccept }); }
  });
}

// ---------- Entscheidungen mit Blick auf die Karte ----------
function showMarks() {
  clearMarks(); const it = decision; if (!it || !it.target) return;
  mark(it.type === 'verteidigung' && it.from !== it.target ? it.from : null, it.target);
  focusOn(it.target);
}
function decisionDock() {
  const it = decision;
  if (prep) {
    const d = dock(`<div class="dock__row"><div class="dock__info"><b>${it.type === 'frieden' ? `Angebot der ${K.factionName(it.f)}` : `Angriff auf ${esc(K.terrName(it.target))}`}</b>
      <small>Sieh dir die Lage an: Länder antippen, Truppen verlegen oder ausheben.</small></div>
      <button class="btn btn--primary btn--sm" id="dBack">Entscheiden</button></div>`);
    $('#dBack', d).onclick = () => { prep = false; render(); showMarks(); };
    return;
  }
  if (it.type === 'frieden') peaceDock(it); else defenseDock(it);
}
function defenseDock(it) {
  const X = it.target, befr = it.kind === 'befreiung', occ = C.occ[X];
  const mine = befr ? K.occTroops(occ) : C.garrison[X];
  const theirs = befr ? C.garrison[X] : it.army + (it.kind === 'fortsetzen' ? K.occTroops(occ) : 0);
  const v = befr ? 0 : K.vaultOf(C, X);
  const dep = C.deploy[X] || 'verteilt';
  const key = [X, mine, theirs, dep].join('|');
  const nb = befr ? [] : adjOf(X).filter(n => C.owner[n] === 'rom');
  const conseq = befr
    ? `Verlierst du, ist die Besatzung (${mine} Legionäre in ${Object.keys(occ.cities).length} Städten) verloren.`
    : `Verlierst du, fällt ${esc(K.terrName(X))} (Wohlstand ${K.wealth(X)}${v ? `, Schatz ${v} G` : ''})${X === 'suedeuropa' ? ', und mit ihm die Ewige Stadt' : ''}.${nb.length ? ` Danach grenzen sie an ${nb.map(n => esc(K.terrName(n))).join(', ')}.` : ''}`;
  const dm = it.demand && Dp.describe(C, it.demand);
  const d = dock(`<div class="decide" style="--c:${fColor(it.f)}">
    <div class="decide__head"><img src="${leaderImg(it.f)}" alt=""><div><b>${K.factionName(it.f)} ${befr ? 'wollen dich vertreiben' : 'greifen an'}</b>
      <small>${befr ? `${theirs} Krieger in ${esc(K.terrName(X))} gegen deine Besatzung` : `${theirs} Krieger aus ${esc(K.terrName(it.from))} gegen ${esc(K.terrName(X))}`}${it.breach ? ' · <span class="warn">Vertragsbruch!</span>' : ''}</small></div></div>
    <div class="vs"><div><b>${theirs}</b><small>Angreifer</small></div><div><b>${mine}</b><small>${befr ? 'Besatzung' : 'Legionäre'}</small></div><div><b>${K.cities(X)}</b><small>Städte</small></div><div><b class="gold">${v}</b><small>Schatz</small></div></div>
    <p class="decide__txt" id="dSim">${simCache?.key === key && simCache.res ? simText(simCache.res, false) : 'Probeschlachten laufen …'}</p>
    <p class="decide__txt">${conseq}${befr ? '' : ` Aufstellung: <b>${K.DEPLOY[dep].name}</b>.`}</p>
    ${dm ? `<div class="demand"><div><b>Ihr Ultimatum: ${esc(dm.title)}</b><small>${esc([...dm.give.map(x => 'du gibst ' + x), ...dm.get.map(x => 'du bekommst ' + x), dm.d].join(' · '))}. Dann ziehen sie ab.</small></div>
      <button class="btn btn--sm" id="dDemand" ${Dp.affordable(C, it.demand) ? '' : 'disabled'}>Annehmen</button></div>` : ''}
    <div class="decide__btns"><button class="btn btn--sm btn--ghost" id="dMap">Karte</button>${it.f !== 'frei' ? '<button class="btn btn--sm btn--ghost" id="dTalk">Verhandeln</button>' : ''}<button class="btn btn--sm btn--ghost" id="dAuto">Garnison</button><button class="btn btn--sm btn--primary" id="dSelf">Selbst führen</button></div>
  </div>`);
  $('#dMap', d).onclick = () => { prep = true; render(); };
  if ($('#dTalk', d)) $('#dTalk', d).onclick = () => openTreaty(it.f, Dp.attackCtx(C, it, simCache?.res), { tries: (it.tries ||= { n: 0 }), onAccept: () => endDecision(true) });
  if ($('#dDemand', d)) $('#dDemand', d).onclick = () => { Dp.applyTreaty(C, it.demand); sound.horn(); toast(`Ultimatum angenommen: <b>${esc(dm.title)}</b>. Das Heer zieht ab.`, true); endDecision(true); };
  $('#dAuto', d).onclick = () => resolveDefense(it, false);
  $('#dSelf', d).onclick = () => resolveDefense(it, true);
  if (simCache?.key !== key) {
    simCache = { key, res: null };
    setTimeout(async () => {
      const res = await K.simulate(C, { target: X, from: it.from, army: it.army, attacker: it.f, defender: 'rom' }, 20);
      if (simCache?.key !== key) return; simCache.res = res;
      const e = $('#dSim'); if (e && decision === it && !prep) e.innerHTML = simText(res, false);
    }, 40);
  }
}
function peaceDock(it) {
  const t = it.t, D = Dp.describe(C, t), ctx = { target: it.target };
  const u = Dp.value(C, 'rom', t, ctx);
  const adv = u > 40 ? ['vorteilhaft', 'good'] : u > -25 ? ['ausgeglichen', 'mid'] : ['nachteilig', 'bad'];
  const d = dock(`<div class="decide" style="--c:${fColor(it.f)}">
    <div class="decide__head"><img src="${leaderImg(it.f)}" alt=""><div><b>Gesandte der ${K.factionName(it.f)}</b><small>${K.LEADER[it.f]?.title || ''} bietet an: ${esc(D.title)}</small></div></div>
    <div class="terms">${D.give.length ? `<p>Du gibst: <b>${esc(D.give.join(', '))}</b></p>` : ''}${D.get.length ? `<p>Du bekommst: <b class="gold">${esc(D.get.join(', '))}</b></p>` : ''}<p>${D.d}${it.target ? ` · es geht vor allem um ${esc(K.terrName(it.target))}` : ''}</p>${D.note ? `<p class="muted">${D.note}</p>` : ''}</div>
    <p class="decide__txt">Deine Berater halten das Angebot für <b class="odds odds--${adv[1]}">${adv[0]}</b>. Ein Vertrag bindet beide Seiten. Wer ihn bricht, verliert Ruhm und Vertrauen bei allen Reichen.</p>
    <div class="decide__btns"><button class="btn btn--sm btn--ghost" id="dMap">Karte</button><button class="btn btn--sm btn--ghost" id="dNo">Ablehnen</button><button class="btn btn--sm btn--ghost" id="dCounter">Gegenangebot</button><button class="btn btn--sm btn--primary" id="dYes" ${Dp.affordable(C, t) ? '' : 'disabled'}>Annehmen</button></div></div>`);
  $('#dMap', d).onclick = () => { prep = true; render(); };
  $('#dYes', d).onclick = () => { Dp.applyTreaty(C, t); sound.horn(); toast(`Vertrag geschlossen: <b>${esc(D.title)}</b>.`, true); endDecision(false); };
  $('#dNo', d).onclick = () => { C.factions[it.f].relRome -= 2; K.note(C, `Rom lehnt das Angebot der ${K.factionName(it.f)} ab.`); endDecision(false); };
  $('#dCounter', d).onclick = () => openTreaty(it.f, ctx, { tries: (it.tries ||= { n: 0 }), onAccept: () => endDecision(false) });
}
function endDecision(cancelAttack) {
  const it = C.queue.shift();
  if (cancelAttack && it?.type === 'verteidigung') K.cancelAttack(C, it);
  decision = null; prep = false; simCache = null; clearMarks();
  save(); refresh(); processQueue();
}
async function resolveDefense(it, human) {
  C.queue.shift(); decision = null; prep = false; simCache = null; clearMarks();
  if (!K.defenseValid(C, it)) { K.cancelAttack(C, it); save(); refresh(); return processQueue(); }
  const g = await K.setupBattle(C, { target: it.target, from: it.from, army: it.army, attacker: it.f, defender: 'rom', human });
  if (human) { C.battle = g.s; save(); loading(`Verteidigung von ${K.terrName(it.target)}`, 1800, () => startBattle(g, true)); return; }
  save(); refresh();
  const rep = await K.autoBattle(C, g); save(); refresh();
  showReport(rep);
}

// ---------- Berichte und Ereignisse ----------
function modal({ img, eyebrow = '', title, text, btns }) {
  return new Promise(res => {
    const M = $('#modal');
    const mi = $('#modalImg'); mi.onerror = () => { mi.onerror = null; mi.src = IMG('karriere'); }; mi.src = IMG(img); $('#modalEyebrow').textContent = eyebrow; $('#modalTitle').textContent = title;
    $('#modalText').innerHTML = text;
    const box = $('#modalBtns'); box.innerHTML = '';
    btns.forEach((b, i) => {
      const e = document.createElement('button');
      e.className = 'btn ' + (b.primary ? 'btn--primary' : '') + ' btn--sm'; e.innerHTML = b.label; e.disabled = !!b.disabled;
      e.onclick = () => { M.classList.remove('is-open'); setTimeout(() => { M.hidden = true; res(i); }, 250); };
      box.appendChild(e);
    });
    M.hidden = false; void M.offsetWidth; M.classList.add('is-open');
  });
}
function artifactHTML(id, big = false) {
  const a = K.ARTIFACTS[id], R = K.RARITY[a.r];
  return `<div class="art ${big ? 'art--big' : ''}" style="--r:${R.color}"><span class="art__ic">${ICON[a.icon] || ICON.amulett}</span><div><b>${esc(a.name)}</b><small>${R.name} · ${K.fxText(a.fx)}</small>${big ? `<em>${esc(a.lore)}</em>` : ''}</div></div>`;
}
async function showReport(rep) {
  const romeAtt = rep.attacker === 'rom', T = esc(K.terrName(rep.target));
  const [title, won] = {
    sieg: [romeAtt && rep.landOwner === 'rom' ? 'Befreit' : 'Sieg', true],
    teil: [rep.landOwner === 'rom' ? 'Teilerfolg' : 'Städte gehalten', true],
    rueckzug: ['Rückzug', false], niederlage: ['Niederlage', false],
    verloren: ['Verloren', false], teilverlust: ['Teilverlust', false], gehalten: ['Gehalten', true],
  }[rep.result] || ['Bericht', false];
  const why = {
    eroberung: romeAtt ? 'Hauptstadt und Städte gehören dir.' : rep.landOwner === 'rom' ? 'Der Feind hat Hauptstadt und Städte genommen.' : 'Deine Besatzung ist vertrieben.',
    abgewehrt: romeAtt ? 'Dein Heer ist vernichtet.' : 'Das feindliche Heer ist vernichtet.',
    winter: 'Der Winter hat den Kampf beendet.', rueckzug: romeAtt ? 'Das Heer hat sich zurückgezogen.' : 'Der Angreifer hat sich zurückgezogen.',
    halten: 'Der Feldzug ist beendet, die eroberten Städte werden gehalten.', frieden: 'Ein Vertrag hat die Schlacht beendet.', vernichtung: '',
  }[rep.reason] || '';
  let text = `<p>${why}${rep.auto ? ' (Ohne dich geführt.)' : ''} ${rep.rounds} Runde${rep.rounds === 1 ? '' : 'n'}.</p>`;
  if (rep.result === 'teil' && rep.landOwner !== 'rom') text += `<p>Rom hält <b>${rep.romeCities} von ${rep.all}</b> Städten in ${T}${rep.occ ? `, ${rep.occ.troops} Legionäre bleiben als Besatzung` : ''}. Die Städte zahlen anteilig Steuern.</p>`;
  if (rep.result === 'teilverlust' && rep.occ) text += `<p class="warn">Die ${K.factionName(rep.occ.by)} halten ${rep.occ.n} Städte in ${T} mit ${rep.occ.troops} Kriegern.</p>`;
  if (rep.treaty) text += `<p class="gains">Vertrag: ${esc(rep.treaty)}</p>`;
  const gains = [];
  if (rep.gold) gains.push(`+${rep.gold} Gold Beute`); if (rep.ruhm) gains.push(`+${rep.ruhm} Ruhm`); if (rep.back) gains.push(`${rep.back} Legionäre kehren heim`);
  if (gains.length) text += `<p class="gains">${gains.join(' · ')}</p>`;
  if (rep.lostGold) text += `<p class="warn">−${rep.lostGold} Gold aus dem Schatz verloren</p>`;
  if (rep.collapse) text += `<p><b>${rep.collapse.destroyed ? `Das Reich der ${K.factionName(rep.collapse.f)} ist vernichtet!` : `Die ${K.factionName(rep.collapse.f)} verlieren ihre Hauptstadt.${rep.collapse.defect ? ` ${K.terrName(rep.collapse.defect)} sagt sich los.` : ''}`}</b></p>`;
  if (rep.romeFell) text += '<p class="warn"><b>Rom selbst ist gefallen. Hol die Ewige Stadt zurück!</b></p>';
  if (rep.artifact) text += `<p class="eyebrow" style="margin-top:14px">Beute</p>${artifactHTML(rep.artifact, true)}`;
  for (const q of rep.quests || []) text += `<p class="${q.failed ? 'warn' : 'gains'}">${q.failed ? 'Auftrag verfehlt' : 'Auftrag erfüllt'}: ${esc(q.q.text)}${q.failed ? '' : ` (+${q.q.gold} Gold, +${q.q.ruhm} Ruhm)`}</p>${q.art ? artifactHTML(q.art, true) : ''}`;
  if (rep.levelUp) text += `<p class="gains">Aufstieg auf Rang ${C.level}! Du hast ${C.points} Talentpunkt${C.points > 1 ? 'e' : ''}.</p>`;
  if (won) sound.march(); else sound.drum(0, .8);
  await modal({ img: won ? (romeAtt ? 'triumph' : 'belagerung') : 'niederlage', eyebrow: K.terrName(rep.target), title, text, btns: [{ label: 'Zur Weltkarte', primary: true }] });
  refresh();
  if (C.over) return showEnd();
  processQueue();
}

async function endSeasonFlow() {
  if (C.campaignsLeft > 0 && K.owned(C).some(id => C.garrison[id] >= 6 && adjOf(id).some(n => C.owner[n] !== 'rom'))) {
    const go = await modal({ img: 'karriere', eyebrow: K.dateText(C), title: 'Jahreszeit beenden?', text: '<p>Du hast in dieser Jahreszeit noch keinen Feldzug geführt.</p>', btns: [{ label: 'Doch noch nicht' }, { label: 'Beenden', primary: true }] });
    if (go !== 1) return;
  }
  const before = K.dateText(C);
  const rep = K.endSeason(C);
  Dp.afterSeason(C);
  save(); refresh();
  const lines = rep.lines.map(l => `<li>${esc(l)}</li>`).join('');
  const quests = (rep.quests || []).map(q => `<li class="${q.failed ? 'warn' : 'gains'}">${q.failed ? 'Auftrag verfehlt' : 'Auftrag erfüllt'}: ${esc(q.q.text)}</li>`).join('');
  const nb = rep.battles.length;
  const atk = C.queue.filter(q => q.type === 'verteidigung').length, offers = C.queue.filter(q => q.type === 'frieden').length;
  await modal({ img: C.season === 3 ? 'ev_winter' : 'karriere', eyebrow: `${before} vorüber`, title: K.dateText(C),
    text: `<ul class="report">${lines}${quests}</ul>${nb ? `<p class="note">${nb} Schlacht${nb === 1 ? '' : 'en'} zwischen den anderen Reichen.</p>` : ''}${atk ? `<p class="warn">${atk} Heer${atk === 1 ? '' : 'e'} marschier${atk === 1 ? 't' : 'en'} gegen dein Reich. Du siehst die Lage gleich auf der Karte.</p>` : ''}${offers ? '<p class="gains">Gesandte bitten um eine Audienz.</p>' : ''}`, btns: [{ label: 'Weiter', primary: true }] });
  if (C.over) return showEnd();
  processQueue();
}

// Ereignisse der Reihe nach; Angriffe und Friedensangebote werden unten auf der Karte entschieden
async function processQueue() {
  if (!C) return;
  if (C.over) return showEnd();
  while (C.queue.length) {
    const it = C.queue[0];
    if (it.type === 'event') {
      C.queue.shift(); save();
      const E = K.EVENTS[it.key];
      const i = await modal({ img: E.img, eyebrow: K.dateText(C), title: E.title, text: `<p>${esc(E.text(C, it.ctx))}</p>`,
        btns: E.opts.map((o, k) => ({ label: esc(o.label(it.ctx)), primary: k === 0, disabled: o.can && !o.can(C, it.ctx) })) });
      const res = K.resolveEvent(C, it, i);
      save(); refresh();
      if (res) await modal({ img: E.img, eyebrow: E.title, title: 'So geschah es', text: `<p>${esc(res)}</p>`, btns: [{ label: 'Weiter', primary: true }] });
      if (C.over) return showEnd();
      continue;
    }
    if (it.type === 'verteidigung') {
      if (!K.defenseValid(C, it)) { C.queue.shift(); K.cancelAttack(C, it); save(); refresh(); continue; }
    } else if (it.type === 'frieden') {
      if (!K.alive(C, it.f) || K.hasPact(C, it.f) || !Dp.affordable(C, it.t)) { C.queue.shift(); save(); continue; }
    } else { C.queue.shift(); continue; }
    if (!inWorld()) openWorld();
    decision = it; prep = false; simCache = null;
    sound.horn(); refresh(); showMarks();
    return;
  }
  decision = null;
}

function showEnd() {
  const win = C.over === 'sieg';
  modal({ img: win ? 'triumph' : 'niederlage', eyebrow: K.dateText(C), title: win ? 'Herr der Welt' : 'Das Reich ist gefallen',
    text: `<p>${win ? `${esc(C.name)} hat in ${C.year} Jahren die ganze Welt erobert.` : 'Rom besitzt kein Land mehr.'}</p>
      <div class="end__stats"><div><b>${C.stats.won}</b>Siege</div><div><b>${C.stats.cities}</b>Städte</div><div><b>${C.stats.artifacts}</b>Artefakte</div><div><b>${C.level}</b>Rang</div></div>${historyChart()}`,
    btns: [{ label: 'Hauptmenü', primary: true }] }).then(() => { store.del(); openMenu(); });
}

// ---------- Verwaltungsblätter ----------
function openForge() {
  const S = sheet(`${sheetHead('Schmiede')}<div class="sheetimg"><img src="${IMG('schmiede')}" alt=""></div>
    <p class="note">Bessere Ausrüstung wirkt in jeder Schlacht. Gold: <b class="gold">${C.gold}</b></p>
    <div class="blist">${Object.entries(K.FORGE).map(([k, f]) => { const l = C.forge[k]; return `<div class="bitem"><span class="bic">${ICON[f.icon]}</span><div><b>${f.name} ${pips(l, 3)}</b>
      <small>${l ? `<span class="gold">${f.steps[l - 1]}</span>: ${f.text(l)}` : 'Noch keine Ausrüstung.'}${l < 3 ? `<br>Nächste Stufe: ${f.steps[l]}, ${f.text(l + 1)}` : ''}</small></div>
      ${l < 3 ? `<button class="btn btn--sm btn--ghost" data-k="${k}" ${C.gold < f.cost[l] ? 'disabled' : ''}>${f.cost[l]} G</button>` : '<span class="muted">Meister</span>'}</div>`; }).join('')}</div>`);
  $$('[data-k]', S).forEach(b => b.onclick = () => { if (K.forgeUp(C, b.dataset.k)) { sound.drum(); save(); refresh(); openForge(); } });
}
function openHero() {
  const need = K.levelNeed(C.level);
  const trees = ['Feldherr', 'Krieger', 'Imperator'];
  const S = sheet(`${sheetHead('Feldherr')}<div class="owner"><img src="${FACTIONS.rom.portrait}" alt=""><div><b>${esc(C.name)} · Rang ${C.level}</b><small>${C.ruhm} von ${need} Ruhm bis Rang ${C.level + 1}</small></div></div>
    <p class="note">${C.points ? `<b class="gold">${C.points} Talentpunkt${C.points > 1 ? 'e' : ''}</b> zu vergeben.` : 'Neue Talentpunkte gibt es mit jedem Rang.'}</p>
    ${trees.map(tr => `<h3 class="label" style="margin-top:16px">${tr}</h3><div class="blist">${Object.entries(K.TALENTS).filter(([, t]) => t.tree === tr).map(([k, t]) => { const l = K.talent(C, k); return `<div class="bitem"><div><b>${t.name} ${pips(l, t.max)}</b><small>${t.text(Math.max(1, l + (l < t.max ? 1 : 0)))}</small></div>
      ${l < t.max ? `<button class="btn btn--sm btn--ghost" data-t="${k}" ${C.points ? '' : 'disabled'}>Lernen</button>` : '<span class="muted">Meister</span>'}</div>`; }).join('')}</div>`).join('')}`);
  $$('[data-t]', S).forEach(b => b.onclick = () => { if (K.learn(C, b.dataset.t)) { sound.horn(); save(); refresh(); openHero(); } });
}
function openTreasure() {
  const full = C.equipped.length >= K.slots(C);
  const order = [...C.equipped.filter(id => C.artifacts.includes(id)), ...C.artifacts.filter(id => !C.equipped.includes(id))];
  const S = sheet(`${sheetHead('Schatzkammer')}<div class="sheetimg"><img src="${IMG('schatz')}" alt=""></div>
    <p class="note">Angelegt: <b>${C.equipped.length} von ${K.slots(C)}</b> Plätzen. Nur angelegte Artefakte wirken.${full && C.artifacts.length > C.equipped.length ? ' Alle Plätze belegt: Mit „Tauschen“ ersetzt du ein angelegtes Artefakt.' : ''}</p>
    <div class="artlist">${order.map(id => { const on = C.equipped.includes(id);
      return `<div class="artrow ${on ? 'is-on' : ''}">${artifactHTML(id, true)}<button class="btn btn--sm ${on ? 'btn--ghost' : 'btn--primary'}" data-a="${id}">${on ? 'Ablegen' : full ? 'Tauschen' : 'Anlegen'}</button></div>`; }).join('')}</div>
    <p class="note muted">${Object.keys(K.ARTIFACTS).length - C.artifacts.length} Artefakte sind noch irgendwo in der Welt verborgen. Mehr Plätze gibt das Talent „Sammler“.</p>`);
  $$('[data-a]', S).forEach(b => b.onclick = async () => {
    const id = b.dataset.a;
    if (C.equipped.includes(id) || C.equipped.length < K.slots(C)) { K.toggleEquip(C, id); save(); refresh(); openTreasure(); return; }
    // alle Plätze belegt: fragen, welches angelegte Artefakt weichen soll
    const eq = [...C.equipped];
    const i = await modal({ img: 'schatz', eyebrow: 'Schatzkammer', title: K.ARTIFACTS[id].name,
      text: `<p>Alle ${K.slots(C)} Plätze sind belegt. Welches Artefakt soll dafür abgelegt werden?</p>${artifactHTML(id, true)}`,
      btns: [...eq.map(e => ({ label: esc(K.ARTIFACTS[e].name) })), { label: 'Abbrechen', primary: true }] });
    if (i < eq.length) { K.toggleEquip(C, eq[i]); K.toggleEquip(C, id); save(); refresh(); toast(`<b>${esc(K.ARTIFACTS[id].name)}</b> ist angelegt.`, true); }
    openTreasure();
  });
}
function openSenate() {
  const now = K.seasonIndex(C);
  const act = C.quests.filter(q => !q.done && !q.failed), old = C.quests.filter(q => q.done || q.failed).slice(-6).reverse();
  const S = sheet(`${sheetHead('Senat')}<div class="sheetimg"><img src="${IMG('senat')}" alt=""></div>
    <h3 class="label">Aufträge</h3>
    ${act.map(q => `<div class="quest"><b>${esc(q.text)}</b><small>Frist: noch ${q.due - now + 1} Jahreszeit${q.due - now ? 'en' : ''} · Lohn: ${q.gold} Gold, ${q.ruhm} Ruhm${q.art ? ', ein Artefakt' : ''}</small></div>`).join('') || '<p class="note">Der Senat berät noch.</p>'}
    <h3 class="label" style="margin-top:18px">Das Volk</h3>
    <div class="bitem"><div><b>Brot und Spiele</b><small>Senkt die Unruhe in allen Ländern um 20.</small></div><button class="btn btn--sm btn--ghost" id="sGames" ${C.gold < K.gamesCost(C) ? 'disabled' : ''}>${K.gamesCost(C)} G</button></div>
    ${old.length ? `<h3 class="label" style="margin-top:18px">Frühere Aufträge</h3>${old.map(q => `<p class="note ${q.failed ? 'warn' : ''}">${q.done ? '✓' : '✗'} ${esc(q.text)}</p>`).join('')}` : ''}`);
  $('#sGames', S).onclick = () => { if (K.games(C)) { sound.march(); save(); refresh(); toast('Das Volk jubelt im Circus.', true); openSenate(); } };
}
function openRealms() {
  const fs = K.ORDER.filter(f => f !== 'rom' && f !== 'frei');
  const rows = fs.map(f => {
    const F = C.factions[f], n = K.owned(C, f).length, al = n > 0;
    const occ = K.occOf(C, f).filter(id => C.owner[id] === 'rom').length;
    return `<div class="realm ${al ? '' : 'is-dead'}" style="--c:${fColor(f)}"><img src="${leaderImg(f)}" alt="">
      <div class="realm__info"><b>${K.factionName(f)}</b><small>${al ? `${K.LEADER[f].title} · ${F.persona} · ${n} Länder · ${K.strength(C, f)} Mann · Technik ${K.tech(C, f)}` : 'Untergegangen'}</small>
      ${al ? `<small>${K.relText(F.relRome)} (${F.relRome})${K.hasPact(C, f) ? ` · <span class="gold">${esc(F.treaty?.title || 'Pakt')} bis ${untilText(F.pact)}</span>` : ''}${F.tribute ? ` · zahlen ${F.tribute.amount} G Tribut` : ''}${F.romePays ? ` · <span class="warn">Rom zahlt ${F.romePays.amount} G</span>` : ''}${occ ? ` · <span class="warn">besetzen ${occ} römische${occ > 1 ? '' : 's'} Land</span>` : ''}</small>
      <div class="realm__btns"><button class="btn btn--sm btn--ghost" data-v="${f}" ${talks(f).n >= 3 ? 'disabled' : ''}>Verhandeln</button>
        <button class="btn btn--sm btn--ghost" data-g="${f}" ${C.gold < 60 ? 'disabled' : ''}>Geschenk 60 G</button>${!F.tribute ? `<button class="btn btn--sm btn--ghost" data-tr="${f}">Tribut fordern</button>` : ''}</div>` : ''}</div></div>`;
  }).join('');
  const S = sheet(`${sheetHead('Reiche der Welt')}<p class="note">Rom: ${K.owned(C).length} ${K.owned(C).length === 1 ? 'Land' : 'Länder'}, ${K.strength(C, 'rom')} Legionäre. Freie Stämme: ${K.owned(C, 'frei').length} Länder. Jedes Reich nimmt nur Verträge an, die ihm nützen, und bricht sie, wenn es sich stark genug fühlt.</p>${rows}`);
  const after = r => { save(); refresh(); toast(r.text, r.ok); openRealms(); };
  $$('[data-v]', S).forEach(b => b.onclick = () => openTreaty(b.dataset.v, Dp.worldCtx(C, b.dataset.v), { tries: talks(b.dataset.v) }));
  $$('[data-g]', S).forEach(b => b.onclick = () => { if (K.gift(C, b.dataset.g)) after({ ok: true, text: 'Das Geschenk wird mit Wohlwollen angenommen.' }); });
  $$('[data-tr]', S).forEach(b => b.onclick = () => after(K.demandTribute(C, b.dataset.tr)));
}
// Übersicht über alles, was Rom hat: Länder, Truppen, Schätze, Gefahren, Besatzungen, Verträge
function openEmpire() {
  K.syncVault(C);
  const ids = romeLands().sort((a, b) => (threatOf(b)?.p || 0) - (threatOf(a)?.p || 0) || C.garrison[b] - C.garrison[a]);
  const inc = K.income(C), net = inc.gold + inc.tribute - inc.upkeep - inc.pays;
  const occR = K.occOf(C, 'rom');
  const tr = K.ORDER.filter(f => f !== 'rom' && f !== 'frei' && K.alive(C, f) && (K.hasPact(C, f) || C.factions[f].tribute || C.factions[f].romePays));
  const row = id => {
    const t = threatOf(id), v = K.vaultOf(C, id), u = C.unrest[id] || 0, dep = C.deploy[id];
    return `<button class="erow ${t ? 'is-threat' : ''}" data-l="${id}"><span class="erow__n">${esc(K.terrName(id))}${id === C.depot ? ' <i class="tag">Kasse</i>' : ''}${dep ? ` <i class="tag">${K.DEPLOY[dep].name}</i>` : ''}
      <small>${t ? `<span class="warn">bedroht: ${K.factionName(t.f)} ${t.n}</span>` : `Wohlstand ${K.wealth(id)}`}${u >= 50 ? ` · <span class="warn">Unruhe ${u}</span>` : ''}${C.occ[id] ? ' · <span class="warn">teils besetzt</span>' : ''}</small></span>
      <b>${C.garrison[id]}</b><b class="gold">${v || '–'}</b></button>`;
  };
  const S = sheet(`${sheetHead('Dein Reich')}
    <div class="landhead landhead--4" style="--c:${fColor('rom')}"><div><b>${ids.length}</b><small>Länder</small></div><div><b>${K.strength(C, 'rom')}</b><small>Legionäre</small></div><div><b class="gold">${C.gold}</b><small>Gold</small></div><div><b class="${net < 0 ? 'warn' : ''}">${net >= 0 ? '+' : ''}${net}</b><small>je Jahreszeit</small></div></div>
    <div class="ehead"><span>Land</span><span>Truppen</span><span>Schatz</span></div>
    <div class="elist">${ids.map(row).join('')}</div>
    ${occR.length ? `<h3 class="label" style="margin-top:18px">Gehaltene Städte im Ausland</h3><div class="elist">${occR.map(id => { const o = C.occ[id]; return `<button class="erow" data-l="${id}"><span class="erow__n">${esc(K.terrName(id))}<small>${Object.keys(o.cities).length} von ${K.cities(id)} Städten · ${K.factionName(C.owner[id])} · ${pct(o.share)} des Landes</small></span><b>${K.occTroops(o)}</b><b class="muted">–</b></button>`; }).join('')}</div>` : ''}
    <h3 class="label" style="margin-top:18px">Schatz verteilen <span class="muted">Hauptkasse: ${esc(K.terrName(C.depot))}</span></h3>
    <p class="note">Erobert der Feind eine Stadt, nimmt er ihren Anteil mit. Alles an einem Ort ist gut zu schützen, verteilt verlierst du nie alles auf einmal. Einzelne Länder steuerst du im Land selbst.</p>
    <div class="seg seg--3" id="eDist"><button data-h="kasse">Alles in die Kasse</button><button data-h="gleich">Gleichmäßig</button><button data-h="truppen">Nach Truppen</button></div>
    ${tr.length ? `<h3 class="label" style="margin-top:18px">Verträge</h3>${tr.map(f => { const F = C.factions[f]; return `<p class="note"><b>${K.factionName(f)}</b>: ${[K.hasPact(C, f) ? `${esc(F.treaty?.title || 'Pakt')} bis ${untilText(F.pact)}` : '', F.tribute ? `zahlen ${F.tribute.amount} G je Jahreszeit` : '', F.romePays ? `<span class="warn">Rom zahlt ${F.romePays.amount} G je Jahreszeit</span>` : ''].filter(Boolean).join(' · ')}</p>`; }).join('')}` : ''}`);
  $$('[data-l]', S).forEach(b => b.onclick = () => { const id = b.dataset.l; sel = id; focusOn(id); render(); openLand(id); });
  $$('[data-h]', S).forEach(b => b.onclick = () => { K.distributeVault(C, b.dataset.h); save(); refresh(); toast('Der Schatz ist neu verteilt.', true); openEmpire(); });
}
function historyChart() {
  const H = C.stats.history; if (H.length < 4) return '';
  const W = 320, Hh = 90, max = Math.max(...H.flatMap(r => K.ORDER.map(f => r[f] || 0)), 1), n = H.length - 1;
  const lines = K.ORDER.map(f => `<polyline points="${H.map((r, k) => `${(k / n * W).toFixed(1)},${(Hh - (r[f] || 0) / max * Hh).toFixed(1)}`).join(' ')}" fill="none" stroke="${fColor(f)}" stroke-width="${f === 'rom' ? 2.4 : 1.2}" opacity="${f === 'rom' ? 1 : .75}"/>`).join('');
  return `<figure class="chart"><svg viewBox="-2 -4 ${W + 4} ${Hh + 8}" preserveAspectRatio="none" aria-label="Länder je Reich über die Zeit">${lines}</svg><figcaption>Länder je Reich seit Jahr 1</figcaption></figure>`;
}
function openAnnals() {
  const items = C.annals.slice(-80).reverse().map(a => `<li class="${a.kind}"><small>${K.SEASONS[a.s]} ${a.y}</small>${esc(a.text)}</li>`).join('');
  const s = C.stats;
  sheet(`${sheetHead('Annalen')}${historyChart()}
    <div class="end__stats end__stats--sm"><div><b>${s.won}</b>Siege</div><div><b>${s.lost}</b>Niederlagen</div><div><b>${s.cities}</b>Städte</div><div><b>${s.gold}</b>Gold</div></div>
    <ol class="annals">${items}</ol>`);
}

// ---------- Symbole (selbst gezeichnet) ----------
const sv = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON = {
  schwert: sv('<path d="M14.5 3.5L20.5 3.5 20.5 9.5 10 20l-2-2z" fill="currentColor" opacity=".9"/><path d="M4 16l4 4M3 21l2.5-2.5M6.5 13.5l4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  dolch: sv('<path d="M12 2l2 9h-4z" fill="currentColor"/><path d="M8 11h8M12 11v8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="20.5" r="1.6" fill="currentColor"/>'),
  helm: sv('<path d="M5 13a7 7 0 0114 0v6h-4v-5h-6v5H5z" fill="currentColor"/><path d="M12 6V2.5M9 3h6" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  schild: sv('<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z" fill="currentColor"/><path d="M12 6v12M8 11h8" stroke="#0b0f16" stroke-width="1.6"/>'),
  ring: sv('<circle cx="12" cy="14" r="6" stroke="currentColor" stroke-width="2.4" fill="none"/><path d="M9 6l3-3 3 3-3 2.5z" fill="currentColor"/>'),
  karte: sv('<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M9 4v14M15 6v14" stroke="currentColor" stroke-width="1.4"/>'),
  speer: sv('<path d="M20 4l-3 7-2-2z" fill="currentColor"/><path d="M16 8L4 20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  horn: sv('<path d="M4 8c6 0 10 2 14 8l2-1-1 5c-6-6-9-8-15-8z" fill="currentColor"/>'),
  kelch: sv('<path d="M6 3h12c0 6-3 9-6 9s-6-3-6-9zM12 12v6M8 21h8" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>'),
  standarte: sv(`<g transform="translate(12 9) scale(.6) translate(-12 -12)">${'<path d="M12 4.2l1.7 2.6 3.2-1.3-1 3.1 3.6.9-3.2 2 .9 3-3.1-.8L12 19.8l-2.1-6.1-3.1.8.9-3-3.2-2 3.6-.9-1-3.1 3.2 1.3z" fill="currentColor"/>'}</g><path d="M12 16v6M8 22h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>`),
  lorbeer: sv('<path d="M12 21C6 18 4 12 6 5M12 21c6-3 8-9 6-16" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M5.5 9l-2.5-1M5.5 13l-2.8.3M7.5 16.5l-2.2 1.3M18.5 9l2.5-1M18.5 13l2.8.3M16.5 16.5l2.2 1.3" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
  auge: sv('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3.4" fill="currentColor"/>'),
  muenze: sv('<circle cx="12" cy="12" r="9" fill="currentColor"/><circle cx="12" cy="12" r="6" fill="none" stroke="#0b0f16" stroke-width="1.4"/><path d="M12 8v8" stroke="#0b0f16" stroke-width="1.6"/>'),
  amulett: sv('<path d="M7 3c0 4 2 6 5 6s5-2 5-6" stroke="currentColor" stroke-width="1.6" fill="none"/><path d="M12 9l5 6-5 6-5-6z" fill="currentColor"/>'),
  mantel: sv('<path d="M8 3h8l4 18H4z" fill="currentColor"/><path d="M12 3v18" stroke="#0b0f16" stroke-width="1.4"/>'),
  krone: sv('<path d="M3 18L4 7l5 5 3-7 3 7 5-5 1 11z" fill="currentColor"/><path d="M3 20.5h18" stroke="currentColor" stroke-width="2"/>'),
  blitz: sv('<path d="M14 2L4 14h7l-2 8 11-13h-7z" fill="currentColor"/>'),
  katapult: sv('<path d="M3 20h18M6 20l3-5h6l3 5M8 15L18.5 5.5" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round"/><circle cx="19" cy="4.8" r="2.2" fill="currentColor"/>'),
  pferd: sv('<path d="M6 21l1-6c-2-1-3-3-2-5l4-6 2 2 4-1 4 4-1 2-3-1-1 5 1 6h-2l-1-5-3 0-1 5z" fill="currentColor"/>'),
  amboss: sv('<path d="M3 7h13c0 3 2 4 5 4v2h-6l-1 3h3v3H7v-3h3l-1-3C5 13 3 10 3 7z" fill="currentColor"/>'),
  truhe: sv('<path d="M3 10a4 4 0 014-4h10a4 4 0 014 4v2H3z" fill="currentColor"/><path d="M3 13h18v7H3z" fill="currentColor"/><rect x="10.5" y="11" width="3" height="4" rx=".8" fill="#0b0f16"/>'),
  saeule: sv('<path d="M3 6l9-4 9 4zM4 7h16v1.5H4zM6 9.5h2.2v9H6zM10.9 9.5h2.2v9h-2.2zM15.8 9.5H18v9h-2.2zM4 19.5h16V21H4z" fill="currentColor"/>'),
  rolle: sv('<path d="M6 4h12a2 2 0 012 2v0a2 2 0 01-2 2H8v10a2 2 0 01-2 2 2 2 0 01-2-2V6a2 2 0 012-2z" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M11 12h6M11 15h6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>'),
};

// Ländernamen der Schlachtkarten für Vorschauen (lädt nur den kleinen Index)
import('./laender/index.js').then(m => { window.__LAENDER = m.LAENDER; }).catch(() => {});
hooks.menu();

// ---------- Als App installieren ----------
let installEvt = null;
const standalone = () => matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instBtn = $('#btnInstall');
instBtn.hidden = standalone();
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; instBtn.hidden = standalone(); });
addEventListener('appinstalled', () => { installEvt = null; instBtn.hidden = true; });
instBtn.onclick = async () => {
  if (installEvt) {
    const ev = installEvt; installEvt = null; ev.prompt();
    const r = await ev.userChoice.catch(() => null);
    if (r?.outcome === 'accepted') instBtn.hidden = true;
    return;
  }
  const steps = isIOS
    ? 'Öffne die Seite in <b>Safari</b>, tippe unten auf <b>Teilen</b> (Quadrat mit Pfeil nach oben) und dann auf <b>Zum Home-Bildschirm</b>.'
    : /android/i.test(navigator.userAgent)
      ? 'Tippe in <b>Chrome</b> oben rechts auf <b>⋮</b> und dann auf <b>App installieren</b> (oder <b>Zum Startbildschirm hinzufügen</b>).'
      : 'Klicke in <b>Chrome</b> oder <b>Edge</b> rechts in der Adresszeile auf das Symbol <b>Installieren</b>, oder im Browsermenü auf <b>App installieren</b>.';
  await modal({ img: 'legion', eyebrow: 'Imperium als App', title: 'Aufs Handy holen',
    text: `<p>${steps}</p><p class="note">Danach startet Imperium wie eine App: eigenes Symbol, Vollbild, auch ohne Internet. Kostenlos, ohne Store und ohne Konto.</p>`,
    btns: [{ label: 'Verstanden', primary: true }] });
};
