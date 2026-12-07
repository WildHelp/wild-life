/* WILD LIFE 5.5.0 — horizontal main-page navigation candidate. */
(function(){
'use strict';
const pages=['home','daily','stats','shop','life'];
function swipeDestination550(page,dx,dy,duration){
  const index=pages.indexOf(page);
  if(index<0||![dx,dy,duration].every(Number.isFinite)||duration<0||duration>800||Math.abs(dx)<65||Math.abs(dx)<1.6*Math.abs(dy))return null;
  return pages[index+(dx<0?1:-1)]||null;
}
if(typeof module!=='undefined'&&module.exports)module.exports={swipeDestination550};
if(typeof document==='undefined')return;
let gesture=null;
const blocked='button,a,input,select,textarea,label,[role="button"],[contenteditable],nav,[role="dialog"],dialog,.benefitModal545,[data-no-swipe]';
function blockedTarget(el){
  if(!el?.closest||el.closest(blocked)||!el.closest('#app'))return true;
  for(let p=el;p&&p!==document.body;p=p.parentElement){
    const style=getComputedStyle(p);
    if(/auto|scroll/.test(style.overflowX)&&p.scrollWidth>p.clientWidth+4)return true;
  }
  return false;
}
function canSwipe(){
  return typeof s!=='undefined'&&s.hero!==null&&typeof page!=='undefined'&&pages.includes(page)&&typeof go==='function'&&!!document.querySelector('.bottom54')&&!document.querySelector('dialog[open],[aria-modal="true"],.benefitModal545,.guide520,.caseOverlay,.welcome525,.guide520,.caseOverlay')&&!(typeof caseBusy!=='undefined'&&caseBusy);
}
document.addEventListener('touchstart',e=>{
  gesture=null;
  if(e.touches.length!==1||!canSwipe()||blockedTarget(e.target))return;
  const t=e.touches[0];
  if(t.clientX<24||t.clientX>window.innerWidth-24)return;
  gesture={id:t.identifier,x:t.clientX,y:t.clientY,time:performance.now(),page};
},{passive:true});
document.addEventListener('touchmove',e=>{
  if(!gesture)return;
  if(e.touches.length!==1){gesture=null;return}
  const t=e.touches[0],dx=t.clientX-gesture.x,dy=t.clientY-gesture.y;
  if(t.identifier!==gesture.id||(Math.abs(dy)>18&&Math.abs(dy)>Math.abs(dx)))gesture=null;
},{passive:true});
document.addEventListener('touchcancel',()=>{gesture=null},{passive:true});
document.addEventListener('touchend',e=>{
  const g=gesture;gesture=null;
  if(!g||e.touches.length||!canSwipe()||page!==g.page)return;
  const t=Array.from(e.changedTouches).find(t=>t.identifier===g.id);
  if(!t)return;
  const next=swipeDestination550(g.page,t.clientX-g.x,t.clientY-g.y,performance.now()-g.time);
  if(next){if(e.cancelable)e.preventDefault();go(next)}
},{passive:false});
})();
