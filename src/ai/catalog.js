// src/ai/catalog.js — catalogue FIXE des caractéristiques d'action : l'environnement fournit exactement ces noms (miroir de ia-training/policy/catalog.js).
export const FEATURE_CATALOG_VERSION = 1;
export const ACTION_FEATURE_NAMES = [
  'isSpell', 'isCreature', 'isLand', 'isRemoval', 'isCounter', 'isDraw', 'isPass', 'isConfirm', 'cmc', 'dealsDamage', 'heals',
  'targetsOpponent', 'targetsOwn', 'targetsCreature',
  'attackerPower', 'attackerToughness', 'attackerEvasive', 'oppBlockersAvailable', 'lethalIfUnblocked', 'attackerCanBeKilled', 'attackerCanKillBlocker',
  'blockerPower', 'blockerToughness', 'blocksAttackerPower', 'wouldKillAttacker', 'blockerWouldDie', 'preventsLethal',
  'abilityCost', 'isRegeneration', 'isPump', 'isTapAbility',
  'choicePay', 'choicePayLife', 'choiceDecline', 'optionIndex',
];
export const KIND_NAMES = ['playLand', 'castSpell', 'activateAbility', 'attackWith', 'confirmAttackers', 'block', 'confirmBlocks', 'answerChoice', 'passPriority'];
export const STATE_FEATURE_NAMES = ['lifeDiff', 'creatureCountDiff', 'powerDiff', 'handCountDiff', 'libraryDiff', 'manaAvailable', 'oppThreat', 'untappedDiff', 'flyingDiff'];
