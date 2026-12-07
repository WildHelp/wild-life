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


/* Execute the actual knowledge-tour controller with a minimal DOM/audio harness.
   This is a controller regression test, not a full WebView or touch test. */
const knowledgeSource = fs.readFileSync('knowledge550.js', 'utf8');
const tourStart = knowledgeSource.indexOf('let inKnowledgeTour=false,detachLesson552=');
const tourEnd = knowledgeSource.indexOf('knowledgeGuide550=function()', tourStart);
assert.ok(tourStart >= 0 && tourEnd > tourStart);
function tourScenario() {
  let overlay, next, skip, knowledge, claim, renders = 0;
  const visits = [];
  function makeOverlay() {
    const nodes = new Map();
    const o = {isConnected: true, dataset: {}, classList: {remove() {}},
      remove() { this.isConnected = false; },
      querySelector(sel) {
        if (!nodes.has(sel)) nodes.set(sel, {textContent: '', remove() {}, click() { this.onclick?.(); }});
        return nodes.get(sel);
      }};
    const actions = o.querySelector('.tourActions54');
    actions.firstElementChild = {disabled: false};
    return o;
  }
  const c = vm.createContext({
    guide521(i) {
      visits.push(i); if (overlay) overlay.remove();
      overlay = makeOverlay();
      next = overlay.querySelector('#next521');
      skip = overlay.querySelector('#skip521');
      next.onclick = () => c.guide521(i+1);
      skip.onclick = () => { overlay.remove(); c.v520.skip = true; };
    },
    guide520: null, guidePages520: Array(10), guideAudio522: ['', ''],
    s: {hero: 1, coins: 7}, v520: {settings: {voice: false}},
    window: {}, page: 'stats', statsDetail543: true,
    document: {querySelector(sel) { return sel === '.newGuide550' ? knowledge : overlay?.isConnected ? overlay : null; }, querySelectorAll() { return []; }},
    closeGuide550() { knowledge?.remove(); },
    showKnowledge550() { knowledge = makeOverlay(); },
    save() {}, stopVoice521() {}, sound520() {}, fixedPage541() {},
    render() { renders++; }, performance: {now: () => 0},
    setInterval: () => 1, clearInterval() {}
  });
  vm.runInContext(knowledgeSource.slice(tourStart, tourEnd), c);
  return {c, visits, next: () => next.click(), skip: () => skip.click(),
    knowledgeNext: () => knowledge.querySelector('.tourActions54 button:last-child').click(),
    knowledgeSkip: () => knowledge.querySelector('.tourActions54 button:first-child').click(),
    claim: () => { claim = overlay.querySelector('.tourActions54').firstElementChild; claim.onclick(); return claim; },
    renders: () => renders};
}
{
  const t = tourScenario();
  t.c.guide521(0); t.next(); t.next(); t.knowledgeNext();
  assert.deepEqual(t.visits, [0,1,2]);
  for (let i=3;i<=9;i++) t.next();
  t.next();
  assert.equal(t.c.v520.pendingGuideReward553, true);
  assert.equal(t.c.s.coins, 7);
  const claim = t.claim(); claim.onclick();
  assert.equal(t.c.s.coins, 107);
  assert.equal(t.c.page, 'home');
  assert.equal(t.renders(), 1);
  t.c.guide521(9); t.next(); t.claim();
  assert.equal(t.c.s.coins, 107);
}
{
  const t = tourScenario(); t.c.guide521(0); t.skip();
  assert.equal(t.c.v520.skip, true);
  assert.equal(t.c.window.autoGuide526, false);
  assert.equal(t.c.s.coins, 7);
}
{
  const t = tourScenario(); t.c.guide521(1); t.next(); t.knowledgeSkip();
  assert.equal(t.c.v520.skip, true);
  assert.equal(t.c.window.autoGuide526, false);
  assert.deepEqual(t.visits, [1]);
}
console.log('Megan knowledge tour controller: 3 scenarios passed');
