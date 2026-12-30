import {pieces as material} from './ending-material.mjs'
import {small} from './three-index.mjs'
import {sliderProbe} from './slider-search.mjs'
import {score} from './qr-reader.mjs'

export function sliderPair(board){
  const pair=material(board)
  if(pair?.kind==='qr')return {queen:pair.x,rook:pair.y}
}

function pieces(board){
  const pair=sliderPair(board)
  if(pair)return [pair.queen,pair.rook]
}

function lookup(table,board,queen,rook){
  const side=Math.sign(board.cells[queen])
  const a=small(side>0?board.white:board.black)
  const k=small(side>0?board.black:board.white)
  return score(table,a,small(queen),small(rook),k,board.turn!==side,board.half)
}

export const createProbe=table=>sliderProbe(table,pieces,lookup)
