// V12.76 (G41) — Tests unitaires de l'énumération d'actions de l'environnement IA (src/ai/actions.js, mana-plan.js).
import assert from 'node:assert/strict';
import { world } from './lib/scenario.mjs';
import { priorityActions } from '../src/ai/actions.js';
import { planPayment, affordablePlan, reserveColorsOf } from '../src/ai/mana-plan.js';

const acts = (w, side = 'player', main = true) => priorityActions(w.g, side, { main, banned: new Set() });
const targetIds = (list, name) => list.filter((a) => a.kind === 'castSpell' && a.card.name === name).map((a) => a.targets[0]?.id);

// 1. Dégâts « n'importe quelle cible » : joueurs et CRÉATURES seulement (pas de terrains ni d'artefacts)
{ const w = world({ player: { hand: ['Lightning Bolt'], battlefield: ['Mountain', 'Mountain', { name: 'Sol Ring', id: 'sr' }, { name: 'Grizzly Bears', id: 'gb' }] }, ai: { battlefield: ['Island', { name: 'Hill Giant', id: 'hg' }, { name: 'Ornithopter', id: 'o' }] } });
  const ids = targetIds(acts(w), 'Lightning Bolt'); assert.ok(ids.includes('p:ai') && ids.includes('p:player'), 'les deux joueurs : ' + ids);
  assert.ok(ids.some((i) => /Hill Giant/.test(i)) && ids.some((i) => /Grizzly Bears/.test(i)), 'les créatures : ' + ids);
  assert.ok(!ids.some((i) => /Island|Mountain|Sol Ring/.test(i)), 'ni terrains ni artefacts non-créatures : ' + ids); assert.ok(ids.length <= 6, 'espace d\'actions borné'); }
// 2. Capacité à coût OBJET { mana, tap, sacrifice } (Aeolipile) : proposée si le mana existe, refusée sans, et exécutable sans refus du moteur
{ const w = world({ player: { battlefield: ['Mountain', { name: 'Aeolipile', id: 'ae' }] }, ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  const a = acts(w).filter((x) => x.kind === 'activateAbility' && x.card.name === 'Aeolipile'); assert.ok(a.length > 0, 'Aeolipile proposée avec une Montagne');
  const before = w.g.state.ai.life; a.find((x) => x.targets[0]?.id === 'p:ai').exec(); w.settle(); assert.equal(w.g.state.ai.life, before - 2, '2 blessures infligées (coût payé : mana + engagement + sacrifice)'); assert.ok(!w.find('ae'), 'Aeolipile sacrifiée'); }
{ const w = world({ player: { battlefield: [{ name: 'Aeolipile', id: 'ae' }] } }); assert.equal(acts(w).filter((x) => x.kind === 'activateAbility').length, 0, 'sans terrain : pas de capacité à {1}'); }
// 3. Paiement automatique : le générique est payé en ménageant les couleurs encore utiles en main
{ const w = world({ player: { hand: ['Terror', 'Lightning Bolt'], battlefield: ['Mountain', 'Swamp', 'Swamp'] } }); const terror = w.g.state.player.hand.find((c) => c.name === 'Terror');
  const reserve = reserveColorsOf(w.g, 'player', terror); assert.ok(reserve.has('R'), 'le rouge est réservé pour Lightning Bolt'); const plan = planPayment(w.g, 'player', terror.cost, { reserve });
  assert.deepEqual(plan.map((p) => p.perm.name).sort(), ['Swamp', 'Swamp'], 'Terror ({1}{B}) payé avec deux Marais, la Montagne est ménagée');
  const cast = acts(w).filter((a) => a.kind === 'castSpell' && a.card.name === 'Terror'); assert.equal(cast.length, 0, 'Terror sans cible légale (aucune créature) : non proposé'); }
{ const w = world({ player: { hand: ['Lightning Bolt'], battlefield: ['Island', 'Island'] } }); assert.equal(affordablePlan(w.g, 'player', w.g.state.player.hand[0]), null, 'Lightning Bolt ({R}) non abordable avec deux Îles'); }
// 4. Identifiants stables : deux parties construites de la même façon donnent les mêmes identifiants (aucun uid)
{ const mk = () => world({ player: { hand: ['Lightning Bolt'], battlefield: ['Mountain', { name: 'Grizzly Bears', id: 'gb' }] }, ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  const a = acts(mk()).map((x) => x.id); const b = acts(mk()).map((x) => x.id); assert.deepEqual(a, b); assert.ok(a.every((i) => !/#\d|card_/.test(i)), 'aucun uid dans les identifiants : ' + a.join(',')); }
// 5. Timing : un sort lent n'est pas proposé en réponse ; un éclair l'est
{ const w = world({ player: { hand: ['Lightning Bolt', 'Giant Growth', 'Hill Giant'], battlefield: ['Mountain', 'Mountain', 'Forest', 'Forest', 'Forest', { name: 'Grizzly Bears', id: 'gb' }] }, ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  const resp = acts(w, 'player', false).filter((a) => a.kind === 'castSpell').map((a) => a.card.name); assert.ok(resp.includes('Lightning Bolt'), 'instantané en réponse'); assert.ok(!resp.includes('Hill Giant'), 'une créature ne se lance pas en réponse'); }
console.log('OK V12.76 G41 : énumération d\'actions — cibles de dégâts, coûts objets, paiement automatique, identifiants stables, timing.');
