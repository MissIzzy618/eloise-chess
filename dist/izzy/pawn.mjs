import {PAWN_SIZE} from './pawn-index.mjs'
import {counts,packed} from './pawn-data.mjs'

// Decode only on the first supported ending. Each state selects a curve
// of exact distances indexed by remaining reversible plies, 100 - half.
let profiles,twos,fours,heads
function unpack(){
  const data=atob(packed)
  let at=0
  const byte=()=>data.charCodeAt(at++)
  function indices(length){
    const table=new Uint16Array(length)
    for(let i=0;i<length;i++){
      const code=byte()
      table[i]=code<128?code:((code&127)<<8)+byte()
    }
    return table
  }
  profiles=new Uint8Array(101*counts[0])
  for(let base=0;base<profiles.length;base+=101){
    let begin=0,value=byte()
    for(;;){
      const end=byte()
      profiles.fill(value,base+begin,base+(end||101))
      if(!end)break
      begin=end
      value=byte()
    }
  }
  twos=indices(2*counts[1])
  fours=indices(2*counts[2])
  heads=indices(PAWN_SIZE/4)
  if(at!==data.length)throw Error('Inconsistent pawn table')
}
export function pawnDistance(i,remaining){
  if(!heads)unpack()
  const pair=fours[2*heads[i>>2]+((i>>1)&1)]
  return profiles[101*twos[2*pair+(i&1)]+remaining]
}
