// Reward rules shared by the authenticated attempt issuer and SSV ledger.
// Counters must be read and changed atomically in the server transaction.
// This module does not authenticate Google callbacks or issue rewards by itself.
export const TEMP_ITEMS=Object.freeze(['shoes','textbook','calculator','notebook','headphones','watch']);
export const COIN_LIMIT=5;
export const GOLDEN_LIMIT=3;
// completedToday is scoped to the selected item, not all temporary items.
export const TEMP_ITEM_LIMIT=5;
export function rewardForVerifiedView(placement,completedToday,item=null){
  if(!Number.isSafeInteger(completedToday)||completedToday<0)throw new Error('Invalid count');
  if(placement==='coins'){
    if(item!==null)throw new Error('Unexpected item');
    if(completedToday>=COIN_LIMIT)throw new Error('Daily limit');
    return {kind:'free_coins',coins:10};
  }
  if(placement==='golden'){
    if(item!==null)throw new Error('Unexpected item');
    if(completedToday>=GOLDEN_LIMIT)throw new Error('Daily limit');
    return completedToday===GOLDEN_LIMIT-1?{kind:'golden_case',quantity:1}:{kind:'golden_progress',completed:completedToday+1,required:GOLDEN_LIMIT};
  }
  if(placement==='temporary'){
    if(!TEMP_ITEMS.includes(item))throw new Error('Invalid item');
    if(completedToday>=TEMP_ITEM_LIMIT)throw new Error('Daily limit');
    return {kind:'temporary_item',item,tier:1,quantity:1};
  }
  throw new Error('Invalid placement');
}
