import { parentPort, workerData } from "node:worker_threads";
import { pathToFileURL } from "node:url";
import { isAbsolute } from "node:path";
import { createPolicy } from "../policy/policy.js";
import { mulberry32 } from "../policy/rng.js";
import { playPairedMatches } from "./match.js";
// L'import passe par une URL file:// (obligatoire sous Windows : un chemin brut C:/… échoue).
async function main() {
  const { envModulePath, envFactory, weightsA, weightsB, seeds, options = {} } = workerData;
  let mod; try { const spec = /^(file|data|node):/.test(envModulePath) ? envModulePath : pathToFileURL(isAbsolute(envModulePath) ? envModulePath : process.cwd() + '/' + envModulePath).href; mod = await import(spec); } catch (e) { parentPort.postMessage({ error: "import-failed: " + (e && e.message) }); return; }
  const factory = mod[envFactory] || mod.createEnv || mod.default;
  if (typeof factory !== "function") { parentPort.postMessage({ error: "env-factory-not-found: " + envFactory }); return; }
  const env = factory(); const temperature = options.temperature ?? 0.1; const simulate = options.simulate ?? false;
  const makeA = (s) => createPolicy(weightsA, { temperature, simulate, rng: mulberry32(s) });
  const makeB = (s) => createPolicy(weightsB, { temperature, simulate, rng: mulberry32(s) });
  const res = playPairedMatches(env, makeA, makeB, seeds, options);
  parentPort.postMessage({ aWins: res.aWins, bWins: res.bWins, draws: res.draws, turns: res.turns, nSeeds: seeds.length });
}
main().catch((e) => { try { parentPort.postMessage({ error: e && e.message ? e.message : String(e) }); } catch {} });
