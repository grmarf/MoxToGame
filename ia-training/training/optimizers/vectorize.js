import { ACTION_FEATURE_NAMES, KIND_NAMES, STATE_FEATURE_NAMES } from '../../policy/catalog.js';
import { mergeWithDefaults } from '../../policy/weights.js';
export function flatten(weights, groups = {}) {
  const w = mergeWithDefaults(weights); const keys = []; const values = [];
  if (groups.action !== false) { for (const name of ACTION_FEATURE_NAMES) { keys.push('action:' + name); values.push(typeof w.action[name] === 'number' ? w.action[name] : 0); } }
  if (groups.kind !== false) { for (const name of KIND_NAMES) { keys.push('kind:' + name); values.push(typeof w.kind[name] === 'number' ? w.kind[name] : 0); } }
  if (groups.state === true) { for (const name of STATE_FEATURE_NAMES) { keys.push('state:' + name); values.push(typeof w.state[name] === 'number' ? w.state[name] : 0); } }
  return { vector: Float64Array.from(values), keys };
}
export function unflatten(template, keys, vector) {
  if (keys.length !== vector.length) throw new Error(`unflatten: length mismatch ${keys.length} vs ${vector.length}`);
  const tpl = mergeWithDefaults(template);
  const result = { version: tpl.version, action: { ...tpl.action }, kind: { ...tpl.kind }, state: { ...tpl.state }, meta: { ...tpl.meta } };
  for (let i = 0; i < keys.length; i++) { const sep = keys[i].indexOf(':'); result[keys[i].slice(0, sep)][keys[i].slice(sep + 1)] = vector[i]; }
  return result;
}
