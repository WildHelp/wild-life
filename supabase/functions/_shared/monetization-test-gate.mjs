// Internal acceptance is fail-closed. Production is not implicitly enabled.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function internalTesterAllowed(mode,list,owner){
 if(mode!=='internal'||typeof list!=='string'||typeof owner!=='string'||!uuid.test(owner))return false;
 const ids=list.split(',').map(x=>x.trim());
 return ids.length>0&&ids.every(x=>uuid.test(x))&&ids.some(x=>x.toLowerCase()===owner.toLowerCase());
}
export function internalReceiptAllowed(mode,purchase){
 return mode==='internal'&&purchase?.purchaseType===0;
}
