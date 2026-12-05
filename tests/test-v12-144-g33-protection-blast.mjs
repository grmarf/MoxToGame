// V12.76 (G33) — Relevé du § 4 du rapport d'écarts (lot 1) :
//  1. la PROTECTION contre une couleur n'empêchait pas le CIBLAGE (Black Knight exilé par Swords to Plowshares) ;
//  2. Blue / Red Elemental Blast : « contrez un sort rouge/bleu OU détruisez un PERMANENT rouge/bleu » (un seul mode, créatures seulement).
import assert from 'node:assert/strict';
import { world, cardOf } from './lib/scenario.mjs';

const FULL = { C: 0, W: 0, U: 0, B: 0, R: 0, G: 0 };

// ── 1. Protection et ciblage ──────────────────────────────────────────────────────────────────────────────────
{
  const w = world({ ai: { battlefield: [{ name: 'Black Knight', id: 'bk' }] } });
  w.cast('Swords to Plowshares', { on: 'bk', illegal: /illégale/ });
  assert.ok(w.find('bk'), 'Black Knight reste en jeu (protection contre le blanc)');
  assert.equal(w.g.state.ai.life, 20, 'aucun gain de vie : le sort n\'a pas été lancé');
}
{
  const w = world({ ai: { battlefield: [{ name: 'White Knight', id: 'wk' }] } });
  w.cast('Terror', { on: 'wk', illegal: /illégale/ });
  assert.ok(w.find('wk'), 'White Knight reste en jeu (protection contre le noir)');
}
{ // témoin : une autre couleur passe (Lightning Bolt sur Black Knight 2/2) ; Swords sur White Knight passe aussi
  const w = world({ ai: { battlefield: [{ name: 'Black Knight', id: 'bk' }, { name: 'White Knight', id: 'wk' }] } });
  w.cast('Lightning Bolt', { on: 'bk' }); assert.ok(!w.find('bk'), 'Bolt rouge tue Black Knight');
  w.cast('Swords to Plowshares', { on: 'wk' }); assert.ok(!w.find('wk'), 'Swords blanc exile White Knight (protection contre le NOIR seulement)');
}
{ // la protection vaut aussi contre ses PROPRES sources
  const w = world({ player: { battlefield: [{ name: 'Black Knight', id: 'bk' }] } });
  w.cast('Swords to Plowshares', { on: 'bk', illegal: /illégale/ });
}
{ // protection donnée par une Aura (White Ward)
  const w = world({ ai: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] } });
  w.cast('White Ward', { on: 'gb', as: 'ward', side: 'ai' });
  w.cast('Swords to Plowshares', { on: 'gb', illegal: /illégale/ });
  w.cast('Terror', { on: 'gb' }); assert.ok(!w.find('gb'), 'une source d\'une autre couleur reste légale');
}
{ // sort d'Aura : on ne peut pas enchanter une créature protégée contre la couleur de l'Aura
  const w = world({ ai: { battlefield: [{ name: 'Black Knight', id: 'bk' }] } });
  w.cast('Holy Strength', { on: 'bk', illegal: /illégale/ });
}
{ // capacité activée : source = permanent bleu (Prodigal Sorcerer) contre créature protégée du bleu (Blue Ward)
  const w = world({ player: { battlefield: [{ name: 'Prodigal Sorcerer', id: 'ps' }] }, ai: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] } });
  w.cast('Blue Ward', { on: 'gb', as: 'ward', side: 'ai' });
  w.step({ activate: 'ps', on: 'gb', illegal: /illégale/ });
  assert.ok(!w.get('ps').tapped, 'le coût {T} n\'est pas payé si la cible est refusée');
}
{ // énumération (UI / IA) : la créature protégée n'est pas proposée
  const w = world({ ai: { battlefield: [{ name: 'Black Knight', id: 'bk' }, { name: 'Grizzly Bears', id: 'gb' }] } });
  const swords = { ...structuredClone(cardOf('Swords to Plowshares')), uid: 'sw1', owner: 'player', controller: 'player' };
  const names = w.g.targeting.validTargets('exile', 'player', [], swords.effect, swords).map((o) => o.name);
  assert.ok(names.includes('Grizzly Bears') && !names.includes('Black Knight'), 'cibles proposées : ' + names);
}

// ── 2. Blue / Red Elemental Blast ─────────────────────────────────────────────────────────────────────────────
const stackTop = (g) => g.stack.items[g.stack.items.length - 1];
function aiCastsOnStack(w, name, target, mana) {
  const card = { ...structuredClone(cardOf(name)), uid: `${name}@ai`, owner: 'ai', controller: 'ai' };
  w.g.state.ai.hand.push(card); w.g.state.ai.mana = { ...FULL, ...mana }; w.g.state.priorityHolder = 'ai';
  w.g.dispatch('CAST_SPELL', { card, target }, 'ai'); assert.ok(stackTop(w.g), `${name} est sur la pile`); return stackTop(w.g);
}
function blastOn(w, blast, color, target) {
  const c = { ...structuredClone(cardOf(blast)), uid: `${blast}@p`, owner: 'player', controller: 'player' };
  w.g.state.player.hand.push(c); w.g.state.player.mana = { ...FULL, [color]: 1 }; w.g.state.priorityHolder = 'player';
  w.g.dispatch('CAST_SPELL', { card: c, target }, 'player'); w.settle();
}
const blastRefused = (w, blast, color, target) => assert.throws(() => blastOn(w, blast, color, target), /illégale/, `${blast} : cible refusée`);

for (const [blast, mine, theirs, bolt] of [['Blue Elemental Blast', 'U', 'R', 'Lightning Bolt'], ['Red Elemental Blast', 'R', 'U', 'Ancestral Recall']]) {
  const enemyCreature = theirs === 'R' ? 'Fire Elemental' : 'Merfolk of the Pearl Trident';
  const enemyAura = theirs === 'R' ? 'Firebreathing' : 'Flight';
  { // mode « détruire » : une créature de la couleur
    const w = world({ ai: { battlefield: [{ name: enemyCreature, id: 'c' }] } }); blastOn(w, blast, mine, { kind: 'permanent', uid: w.get('c').uid, side: 'ai' });
    assert.ok(!w.find('c'), `${blast} : détruit la créature ${theirs}`);
  }
  { // « permanent » et non « créature » : une Aura de la couleur
    const w = world({ ai: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] } }); w.cast(enemyAura, { on: 'gb', as: 'aura', side: 'ai' }); assert.ok(w.find('aura'));
    blastOn(w, blast, mine, { kind: 'permanent', uid: w.get('aura').uid, side: 'ai' });
    assert.ok(!w.find('aura'), `${blast} : détruit un permanent ${theirs} qui n'est pas une créature`);
  }
  { // mauvaise couleur : refusée
    const w = world({ ai: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] } }); blastRefused(w, blast, mine, { kind: 'permanent', uid: w.get('gb').uid, side: 'ai' });
  }
  { // mode « contrer » : un sort de la couleur sur la pile
    const w = world({}); const item = aiCastsOnStack(w, bolt, { kind: 'player', side: 'player' }, { [theirs]: 1 });
    const lifeBefore = w.g.state.player.life, handBefore = w.g.state.player.hand.length;
    blastOn(w, blast, mine, { kind: 'stackItem', id: item.id });
    assert.equal(w.g.stack.size, 0, `${blast} : pile vide`); assert.equal(w.g.state.player.life, lifeBefore, `${blast} : ${bolt} contré, aucune blessure`);
    assert.ok(w.g.state.ai.graveyard.some((c) => c.name === bolt), `${bolt} contré va au cimetière`);
    assert.ok(w.g.state.player.graveyard.some((c) => c.name === blast), `${blast} au cimetière`); void handBefore;
  }
  { // contrer un sort d'une AUTRE couleur : refusé (Terror est noir)
    const w = world({ ai: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] }, player: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
    const item = aiCastsOnStack(w, 'Terror', { kind: 'permanent', uid: w.get('hg').uid, side: 'player' }, { B: 2 });
    blastRefused(w, blast, mine, { kind: 'stackItem', id: item.id });
  }
  { // énumération : permanents ET sorts de la couleur
    const w = world({ ai: { battlefield: [{ name: enemyCreature, id: 'c' }, { name: 'Grizzly Bears', id: 'gb' }] } });
    const item = aiCastsOnStack(w, bolt, { kind: 'player', side: 'player' }, { [theirs]: 1 });
    const b = { ...structuredClone(cardOf(blast)), uid: 'e1', owner: 'player', controller: 'player' };
    const opts = w.g.targeting.validTargets(b.effect.type, 'player', [], b.effect, b);
    assert.ok(opts.some((o) => o.name === enemyCreature) && !opts.some((o) => o.name === 'Grizzly Bears'), `${blast} : permanents proposés ` + opts.map((o) => o.name));
    assert.ok(opts.some((o) => o.id === item.id), `${blast} : le sort ${bolt} est proposé`);
  }
}
console.log('OK V12.76 G33 : protection contre une couleur au ciblage (sorts, Auras, capacités, énumération) ; Blue/Red Elemental Blast à deux modes (contrer un sort / détruire un permanent).');
