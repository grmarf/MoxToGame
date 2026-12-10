#!/usr/bin/env node
// Compare two MoxToGame policy JSON files on paired, reproducible real-engine games.
// Run from repository root:
// node ia-training/bench/compare-champions.mjs --a champion.json --b archive.json --b-index 0 --pairs 100
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createEnv } from '../../src/ai/game-env.js';
import { createPolicy } from '../policy/policy.js';
import { parseWeights } from '../policy/weights.js';
import { hash32, mulberry32 } from '../policy/rng.js';

function argumentsOf(argv) {
  const out = { a: 'champion.json', b: 'archive.json', bIndex: 0, pairs: 100, seed: 1, temperature: 0.1, maxTurns: 40, maxSteps: 8000 };
  for (let i = 0; i < argv.length; i++) {
    const key = argv[i];
    if (key === '--help' || key === '-h') { out.help = true; continue; }
    if (!key.startsWith('--')) throw new Error(`Argument inattendu : ${key}`);
    const name = key.slice(2);
    if (!['a', 'b', 'b-index', 'pairs', 'seed', 'temperature', 'max-turns', 'max-steps'].includes(name)) throw new Error(`Option inconnue : ${key}`);
    const value = argv[++i];
    if (value === undefined || value.startsWith('--')) throw new Error(`Valeur manquante pour ${key}`);
    const mapped = name.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    out[mapped] = ['a', 'b'].includes(name) ? value : Number(value);
  }
  for (const key of ['bIndex', 'pairs', 'seed', 'maxTurns', 'maxSteps']) {
    if (!Number.isSafeInteger(out[key]) || out[key] < (key === 'seed' ? 0 : key === 'bIndex' ? 0 : 1)) throw new Error(`Valeur invalide pour ${key}`);
  }
  if (!Number.isFinite(out.temperature) || out.temperature < 0) throw new Error('temperature doit être un nombre positif ou nul');
  return out;
}

function usage() {
  return [
    'Comparaison de deux politiques sur le moteur réel MoxToGame.',
    '',
    'node ia-training/bench/compare-champions.mjs [options]',
    '  --a <fichier>          Politique A (défaut : champion.json)',
    '  --b <fichier>          Politique B (défaut : archive.json)',
    '  --b-index <n>          Entrée si --b est un tableau JSON (défaut : 0)',
    '  --pairs <n>            Paires de parties, deux camps par paire (défaut : 100)',
    '  --seed <n>             Première graine (défaut : 1)',
    '  --temperature <n>      Température des politiques (défaut : 0.1 ; 0 = déterministe)',
    '  --max-turns <n>        Limite de tours, départage à la vie (défaut : 40)',
    '  --max-steps <n>        Limite de décisions par partie (défaut : 8000)',
    '',
    'Les deux politiques rencontrent les mêmes decks et les deux sièges pour chaque graine.',
    'Les poids de simulation sont désactivés : game-env.simulate() renvoie actuellement null.'
  ].join('\\n');
}

async function loadWeights(file, index = 0, allowArchive = false) {
  const parsed = JSON.parse(await readFile(resolve(process.cwd(), file), 'utf8'));
  let raw = parsed;
  if (Array.isArray(parsed)) {
    if (!allowArchive) throw new Error(`${file} contient un tableau ; utilisez-le comme archive avec --b-index.`);
    if (index >= parsed.length) throw new Error(`Entrée ${index} absente de ${file} (taille : ${parsed.length}).`);
    raw = parsed[index];
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`Format de poids invalide dans ${file}.`);
  return parseWeights(JSON.stringify(raw));
}

function makePolicy(weights, seed, temperature) {
  return createPolicy(weights, { temperature, rng: mulberry32(seed), simulate: false });
}

function playOne(env, policyPlayer, policyAi, seed, options) {
  env.reset(seed, { maxTurns: options.maxTurns, maxSteps: options.maxSteps, adjudicate: 'life' });
  let result = null;
  let decisions = 0;
  while (decisions < options.maxSteps) {
    const side = env.currentSide();
    const actions = env.legalActions(side);
    if (!actions?.length) break;
    const policy = side === 'player' ? policyPlayer : policyAi;
    const actionId = policy.choose(env.observe(side), actions, env);
    result = env.step(side, actionId);
    decisions++;
    if (result?.done) break;
  }
  const diagnostics = env.stats();
  const completed = !!result?.done;
  return {
    winner: completed ? result.winner : null,
    turns: result?.turn ?? diagnostics.turn ?? 0,
    completed,
    endReason: diagnostics.endReason,
    decisions: diagnostics.decisions,
    illegalActions: diagnostics.illegalActions,
    softFailures: diagnostics.softFailures,
    capped: diagnostics.capped
  };
}

function outcomeForA(game, aWasPlayer) {
  if (!game.completed) return 'incomplete';
  if (game.winner === 'draw' || game.winner == null) return 'draw';
  const aWon = (game.winner === 'player') === aWasPlayer;
  return aWon ? 'a' : 'b';
}

function addGame(report, game, aWasPlayer) {
  const outcome = outcomeForA(game, aWasPlayer);
  report.games++;
  if (outcome === 'a') report.aWins++;
  else if (outcome === 'b') report.bWins++;
  else if (outcome === 'draw') report.draws++;
  else report.incomplete++;
  report.totalTurns += game.turns;
  report.decisions += game.decisions;
  report.illegalActions += game.illegalActions;
  report.softFailures += game.softFailures;
  report.capped += game.capped;
  report.endReasons[game.endReason] = (report.endReasons[game.endReason] || 0) + 1;
  const seat = aWasPlayer ? 'aAsPlayer' : 'aAsAi';
  report.bySeat[seat][outcome]++;
}

async function main() {
  const options = argumentsOf(process.argv.slice(2));
  if (options.help) { process.stdout.write(usage() + '\\n'); return; }
  const [weightsA, weightsB] = await Promise.all([
    loadWeights(options.a),
    loadWeights(options.b, options.bIndex, true)
  ]);
  const env = createEnv();
  const report = {
    policyA: options.a,
    policyB: Array.isArray(JSON.parse(await readFile(resolve(process.cwd(), options.b), 'utf8'))) ? `${options.b}[${options.bIndex}]` : options.b,
    configuration: { pairs: options.pairs, games: options.pairs * 2, firstSeed: options.seed, lastSeed: options.seed + options.pairs - 1, temperature: options.temperature, maxTurns: options.maxTurns, maxSteps: options.maxSteps, simulate: false, pairedSeats: true },
    games: 0, aWins: 0, bWins: 0, draws: 0, incomplete: 0, totalTurns: 0, decisions: 0,
    illegalActions: 0, softFailures: 0, capped: 0, endReasons: {},
    bySeat: { aAsPlayer: { a: 0, b: 0, draw: 0, incomplete: 0 }, aAsAi: { a: 0, b: 0, draw: 0, incomplete: 0 } }
  };

  try {
    for (let i = 0; i < options.pairs; i++) {
      const seed = options.seed + i;
      const rngA = hash32(seed ^ 0xA341316C);
      const rngB = hash32(seed ^ 0xC8013EA4);
      // First game: A controls player; second game: A controls ai.
      const first = playOne(env, makePolicy(weightsA, rngA, options.temperature), makePolicy(weightsB, rngB, options.temperature), seed, options);
      addGame(report, first, true);
      const second = playOne(env, makePolicy(weightsB, rngB, options.temperature), makePolicy(weightsA, rngA, options.temperature), seed, options);
      addGame(report, second, false);
      if ((i + 1) % 25 === 0 || i + 1 === options.pairs) {
        process.stdout.write(`Paires : ${i + 1}/${options.pairs}\\r`);
      }
    }
  } finally {
    env.dispose();
  }

  const resolved = report.aWins + report.bWins + report.draws;
  report.scoreA = resolved ? (report.aWins + report.draws * 0.5) / resolved : null;
  report.winRateA = resolved ? report.aWins / resolved : null;
  report.averageTurns = report.games ? report.totalTurns / report.games : 0;
  report.completionRate = report.games ? (report.games - report.incomplete) / report.games : 0;
  process.stdout.write('\\n\\n=== Résultat benchmark ===\\n');
  process.stdout.write(JSON.stringify(report, null, 2) + '\\n');
  if (report.incomplete > 0) process.exitCode = 2;
}

main().catch((error) => {
  console.error('Échec du benchmark :', error?.stack || error);
  process.exitCode = 1;
});
