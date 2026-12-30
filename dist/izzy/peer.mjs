// Both sides have the same kind of slider. Anchor to the opposing king
// and exchange the mover and defender roles after every noncapture.
import {small} from './three-index.mjs'
import {pieces} from './ending-material.mjs'
import {score,tables} from './peer-reader.mjs'
import {sliderProbe} from './slider-search.mjs'
import {load,unpack} from './packed.mjs'

function lookup(table,b,p,q){
  const own=b.cells[p]*b.turn>0
  const a=small(b.turn>0?b.white:b.black)
  const k=small(b.turn>0?b.black:b.white)
  return score(table,a,small(own?p:q),small(own?q:p),k,b.half)
}

export async function ending(kind){
  const pair=board=>{
    const p=pieces(board)
    if(p?.kind===kind)return [p.x,p.y]
  }
  const {bytes,digest}=tables[kind]
  const decode=stream=>unpack(stream,bytes,digest,kind)
  const data=await load(kind+'-table.bin',decode).catch(()=>undefined)
  return {available:!!data,decode,probe:sliderProbe(data,pair,lookup)}
}
