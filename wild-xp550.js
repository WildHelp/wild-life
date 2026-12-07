'use strict';
// Pure XP allocation; not yet connected to game runtime.
function caps550(total) {
  if (!Number.isSafeInteger(total) || total < 0) throw new RangeError('Invalid XP threshold');
  return Array.from({length:5}, (_,i) => Math.floor(total/5) + (i < total%5 ? 1 : 0));
}
if (typeof module !== 'undefined' && module.exports) module.exports = {caps550};
