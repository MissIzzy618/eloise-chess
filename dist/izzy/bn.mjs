// Original KBNK table, packed offline by bench/four/pack.mjs.
// The clock can only reset by giving up mating material.
import {index,small,ILLEGAL,DRAW} from './three-index.mjs'
import {rank,repeated} from './exact.mjs'
import {load,unpack} from './packed.mjs'
import {pieces} from './ending-material.mjs'

export function minorPair(board){
  const pair=pieces(board)
  if(pair?.kind==='bn')return {bishop:pair.x,knight:pair.y}
}

export const SIZE=10*64**3*2
const digest='af0b74871304403ab043e11c91ca607b45e2b2e99c07d77ddf79fc50c363ad25'
export function address(a,b,n,k,defend){
  return index(n,b,k,false)*32+((index(n,a,k,false)>>1)&63)+(defend?SIZE/2:0)
}

export const decode=stream=>unpack(stream,SIZE,digest,'KBNK')
const table=await load('bn-table.bin',decode).catch(()=>undefined)
export const available=!!table
function distance(board,strong){
  const pair=minorPair(board)
  if(!pair)return DRAW
  const a=small(strong===1?board.white:board.black)
  const k=small(strong===1?board.black:board.white)
  const d=table[address(a,small(pair.bishop),small(pair.knight),k,board.turn!==strong)]
  if(d===ILLEGAL||d===undefined)throw Error('Illegal KBNK probe')
  return board.half+d>100?DRAW:d
}

export function probe(board,legal,count,mate,tick){
  if(!available||board.castle||board.half>=100)return
  const pair=minorPair(board)
  if(!pair||repeated(board,pair.bishop,pair.knight)||!tick())return
  return rank(board,legal,count,mate,tick,Math.sign(board.cells[pair.bishop]),distance)
}
