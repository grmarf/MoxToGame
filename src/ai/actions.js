// src/ai/actions.js — énumération des actions légales + caractéristiques du catalogue. Chaque action porte son exécuteur privé `exec` (retiré avant d'être exposée).
import { effectivePowerToughness, effectiveKeywords } from '../core/continuous-effects.js';
import { isCastTimingLegal } from '../core/spell-timing.js';
import { manaCostToPool } from '../core/costs/mana-cost.js';
import { affordablePlan, planPayment, applyPlan, reserveColorsOf } from './mana-plan.js';

const MAX_TARGETS = 6;
const other = (s) => (s === 'player' ? 'ai' : 'player');
const clamp01 = (x) => (Number.isFinite(x) ? Math.max(0, Math.min(1, x)) : 0);
const lower = (a) => (a || []).map((k) => String(k).toLowerCase());
const manaOf = (cost) => (typeof cost === 'string' ? cost : String(cost?.mana || '')); // le coût d'une capacité est une chaîne OU { mana, tap, sacrifice… }
const cmcOfCost = (cost) => { try { const p = manaCostToPool(cost || '', 0); return ['W', 'U', 'B', 'R', 'G', 'C'].reduce((a, c) => a + Number(p[c] || 0), Number(p.generic || 0)); } catch { return 0; } };

// ── cibles ──────────────────────────────────────────────────────────────────────────────────────────────────────
// Références STABLES (indépendantes des uid, issus d'un compteur global qui avance d'une partie à l'autre) : côté + nom + rang parmi les homonymes.
function refOf(game, t) {
  if (!t) return '-';
  if (t.kind === 'player') return `p:${t.side}`;
  if (t.kind === 'stackItem') return `s:${(game.stack.items || []).findIndex((x) => x.id === t.id)}`;
  const perm = t.perm || t; const uid = perm.uid ?? t.uid ?? t.id;
  for (const side of ['player', 'ai']) { const same = game.state[side].battlefield.filter((x) => x.name === perm.name); const i = same.findIndex((x) => x.uid === uid); if (i >= 0) return `x:${side}.${perm.name}.${i}`; }
  for (const side of ['player', 'ai']) { const same = game.state[side].graveyard.filter((x) => x.name === perm.name); const i = same.findIndex((x) => x.uid === uid); if (i >= 0) return `g:${side}.${perm.name}.${i}`; }
  return `o:${t.kind || ''}:${perm.name || ''}`;
}
const tkey = refOf;
const tPublic = (game, t) => (!t ? [] : [{ kind: t.kind || 'permanent', id: refOf(game, t) }]);
function targetOptions(game, side, source, effect) {
  const type = effect?.type; if (!type || !game.targeting.needsTarget(type)) return [null];
  const key = (type === 'damage' && effect.target === 'anyTarget') ? 'anyTarget' : type; // même remplacement que la validation du moteur : les joueurs sont ciblables
  let opts = []; try { opts = game.targeting.validTargets(key, side, [], effect, source) || []; } catch { opts = []; }
  const foe = other(side); const rank = (o) => ((o.kind === 'player' && o.side === foe) ? 0 : (o.side || o.controller) === foe ? 1 : o.kind === 'player' ? 3 : 2);
  if (key === 'anyTarget') opts = opts.filter((o) => o.kind === 'player' || /Creature/.test(String(o.perm?.type || o.type || '')));
  return opts.slice().sort((a, b) => rank(a) - rank(b)).slice(0, MAX_TARGETS);
}

// ── caractéristiques ────────────────────────────────────────────────────────────────────────────────────────────
const REMOVAL = /destroy|exile|kill|bounce|sacrifice|paralyze|tap(Target|Creature)?$|damage/i;
function targetFlags(side, t, f) {
  if (!t) return; const foe = other(side); const owner = t.kind === 'player' ? t.side : (t.side || t.controller);
  if (owner === foe) f.targetsOpponent = 1; else if (owner === side) f.targetsOwn = 1;
  if (t.kind !== 'player' && t.kind !== 'stackItem' && /Creature/.test(String(t.perm?.type || t.type || ''))) f.targetsCreature = 1;
}
function spellFeatures(side, card, t, x) {
  const eff = card.effect || {}; const ty = String(eff.type || ''); const f = { isSpell: 1, cmc: clamp01(Number(card.cmc || 0) / 6) };
  if (/Creature/.test(String(card.type || ''))) f.isCreature = 1;
  if (/counter/i.test(ty)) f.isCounter = 1; if (/draw/i.test(ty)) f.isDraw = 1;
  const amount = Number(eff.amount ?? eff.damage ?? 0) || (card.xSpell ? x : 0);
  if (/damage/i.test(ty) && amount > 0) f.dealsDamage = clamp01(amount / 10);
  if (/gainLife|heal|life/i.test(ty) && !/damage|lose/i.test(ty) && amount > 0) f.heals = clamp01(amount / 10);
  targetFlags(side, t, f); if (REMOVAL.test(ty) && f.targetsOpponent) f.isRemoval = 1;
  return f;
}
function abilityFeatures(side, ab, t) {
  const ty = String(ab.effect?.type || ''); const f = { abilityCost: clamp01(cmcOfCost(manaOf(ab.cost)) / 6) };
  if (/regenerate/i.test(ty)) f.isRegeneration = 1; if (/pump|addKeyword|grant|gain/i.test(ty)) f.isPump = 1; if (ab.tap) f.isTapAbility = 1;
  if (/damage/i.test(ty)) f.dealsDamage = clamp01(Number(ab.effect?.amount ?? 1) / 10); targetFlags(side, t, f); if (REMOVAL.test(ty) && f.targetsOpponent) f.isRemoval = 1; return f;
}
const pt = (game, p) => { try { return effectivePowerToughness(game.state, p); } catch { return { power: Number(p.power || 0), toughness: Number(p.toughness || 0) }; } };
const kws = (game, p) => { try { return lower(effectiveKeywords(game.state, p)); } catch { return lower(p.keywords); } };
function attackFeatures(game, side, a) {
  const foe = other(side); const me = pt(game, a); const k = kws(game, a);
  const evasive = k.includes('flying') || k.includes('unblockable') || k.some((x) => /walk$/.test(x) && x !== 'landwalk') ? 1 : 0;
  let blockers = game.state[foe].battlefield.filter((p) => !p.tapped && /Creature/.test(String(p.type || ''))); if (k.includes('flying')) blockers = blockers.filter((b) => { const bk = kws(game, b); return bk.includes('flying') || bk.includes('reach'); });
  return { attackerPower: clamp01(me.power / 6), attackerToughness: clamp01(me.toughness / 6), attackerEvasive: evasive, oppBlockersAvailable: clamp01(blockers.length / 5),
    lethalIfUnblocked: me.power >= game.state[foe].life ? 1 : 0, attackerCanBeKilled: blockers.some((b) => pt(game, b).power >= me.toughness) ? 1 : 0, attackerCanKillBlocker: blockers.some((b) => pt(game, b).toughness <= me.power) ? 1 : 0 };
}
function blockFeatures(game, side, blocker, attacker, attackers) {
  const b = pt(game, blocker); const a = pt(game, attacker); const total = attackers.reduce((s, x) => s + pt(game, x).power, 0); const life = game.state[side].life;
  return { blockerPower: clamp01(b.power / 6), blockerToughness: clamp01(b.toughness / 6), blocksAttackerPower: clamp01(a.power / 6), wouldKillAttacker: b.power >= a.toughness ? 1 : 0, blockerWouldDie: a.power >= b.toughness ? 1 : 0, preventsLethal: (total >= life && total - a.power < life) ? 1 : 0 };
}

const pub = (a) => ({ id: a.id, kind: a.kind, card: a.card || null, targets: a.targets || [], features: a.features || {} });
export const publicActions = (list) => list.map(pub);

// ── fenêtre de priorité (phase principale, réponses sur la pile) ─────────────────────────────────────────────────
export function priorityActions(game, side, opts) {
  game.__manaSrc = new Map(); try { return priorityActionsImpl(game, side, opts); } finally { game.__manaSrc = null; }
}
function priorityActionsImpl(game, side, { main, banned }) {
  const st = game.state; const me = st[side]; const out = []; const seen = new Set(); const add = (a) => { if (!banned.has(a.id) && !seen.has(a.id)) { seen.add(a.id); out.push(a); } };
  const phase = game.turnManager.phase; const active = game.turnManager.activePlayer;
  if (main && !(me.landsPlayedThisTurn >= 1)) {
    const names = new Set();
    for (const c of me.hand) { if (!/Land/.test(String(c.type || '')) || names.has(c.name)) continue; names.add(c.name);
      add({ id: `land:${c.name}`, kind: 'playLand', card: { id: c.uid, name: c.name }, features: { isLand: 1 }, exec: () => game.dispatch('action', { action: 'playLand', data: { card: c, controller: side } }, side) }); }
  }
  const names = new Set();
  for (const c of me.hand) {
    if (/Land/.test(String(c.type || ''))) continue;
    const instant = /Instant/.test(String(c.type || '')) || lower(c.keywords).includes('flash'); if (!instant && !main) continue;
    if (c.castOnlyDuring) { let ok = true; try { ok = isCastTimingLegal(c.castOnlyDuring, { phase, activePlayer: active }, side); } catch { ok = true; } if (!ok) continue; }
    const ap = affordablePlan(game, side, c); if (!ap) continue;
    const targets = targetOptions(game, side, c, c.effect); if (!targets.length) continue;
    for (const t of targets) { const id = `cast:${c.name}:${tkey(game, t)}`; if (seen.has(id) || banned.has(id)) continue;
      add({ id, kind: 'castSpell', card: { id: c.uid, name: c.name }, targets: tPublic(game, t), features: spellFeatures(side, c, t, ap.xValue),
        exec: () => { applyPlan(game, side, ap.plan); game.dispatch('castSpell', { card: c, target: t, xValue: ap.xValue }, side); } }); }
  }
  // capacités activées non-mana : légalité structurelle sous réserve inondée, abordabilité vérifiée par notre planificateur
  const reserve = reserveColorsOf(game, side);
  for (const perm of me.battlefield) {
    let opts = []; const saved = { ...me.mana }; me.mana = { W: 9, U: 9, B: 9, R: 9, G: 9, C: 9 };
    try { opts = game.getAbilityOptions(perm, side) || []; } catch { opts = []; } finally { me.mana = saved; }
    for (const ab of opts) {
      if (ab.manaAbility) continue; const plan = planPayment(game, side, manaOf(ab.cost), { reserve }); if (!plan) continue;
      const targets = targetOptions(game, side, perm, ab.effect); if (!targets.length) continue;
      for (const t of targets) { const id = `act:${perm.name}:${ab.index}:${tkey(game, t)}`; if (seen.has(id) || banned.has(id)) continue;
        add({ id, kind: 'activateAbility', card: { id: perm.uid, name: perm.name }, targets: tPublic(game, t), features: abilityFeatures(side, ab, t),
          exec: () => { applyPlan(game, side, plan); game.dispatch('ACTIVATE_ABILITY', { permanent: perm, abilityIndex: ab.index, target: t }, side); } }); }
    }
  }
  return out;
}

// ── déclaration des attaquants (micro-décisions) ─────────────────────────────────────────────────────────────────
export function attackerActions(game, side, ctx, banned) {
  const out = []; const names = new Set(); const limit = (() => { try { return game.combat.attackLimit(); } catch { return Infinity; } })();
  if (ctx.sel.size < limit) for (const p of game.combat.getValidAttackers(side)) {
    if (ctx.sel.has(p.uid) || names.has(p.name) || pt(game, p).power <= 0) continue; names.add(p.name); const id = `atk:${p.name}`; if (banned.has(id)) continue;
    out.push({ id, kind: 'attackWith', card: { id: p.uid, name: p.name }, features: attackFeatures(game, side, p), exec: () => { ctx.sel.add(p.uid); return { micro: true }; } });
  }
  out.push({ id: 'atk:confirm', kind: 'confirmAttackers', features: { isConfirm: 1 }, exec: () => { const perms = game.state[side].battlefield.filter((p) => ctx.sel.has(p.uid)); game.dispatch('declareAttackers', { attackers: perms }, side); } });
  return out;
}

// ── déclaration des bloqueurs (micro-décisions) ──────────────────────────────────────────────────────────────────
export function blockerActions(game, side, ctx, banned) {
  const out = []; const attackers = game.combat.combat?.attackers || []; const used = new Set(Object.values(ctx.assign).flat()); const limit = (() => { try { return game.combat.blockLimit(); } catch { return Infinity; } })();
  if (used.size < limit) for (const a of attackers) { const legal = new Set(game.combat.getValidBlockers(side, a)); const names = new Set();
    for (const b of game.combat.getValidBlockers(side)) { if (!legal.has(b) || used.has(b.uid) || names.has(b.name)) continue; names.add(b.name); const id = `blk:${b.name}:${refOf(game, a)}`; if (banned.has(id)) continue;
      out.push({ id, kind: 'block', card: { id: b.uid, name: b.name }, targets: [{ kind: 'permanent', id: refOf(game, a) }], features: blockFeatures(game, side, b, a, attackers), exec: () => { (ctx.assign[a.uid] = ctx.assign[a.uid] || []).push(b.uid); return { micro: true }; } }); } }
  out.push({ id: 'blk:confirm', kind: 'confirmBlocks', features: { isConfirm: 1 }, exec: () => {
    const attempt = (m) => game.dispatch('declareBlockers', { blockers: m }, side);
    const clean = {}; for (const [k, v] of Object.entries(ctx.assign)) { const att = attackers.find((x) => String(x.uid) === String(k)); if (att && kws(game, att).includes('menace') && v.length < 2) continue; clean[k] = v; }
    try { attempt(ctx.assign); } catch { try { attempt(clean); } catch { attempt({}); } } } });
  return out;
}

// ── réponse à un choix en attente ───────────────────────────────────────────────────────────────────────────────
export function choiceActions(game, pending, banned) {
  const opts = pending.options || []; const n = opts.length; const out = []; const min = Number(pending.min ?? 1); const max = Number(pending.max ?? 1);
  const dup = new Map(); const uniq = (label) => { const k = String(label); const n = dup.get(k) || 0; dup.set(k, n + 1); return n ? `${k}#${n}` : k; }; // options homonymes (ex. plusieurs Island) : identifiant stable par rang
  const mk = (value, label0, idx) => { const label = uniq(label0); const s = String(label0).toLowerCase(); const f = { optionIndex: n > 1 ? clamp01(idx / (n - 1)) : 0 }; if (/^pay/.test(s) && !/life/.test(s)) f.choicePay = 1; if (/pay-life|life/.test(s)) f.choicePayLife = 1; if (/decline|no|skip/.test(s)) f.choiceDecline = 1;
    return { id: `choice:${pending.type}:${label}`, kind: 'answerChoice', features: f, value, exec: () => game.choices.resolve(value) }; };
  if (max <= 1 && min <= 1) { opts.forEach((o, i) => { const label = typeof o === 'object' ? (o.name ?? o.uid ?? o.id ?? i) : o; out.push(mk(o, label, i)); }); if (min === 0) out.push(mk([], 'none', n)); }
  else { out.push(mk(pending.defaultValue ?? opts.slice(0, Math.max(min, 1)), 'default', 0)); opts.forEach((o, i) => out.push(mk([o], typeof o === 'object' ? (o.name ?? i) : o, i + 1))); if (min === 0) out.push(mk([], 'none', n)); }
  return out.filter((a) => !banned.has(a.id)).map((a) => ({ ...a, value: undefined, valueRaw: a.value }));
}
