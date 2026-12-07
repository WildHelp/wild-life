const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ui=fs.readFileSync('wild-account550.js','utf8');
const start=ui.indexOf('  window.wildShowGoogleReward='),end=ui.indexOf('  function state()',start);
assert.ok(start>=0&&end>start);
function fixture(reduced=false){
 let current=null,next=0;const frames=new Map(),cancelled=[];
 const counter={textContent:''},button={};
 const dialog={isConnected:false,events:{},setAttribute(){},querySelector:s=>s==='button'?button:counter,addEventListener(n,f){(this.events[n]??=[]).push(f);},showModal(){this.open=true;},close(){this.open=false;for(const f of this.events.close||[])f();},remove(){this.isConnected=false;current=null;}};
 const document={getElementById:()=>current,createElement:()=>dialog,body:{append(d){current=d;d.isConnected=true;}}};
 const window={};vm.runInNewContext(ui.slice(start,end),{window,document,matchMedia:()=>({matches:reduced}),requestAnimationFrame:f=>{frames.set(++next,f);return next;},cancelAnimationFrame:id=>{cancelled.push(id);frames.delete(id);}});
 function tick(t){const [id,f]=frames.entries().next().value;frames.delete(id);f(t);}
 return {show:window.wildShowGoogleReward,counter,button,dialog,frames,cancelled,tick,current:()=>current};
}
test('confirmed balance animates exactly from previous to final value',()=>{const f=fixture();f.show(100,600);assert.equal(f.counter.textContent,'500');f.tick(0);f.tick(450);assert.ok(Number(f.counter.textContent)>500&&Number(f.counter.textContent)<600);f.tick(900);assert.equal(f.counter.textContent,'600');assert.equal(f.frames.size,0);});
test('invalid inputs and duplicate popup are ignored',()=>{const f=fixture();for(const args of [[99,600],[100,99],[100,NaN]])f.show(...args);assert.equal(f.current(),null);f.show(100,600);f.show(100,800);assert.equal(f.counter.textContent,'500');assert.equal(f.frames.size,1);});
test('reduced motion shows confirmed balance immediately',()=>{const f=fixture(true);f.show(100,600);assert.equal(f.counter.textContent,'600');assert.equal(f.frames.size,0);});
test('closing cancels animation and removes modal',()=>{const f=fixture();f.show(100,600);f.button.onclick();assert.equal(f.current(),null);assert.equal(f.frames.size,0);assert.equal(f.cancelled.length,1);});
