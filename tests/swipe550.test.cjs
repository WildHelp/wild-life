const test=require('node:test');
const assert=require('node:assert/strict');
const {swipeDestination550:dest}=require('../wild-swipe550.js');
const pages=['home','daily','stats','shop','life'];
test('adjacent pages in bottom navigation order, no wrap',()=>{
 for(let i=0;i<pages.length;i++){
  assert.equal(dest(pages[i],-100,0,200),pages[i+1]||null);
  assert.equal(dest(pages[i],100,0,200),pages[i-1]||null);
 }
});
test('reject short, vertical, diagonal, slow and invalid gestures',()=>{
 for(const [x,y,t] of [[64,0,200],[100,100,200],[100,63,200],[0,100,200],[100,0,801],[100,0,-1],[NaN,0,200],[100,0,Infinity]]) assert.equal(dest('stats',x,y,t),null);
 assert.equal(dest('stats',65,0,800),'daily');
 for(const p of ['quiz','geo550','memory550','cases',null]) assert.equal(dest(p,-120,0,200),null);
});

test('touch events navigate only when main page and gesture guards permit',()=>{
 const vm=require('node:vm'),fs=require('node:fs');
 const handlers={},calls=[];
 let overlay=false,clock=0;
 const body={};
 const target={closest:sel=>sel==='#app'?target:null,parentElement:body};
 const document={body,addEventListener:(name,fn)=>handlers[name]=fn,querySelector:sel=>sel==='.bottom54'?{}:overlay?{}:null};
 const ctx={document,window:{innerWidth:400},performance:{now:()=>clock},getComputedStyle:()=>({overflowX:'visible'}),s:{hero:0},page:'daily',caseBusy:false,guide520:()=>{},go:p=>{calls.push(p);ctx.page=p}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../wild-swipe550.js'),'utf8'),ctx);
 const t=(x,y=100)=>({identifier:1,clientX:x,clientY:y});
 const start=(x=220,el=target)=>handlers.touchstart({touches:[t(x)],target:el});
 const end=(x,y=100)=>{clock+=200;handlers.touchend({touches:[],changedTouches:[t(x,y)],cancelable:true,preventDefault(){}})};
 start();end(100);assert.deepEqual(calls,['stats']);
 overlay=true;start();end(100);overlay=false;
 ctx.caseBusy=true;start();end(100);ctx.caseBusy=false;
 start();handlers.touchmove({touches:[t(215,150)]});end(100);
 start();handlers.touchcancel();end(100);
 start(10);end(130);
 start(220,{closest:()=>({}),parentElement:body});end(100);
 assert.deepEqual(calls,['stats']);
 start();end(340);assert.deepEqual(calls,['stats','daily']);
});
