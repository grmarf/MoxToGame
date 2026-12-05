// V12.76 (G38) — Relevé du § 4 (lot 5, dernier), Oracle vérifié sur le web (Scryfall, Gatherer, Gatherer-archives) :
//  · Order of Leitbur / Order of the Ebon Hand / Whirling Dervish : mot-clé générique `protection` SANS couleur → aucune protection ;
//  · Necropolis : « exilez une carte créature de votre cimetière : mettez X marqueurs +0/+1 sur lui (X = valeur de mana) » (la base : force variable) ;
//  · Goblin Flotilla : « au début de chaque combat, à moins que vous ne payiez {R}, chaque fois qu'il bloque ou est bloqué par une créature ce combat,
//    cette créature gagne l'initiative jusqu'à la fin du tour » (la base : « {R} : +1/+1 ») ;
//  · Merseine : trois marqueurs « net », la créature enchantée ne se dégage pas tant qu'il en reste, son contrôleur peut payer son coût de mana pour en
//    retirer un à tout moment (la base : « ne peut pas attaquer »).
import assert from 'node:assert/strict';
import { world } from './lib/scenario.mjs';

const M = (o) => ({ C: 0, W: 0, U: 0, B: 0, R: 0, G: 0, ...o });
const total = (m) => Object.values(m).reduce((a, b) => a + b, 0);
const count = (p, type) => (p.counters || []).filter((c) => c.type === type).length;

// ── Protection (mot-clé coloré manquant) ────────────────────────────────────────────────────────────────────
{ const w = world({ ai: { battlefield: [{ name: 'Order of Leitbur', id: 'o' }] } }); w.cast('Terror', { on: 'o', illegal: /illégale/ }); assert.ok(w.find('o'));
  w.cast('Swords to Plowshares', { on: 'o' }); assert.ok(!w.find('o'), 'Leitbur : seule la protection contre le NOIR'); }
{ const w = world({ ai: { battlefield: [{ name: 'Order of the Ebon Hand', id: 'o' }] } }); w.cast('Swords to Plowshares', { on: 'o', illegal: /illégale/ }); assert.ok(w.find('o'));
  w.cast('Lightning Bolt', { on: 'o' }); assert.ok(!w.find('o'), 'Ebon Hand : seule la protection contre le BLANC'); }
{ const w = world({ ai: { battlefield: [{ name: 'Whirling Dervish', id: 'o' }] } }); w.cast('Terror', { on: 'o', illegal: /illégale/ }); assert.ok(w.find('o'));
  w.cast('Lightning Bolt', { on: 'o' }); assert.ok(!w.find('o')); }

// ── Necropolis ─────────────────────────────────────────────────────────────────────────────────────────────
{ const w = world({ player: { battlefield: [{ name: 'Necropolis', id: 'np' }], graveyard: ['Lightning Bolt'] } });
  const c = w.chars('np'); assert.deepEqual([c.power, c.toughness], [0, 1], 'base 0/1 : plus de force variable'); assert.ok(w.kws('np').includes('defender'));
  w.step({ activate: 'np', illegal: /./ }); // aucune carte créature au cimetière (un éclair n'en est pas une)
  w.place('player', 'graveyard', 'Hill Giant'); w.place('player', 'graveyard', 'Grizzly Bears');
  const c1 = w.chars('np'); assert.deepEqual([c1.power, c1.toughness], [0, 1], 'des créatures au cimetière ne donnent plus de force');
  w.step({ activate: 'np' }); w.settle();
  const k = count(w.get('np'), '+0/+1'); assert.ok(k === 4 || k === 2, `X = valeur de mana de la carte exilée (Hill Giant 4 ou Grizzly Bears 2) : ${k}`);
  const c2 = w.chars('np'); assert.deepEqual([c2.power, c2.toughness], [0, 1 + k]); assert.equal(c2.power, 0, 'la force reste 0');
  const gy = w.g.state.player.graveyard.map((x) => x.name); assert.equal(gy.filter((n) => n === 'Hill Giant' || n === 'Grizzly Bears').length, 1, 'une créature exilée du cimetière'); assert.ok(gy.includes('Lightning Bolt'));
  assert.ok((w.g.state.player.exile || []).length === 1, 'la carte est exilée');
  w.step({ activate: 'np' }); w.settle(); assert.equal(count(w.get('np'), '+0/+1'), 6, 'les marqueurs s\'additionnent (4 + 2)'); assert.deepEqual(w.g.state.player.graveyard.map((x) => x.name), ['Lightning Bolt']);
  w.step({ activate: 'np', illegal: /./ }); }

// ── Goblin Flotilla ────────────────────────────────────────────────────────────────────────────────────────
const answer = (w, wants) => w.settle(() => { const o = w.g.choices.getPending()?.options || []; return wants.find((x) => o.includes(x)) ?? o[0]; });
const flotillaWorld = () => world({ player: { battlefield: [{ name: 'Goblin Flotilla', id: 'gf' }] }, ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
{ const w = flotillaWorld(); assert.ok(w.kws('gf').includes('islandwalk')); assert.equal(w.g.getAbilityOptions(w.get('gf'), 'player').length, 0, 'plus de « {R} : +1/+1 »'); }
{ // attaque, rien payé : le bloqueur gagne l'initiative
  const w = flotillaWorld(); w.phase('combatBegin', { turn: 'player' }); w.g.state.player.mana = M({}); answer(w, ['decline']);
  w.attack(['gf']); w.block({ gf: ['hg'] }); w.g.combat.confirmBlockers?.(); w.settle(); assert.ok(w.kws('hg').includes('first strike'), 'le bloqueur de Flotilla gagne l\'initiative'); assert.ok(!w.kws('gf').includes('first strike'), 'pas Flotilla'); }
{ // attaque, {R} payé : personne n'a l'initiative
  const w = flotillaWorld(); w.phase('combatBegin', { turn: 'player' }); w.g.state.player.mana = M({ R: 1 }); answer(w, ['pay']); assert.equal(total(w.g.state.player.mana), 0, '{R} dépensé');
  w.attack(['gf']); w.block({ gf: ['hg'] }); w.g.combat.confirmBlockers?.(); w.settle(); assert.ok(!w.kws('hg').includes('first strike'), '{R} payé : pas d\'initiative'); }
{ // Flotilla BLOQUE l'attaquant adverse (début de combat de l'adversaire) : l'attaquant gagne l'initiative si {R} non payé
  const w = flotillaWorld(); w.phase('combatBegin', { turn: 'ai' }); w.g.state.player.mana = M({}); answer(w, ['decline']);
  w.attack(['hg'], 'ai'); w.block({ hg: ['gf'] }); w.g.combat.confirmBlockers?.(); w.settle(); assert.ok(w.kws('hg').includes('first strike'), 'l\'attaquant bloqué par Flotilla gagne l\'initiative'); }
{ // une créature qui ne combat pas avec Flotilla n'a rien
  const w = world({ player: { battlefield: [{ name: 'Goblin Flotilla', id: 'gf' }] }, ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }, { name: 'Grizzly Bears', id: 'gb' }] } });
  w.phase('combatBegin', { turn: 'player' }); answer(w, ['decline']); w.attack(['gf']); w.block({ gf: ['hg'] }); w.g.combat.confirmBlockers?.(); w.settle(); assert.ok(!w.kws('gb').includes('first strike')); }

// ── Merseine ───────────────────────────────────────────────────────────────────────────────────────────────
{ const w = world({ ai: { battlefield: [{ name: 'Hill Giant', id: 'hg', tapped: true }] } }); w.cast('Merseine', { on: 'hg', as: 'ms' }); w.settle();
  assert.equal(count(w.get('ms'), 'net'), 3, 'trois marqueurs net'); assert.equal(w.get('hg').tapped, true);
  // la créature enchantée PEUT attaquer (la base disait le contraire) : on vérifie le verrou de dégagement
  w.phase('upkeep', { turn: 'ai' }); assert.equal(w.get('hg').tapped, true, 'ne se dégage pas tant que Merseine a un marqueur');
  // l'Aura ne propose pas l'ability à SON contrôleur (le joueur) ; la créature l'offre à son contrôleur (l'IA)
  w.g.state.player.mana = M({ R: 5, C: 5 }); // mana largement suffisante : seule la règle « contrôleur de la créature » doit refuser
  assert.equal(w.g.getAbilityOptions(w.get('hg'), 'player').filter((a) => a.effect?.type === 'merseineRemoveNet').length, 0, 'seul le contrôleur de la créature enchantée peut payer');
  w.g.state.player.mana = M({});
  const opts = () => w.g.getAbilityOptions(w.get('hg'), 'ai').filter((a) => a.effect?.type === 'merseineRemoveNet');
  w.g.state.ai.mana = M({ R: 1, C: 3 }); assert.equal(opts().length, 1, 'le contrôleur de la créature peut payer (coût {3}{R} couvert)');
  { // voie d'activation directe : l'autre joueur (qui a la mana) ne peut PAS payer pour la créature adverse
    const idx = opts()[0].index; w.g.state.player.mana = M({ R: 5, C: 5 }); const before = count(w.get('ms'), 'net');
    assert.throws(() => w.g.dispatch('ACTIVATE_ABILITY', { permanent: w.get('hg'), abilityIndex: idx }, 'player'), /./, 'refusé à l\'autre joueur');
    assert.equal(count(w.get('ms'), 'net'), before, 'aucun marqueur retiré'); assert.equal(total(w.g.state.player.mana), 10, 'rien payé'); w.g.state.player.mana = M({}); }
  // coût = coût de mana de la créature ({3}{R}) : refusé sans mana, accepté avec
  w.g.state.ai.mana = M({ R: 1 }); assert.equal(opts().length, 0, 'mana insuffisante : non proposé');
  for (let i = 0; i < 3; i++) { w.g.state.ai.mana = M({ R: 1, C: 3 }); const o = opts()[0]; assert.ok(o, `paiement n°${i + 1} proposé`); w.g.dispatch('ACTIVATE_ABILITY', { permanent: w.get('hg'), abilityIndex: o.index }, 'ai'); w.settle();
    assert.equal(count(w.get('ms'), 'net'), 2 - i, `reste ${2 - i} marqueur(s)`); assert.equal(total(w.g.state.ai.mana), 0, 'coût payé'); }
  assert.ok(w.find('ms'), 'l\'Aura reste en jeu à zéro marqueur'); assert.equal(opts().length, 0, 'plus de marqueur : plus rien à retirer');
  w.nextTurn(); w.phase('upkeep', { turn: 'ai' }); assert.equal(w.get('hg').tapped, false, 'plus de marqueur : se dégage normalement'); }
{ // à tout moment : même pendant le tour de l'adversaire, et tant qu'il reste un marqueur la créature reste engagée
  const w = world({ ai: { battlefield: [{ name: 'Hill Giant', id: 'hg', tapped: true }] } }); w.cast('Merseine', { on: 'hg', as: 'ms' }); w.settle();
  w.phase('upkeep', { turn: 'ai' }); w.g.state.ai.mana = M({ R: 1, C: 3 }); const o = w.g.getAbilityOptions(w.get('hg'), 'ai').find((a) => a.effect?.type === 'merseineRemoveNet'); w.g.dispatch('ACTIVATE_ABILITY', { permanent: w.get('hg'), abilityIndex: o.index }, 'ai'); w.settle();
  assert.equal(count(w.get('ms'), 'net'), 2); assert.equal(w.get('hg').tapped, true, 'encore verrouillée avec 2 marqueurs'); }
console.log('OK V12.76 G38 : protection (Order of Leitbur / Ebon Hand, Whirling Dervish) ; Necropolis (marqueurs +0/+1) ; Goblin Flotilla ({R} ou initiative aux bloqueurs) ; Merseine (marqueurs net).');
