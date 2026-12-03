// Oberfläche der Karriere: Weltkarte, Verwaltung, Feldzüge, Ereignisse, Berichte.
import { Game } from './engine.js';
import { FACTIONS, emblemSVG } from './config.js';
import { sound } from './audio.js';
import {
  hooks, show, loading, openMenu, startGame, getG, getUI, render, toast, sheet, closeSheet, sheetHead, dock, playIntro, pop, floatText,
} from './ui.js';
import * as K from './career.js';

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
const save = () => { if (C) store.set(C); };

// ---------- Hauptmenü ----------
hooks.menu = () => {
  const has = !!store.get();
  $('#btnCareer').textContent = has ? 'Karriere fortsetzen' : 'Karriere';
};
$('#btnCareer').onclick = () => { renderCareerSetup(); show('csetup'); };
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
    $('#cCont').onclick = () => { C = sv; loading('Der Feldzug geht weiter', 1600, resume); };
    $('#cNewToggle').onclick = () => { $('#careerNew').hidden = false; $('#cNewToggle').hidden = true; };
  } else { slot.innerHTML = ''; $('#careerNew').hidden = false; }
  const box = $('#cDiff');
  let diff = 'konsul';
  box.innerHTML = Object.entries(K.DIFF).map(([k, d]) => `<button data-v="${k}" aria-pressed="${k === diff}">${d.name}<small>${d.sub}</small></button>`).join('');
  box.onclick = e => { const b = e.target.closest('button'); if (!b) return; diff = b.dataset.v; $$('button', box).forEach(x => x.setAttribute('aria-pressed', String(x === b))); };
  $('#cStart').onclick = () => {
    if (sv && !confirm('Die bisherige Karriere wird überschrieben. Wirklich neu beginnen?')) return;
    C = K.newCareer({ name: $('#cName').value.trim() || 'Imperator', diff });
    save(); sound.march();
    loading('Rom ruft seine Legionen', 2600, () => { openWorld(); intro(); });
  };
}
function intro() {
  modal({
    img: 'karriere', eyebrow: K.dateText(C), title: 'Ave, ' + C.name,
    text: `<p>Der Senat legt das Schicksal Roms in deine Hände. Neun Reiche teilen sich die Welt, dazwischen freie Stämme.</p>
      <p><b>So geht's:</b> Tippe auf ein Nachbarland und starte einen <b>Feldzug</b>. Jede Eroberung ist eine eigene Schlacht um die Städte des Landes. Mit Gold hebst du Legionen aus, baust und rüstest in der <b>Schmiede</b> auf. Beende die Jahreszeit, wenn du fertig bist.</p>`,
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
  }
};
hooks.hud = () => {
  if (!inWorld()) { $('#btnPlayers').hidden = false; $('#careerBar')?.remove(); return false; }
  $('#btnCards').hidden = true; $('#btnMission').hidden = true; $('#btnPlayers').hidden = true;
  const need = K.levelNeed(C.level), prev = K.levelNeed(C.level - 1) || 0;
  $('#hudPlayer').innerHTML = `<div class="pchip pchip--career"><span class="av" style="--c:${FACTIONS.rom.color}"><img src="${FACTIONS.rom.portrait}" alt=""></span>
    <div><b>${esc(C.name)} · Rang ${C.level}</b><small>${K.dateText(C)}</small>
    <span class="xpbar" title="Ruhm"><i style="width:${Math.min(100, (C.ruhm - prev) / (need - prev) * 100).toFixed(0)}%"></i></span></div>
    <span class="res"><b>${C.gold}</b><small>Gold</small></span><span class="res res--ruhm"><b>${C.ruhm}</b><small>Ruhm</small></span></div>`;
  let bar = $('#careerBar');
  if (!bar) {
    bar = document.createElement('div'); bar.id = 'careerBar'; bar.className = 'cbar';
    bar.innerHTML = [['forge', 'Schmiede', ICON.amboss], ['hero', 'Feldherr', ICON.lorbeer], ['treasure', 'Schatz', ICON.truhe],
      ['senate', 'Senat', ICON.saeule], ['realms', 'Reiche', ICON.krone], ['annals', 'Annalen', ICON.rolle]]
      .map(([k, l, ic]) => `<button class="cbtn" data-k="${k}" aria-label="${l}">${ic}<span>${l}</span>${k === 'hero' ? '<i class="badge" id="ptsBadge" hidden></i>' : ''}</button>`).join('');
    $('.hud__actions').prepend(bar);
    bar.onclick = e => { const b = e.target.closest('button'); if (!b) return; ({ forge: openForge, hero: openHero, treasure: openTreasure, senate: openSenate, realms: openRealms, annals: openAnnals })[b.dataset.k](); };
  }
  const pb = $('#ptsBadge'); pb.hidden = !C.points; pb.textContent = C.points;
  return true;
};
hooks.dock = () => {
  if (!inWorld()) return false;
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
  if (o === 'rom') {
    const B = C.buildings[id] || {}, u = C.unrest[id] || 0;
    const enemies = K.WORLD.territories.find(t => t.id === id).adj.filter(n => C.owner[n] !== 'rom');
    const friends = K.WORLD.territories.find(t => t.id === id).adj.filter(n => C.owner[n] === 'rom');
    const cost = K.troopCost(C, id);
    const S = sheet(`${sheetHead(esc(name))}
      <div class="landhead" style="--c:${fColor('rom')}"><div><b>${C.garrison[id]}</b><small>Legionäre</small></div><div><b>${L}</b><small>Wohlstand</small></div><div><b class="${u >= 50 ? 'warn' : ''}">${u}</b><small>Unruhe</small></div></div>
      ${u >= 50 ? '<p class="note warn">Hohe Unruhe! Ab 70 droht ein Aufstand. Tempel, Truppen oder Brot und Spiele helfen.</p>' : ''}
      <h3 class="label">Legionen ausheben <span class="muted">${cost} Gold je Mann</span></h3>
      <div class="dock__row"><input type="range" class="range" id="rN" min="1" max="${Math.max(1, Math.min(60, Math.floor(C.gold / cost)))}" value="${Math.min(10, Math.max(1, Math.floor(C.gold / cost)))}" ${C.gold < cost ? 'disabled' : ''}>
        <button class="btn btn--sm" id="rGo" ${C.gold < cost ? 'disabled' : ''}>+<span id="rV"></span></button></div>
      <h3 class="label" style="margin-top:18px">Bauwerke</h3>
      <div class="blist">${Object.entries(K.BUILD).map(([k, b]) => { const l = B[k] || 0; return `<div class="bitem"><div><b>${b.name} ${pips(l, b.max)}</b><small>${b.text(Math.max(1, l))}</small></div>
        ${l < b.max ? `<button class="btn btn--sm btn--ghost" data-b="${k}" ${C.gold < b.cost[l] ? 'disabled' : ''}>${b.cost[l]} G</button>` : '<span class="muted">fertig</span>'}</div>`; }).join('')}</div>
      ${enemies.length ? `<h3 class="label" style="margin-top:18px">Feldzug von hier</h3><div class="tlist">${enemies.map(n => `<button class="titem" data-t="${n}"><span class="dot" style="background:${fColor(C.owner[n])}"></span><span>${esc(K.terrName(n))}<small>${K.factionName(C.owner[n])} · ${C.garrison[n]} Mann · ${K.cities(n)} Städte</small></span><span class="go">›</span></button>`).join('')}</div>` : ''}
      ${friends.length && C.marches ? `<h3 class="label" style="margin-top:18px">Marschieren <span class="muted">${C.marches} Märsche übrig</span></h3><div class="tlist">${friends.map(n => `<button class="titem" data-m="${n}"><span class="dot" style="background:${fColor('rom')}"></span><span>nach ${esc(K.terrName(n))}<small>dort ${C.garrison[n]} Mann</small></span><span class="go">›</span></button>`).join('')}</div>` : ''}`);
    const r = $('#rN', S), v = $('#rV', S);
    const upd = () => { v.textContent = `${r.value} für ${r.value * cost} G`; r.style.setProperty('--p', ((r.value - r.min) / Math.max(1, r.max - r.min) * 100) + '%'); };
    if (r) { r.oninput = upd; upd(); }
    $('#rGo', S).onclick = () => { if (K.recruit(C, id, +r.value)) { sound.drum(0, .5); save(); refresh(); pop(id); floatText(id, '+' + r.value, '#e2c27a'); openLand(id); } };
    $$('[data-b]', S).forEach(b => b.onclick = () => { if (K.build(C, id, b.dataset.b)) { sound.drum(); save(); refresh(); openLand(id); } });
    $$('[data-t]', S).forEach(b => b.onclick = () => openCampaign(id, b.dataset.t));
    $$('[data-m]', S).forEach(b => b.onclick = () => openMarch(id, b.dataset.m));
  } else {
    const froms = K.WORLD.territories.find(t => t.id === id).adj.filter(n => C.owner[n] === 'rom').sort((a, b) => C.garrison[b] - C.garrison[a]);
    const F = C.factions[o];
    const isCap = o !== 'frei' && F?.capital === id;
    const S = sheet(`${sheetHead(esc(name))}
      <div class="owner"><img src="${leaderImg(o)}" alt=""><div><b>${K.factionName(o)}</b><small>${o === 'frei' ? 'Freie Stämme, ohne Herrscher' : `${K.LEADER[o].title} · ${K.relText(F.relRome)}${K.hasPact(C, o) ? ' · Pakt' : ''}`}</small></div></div>
      <div class="landhead" style="--c:${fColor(o)}"><div><b>${C.garrison[id]}</b><small>Krieger</small></div><div><b>${K.cities(id)}</b><small>Städte</small></div><div><b>${L}</b><small>Wohlstand</small></div></div>
      ${meta ? `<p class="note">Hauptstadt des Landes: <b>${esc(meta.capital)}</b>${isCap ? ` · Sitz der ${K.factionName(o)}: Fällt sie, zerbricht das Reich.` : ''}</p>` : ''}
      ${froms.length ? `<h3 class="label" style="margin-top:14px">Feldzug starten von</h3><div class="tlist">${froms.map(n => `<button class="titem" data-f="${n}"><span class="dot" style="background:${fColor('rom')}"></span><span>${esc(K.terrName(n))}<small>${C.garrison[n]} Legionäre bereit</small></span><span class="go">›</span></button>`).join('')}</div>`
        : '<p class="note">Kein römisches Land grenzt hier an.</p>'}`);
    $$('[data-f]', S).forEach(b => b.onclick = () => openCampaign(b.dataset.f, id));
  }
}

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
  const err = K.canCampaign(C, from, target);
  if (err) { toast(err); return; }
  const max = C.garrison[from] - 2, o = C.owner[target];
  const S = sheet(`${sheetHead('Feldzug')}
    <div class="campaign"><img src="${IMG('belagerung')}" alt="">
      <div><p class="eyebrow">${esc(K.terrName(from))} gegen ${esc(K.terrName(target))}</p>
      <p class="note">${K.cities(target)} Städte, ${C.garrison[target]} ${o === 'frei' ? 'Krieger der Stämme' : 'Mann der ' + K.factionName(o)} plus Stadtmilizen. Große Städte haben Mauern.</p></div></div>
    ${o !== 'frei' && K.hasPact(C, o) ? `<p class="note warn">Mit den ${K.factionName(o)} besteht ein Pakt. Ein Angriff bricht ihn: Ruhm −20, alle Reiche misstrauen dir.</p>` : ''}
    <h3 class="label">Heeresstärke</h3>
    <div class="dock__row"><input type="range" class="range" id="aN" min="4" max="${max}" value="${max}"><span class="big" id="aV"></span></div>
    <p class="note" id="aF"></p>
    <p class="note">Dauer bis zum Winter: ${K.maxRounds(C)} Runden${K.isWinter(C) && !K.talent(C, 'winter') ? ' (Winterfeldzug: verkürzt, 10 % Erfrierungen)' : ''}. Nachschub: +${K.romeMods(C).reinf} pro Zug.</p>
    <div class="dock__row" style="margin-top:14px"><button class="btn btn--sm btn--ghost" id="aAuto">Legat schicken</button><span style="flex:1"></span><button class="btn btn--primary btn--sm" id="aGo">Selbst führen</button></div>
    <p class="note muted" style="margin-top:8px">Der Legat kämpft ohne dich: schneller, aber nur halber Ruhm und seltener Beute.</p>`);
  const r = $('#aN', S);
  const upd = () => { $('#aV', S).textContent = r.value; r.style.setProperty('--p', ((r.value - 4) / Math.max(1, max - 4) * 100) + '%');
    $('#aF', S).innerHTML = `Lage: <b>${K.forecast(C, from, target, +r.value)}</b>${K.armyPct(C) ? ` · mit Boni ${Math.round(r.value * (1 + K.armyPct(C) / 100))} Mann` : ''}`; };
  r.oninput = upd; upd();
  $('#aGo', S).onclick = () => launch(from, target, +r.value, false);
  $('#aAuto', S).onclick = () => launch(from, target, +r.value, true);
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
      .then(() => toast(k.attacker === 'rom' ? `Erobere <b>${esc(g.T.get(k.capital).name)}</b> und die Hälfte der Städte. Der Winter kommt nach ${g.s.conquest.maxRounds} Runden.` : `Halte <b>${esc(g.T.get(k.capital).name)}</b> und überstehe ${g.s.conquest.maxRounds} Runden, oder vernichte den Angreifer.`, true));
  }
}

function battleOver(g) {
  const rep = K.applyBattle(C, g.s);
  save();
  openWorld();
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
  const romeAtt = rep.attacker === 'rom';
  const won = romeAtt ? rep.attWon : !rep.attWon;
  const why = { eroberung: 'Hauptstadt und Städte gehören dir.', abgewehrt: 'Das feindliche Heer ist vernichtet.', winter: 'Der Winter hat den Angriff beendet.', rueckzug: 'Das Heer hat sich zurückgezogen.', vernichtung: '' }[rep.reason] || '';
  let text = `<p>${why}${rep.auto ? ' (Der Legat hat die Schlacht geführt.)' : ''} ${rep.rounds} Runde${rep.rounds === 1 ? '' : 'n'}.</p>`;
  const gains = [];
  if (rep.gold) gains.push(`+${rep.gold} Gold`); if (rep.ruhm) gains.push(`+${rep.ruhm} Ruhm`); if (rep.back) gains.push(`${rep.back} Legionäre kehren heim`);
  if (gains.length) text += `<p class="gains">${gains.join(' · ')}</p>`;
  if (rep.collapse) text += `<p><b>${rep.collapse.destroyed ? `Das Reich der ${K.factionName(rep.collapse.f)} ist vernichtet!` : `Die ${K.factionName(rep.collapse.f)} verlieren ihre Hauptstadt.${rep.collapse.defect ? ` ${K.terrName(rep.collapse.defect)} sagt sich los.` : ''}`}</b></p>`;
  if (rep.romeFell) text += '<p class="warn"><b>Rom selbst ist gefallen. Hol die Ewige Stadt zurück!</b></p>';
  if (rep.artifact) text += `<p class="eyebrow" style="margin-top:14px">Beute</p>${artifactHTML(rep.artifact, true)}`;
  for (const q of rep.quests || []) text += `<p class="${q.failed ? 'warn' : 'gains'}">${q.failed ? 'Auftrag verfehlt' : 'Auftrag erfüllt'}: ${esc(q.q.text)}${q.failed ? '' : ` (+${q.q.gold} Gold, +${q.q.ruhm} Ruhm)`}</p>${q.art ? artifactHTML(q.art, true) : ''}`;
  if (rep.levelUp) text += `<p class="gains">Aufstieg auf Rang ${C.level}! Du hast ${C.points} Talentpunkt${C.points > 1 ? 'e' : ''}.</p>`;
  if (won) sound.march(); else sound.drum(0, .8);
  await modal({ img: won ? (romeAtt ? 'triumph' : 'belagerung') : 'niederlage', eyebrow: K.terrName(rep.target), title: won ? (romeAtt ? 'Sieg' : 'Gehalten') : (romeAtt ? 'Rückschlag' : 'Verloren'), text, btns: [{ label: 'Zur Weltkarte', primary: true }] });
  refresh();
  if (C.over) return showEnd();
  processQueue();
}

async function endSeasonFlow() {
  if (C.campaignsLeft > 0 && K.owned(C).some(id => C.garrison[id] >= 6 && K.WORLD.territories.find(t => t.id === id).adj.some(n => C.owner[n] !== 'rom'))) {
    const go = await modal({ img: 'karriere', eyebrow: K.dateText(C), title: 'Jahreszeit beenden?', text: '<p>Du hast in dieser Jahreszeit noch keinen Feldzug geführt.</p>', btns: [{ label: 'Doch noch nicht' }, { label: 'Beenden', primary: true }] });
    if (go !== 1) return;
  }
  const before = K.dateText(C);
  const rep = K.endSeason(C);
  save(); refresh();
  const lines = rep.lines.map(l => `<li>${esc(l)}</li>`).join('');
  const quests = (rep.quests || []).map(q => `<li class="${q.failed ? 'warn' : 'gains'}">${q.failed ? 'Auftrag verfehlt' : 'Auftrag erfüllt'}: ${esc(q.q.text)}</li>`).join('');
  const nb = rep.battles.length;
  await modal({ img: C.season === 3 ? 'ev_winter' : 'karriere', eyebrow: `${before} vorüber`, title: K.dateText(C),
    text: `<ul class="report">${lines}${quests}</ul>${nb ? `<p class="note">${nb} Schlacht${nb === 1 ? '' : 'en'} zwischen den anderen Reichen.</p>` : ''}`, btns: [{ label: 'Weiter', primary: true }] });
  if (C.over) return showEnd();
  processQueue();
}

async function processQueue() {
  while (C.queue.length) {
    const it = C.queue.shift(); save();
    if (it.type === 'event') {
      const E = K.EVENTS[it.key];
      const i = await modal({ img: E.img, eyebrow: K.dateText(C), title: E.title, text: `<p>${esc(E.text(C, it.ctx))}</p>`,
        btns: E.opts.map((o, k) => ({ label: esc(o.label(it.ctx)), primary: k === 0, disabled: o.can && !o.can(C, it.ctx) })) });
      const res = K.resolveEvent(C, it, i);
      save(); refresh();
      if (res) await modal({ img: E.img, eyebrow: E.title, title: 'So geschah es', text: `<p>${esc(res)}</p>`, btns: [{ label: 'Weiter', primary: true }] });
    } else if (it.type === 'verteidigung') {
      if (C.owner[it.target] !== 'rom') continue;
      const i = await modal({ img: K.LEADER[it.f] ? K.LEADER[it.f].img + '-breit' : 'belagerung', eyebrow: 'Angriff!', title: `${K.factionName(it.f)} greifen an`,
        text: `<p>${K.LEADER[it.f]?.title || ''} marschiert mit <b>${it.army}</b> Kriegern aus ${esc(K.terrName(it.from))} gegen <b>${esc(K.terrName(it.target))}</b>. Dort stehen ${C.garrison[it.target]} Legionäre.</p>`,
        btns: [{ label: 'Selbst verteidigen', primary: true }, { label: 'Garnison kämpfen lassen' }] });
      const g = await K.setupBattle(C, { target: it.target, from: it.from, army: it.army, attacker: it.f, defender: 'rom', human: i === 0 });
      if (i === 0) { C.battle = g.s; save(); loading(`Verteidigung von ${K.terrName(it.target)}`, 1800, () => startBattle(g, true)); return; }
      const rep = await K.autoBattle(C, g); save(); refresh();
      await showReport(rep); return;
    }
    if (C.over) return showEnd();
  }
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
    return `<div class="realm ${al ? '' : 'is-dead'}" style="--c:${fColor(f)}"><img src="${leaderImg(f)}" alt="">
      <div class="realm__info"><b>${K.factionName(f)}</b><small>${al ? `${K.LEADER[f].title} · ${F.persona} · ${n} Länder · ${K.strength(C, f)} Mann · Technik ${K.tech(C, f)}` : 'Untergegangen'}</small>
      ${al ? `<small>${K.relText(F.relRome)} (${F.relRome})${K.hasPact(C, f) ? ` · Pakt bis Jahr ${Math.floor(F.pact / 4) + 1}` : ''}${F.tribute ? ` · Tribut ${F.tribute.amount} G` : ''}</small>
      <div class="realm__btns">${!K.hasPact(C, f) ? `<button class="btn btn--sm btn--ghost" data-p="${f}" ${C.gold < K.pactCost(C, f) ? 'disabled' : ''}>Pakt ${K.pactCost(C, f)} G</button>` : ''}
        <button class="btn btn--sm btn--ghost" data-g="${f}" ${C.gold < 60 ? 'disabled' : ''}>Geschenk 60 G</button>${!F.tribute ? `<button class="btn btn--sm btn--ghost" data-tr="${f}">Tribut fordern</button>` : ''}</div>` : ''}</div></div>`;
  }).join('');
  const S = sheet(`${sheetHead('Reiche der Welt')}<p class="note">Rom: ${K.owned(C).length} Länder, ${K.strength(C, 'rom')} Legionäre. Freie Stämme: ${K.owned(C, 'frei').length} Länder.</p>${rows}`);
  const after = r => { save(); refresh(); toast(r.text, r.ok); openRealms(); };
  $$('[data-p]', S).forEach(b => b.onclick = () => after(K.offerPact(C, b.dataset.p)));
  $$('[data-g]', S).forEach(b => b.onclick = () => { if (K.gift(C, b.dataset.g)) after({ ok: true, text: 'Das Geschenk wird mit Wohlwollen angenommen.' }); });
  $$('[data-tr]', S).forEach(b => b.onclick = () => after(K.demandTribute(C, b.dataset.tr)));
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
