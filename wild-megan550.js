/* WILD LIFE 5.5.0 — personalized first tutorial greeting (DEV). */
(function () {
  'use strict';
  const original = guide521;
  function personalizedGuide550(i = 0) {
    const result = original.apply(this, arguments);
    if (Math.max(0, Math.min(guidePages520.length - 1, Number(i) || 0)) !== 0 || s.hero === null) return result;
    const name = typeof s.profile524?.name === 'string' ? s.profile524.name.trim() : '';
    if (!name) return result;
    const heading = document.querySelector('.guide520:not(.newGuide550) .tourCopy54 h2');
    if (heading) heading.textContent = 'Вітаю, ' + name + '!';
    return result;
  }
  guide521 = guide520 = personalizedGuide550;
})();
