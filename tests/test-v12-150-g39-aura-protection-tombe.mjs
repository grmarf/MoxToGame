// V12.76 (G39) — Règle 702.16c : « un permanent protégé ne peut pas être enchanté par une Aura de la qualité indiquée ; une telle Aura déjà attachée est mise
// au cimetière (action d'état) ». Exception de texte des Wards (Oracle) : « cet effet ne retire pas [le Ward lui-même] ».
// Avant G39 : le lancer d'une Aura sur une créature protégée était refusé (G33), mais une Aura DÉJÀ posée restait en jeu quand la créature gagnait la protection.
import assert from 'node:assert/strict';
import { world } from './lib/scenario.mjs';

const inGy = (w, side, name) => w.g.state[side].graveyard.some((c) => c.name === name);

{ // Holy Strength (Aura blanche) puis White Ward : l'Aura blanche tombe, White Ward reste, la créature a la protection
  const w = world({ player: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] } });
  w.cast('Holy Strength', { on: 'gb', as: 'hs' }); assert.ok(w.find('hs'), 'Holy Strength posée'); w.cast('White Ward', { on: 'gb', as: 'ww' }); w.settle();
  assert.ok(w.find('ww'), 'White Ward ne se retire pas elle-même'); assert.ok(!w.find('hs'), 'Holy Strength (blanche) tombe'); assert.ok(inGy(w, 'player', 'Holy Strength'), 'au cimetière de son propriétaire');
  assert.ok(w.find('gb') && w.kws('gb').includes('protectionW'), 'la créature reste protégée');
  const c = w.chars('gb'); assert.deepEqual([c.power, c.toughness], [2, 2], 'le bonus de Holy Strength a disparu avec elle');
}
{ // une Ward d'une AUTRE couleur ne retire pas l'Aura blanche (Red Ward : protection contre le rouge)
  const w = world({ player: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] } });
  w.cast('Holy Strength', { on: 'gb', as: 'hs' }); w.cast('Red Ward', { on: 'gb', as: 'rw' }); w.settle(); assert.ok(w.find('hs') && w.find('rw'), 'les deux restent');
}
{ // une Aura d'une autre couleur (Fishliver Oil, bleue) ne tombe pas non plus sous White Ward
  const w = world({ player: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] } });
  w.cast('Fishliver Oil', { on: 'gb', as: 'fo' }); w.cast('White Ward', { on: 'gb', as: 'ww' }); w.settle(); assert.ok(w.find('fo') && w.find('ww'), 'Fishliver Oil (bleue) reste');
}
{ // l'Aura de l'ADVERSAIRE tombe aussi, dans SON cimetière
  const w = world({ player: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] } });
  w.cast('Holy Strength', { on: 'gb', as: 'hs', side: 'ai' }); assert.ok(w.find('hs'), 'Aura adverse posée'); w.cast('White Ward', { on: 'gb', as: 'ww' }); w.settle();
  assert.ok(!w.find('hs')); assert.ok(inGy(w, 'ai', 'Holy Strength'), 'au cimetière de son propriétaire (l\'adversaire)'); assert.ok(w.find('ww'));
}
{ // sans protection : rien ne tombe (témoin)
  const w = world({ player: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] } }); w.cast('Holy Strength', { on: 'gb', as: 'hs' }); w.settle(); assert.ok(w.find('hs'));
}
{ // les Wards sont des Auras BLANCHES : White Ward fait tomber toute autre Aura blanche, y compris Blue Ward (qui accorde une autre protection)
  const w = world({ player: { battlefield: [{ name: 'Grizzly Bears', id: 'gb' }] } });
  w.cast('Holy Strength', { on: 'gb', as: 'hs' }); w.cast('Blue Ward', { on: 'gb', as: 'bw' }); w.settle(); assert.ok(w.find('hs') && w.find('bw'), 'avant White Ward : les deux sont là');
  w.cast('White Ward', { on: 'gb', as: 'ww' }); w.settle();
  assert.ok(w.find('ww'), 'White Ward reste'); assert.ok(!w.find('hs') && !w.find('bw'), 'Holy Strength et Blue Ward (blanches) tombent');
  assert.ok(w.kws('gb').includes('protectionW'));
}
console.log('OK V12.76 G39 : une Aura de la couleur protégée tombe quand son hôte gagne la protection (sauf l\'Aura qui l\'accorde).');
