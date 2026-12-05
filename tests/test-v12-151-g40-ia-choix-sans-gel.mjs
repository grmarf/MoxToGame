// V12.76 (G40) — Audit de couverture IA : dans l'application réelle, RIEN ne répondait aux choix en attente dont le contrôleur est l'IA
// (l'interface ne gère que `player`, `choices.resolve` n'était appelé que par l'interface et par l'auto-jeu, aucun `chooser` n'était installé).
// Un choix IA (Mana Vault engagée de l'IA, Worms of the Earth, Erosion sur un terrain de l'IA, Tetravus de l'IA…) figeait donc la partie à l'entretien de l'IA.
// Correctif : `createAiChooser` (ai-controller.js), installé par `installAIController`. Le moteur et ses tests (qui comptent sur ces choix en attente) restent inchangés.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { world } from './lib/scenario.mjs';
import { createAiChooser } from '../src/app/ai-controller.js';

// Pilotage « application réelle » : on avance les phases et on passe la priorité ; AUCUN choix n'est résolu par le test, SAUF ceux du joueur humain
// (l'interface s'en charge en vrai) qu'on résout par `humanAnswer`.
function drive(w, until, { humanAnswer = null } = {}) {
  const g = w.g; const seenPending = []; let last = '';
  for (let i = 0; i < 500 && g.state.turnNumber < until; i++) {
    const pe = g.choices.getPending();
    if (pe) { seenPending.push(`${pe.controller}:${pe.type}`); if (pe.controller === 'player' && humanAnswer) { g.choices.resolve(humanAnswer(pe)); continue; } }
    const sig = `${g.state.turnNumber}|${g.state.phase}|${g.stack.size}|${pe ? pe.type : '-'}`; if (sig === last && i > 8) return { stuck: true, sig, seenPending }; last = sig;
    let guard = 0; while (g.stack.size && guard++ < 10 && !g.choices.getPending()) { const h = g.state.priorityHolder || g.state.activePlayer; const before = g.stack.size; g.dispatch('passPriority', {}, h); if (g.stack.size === before && !g.choices.getPending()) g.dispatch('passPriority', {}, h === 'ai' ? 'player' : 'ai'); }
    if (!g.stack.size && !g.choices.getPending()) g.turnManager.nextPhase();
  }
  return { stuck: false, turn: g.state.turnNumber, seenPending };
}
const install = (w) => w.g.choices.setChooser(createAiChooser(w.g.choices));
const decline = (pe) => (pe.options.includes('decline') ? 'decline' : pe.options[0]);

// 0. Sans répondeur : la partie se fige (reproduit le défaut, garde-fou du test)
{ const w = world({ ai: { battlefield: [{ name: 'Mana Vault', id: 'mv', tapped: true }] } }); const r = drive(w, 9); assert.equal(r.stuck, true, 'sans répondeur IA : la partie se fige à l\'entretien de l\'IA'); }
// 1. Avec le répondeur : la partie avance ; Mana Vault reste engagée (l'IA ne paie pas {4} à son entretien : réserve vide)
{ const w = world({ ai: { battlefield: [{ name: 'Mana Vault', id: 'mv', tapped: true }] } }); install(w); const r = drive(w, 9); assert.equal(r.stuck, false, 'la partie avance'); assert.ok(r.turn >= 9); assert.equal(w.get('mv').tapped, true); }
// 2. Worms of the Earth : à l'entretien de l'IA, l'IA refuse automatiquement ; le joueur humain est ensuite interrogé (choix `player`, résolu par l'interface)
{ const w = world({ player: { battlefield: [{ name: 'Worms of the Earth', id: 'wm' }, 'Island', 'Island'] } }); install(w);
  const r = drive(w, 9, { humanAnswer: decline }); assert.equal(r.stuck, false, 'la partie avance malgré Worms'); assert.ok(r.seenPending.includes('player:wormsOfTheEarth'), 'le joueur humain est interrogé : ' + JSON.stringify([...new Set(r.seenPending)]));
  assert.ok(!r.seenPending.includes('ai:wormsOfTheEarth'), 'aucun choix IA ne reste en attente'); assert.ok(w.find('wm'), 'Worms reste (tous refusent)'); }
// 3. Erosion sur un terrain de l'IA : l'IA PAIE 1 PV (ou {1}) plutôt que de laisser détruire son terrain
{ const w = world({ ai: { battlefield: [{ name: 'Island', id: 'isl' }] } }); w.cast('Erosion', { on: 'isl', as: 'er' }); install(w); const life = w.g.state.ai.life; const r = drive(w, 9); assert.equal(r.stuck, false);
  assert.ok(w.find('isl'), 'le terrain de l\'IA est conservé'); assert.ok(w.g.state.ai.life < life, `l'IA a payé de la vie (${life} → ${w.g.state.ai.life})`); }
// 4. Les choix du JOUEUR HUMAIN ne sont jamais résolus par le répondeur IA
{ const w = world({ player: { battlefield: [{ name: 'Island', id: 'isl' }] } }); w.cast('Erosion', { on: 'isl', as: 'er' }); install(w);
  const g = w.g; let guard = 0; while (g.state.phase !== 'upkeep' || g.state.activePlayer !== 'player' || g.state.turnNumber < 7) { if (guard++ > 200) break; let k = 0; while (g.stack.size && k++ < 10 && !g.choices.getPending()) { const h = g.state.priorityHolder || g.state.activePlayer; g.dispatch('passPriority', {}, h); } if (!g.stack.size && !g.choices.getPending()) g.turnManager.nextPhase(); if (g.choices.getPending()) break; }
  for (let k = 0; k < 10 && g.stack.size && !g.choices.getPending(); k++) g.dispatch('passPriority', {}, g.state.priorityHolder || g.state.activePlayer); // le déclencheur se résout
  const pe = g.choices.getPending(); assert.ok(pe && pe.controller === 'player' && pe.type === 'erosion', 'le choix du joueur humain reste en attente pour l\'interface : ' + JSON.stringify(pe && { c: pe.controller, t: pe.type })); }
// 5. Le répondeur ne répond QU'AUX choix de l'IA et renvoie toujours une option valide
{ const w = world({}); const ch = createAiChooser(w.g.choices);
  assert.equal(ch({ controller: 'player', options: ['a', 'b'], min: 1, max: 1 }), null, 'jamais pour le joueur humain');
  assert.equal(ch({ controller: 'ai', type: 'erosion', options: ['pay-life', 'decline'], min: 1, max: 1, defaultValue: 'decline' }), 'pay-life', 'préférence IA : payer plutôt que perdre son terrain');
  assert.equal(ch({ controller: 'ai', type: 'wormsOfTheEarth', options: ['sacrifice', 'damage', 'decline'], min: 1, max: 1, defaultValue: 'decline' }), 'decline');
  assert.equal(ch({ controller: 'ai', type: 'inconnu', options: ['x', 'y'], min: 1, max: 1 }), 'x', 'sans préférence ni défaut : première option');
  assert.equal(ch({ controller: 'ai', type: 'inconnu', options: ['x', 'y'], min: 1, max: 1, defaultValue: 'y' }), 'y', 'sans préférence : la valeur par défaut du choix prime sur la première option');
  assert.deepEqual(ch({ controller: 'ai', type: 'inconnu', options: ['x', 'y'], min: 0, max: 2, defaultValue: [] }), [], 'choix facultatif : la sélection vide est valide'); }
// 6. L'application installe ce répondeur
{ const src = fs.readFileSync(new URL('../src/app/ai-controller.js', import.meta.url), 'utf8'); assert.ok(/setChooser\?*\.?\(\s*createAiChooser\(/.test(src), 'installAIController installe createAiChooser'); }
console.log('OK V12.76 G40 : les choix dont le contrôleur est l\'IA sont résolus par un répondeur IA (plus de gel en jeu réel) ; les choix du joueur humain restent à l\'interface.');
