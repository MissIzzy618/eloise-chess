import {PAWN,QUEEN,ROOK} from './board.mjs'
import {small,index,DRAW,ILLEGAL} from './three-index.mjs'
import {kqk,krk} from './three-data.mjs'
import {pawnIndex} from './pawn-index.mjs'
import {pawnDistance} from './pawn.mjs'

import {rank,repeated} from './exact.mjs'
import {lonePiece,endingSquare} from './ending-material.mjs'

export function decode(table,i){
  const c=table.charCodeAt(i)
  if(c===45)return DRAW
  if(c>=48&&c<=57)return c-48
  if(c>=97&&c<=122)return c-87
  return ILLEGAL
}

function distance(board,strong){
  const p=lonePiece(board)
  if(p===-1)return DRAW
  const type=Math.abs(board.cells[p])
  const a=small(strong===1?board.white:board.black)
  const k=small(strong===1?board.black:board.white)
  const defending=board.turn!==strong
  let d
  if(type===PAWN){
    const id=pawnIndex(a,small(p),k,defending,strong<0)
    d=pawnDistance(id,100-board.half)
  }else if(type===QUEEN||type===ROOK){
    d=decode(type===QUEEN?kqk:krk,index(a,small(p),k,defending))
    // After promotion no further winning reset is possible. Mate on the
    // hundredth halfmove still wins, but a later one allows a declaration.
    if(d<ILLEGAL&&board.half+d>100)return DRAW
  }else return DRAW
  if(d===ILLEGAL||d===undefined)throw Error('Illegal three-piece probe')
  return d
}

export function probe(board,legal,count,mate,tick,pawnEndings=false){
  const p=endingSquare(board,pawnEndings)
  if(p<0||repeated(board,p)||!tick())return
  const strong=Math.sign(board.cells[p])
  return rank(board,legal,count,mate,tick,strong,distance)
}
