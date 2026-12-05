// V12.76 (G37) — Relevé du § 4 (lot 4), Oracle vérifié sur le web (Scryfall, Gatherer) :
//  · Erosion : « à l'entretien du contrôleur du terrain enchanté, DÉTRUISEZ ce terrain, SAUF SI ce joueur paie {1} ou 1 PV »
//    (la base faisait seulement perdre 1 PV, sans choix et sans jamais détruire le terrain) ;
//  · Worms of the Earth : « les joueurs ne peuvent pas jouer de terrains ; les terrains ne peuvent pas entrer sur le champ de bataille ;
//    à chaque entretien, tout joueur peut sacrifier deux terrains ou subir 5 blessures de Worms ; si un joueur le fait, détruisez Worms »
//    (la base n'avait que « ne peuvent pas jouer de terrains »).
import assert from 'node:assert/strict';
import { world, cardOf } from './lib/scenario.mjs';

const M = (o) => ({ C: 0, W: 0, U: 0, B: 0, R: 0, G: 0, ...o });
const total = (m) => Object.values(m).reduce((a, b) => a + b, 0);
// Entretien du joueur `side`, puis réserve de mana posée APRÈS (la réserve se vide à chaque changement de phase)
const upkeep = (w, side, m = {}) => { w.phase('upkeep', { turn: side }); w.g.state.player.mana = M(m); };
// Répond au choix en attente par la première option de `wants` qui est offerte ; sinon « decline » ; renvoie les options vues
function answer(w, wants) { const seen = []; w.settle(() => { const pe = w.g.choices.getPending(); const o = pe?.options || []; seen.push(o); return wants.find((x) => o.includes(x)) ?? (o.includes('decline') ? 'decline' : o[0]); }); return seen; }
const landsOf = (w, side) => w.g.state[side].battlefield.filter((p) => /Land/.test(p.type));


// Worms se déclenche à CHAQUE entretien, y compris celui de l'adversaire que le harnais traverse pour revenir au joueur : on pose donc Worms
// seulement après l'entretien adverse, puis on joue celui du joueur (le déclencheur reste alors sur la pile pour la réponse du test).
function wormsAtPlayerUpkeep(w, m = {}) { w.phase('upkeep', { turn: 'ai' }); w.place('player', 'battlefield', { name: 'Worms of the Earth', id: 'wm' }); w.phase('upkeep', { turn: 'player' }); w.g.state.player.mana = M(m); }

// ── Erosion ────────────────────────────────────────────────────────────────────────────────────────────────
function erosionWorld() { const w = world({ player: { battlefield: [{ name: 'Island', id: 'isl' }] } }); w.cast('Erosion', { on: 'isl', as: 'er' }); return w; }
{ // payer {1} : le terrain reste, la mana est dépensée, aucun PV perdu
  const w = erosionWorld(); upkeep(w, 'player', { C: 1 }); const l0 = w.g.state.player.life; const seen = answer(w, ['pay-mana']);
  assert.ok(seen.flat().includes('pay-mana') && seen.flat().includes('pay-life') && seen.flat().includes('decline'), 'trois options offertes : ' + JSON.stringify(seen));
  assert.ok(w.find('isl') && w.find('er'), 'terrain et Aura restent'); assert.equal(total(w.g.state.player.mana), 0, '{1} dépensé'); assert.equal(w.g.state.player.life, l0);
}
{ // payer 1 PV : le terrain reste, la mana intacte
  const w = erosionWorld(); upkeep(w, 'player', { C: 1 }); const l0 = w.g.state.player.life; answer(w, ['pay-life']);
  assert.ok(w.find('isl')); assert.equal(w.g.state.player.life, l0 - 1, '1 PV payé'); assert.equal(total(w.g.state.player.mana), 1, 'mana intacte');
}
{ // ne rien payer : le terrain est détruit, l'Aura tombe
  const w = erosionWorld(); upkeep(w, 'player', {}); const l0 = w.g.state.player.life; answer(w, ['decline']);
  assert.ok(!w.find('isl'), 'terrain détruit'); assert.ok(!w.find('er'), 'Erosion au cimetière'); assert.equal(w.g.state.player.life, l0);
}
{ // sans mana : « payer {1} » n'est pas proposé
  const w = erosionWorld(); upkeep(w, 'player', {}); const seen = answer(w, ['pay-life']); assert.ok(!seen.flat().includes('pay-mana'), 'pas de paiement de mana sans mana : ' + JSON.stringify(seen)); assert.ok(w.find('isl'));
}
{ // seulement à l'entretien du contrôleur du TERRAIN : rien à l'entretien de l'adversaire
  const w = erosionWorld(); w.phase('upkeep', { turn: 'ai' }); const pe = w.g.choices.getPending(); w.settle(); assert.ok(!pe, 'aucun choix à l\'entretien adverse'); assert.ok(w.find('isl'));
}

// ── Worms of the Earth ─────────────────────────────────────────────────────────────────────────────────────
{ // les terrains ne peuvent pas être jouées NI entrer sur le champ de bataille
  const w = world({ player: { hand: ['Island'] } }); w.cast('Worms of the Earth', { as: 'wm' }); w.phase('main1', { turn: 'player' });
  const card = w.g.state.player.hand.find((c) => c.name === 'Island'); assert.throws(() => w.g.action('playLand', { card, controller: 'player' }), /terrain/i);
  const before = landsOf(w, 'player').length; const res = w.g.engine.zoneManager.enterBattlefield(card, 'player', { controller: 'player', reason: 'effect' });
  assert.ok(!res, 'enterBattlefield refuse un terrain'); assert.equal(landsOf(w, 'player').length, before); assert.ok(w.g.state.player.hand.some((c) => c.uid === card.uid), 'le terrain reste où il est');
  // un non-terrain entre normalement
  const bears = { ...structuredClone(cardOf('Grizzly Bears')), uid: 'gb9', owner: 'player', controller: 'player' }; w.g.state.player.hand.push(bears);
  assert.ok(w.g.engine.zoneManager.enterBattlefield(bears, 'player', { controller: 'player', reason: 'effect' }), 'une créature entre normalement');
}
{ // à l'entretien : sacrifier deux terrains détruit Worms
  const w = world({ player: { battlefield: ['Island', 'Island', 'Island'] } }); wormsAtPlayerUpkeep(w);
  const seen = answer(w, ['sacrifice']); assert.ok(seen.flat().includes('sacrifice') && seen.flat().includes('damage') && seen.flat().includes('decline'), JSON.stringify(seen));
  assert.ok(!w.find('wm'), 'Worms détruit'); assert.equal(landsOf(w, 'player').length, 1, 'deux terrains sacrifiés');
}
{ // avec moins de deux terrains : « sacrifier » n'est pas offert
  const w = world({ player: { battlefield: ['Island'] } }); wormsAtPlayerUpkeep(w); const seen = answer(w, ['decline']);
  assert.ok(!seen.flat().includes('sacrifice'), 'un seul terrain : pas de sacrifice : ' + JSON.stringify(seen)); assert.ok(w.find('wm'), 'Worms reste'); assert.equal(landsOf(w, 'player').length, 1);
}
{ // 5 blessures de Worms à soi-même détruisent Worms
  const w = world({}); wormsAtPlayerUpkeep(w); const l0 = w.g.state.player.life; answer(w, ['damage']);
  assert.ok(!w.find('wm'), 'Worms détruit'); assert.equal(w.g.state.player.life, l0 - 5, '5 blessures');
}
{ // « tout joueur » : à l'entretien de l'ADVERSAIRE, le joueur peut aussi payer (sacrifice de ses terrains)
  const w = world({ player: { battlefield: ['Island', 'Island'] } }); w.cast('Worms of the Earth', { as: 'wm' }); w.phase('upkeep', { turn: 'ai' });
  const seen = answer(w, ['sacrifice']); assert.ok(!w.find('wm'), 'Worms détruit à l\'entretien adverse (choix du joueur) ; options vues ' + JSON.stringify(seen)); assert.equal(landsOf(w, 'player').length, 0);
}
{ // tous refusent : Worms reste, rien n'est perdu
  const w = world({ player: { battlefield: ['Island', 'Island'] } }); wormsAtPlayerUpkeep(w); const l0 = w.g.state.player.life; answer(w, ['decline']);
  assert.ok(w.find('wm')); assert.equal(landsOf(w, 'player').length, 2); assert.equal(w.g.state.player.life, l0);
}
console.log('OK V12.76 G37 : Erosion (payer {1} ou 1 PV sinon terrain détruit) ; Worms of the Earth (terrains interdits d\'entrée, sacrifice de deux terrains ou 5 blessures par tout joueur à chaque entretien).');
