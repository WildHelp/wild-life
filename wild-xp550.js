'use strict';
// Pure XP allocation; not yet connected to game runtime.
function caps550(total) {
  if (!Number.isSafeInteger(total) || total < 0) throw new RangeError('Invalid XP threshold');
  return Array.from({length:5}, (_,i) => Math.floor(total/5) + (i < total%5 ? 1 : 0));
}
// Migrate only the existing primary XP; legacy knowledge XP was already credited via reserve.
// Return a new state; preserve level, reserve, equipment and statistics unchanged.
function migrateXP550(state, total) {
  if (!state || typeof state !== 'object') throw new TypeError('Invalid state');
  if (state.xpSchema550 === 1) return state;
  if (state.xpSchema550 != null && state.xpSchema550 !== 0) throw new RangeError('Unknown XP schema');
  const caps = caps550(total);
  const old = state.catXP;
  if (!Array.isArray(old) || old.length !== 3 || old.some(v => !Number.isSafeInteger(v) || v < 0)) throw new RangeError('Invalid legacy XP');
  const sum = old.reduce((a,b)=>a+b,0);
  if (!Number.isSafeInteger(sum) || sum > total) throw new RangeError('Legacy XP exceeds threshold');
  const catXP = caps550(sum);
  if (catXP.some((v,i)=>v>caps[i])) throw new RangeError('Migration exceeds cap');
  return {...state, catXP, xp:sum, xpSchema550:1};
}
if (typeof module !== 'undefined' && module.exports) module.exports = {caps550,migrateXP550};
