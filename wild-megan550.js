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

  // The original recording remains the main tutorial audio. A local Ukrainian
  // Android TTS voice can say the player's name before that recording.
  if (typeof window === 'undefined' || typeof speak521 !== 'function' ||
      typeof stopVoice521 !== 'function') return;
  const recordedSpeak = speak521, recordedStop = stopVoice521;
  let sequence = 0, pending = null;
  function cancelGreeting() {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending = null;
    try { window.WildMeganSpeech?.stop(); } catch (_) {}
  }
  function resumeRecording(id) {
    if (!pending || pending.id !== String(id)) return;
    const entry = pending;
    clearTimeout(entry.timer);
    if (document.hidden) {
      entry.waiting = true;
      return;
    }
    pending = null;
    if (entry.overlay.isConnected && guideIndex520 === 0 && v520.settings.voice) {
      recordedSpeak.call(entry.receiver);
    }
  }
  window.wildMeganSpeechDone550 = resumeRecording;
  stopVoice521 = function () {
    cancelGreeting();
    return recordedStop.apply(this, arguments);
  };
  speak521 = function () {
    cancelGreeting();
    const overlay = document.querySelector('.guide520:not(.newGuide550)');
    const name = typeof s.profile524?.name === 'string' ? s.profile524.name.trim() : '';
    const bridge = window.WildMeganSpeech;
    let ready = false;
    try { ready = !!bridge?.available(); } catch (_) {}
    if (!overlay || guideIndex520 !== 0 || s.hero === null || !v520.settings.voice ||
        !name || name.length > 100 || !ready || document.hidden) {
      return recordedSpeak.apply(this, arguments);
    }
    recordedStop();
    const id = String(++sequence);
    const entry = {id, overlay, receiver: this, timer: null, waiting: false};
    pending = entry;
    entry.timer = setTimeout(() => {
      if (pending !== entry) return;
      try { bridge.stop(); } catch (_) {}
      resumeRecording(id);
    }, 8000);
    try {
      bridge.greet(id, name, Math.max(0, Math.min(1, Number(v520.settings.voiceVolume ?? 1) || 0)));
    } catch (_) { resumeRecording(id); }
  };
  document.addEventListener('visibilitychange', () => {
    if (!pending) return;
    if (document.hidden) {
      clearTimeout(pending.timer);
      pending.waiting = true;
      try { window.WildMeganSpeech?.stop(); } catch (_) {}
    } else if (pending.waiting) {
      resumeRecording(pending.id);
    }
  });

})();
