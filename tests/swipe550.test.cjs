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
