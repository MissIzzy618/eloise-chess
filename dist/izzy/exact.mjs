import {KING,from,to,uci} from './board.mjs'
import {DRAW} from './three-index.mjs'

// A forced continuation strictly descends in distance after the chosen
// root move. No future position can occur twice along that continuation.
// If a previous position already occurred twice, a player could claim by
// returning to it even once. Fall back to history-aware search in that case.
export function repeated(board,p,q=-1){
  const end=Math.max(0,board.ply-board.half)
  if(board.ply-end<4)return false
  let w=board.white,b=board.black
  const seen=new Set()
  for(let i=board.ply;i>=end;i--){
    const key=(((w*128+b)*128+p)*128+q)*2+(i&1)
    if(seen.has(key))return true
    seen.add(key)
    if(i===end)break
    const prior=board.stack[i-1]
    if(prior.castle)break
    if(prior.piece===KING)w=from(prior.move)
    else if(prior.piece===-KING)b=from(prior.move)
    else if(to(prior.move)===q)q=from(prior.move)
    else p=from(prior.move)
  }
  return false
}

// One-ply search with exact successor values. Charge every table read to
// the normal budget. A truncated PV never changes a completed root score.
export function rank(board,legal,count,mate,tick,strong,distance){
  const sign=strong===board.turn?1:-1
  const rows=[]
  function read(move){
    board.push(move)
    try{return distance(board,strong)}
    finally{board.pop()}
  }
  for(const move of legal){
    if(!tick())return
    const d=read(move)
    rows.push({move,d,score:d===DRAW?0:sign*(mate-1-d)})
  }
  rows.sort((a,b)=>b.score-a.score)
  return rows.slice(0,count).map(({move,d,score})=>{
    const pv=[uci(move)],start=board.ply
    if(score){
      try{
        board.push(move)
        while(d>0){
          let next
          for(const candidate of board.legalMoves()){
            if(!tick())return {score,pv}
            if(read(candidate)===d-1){next=candidate;break}
          }
          if(!next)throw Error('Inconsistent ending distance')
          pv.push(uci(next))
          board.push(next)
          d--
        }
      }finally{while(board.ply>start)board.pop()}
    }
    return {score,pv}
  })
}
