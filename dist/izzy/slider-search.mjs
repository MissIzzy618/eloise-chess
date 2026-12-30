// Values belong to the mover. Captures reset the clock and use the
// independently solved single-piece tables. A completed root ranking is
// exact even when a user budget interrupts the later variation expansion.
import {lonePiece} from './ending-material.mjs'
import {QUEEN,ROOK,uci} from './board.mjs'
import {small,index,DRAW,ILLEGAL} from './three-index.mjs'
import {kqk,krk} from './three-data.mjs'
import {decode} from './three.mjs'
import {repeated} from './exact.mjs'

function single(board){
  const p=lonePiece(board)
  if(p<0)return 0
  // Capturing the only major piece leaves a bare king against a lone minor.
  const type=Math.abs(board.cells[p])
  if(type!==ROOK&&type!==QUEEN)return 0
  const side=Math.sign(board.cells[p])
  const a=small(side>0?board.white:board.black)
  const k=small(side>0?board.black:board.white)
  const other=board.turn!==side
  const d=decode(type===QUEEN?kqk:krk,index(a,small(p),k,other))
  if(d===ILLEGAL)throw Error('Illegal single slider')
  if(d===DRAW||d+board.half>100)return 0
  return (other?-1:1)*(127-d)
}

export function sliderProbe(table,pieces,lookup){
  const read=(board,pair)=>pair?lookup(table,board,...pair):single(board)
  return function probe(board,legal,count,mate,tick){
    if(!table||board.half>=100||board.castle)return
    const pair=pieces(board)
    if(!pair||repeated(board,...pair)||!tick())return
    const value=v=>Math.sign(v)*(mate-127+Math.abs(v))
    const expected=value(read(board,pair))
    function after(move){
      board.push(move)
      try{return read(board,pieces(board))}
      finally{board.pop()}
    }
    const rows=[]
    for(const move of legal){
      if(!tick())return
      const code=after(move)
      rows.push({move,code,score:code?Math.sign(code)-value(code):0})
    }
    rows.sort((a,b)=>b.score-a.score)
    if(rows[0].score!==expected)throw Error('Inconsistent slider root')
    return rows.slice(0,count).map(({move,code,score})=>{
      const pv=[uci(move)],start=board.ply
      if(!code)return {score,pv}
      try{
        board.push(move)
        while(Math.abs(code)<127){
          code=-code-Math.sign(code)
          let choice
          for(const next of board.legalMoves()){
            if(!tick())return {score,pv}
            if(after(next)===code){choice=next;break}
          }
          if(!choice)throw Error('Inconsistent slider distance')
          pv.push(uci(choice))
          board.push(choice)
        }
      }finally{while(board.ply>start)board.pop()}
      return {score,pv}
    })
  }
}
