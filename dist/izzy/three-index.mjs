// Only pawnless KQK / KRK, with no castling rights. Use 0..63 here.
// Reflect the lone king into a 10-square triangle. For a diagonal king
// either reflection is valid. Keep both copies for a single fast lookup.
export const SIZE=10*64*64*2,ILLEGAL=255,DRAW=254
const triangle=new Uint8Array(64)
const orient=new Uint8Array(64*64)
export const representatives=[]
for(let k=0;k<64;k++){
  const mask=((k&7)>3?7:0)|(k>=32?56:0)
  const u=k^mask
  const x=u&7,y=u>>3
  if(!mask&&x<=y)representatives.push(k)
  const row=Math.max(x,y)
  triangle[k]=row*(row+1)/2+Math.min(x,y)
  for(let s=0;s<64;s++){
    const t=s^mask
    orient[(k<<6)+s]=x<=y?t:((t&7)<<3)+(t>>3)
  }
}

// a is the attacking king, p the slider and k the defending king.
export function index(a,p,k,defending){
  const block=k<<6
  return ((triangle[k]*64+orient[block+a])*64+orient[block+p])*2+Number(defending)
}

export const small=s=>(s&7)+((s>>4)<<3)
export const wide=s=>(s&7)+((s>>3)<<4)
