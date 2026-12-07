'use strict';
// Pure XP allocation; not yet connected to game runtime.
function caps550(total) {
  if (!Number.isSafeInteger(total) || total < 0) throw new RangeError('Invalid XP threshold');
  return Array.from({length:5}, (_,i) => Math.floor(total/5) + (i < total%5 ? 1 : 0));
}
// Migrate only the existing primary XP; legacy knowledge XP was already credited via reserve.
// Return a new state; preserve level, reserve, equipment and statistics unchanged.
function migrateXP550(state, total) {
  if (!state || typeof state !== 'object') throw new TypeError('Invalid state');
  if (state.xpSchema550 === 1) return state;
  if (state.xpSchema550 != null && state.xpSchema550 !== 0) throw new RangeError('Unknown XP schema');
  const caps = caps550(total);
  const old = state.catXP;
  if (!Array.isArray(old) || old.length !== 3 || old.some(v => !Number.isSafeInteger(v) || v < 0)) throw new RangeError('Invalid legacy XP');
  const sum = old.reduce((a,b)=>a+b,0);
  if (!Number.isSafeInteger(sum) || sum > total) throw new RangeError('Legacy XP exceeds threshold');
  const catXP = caps550(sum);
  if (catXP.some((v,i)=>v>caps[i])) throw new RangeError('Migration exceeds cap');
  return {...state, catXP, xp:sum, xpSchema550:1};
}
// A level is complete only if all five discipline caps are reached.
function validProgress550(catXP,total) {
  const caps=caps550(total);
  if (!Array.isArray(catXP)||catXP.length!==5||catXP.some((v,i)=>!Number.isSafeInteger(v)||v<0||v>caps[i])) throw new RangeError('Invalid discipline XP');
  return caps;
}
function levelComplete550(catXP,total) {
  const caps=validProgress550(catXP,total);
  return total>0 && catXP.every((v,i)=>v===caps[i]);
}
// Preserve the legacy 50% reserve budget per level and leave the final XP in each discipline.
function allocateReserve550(state,total) {
  const caps=validProgress550(state.catXP,total);
  const amount=v=>Number.isSafeInteger(v)&&v>=0?v:0;
  const catXP=state.catXP.slice(), parts=Array(5).fill(0);
  let caseXP=amount(state.caseXP);
  let used=state.caseLevel42===state.level?amount(state.caseUsed42):0;
  let budget=Math.min(caseXP,Math.max(0,Math.floor(total/2)-used));
  let cursor=0;
  while(budget>0) {
    let found=false;
    for(let step=0;step<5;step++) {
      const i=(cursor+step)%5;
      if(caps[i]-catXP[i]>1) {
        catXP[i]++;parts[i]++;caseXP--;used++;budget--;cursor=(i+1)%5;found=true;break;
      }
    }
    if(!found) break;
  }
  return {state:{...state,catXP,xp:catXP.reduce((a,b)=>a+b,0),caseXP,caseLevel42:state.level,caseUsed42:used},parts,total:parts.reduce((a,b)=>a+b,0)};
}
// Boot preparation is pure; call only after the legacy v2 normalization.
function prepareXPBoot550(state,total) {
  if (!state || state.v2 !== true) throw new RangeError('Legacy normalization required');
  const next=migrateXP550(state,total);
  validProgress550(next.catXP,total);
  const xp=next.catXP.reduce((a,b)=>a+b,0);
  if(next.xp!==xp) throw new RangeError('Inconsistent XP total');
  return next;
}
// Approved base reward: 25 coins plus 5% of the completed level XP threshold.
// Bonus percentages remain applied by the existing gameplay reward wrapper.
function levelCoins550(completedXP,newLevel,highestLevel) {
  if (!Number.isSafeInteger(completedXP)||completedXP<=0||!Number.isSafeInteger(newLevel)||newLevel<2||!Number.isSafeInteger(highestLevel)||highestLevel<1) throw new RangeError('Invalid level reward');
  return newLevel>highestLevel ? 25+Math.round(completedXP/20) : 0;
}
// Apply a signed discipline XP change without side effects or premature level-up.
// Existing gameplay wrappers remain responsible for bonuses, statistics and rewards.
function applyDisciplineXP550(state,total,index,delta) {
  const caps=validProgress550(state.catXP,total);
  if(state.xpSchema550!==1||!Number.isInteger(index)||index<0||index>=5||!Number.isSafeInteger(delta)) throw new RangeError('Invalid discipline change');
  const catXP=state.catXP.slice(),before=catXP[index];
  catXP[index]=Math.max(0,Math.min(caps[index],before+delta));
  return {state:{...state,catXP,xp:catXP.reduce((a,b)=>a+b,0)},applied:catXP[index]-before,complete:levelComplete550(catXP,total)};
}
// Shared level transition. Caller supplies the completed level threshold and
// existing additive ability bonus; do not apply the legacy bonus wrapper again.
function finishLevel550(state,total,abilityBonus=0) {
  if(state.xpSchema550!==1||!Number.isSafeInteger(state.level)||state.level<1||!Number.isSafeInteger(state.coins)||state.coins<0||!Number.isFinite(abilityBonus)||abilityBonus<0) throw new RangeError('Invalid level state');
  if(!levelComplete550(state.catXP,total)) return {state,advanced:false,base:0,bonus:0,coins:0};
  const level=state.level+1, highest=state.highestLevel??state.level;
  const base=levelCoins550(total,level,highest);
  const bonus=Math.round(base*((state.hero===1?15:0)+abilityBonus)/100);
  const coins=base+bonus;
  if(!Number.isSafeInteger(state.coins+coins)) throw new RangeError('Invalid coin balance');
  return {state:{...state,level,highestLevel:Math.max(highest,level),coins:state.coins+coins,catXP:Array(5).fill(0),xp:0,usedLevel:Array(6).fill(0),itemUses:[0,0,0],skipUses:[0,0,0],caseLevel42:level,caseUsed42:0},advanced:true,base,bonus,coins};
}
// Runtime adapter returns one atomic answer transition, including any level reward.
// The caller commits the returned state once; legacy reward wrappers must be bypassed.
function resolveXPAnswer550(state,total,index,delta,abilityBonus=0) {
  const change=applyDisciplineXP550(state,total,index,delta);
  const end=change.complete&&delta>0?finishLevel550(change.state,total,abilityBonus):{state:change.state,advanced:false,base:0,bonus:0,coins:0};
  return {...end,applied:change.applied};
}
if (typeof module !== 'undefined' && module.exports) module.exports = {caps550,migrateXP550,levelComplete550,allocateReserve550,prepareXPBoot550,levelCoins550,applyDisciplineXP550,finishLevel550,resolveXPAnswer550};
