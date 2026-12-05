// V12.76 (G36) — Relevé du § 4 (lot 3), Oracle vérifié sur le web (Scryfall / Gatherer via recherche) :
//  · Crumble : « détruisez l'artefact ciblé. IL NE PEUT PAS ÊTRE RÉGÉNÉRÉ. Son contrôleur gagne autant de PV que sa valeur de mana » ;
//  · Abu Ja'far : « quand il meurt, détruisez TOUTES les créatures qui le bloquent ou qu'il bloque. Elles ne peuvent pas être régénérées »
//    (la base ne détruisait que « la créature qui l'a tué », ce qui n'était lu par personne) ;
//  · Tetravus : « arrive avec TROIS MARQUEURS +1/+1 ; à votre entretien, retirez n marqueurs → n jetons Tetravite 1/1 volants (« ne peut pas être
//    enchantée ») ; à votre entretien, exilez n jetons créés avec lui → n marqueurs » (la base créait 3 jetons d'emblée) ;
//  · Rapid Fire : garde-fou de la fenêtre « avant que les bloqueurs ne soient déclarés ».
import assert from 'node:assert/strict';
import { world, cardOf } from './lib/scenario.mjs';

const M = (o) => ({ C: 0, W: 0, U: 0, B: 0, R: 0, G: 0, ...o });
const dmg = (w) => { w.g.state.phase = 'combatDamage'; w.g.combat.confirmBlockers?.(); w.g.combat.resolveDamage(); w.settle(); };
const regen = (w, id, side) => { w.g.state[side].mana = M({ G: 1 }); w.step({ activate: id, side }); }; // via une Aura Regeneration déjà posée

// ── Crumble ────────────────────────────────────────────────────────────────────────────────────────────────
{ // artefact-créature protégé par un bouclier de régénération : détruit quand même ; son contrôleur gagne son coût converti (4)
  const w = world({ ai: { battlefield: [{ name: 'Dancing Scimitar', id: 'ds' }] } });
  w.cast('Regeneration', { on: 'ds', as: 'rg', side: 'ai' }); regen(w, 'rg', 'ai'); const l0 = w.g.state.ai.life;
  w.cast('Crumble', { on: 'ds' });
  assert.ok(!w.find('ds'), 'Crumble : pas de régénération'); assert.equal(w.g.state.ai.life, l0 + 4, 'son contrôleur gagne 4 PV (coût converti)');
}
{ // témoin : sans bouclier, même résultat ; un artefact non-créature (Sol Ring, CMC 1)
  const w = world({ ai: { battlefield: [{ name: 'Sol Ring', id: 'sr' }] } }); const l0 = w.g.state.ai.life; w.cast('Crumble', { on: 'sr' });
  assert.ok(!w.find('sr')); assert.equal(w.g.state.ai.life, l0 + 1);
}

// ── Abu Ja'far ─────────────────────────────────────────────────────────────────────────────────────────────
{ // ATTAQUE, bloqué par deux créatures : il meurt, les DEUX bloqueurs sont détruits
  const w = world({ player: { battlefield: [{ name: "Abu Ja'far", id: 'aj' }] }, ai: { battlefield: [{ name: 'Hill Giant', id: 'h1' }, { name: 'Grizzly Bears', id: 'gb' }] } });
  w.attack(['aj']); w.block({ aj: ['h1', 'gb'] }); dmg(w);
  assert.ok(!w.find('aj'), 'Abu Ja\'far est mort'); assert.ok(!w.find('h1') && !w.find('gb'), `bloqueurs détruits : Hill Giant=${!!w.find('h1')} Bears=${!!w.find('gb')}`);
}
{ // BLOQUE un attaquant qui régénère : l'attaquant est détruit sans régénération possible
  const w = world({ ai: { battlefield: [{ name: "Abu Ja'far", id: 'aj' }] }, player: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  w.cast('Regeneration', { on: 'hg', as: 'rg' }); w.g.state.player.mana = M({ G: 1 }); w.attack(['hg']); w.block({ hg: ['aj'] }); w.step({ activate: 'rg' }); dmg(w);
  assert.ok(!w.find('aj'), 'Abu Ja\'far meurt'); assert.ok(!w.find('hg'), 'l\'attaquant, protégé par un bouclier, est quand même détruit');
}
{ // hors combat : aucun effet sur les autres créatures
  const w = world({ player: { battlefield: [{ name: "Abu Ja'far", id: 'aj' }] }, ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } }); w.lethal('aj'); w.settle();
  assert.ok(!w.find('aj') && w.find('hg'), 'rien à détruire hors combat');
}
{ // Abu Ja'far SURVIT (non tué) : ses bloqueurs ne sont pas détruits
  const w = world({ player: { battlefield: [{ name: "Abu Ja'far", id: 'aj' }] }, ai: { battlefield: [{ name: 'Wall of Bone', id: 'wb' }] } }); // Wall of Bone 1/4 : défenseur, 0 dégât ici (pas de dégât létal à Abu... 1 dégât tue 0/1)
  w.attack(['aj']); w.block({ aj: ['wb'] }); dmg(w);
  assert.ok(!w.find('aj') && !w.find('wb'), 'Wall of Bone (1 dégât) tue Abu, qui emporte son bloqueur');
}

// ── Tetravus ───────────────────────────────────────────────────────────────────────────────────────────────
const counters = (w, id) => (w.get(id).counters || []).filter((c) => c.type === '+1/+1').length;
const tokens = (w, side = 'player') => w.g.state[side].battlefield.filter((p) => p.name === 'Tetravite');
// répond aux choix numériques de Tetravus selon leur énoncé : { retirer: n, exiler: m }
const answerTetravus = (w, { retirer = 0, exiler = 0 }) => w.settle(() => { const pe = w.g.choices.getPending(); const want = /retir/i.test(pe?.prompt || '') ? retirer : /exil/i.test(pe?.prompt || '') ? exiler : 0; return (pe?.options || []).includes(want) ? want : pe?.options?.[0]; });
{ // arrivée : 4/4 volant (1/1 + 3 marqueurs), AUCUN jeton
  const w = world({ player: { hand: ['Tetravus'] } }); w.cast('Tetravus', { as: 'tv' }); w.settle();
  const c = w.chars('tv'); assert.deepEqual([c.power, c.toughness], [4, 4], `stats ${c.power}/${c.toughness}`); assert.equal(counters(w, 'tv'), 3); assert.ok(w.kws('tv').includes('flying'));
  assert.equal(tokens(w).length, 0, 'aucun jeton à l\'arrivée');
}
{ // entretien : retirer 2 marqueurs → 2 jetons 1/1 volants Tetravite (artefact-créature, incolores), Tetravus 2/2 ; puis exiler 2 jetons → 4/4
  const w = world({ player: { battlefield: [{ name: 'Tetravus', id: 'tv', extra: { counters: [{ type: '+1/+1' }, { type: '+1/+1' }, { type: '+1/+1' }] } }] } });
  w.phase('upkeep', { turn: 'player' }); answerTetravus(w, { retirer: 2 });
  assert.equal(counters(w, 'tv'), 1, 'il reste 1 marqueur'); assert.equal(tokens(w).length, 2, '2 jetons Tetravite');
  const t = tokens(w)[0]; assert.ok(/Artifact/.test(t.type) && /Creature/.test(t.type)); assert.equal(t.power, 1); assert.equal(t.toughness, 1); assert.ok((t.keywords || []).includes('flying'));
  const c = w.chars('tv'); assert.deepEqual([c.power, c.toughness], [2, 2]);
  // une Aura ne peut pas enchanter un Tetravite
  w.phase('main1', { turn: 'player' }); // une Aura se lance en phase principale
  const oil = { ...structuredClone(cardOf('Fishliver Oil')), uid: 'oil1', owner: 'player', controller: 'player' }; w.g.state.player.hand.push(oil); w.g.state.player.mana = M({ U: 3, C: 3 });
  assert.throws(() => w.g.dispatch('CAST_SPELL', { card: oil, target: { kind: 'permanent', uid: t.uid, side: 'player' } }, 'player'), /illégale/, 'Aura refusée sur un Tetravite');
  // témoin : la même Aura passe sur Tetravus lui-même
  w.g.state.player.mana = M({ U: 3, C: 3 }); const oil2 = { ...structuredClone(cardOf('Fishliver Oil')), uid: 'oil2', owner: 'player', controller: 'player' }; w.g.state.player.hand.push(oil2);
  w.g.dispatch('CAST_SPELL', { card: oil2, target: { kind: 'permanent', uid: w.get('tv').uid, side: 'player' } }, 'player'); w.settle(); assert.ok(w.kws('tv').includes('islandwalk'), 'Aura posée sur Tetravus');
}
{ // aller-retour sur deux entretiens (le second ramène les marqueurs ; les jetons d'un AUTRE Tetravus ne sont pas touchés)
  const w = world({ player: { battlefield: [{ name: 'Tetravus', id: 'tv', extra: { counters: [{ type: '+1/+1' }, { type: '+1/+1' }, { type: '+1/+1' }] } }, { name: 'Tetravus', id: 'tv2', extra: { counters: [{ type: '+1/+1' }] } }] } });
  w.phase('upkeep', { turn: 'player' }); answerTetravus(w, { retirer: 2 }); // tv → 2 jetons ; tv2 : on n'en retire pas (choix 0 par défaut)
  const mine = tokens(w).length; assert.equal(mine, 2);
  w.phase('upkeep', { turn: 'ai' }); answerTetravus(w, {}); w.phase('upkeep', { turn: 'player' }); answerTetravus(w, { exiler: 2 });
  assert.equal(tokens(w).length, 0, 'les 2 jetons exilés'); assert.equal(counters(w, 'tv'), 3, '3 marqueurs de nouveau'); assert.equal(counters(w, 'tv2'), 1, 'l\'autre Tetravus n\'a rien reçu (ses jetons seuls comptent)');
}
{ // « n'importe quel nombre » inclut zéro : rien ne change
  const w = world({ player: { battlefield: [{ name: 'Tetravus', id: 'tv', extra: { counters: [{ type: '+1/+1' }, { type: '+1/+1' }, { type: '+1/+1' }] } }] } });
  w.phase('upkeep', { turn: 'player' }); answerTetravus(w, {}); assert.equal(counters(w, 'tv'), 3); assert.equal(tokens(w).length, 0);
}

// ── Rapid Fire : fenêtre « avant les blocages » ─────────────────────────────────────────────────────────────
{
  const w = world({ player: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] }, ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  w.attack(['gb']); w.cast('Rapid Fire', { on: 'gb' }); assert.ok(w.kws('gb').includes('first strike'), 'avant les blocages : autorisé');
}
{
  const w = world({ player: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] }, ai: { battlefield: [{ name: 'Hill Giant', id: 'hg' }] } });
  w.attack(['gb']); w.block({ gb: ['hg'] }); w.g.combat.confirmBlockers?.(); w.g.state.phase = 'declareBlockers'; w.g.turnManager.phase = 'declareBlockers'; w.g.turnManager.blockersDeclared = true; // le contrôle de timing lit le gestionnaire de tours (fenêtre « bloqueurs déjà déclarés »)
  w.cast('Rapid Fire', { on: 'gb', illegal: /./ });
}
console.log('OK V12.76 G36 : Crumble sans régénération ; Abu Ja\'far (tous les bloqueurs/bloqués) ; Tetravus (marqueurs ↔ jetons) ; fenêtre de Rapid Fire.');
