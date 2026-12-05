// src/ai/game-env.js — Environnement IA : adapte GameFacade au contrat consommé par ia-training (reset / currentSide / observe / legalActions / step / simulate).
// Le moteur avance seul jusqu'à un POINT DE DÉCISION (choix en attente, fenêtre de priorité avec une vraie option, déclaration d'attaquants / de bloqueurs) ;
// les décisions triviales (seule option : passer / confirmer) sont jouées automatiquement. Les decks sont attachés aux camps : jouer la même graine deux fois en
// échangeant les politiques fait jouer à chacune les deux decks et les deux sièges.
// Limites connues : fenêtres de décision limitées aux phases principales, aux réponses sur la pile et aux déclarations de combat (pas d'instants à l'entretien / en fin de
// tour) ; sources de mana spéciales (Black Lotus, Mana Vault, terrains à capacité activée) non utilisées par le paiement automatique ; `simulate` renvoie `null`.
// UN SEUL environnement par processus : le moteur s'appuie sur un bus d'événements global et sur une horloge aléatoire globale.
import { GameFacade } from '../core/game-facade.js';
import { rngClock } from '../core/rng-clock-service.js';
import { buildRandomPlayableDeck } from '../core/deck-builder.js';
import { autoMulligan } from '../core/mulligan.js';
import { phaseAllowsPriority } from '../core/turn/turn-rules.js';
import { effectiveKeywords } from '../core/continuous-effects.js';
import CARDS from '../data/cards-database.js';
import { buildObservation } from './observation.js';
import { priorityActions, attackerActions, blockerActions, choiceActions, publicActions } from './actions.js';

const MAIN = new Set(['main1', 'main2']);
const other = (s) => (s === 'player' ? 'ai' : 'player');

export function createEnv(defaults = {}) {
  let game = null; let opt = {}; let over = false; let decision = null; let steps = 0;
  let banned = new Set(); let turnDecisions = { player: 0, ai: 0 }; let turnKey = ''; let attackersDone = false; let blockersDone = false; let atk = null; let blk = null; let lastSig = ''; let sameSig = 0;
  const stats = { decisions: 0, illegalActions: 0, lastIllegal: null, illegalBy: {}, autoPasses: 0, softFailures: 0, capped: 0, endReason: 'running' };

  const isOver = () => !!(game.state.player.hasLost || game.state.ai.hasLost);
  const winner = () => { const s = game.state; if (over && stats.endReason === 'turnLimit' && opt.adjudicate === 'life' && !s.player.hasLost && !s.ai.hasLost) return s.player.life > s.ai.life ? 'player' : s.ai.life > s.player.life ? 'ai' : 'draw'; if (s.player.hasLost && s.ai.hasLost) return 'draw'; if (s.player.hasLost) return 'ai'; if (s.ai.hasLost) return 'player'; return over ? 'draw' : null; };
  const result = () => ({ done: over, winner: over ? winner() : null, turn: game.turnManager.turnNumber });
  const finish = (why) => { over = true; decision = null; stats.endReason = why; };
  const raw = (type, payload, source) => { try { game.dispatch(type, payload, source); return true; } catch { stats.softFailures++; return false; } };
  const pass = (kind, actor, active, stackEmpty) => ({ id: 'pass', kind: 'passPriority', features: { isPass: 1 }, exec: () => { if (stackEmpty && actor === active) game.dispatch('nextPhase', {}, active); else game.dispatch('passPriority', {}, actor); } });

  function dispose() { try { game?.dispose?.(); } catch { /* ignore */ } game = null; rngClock.configure({ seed: null, useLogicalClock: false }); }

  function reset(seed = 1, options = {}) {
    opt = { deckSize: 40, basicCount: 17, maxTurns: 40, maxSteps: 8000, maxDecisionsPerTurn: 120, adjudicate: 'none', ...defaults, ...options };
    try { game?.dispose?.(); } catch { /* ignore */ }
    rngClock.configure({ seed, useLogicalClock: true });
    game = new GameFacade().connect(); game.recordHistory = opt.recordHistory === true; // historique d'actions coupé par défaut (coûteux) ; options.recordHistory = true pour le rétablir
    const rng = () => rngClock.random();
    const decks = { player: opt.decks?.player || buildRandomPlayableDeck(opt.cards || CARDS, { size: opt.deckSize, basicCount: opt.basicCount, rng }), ai: opt.decks?.ai || buildRandomPlayableDeck(opt.cards || CARDS, { size: opt.deckSize, basicCount: opt.basicCount, rng }) };
    game.engine.loadDeck('player', decks.player); game.engine.loadDeck('ai', decks.ai); autoMulligan(game, 'player'); autoMulligan(game, 'ai');
    if (opt.firstPlayer && opt.firstPlayer !== game.turnManager.activePlayer) { game.turnManager.activePlayer = opt.firstPlayer; game.state.activePlayer = opt.firstPlayer; game.state.priorityHolder = opt.firstPlayer; }
    over = false; decision = null; steps = 0; banned = new Set(); turnKey = ''; attackersDone = false; blockersDone = false; atk = null; blk = null; lastSig = ''; sameSig = 0;
    turnDecisions = { player: 0, ai: 0 }; Object.assign(stats, { decisions: 0, illegalActions: 0, lastIllegal: null, illegalBy: {}, autoPasses: 0, softFailures: 0, capped: 0, endReason: 'running' });
    advance();
  }

  function initAttack(active) { const sel = new Set(); for (const p of game.combat.getValidAttackers(active)) { try { if (game.combat.isRequiredToAttack(p)) sel.add(p.uid); } catch { /* facultatif */ } } return { sel }; }
  function initBlock(defender, attackers) {
    const assign = {}; const taken = new Set();
    for (const a of attackers) { let kw = []; try { kw = effectiveKeywords(game.state, a).map((k) => String(k).toLowerCase()); } catch { /* base */ } // Lure : doit être bloquée par toutes les créatures qui le peuvent
      if (!(a.mustBeBlocked || kw.includes('lure'))) continue; const legal = game.combat.getValidBlockers(defender, a).filter((b) => !taken.has(b.uid)); if (!legal.length) continue; assign[a.uid] = legal.map((b) => b.uid); legal.forEach((b) => taken.add(b.uid)); }
    return { assign };
  }
  const auto = (act) => { try { act.exec(); return true; } catch { stats.softFailures++; return false; } };

  function advance() {
    decision = null;
    while (!over) {
      if (++steps > opt.maxSteps) { finish('stepLimit'); break; }
      if (isOver()) { finish('win'); break; }
      const tm = game.turnManager; if (tm.turnNumber > opt.maxTurns) { finish('turnLimit'); break; }
      const key = `${tm.turnNumber}`; if (key !== turnKey) { turnKey = key; attackersDone = false; blockersDone = false; atk = null; blk = null; turnDecisions = { player: 0, ai: 0 }; }
      const pending = game.choices.getPending();
      const sig = `${key}|${tm.phase}|${game.state.priorityHolder}|${game.stack.size}|${game.state.player.hand.length}|${game.state.ai.hand.length}|${game.state.player.life}|${game.state.ai.life}|${pending?.type || ''}|${atk?.sel.size ?? ''}|${Object.keys(blk?.assign || {}).length}|${banned.size}`;
      if (sig === lastSig) sameSig++; else { sameSig = 0; lastSig = sig; } if (sameSig > 40) { finish('stuck'); break; }

      if (pending) {
        const list = choiceActions(game, pending, banned);
        if (list.length <= 1) { stats.autoPasses++; const ok = list.length === 1 ? auto(list[0]) : false; if (!ok) { try { game.choices.resolve(pending.defaultValue ?? (pending.options || [])[0]); } catch { finish('stuck'); } } continue; }
        decision = { kind: 'choice', side: pending.controller, list }; return;
      }
      const phase = tm.phase; const active = tm.activePlayer;
      if (!phaseAllowsPriority(phase)) { raw('nextPhase', {}, active); continue; }
      const actor = game.state.priorityHolder || active;

      if (phase === 'declareBlockers' && !blockersDone) {
        const defender = other(active); const attackers = game.combat.combat?.attackers || [];
        if (!attackers.length || !game.combat.getValidBlockers(defender).length) { blockersDone = true; continue; }
        if (!blk) blk = initBlock(defender, attackers);
        const list = blockerActions(game, defender, blk, banned);
        if (list.length === 1) { stats.autoPasses++; auto(list[0]); blockersDone = true; blk = null; continue; }
        decision = { kind: 'blockers', side: defender, list }; return;
      }
      if (!game.stack.isEmpty || actor !== active) {
        const capped = (turnDecisions[actor] || 0) >= opt.maxDecisionsPerTurn; if (capped) stats.capped++;
        const list = [...(capped ? [] : priorityActions(game, actor, { main: false, banned })), pass('response', actor, active, false)];
        if (list.length === 1) { stats.autoPasses++; if (!auto(list[0])) { finish('stuck'); } continue; }
        decision = { kind: 'response', side: actor, list }; return;
      }
      if (MAIN.has(phase)) {
        const capped = (turnDecisions[active] || 0) >= opt.maxDecisionsPerTurn; if (capped) stats.capped++;
        const list = [...(capped ? [] : priorityActions(game, active, { main: true, banned })), pass('main', active, active, true)];
        if (list.length === 1) { stats.autoPasses++; auto(list[0]); continue; }
        decision = { kind: 'main', side: active, list }; return;
      }
      if (phase === 'declareAttackers' && !attackersDone) {
        if (!atk) atk = initAttack(active);
        const list = attackerActions(game, active, atk, banned);
        if (list.length === 1) { stats.autoPasses++; auto(list[0]); attackersDone = true; atk = null; continue; }
        decision = { kind: 'attackers', side: active, list }; return;
      }
      raw('nextPhase', {}, active);
    }
  }

  function step(side, actionId) {
    if (over) return result();
    if (!decision || decision.side !== side) throw new Error(`step: ce n'est pas à « ${side} » de décider`);
    const act = decision.list.find((a) => a.id === actionId); if (!act) throw new Error(`step: action inconnue « ${actionId} »`);
    stats.decisions++; turnDecisions[side] = (turnDecisions[side] || 0) + 1;
    try { act.exec(); banned.clear(); if (act.kind === 'confirmAttackers') { attackersDone = true; atk = null; } if (act.kind === 'confirmBlocks') { blockersDone = true; blk = null; } }
    catch (err) {
      stats.illegalActions++; stats.lastIllegal = { id: actionId, kind: act.kind, phase: game.turnManager.phase, error: String(err?.message || err).slice(0, 140) };
      { const why = `${act.kind} | ${String(err?.message || err).slice(0, 80)}`; const e = stats.illegalBy[why] || (stats.illegalBy[why] = { n: 0, example: actionId }); e.n++; } // récapitulatif par motif (diagnostic)
      if (act.kind === 'confirmAttackers') { attackersDone = true; atk = null; } else if (act.kind === 'confirmBlocks') { blockersDone = true; blk = null; } else banned.add(actionId);
    }
    advance(); return result();
  }

  return {
    reset, step, dispose,
    currentSide: () => (decision ? decision.side : game.turnManager.activePlayer),
    observe: (side) => buildObservation(game, side, { pendingFor: game.choices.getPending() }),
    legalActions: (side) => (!over && decision && decision.side === side ? publicActions(decision.list) : []),
    simulate: () => null,
    stats: () => ({ ...stats, steps, turn: game ? game.turnManager.turnNumber : 0 }),
    get game() { return game; },
  };
}
export default createEnv;
