// V12.76 (G35) — Relevé du § 4 (lot 2), cartes de mana :
//  · Mana Vault / Basalt Monolith : « {T} : ajoutez {C}{C}{C} » échouait par la voie « capacité activée » (celle de l'interface :
//    clic sur le permanent → fenêtre de capacité → activateAbility) avec « Mana produit invalide » ; seule la voie tapMana marchait ;
//  · Mox (5 cartes) : l'interface ne tapait le mana que des TERRAINS — un clic sur un Mox ne faisait rien pour le joueur humain.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { world } from './lib/scenario.mjs';

const mana = (o) => ({ C: 0, W: 0, U: 0, B: 0, R: 0, G: 0, ...o });
const total = (m) => Object.values(m).reduce((a, b) => a + b, 0);

// ── 1. Voie « capacité activée » (celle de l'interface) ───────────────────────────────────────────────────────
// Parcours EXACT de l'interface : getAbilityOptions (capacités LÉGALES seulement) → l'utilisateur choisit une option → activateAbility.
// Basalt Monolith : « {3} : dégagez » est illégale tant qu'il est dégagé ; la seule option affichée (position 0) doit tout de même viser
// la capacité de mana, pas la 1re de la liste complète.
const viaUi = (w, id, which = 0) => { const opts = w.g.getAbilityOptions(w.get(id), 'player'); const o = opts[which]; assert.ok(o, 'option proposée');
  w.g.dispatch('ACTIVATE_ABILITY', { permanent: w.get(id), abilityIndex: o.index ?? which }, 'player'); w.settle(); return opts; };
for (const name of ['Mana Vault', 'Basalt Monolith']) {
  const w = world({ player: { battlefield: [{ name, id: 'src' }] } });
  const opts = viaUi(w, 'src');
  assert.equal(opts.length, 1, `${name} : une seule option légale affichée`);
  assert.deepEqual(w.g.state.player.mana, mana({ C: 3 }), `${name} : {C}{C}{C} par la capacité activée (voie de l'interface)`);
  assert.ok(w.get('src').tapped, `${name} : engagé`);
  assert.equal(w.g.getAbilityOptions(w.get('src'), 'player').filter((o) => o.manaAbility).length, 0, `${name} : plus de capacité de mana proposée une fois engagé`);
}
{ // Basalt Monolith engagé avec {3} en réserve : « {3} : dégagez » devient l'option affichée et fonctionne (indice ≠ position)
  const w = world({ player: { battlefield: [{ name: 'Basalt Monolith', id: 'bm', tapped: true }] } }); w.g.state.player.mana = mana({ C: 3 });
  const opts = w.g.getAbilityOptions(w.get('bm'), 'player'); assert.equal(opts.length, 1); assert.equal(opts[0].effect?.type, 'untapSelf');
  w.g.dispatch('ACTIVATE_ABILITY', { permanent: w.get('bm'), abilityIndex: opts[0].index }, 'player'); w.settle();
  assert.equal(w.get('bm').tapped, false, '{3} payés : dégagé'); assert.equal(total(w.g.state.player.mana), 0);
}
{ // l'interface transmet l'indice RÉEL de la capacité (`ability.index`), pas sa position dans la liste filtrée
  const ui = fs.readFileSync(new URL('../src/ui/game-ui.js', import.meta.url), 'utf8');
  assert.ok(/abilityIndex:\s*ability\.index\s*\?\?\s*index/.test(ui), 'pendingAbilitySelection utilise ability.index');
  assert.equal((ui.match(/abilityIndex:\s*ability\.index\s*\?\?\s*index/g) || []).length, 2, 'avec ou sans cible');
}
{ // la voie tapMana (déjà correcte) donne le même résultat — garde-fou
  const w = world({ player: { battlefield: [{ name: 'Mana Vault', id: 'mv' }] } });
  w.g.action('tapMana', { permanent: w.get('mv'), controller: 'player' });
  assert.deepEqual(w.g.state.player.mana, mana({ C: 3 }));
}
// Black Lotus et Birds of Paradise (couleur choisie) : non régression de la voie activée
{
  const w = world({ player: { battlefield: [{ name: 'Black Lotus', id: 'bl' }] } }); w.step({ activate: 'bl' }); w.settle(() => 'R');
  assert.deepEqual(w.g.state.player.mana, mana({ R: 3 })); assert.ok(!w.find('bl'), 'Black Lotus sacrifié');
}
{
  const w = world({ player: { battlefield: [{ name: 'Birds of Paradise', id: 'bp' }] } }); w.step({ activate: 'bp' }); w.settle(() => 'U');
  assert.deepEqual(w.g.state.player.mana, mana({ U: 1 }));
}

// ── 2. Les cinq Moxen : le moteur donne la bonne couleur… ──────────────────────────────────────────────────────
for (const [name, color] of [['Mox Pearl', 'W'], ['Mox Sapphire', 'U'], ['Mox Jet', 'B'], ['Mox Ruby', 'R'], ['Mox Emerald', 'G']]) {
  const w = world({ player: { battlefield: [{ name, id: 'mox' }] } });
  w.g.action('tapMana', { permanent: w.get('mox'), controller: 'player' });
  assert.deepEqual(w.g.state.player.mana, mana({ [color]: 1 }), `${name} → {${color}}`); assert.ok(w.get('mox').tapped);
}
// … et l'interface DÉCLENCHE ce chemin pour un permanent non-terrain à `produces` (clic sur un Mox, sans capacité activée listée)
{
  const ui = fs.readFileSync(new URL('../src/ui/game-ui.js', import.meta.url), 'utf8');
  const line = ui.split('\n').find((l) => l.includes("action:'tapMana'") && l.includes("controller:'player'"));
  assert.ok(line, 'branche tapMana de l\'interface trouvée');
  assert.ok(/p\.produces/.test(line), 'la branche tapMana de l\'interface accepte aussi les permanents à `produces` (Moxen), pas seulement les terrains');
  const w = world({ player: { battlefield: [{ name: 'Mox Emerald', id: 'm' }] } });
  assert.deepEqual(w.g.getAbilityOptions(w.get('m'), 'player'), [], 'un Mox n\'a aucune capacité activée listée : seul le tap de mana direct le sert');
}

// ── 3. Mana Vault en vraie partie : reste engagée au dégagement, {4} à l'entretien la dégage ──────────────────────
function upkeep(w, side, m = {}) { w.phase('upkeep', { turn: side }); w.g.state[side].mana = mana(m); }
const answer = (w, want) => w.settle(() => { const o = w.g.choices.getPending()?.options || []; return o.includes(want) ? want : o[0]; });
{
  const w = world({ player: { battlefield: [{ name: 'Mana Vault', id: 'mv', tapped: true }] } });
  upkeep(w, 'player', { C: 4 }); assert.ok(w.get('mv').tapped, 'ne se dégage pas à l\'étape de dégagement'); answer(w, 'pay');
  assert.equal(w.get('mv').tapped, false, '{4} payés à l\'entretien : dégagée'); assert.equal(total(w.g.state.player.mana), 0, '{4} dépensés');
}
{
  const w = world({ player: { battlefield: [{ name: 'Mana Vault', id: 'mv', tapped: true }] } });
  upkeep(w, 'player', { C: 3 }); answer(w, 'pay'); assert.ok(w.get('mv').tapped, '3 manas ne suffisent pas');
}
console.log('OK V12.76 G35 : Mana Vault / Basalt Monolith ({C}{C}{C} par capacité activée), Moxen cliquables, {4} à l\'entretien en vraie partie.');
