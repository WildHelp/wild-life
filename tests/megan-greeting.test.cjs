const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync('wild-megan550.js', 'utf8');
const pages = [['home','Вітаю у WILD LIFE!','Розвивай героя'],['stats','XP','Наступний урок']];
const guide = () => 17, speak = () => 'recording', stop = () => {};
const context = vm.createContext({guidePages520:pages,guide521:guide,guide520:guide,speak521:speak,stopVoice521:stop,window:{WildMeganSpeech:{greet(){throw Error('Unexpected TTS greeting');}}}});
vm.runInContext(source,context);
assert.equal(pages[0][1],'Розвиток персонажа');
assert.equal(pages[0][2],'Розвивай героя');
assert.deepEqual(pages[1],['stats','XP','Наступний урок']);
assert.equal(context.guide521,guide);
assert.equal(context.guide520,guide);
assert.equal(context.speak521,speak);
assert.equal(context.stopVoice521,stop);
assert.equal(context.speak521(),'recording');
console.log('Megan: no extra TTS; original lesson and controls retained');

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
