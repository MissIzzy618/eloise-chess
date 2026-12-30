// Optional endgame lookup. The loader retains no payload of its own.
// The browser worker keeps one current pair. The synchronous Node entry
// point preloads every supported pair before the first search.
import {small} from './three-index.mjs'
import {pieces as material,routes} from './ending-material.mjs'
import {sliderProbe} from './slider-search.mjs'
import {score,tables} from './major-reader.mjs'
import {load,unpack} from './packed.mjs'

export const majorKinds=Object.freeze(Object.keys(routes).filter(k=>routes[k]==='majorMinor'))

export function majorMinor(board){
  const pair=material(board)
  if(routes[pair?.kind]==='majorMinor')return pair
}

export function createProbe(data,kind){
  const {split}=tables[kind]
  function pieces(board){
    const pair=majorMinor(board)
    if(pair?.kind===kind)return [pair.x,pair.y]
  }
  function lookup(table,board,x,y){
    const side=Math.sign(board.cells[x])
    const a=small(side>0?board.white:board.black)
    const k=small(side>0?board.black:board.white)
    return score(table,split,a,small(x),small(y),k,board.turn!==side,board.half)
  }
  return sliderProbe(data,pieces,lookup)
}

export async function ending(kind){
  if(!majorKinds.includes(kind))throw Error('Unsupported ending')
  const {bytes,digest}=tables[kind]
  const decode=stream=>unpack(stream,bytes,digest,kind)
  const data=await load(kind+'-table.bin',decode).catch(()=>undefined)
  return {available:!!data,probe:data?createProbe(data,kind):undefined}
}
