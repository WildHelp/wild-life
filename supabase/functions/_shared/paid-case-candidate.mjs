// Pure candidate resolver. Supply independent uniform integer draws from a trusted server RNG.
export function resolveCase(kind, draw) {
  const pick = (n) => { const v=draw(n); if(!Number.isInteger(v)||v<0||v>=n) throw new Error("invalid random draw"); return v; };
  const range=(a,b)=>a+pick(b-a+1);
  if(kind==="premium"){
    const x=pick(10000), xp=x<5000?range(1,10):x<8000?range(11,20):x<9500?range(21,35):range(36,50);
    const t=pick(10000), tier=t<50?3:t<500?2:t<1500?4:t<3500?1:0;
    return {xp,tier,item:tier?["shoes","textbook","calculator","notebook","headphones","watch"][pick(6)]:null};
  }
  if(kind!=="equipment") throw new Error("unknown case");
  const r=pick(10000);
  if(r<3500)return {type:"xp",rarity:0,amount:range(25,150)};
  if(r<5500)return {type:"coins",rarity:0,amount:range(50,75)};
  if(r<7000)return {type:"item",rarity:0,slot:pick(7)};
  if(r<8000)return {type:"coins",rarity:1,amount:range(100,200)};
  if(r<9000)return {type:"item",rarity:1,slot:pick(7)};
  if(r<9400)return {type:"coins",rarity:2,amount:700};
  if(r<9900)return {type:"item",rarity:2,slot:pick(7)};
  if(r<9950)return {type:"coins",rarity:3,amount:1500};
  return {type:"item",rarity:3,slot:pick(7)};
}

// Rejection sampling avoids modulo bias. Never accept a seed from the client.
export function secureDraw(n, random = globalThis.crypto) {
  if (!Number.isSafeInteger(n) || n < 1 || n > 0x100000000) throw new RangeError("invalid bound");
  const limit = 0x100000000 - (0x100000000 % n);
  const word = new Uint32Array(1);
  do { random.getRandomValues(word); } while (word[0] >= limit);
  return word[0] % n;
}
export function resolveServerCase(kind) {
  return resolveCase(kind, n => secureDraw(n));
}
