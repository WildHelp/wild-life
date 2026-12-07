const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('wild-megan550.js', 'utf8');
const heading = {textContent: ''};
let calls = [];
const original = i => { calls.push(i); heading.textContent = 'Вітаю у WILD LIFE!'; return 17; };
const context = vm.createContext({guide521: original, guide520: original, guidePages520: Array(10), s: {hero: 1, profile524: {name: '  Дмитро  '}}, document: {querySelector: () => heading}});
vm.runInContext(source, context);
assert.equal(context.guide521(0), 17);
assert.equal(heading.textContent, 'Вітаю, Дмитро!');
assert.equal(context.guide520, context.guide521);
context.s.profile524.name = '<img onerror=alert(1)>';
context.guide520(0);
assert.equal(heading.textContent, 'Вітаю, <img onerror=alert(1)>!');
context.guide521(1);
assert.equal(heading.textContent, 'Вітаю у WILD LIFE!');
context.s.hero = null;
context.guide521(0);
assert.equal(heading.textContent, 'Вітаю у WILD LIFE!');
context.s.hero = 1; context.s.profile524.name = '   ';
context.guide521(0);
assert.equal(heading.textContent, 'Вітаю у WILD LIFE!');
assert.deepEqual(calls, [0,0,1,0,0]);
console.log('Megan greeting: 5 cases passed');


/* Exercise the Android TTS -> recording handoff used by the first tutorial. */
function voiceScenario(available = true) {
  const events = [], timers = new Map(), listeners = {};
  let timerId = 0;
  const overlay = {isConnected: true};
  const bridge = {
    available: () => available,
    greet: (id, name, volume) => events.push(['greet', id, name, volume]),
    stop: () => events.push(['bridge-stop'])
  };
  const doc = {
    hidden: false,
    querySelector: selector => selector.includes('h2') ? heading : overlay,
    addEventListener: (name, fn) => { listeners[name] = fn; }
  };
  const c = vm.createContext({
    guide521: original, guide520: original, guidePages520: Array(10),
    s: {hero: 1, profile524: {name: 'Дмитро'}},
    guideIndex520: 0, v520: {settings: {voice: true, voiceVolume: .6}},
    document: doc, window: {WildMeganSpeech: bridge},
    speak521: () => events.push(['recording']),
    stopVoice521: () => events.push(['recording-stop']),
    setTimeout: fn => { timers.set(++timerId, fn); return timerId; },
    clearTimeout: id => timers.delete(id)
  });
  vm.runInContext(source, c);
  return {c, events, timers, listeners, doc, overlay, bridge};
}
{
  const {c, events, timers} = voiceScenario();
  c.speak521();
  assert.deepEqual(events, [['recording-stop'], ['greet', '1', 'Дмитро', .6]]);
  c.window.wildMeganSpeechDone550('1');
  c.window.wildMeganSpeechDone550('1');
  assert.deepEqual(events.at(-1), ['recording']);
  assert.equal(events.filter(e => e[0] === 'recording').length, 1);
  assert.equal(timers.size, 0);
}
{
  const {c, events, timers} = voiceScenario(false);
  c.speak521();
  assert.deepEqual(events, [['recording']]);
  assert.equal(timers.size, 0);
}
{
  const {c, events, timers} = voiceScenario();
  c.speak521();
  const timeout = [...timers.values()][0];
  timeout();
  assert.equal(events.filter(e => e[0] === 'recording').length, 1);
  assert.equal(timers.size, 0);
}
{
  const {c, events, timers} = voiceScenario();
  c.speak521();
  c.stopVoice521();
  c.window.wildMeganSpeechDone550('1');
  assert.equal(events.filter(e => e[0] === 'recording').length, 0);
  assert.equal(timers.size, 0);
}
{
  const {c, events, doc, listeners} = voiceScenario();
  c.speak521();
  doc.hidden = true;
  listeners.visibilitychange();
  c.window.wildMeganSpeechDone550('1');
  assert.equal(events.filter(e => e[0] === 'recording').length, 0);
  doc.hidden = false;
  listeners.visibilitychange();
  assert.equal(events.filter(e => e[0] === 'recording').length, 1);
}
{
  const {c, events, overlay} = voiceScenario();
  c.speak521();
  overlay.isConnected = false;
  c.guideIndex520 = 1;
  c.window.wildMeganSpeechDone550('1');
  assert.equal(events.filter(e => e[0] === 'recording').length, 0);
  c.speak521();
  assert.equal(events.filter(e => e[0] === 'recording').length, 1);
}
console.log('Megan Android voice handoff: 6 cases passed');
