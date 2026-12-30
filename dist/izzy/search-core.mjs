import {material,evaluator,values} from './eval.mjs'
export {material}
import {HashTrail,Table} from './hash.mjs'
import {uci,EP,to,from,promotion} from './board.mjs'

// Browser and versioned match runners share this release configuration.
// search() by itself retains its simple control defaults for experiments.
export const profile=Object.freeze({
  quiescence:true,qLimit:8,table:true,tableBits:16,positional:true,
  rootOrder:true,pvs:true,history:true,iterative:true,lazyQuiet:true,exactEndings:true,pawnEndings:true,bishopKnight:true,queenRook:true,equalSliders:true,majorMinor:true,clockClaims:true
})
export const MATE=30000
const INF=MATE+1
// Stable insertion sort moves forcing material changes before quiet moves.
// Sorting costs little when the majority of moves share priority zero.
const historyIndex=(board,m)=>(board.cells[from(m)]+6)*128+to(m)

function order(board,moves,priority,hint,killers,history,ply){
  for(let i=0;i<moves.length;i++){
    const m=moves[i]
    const victim=m&EP?1:Math.abs(board.cells[to(m)])
    let rank=0
    if(m===hint)rank=100000
    else if(victim||promotion(m))
      rank=20000+10*(values[victim]+values[promotion(m)])-values[Math.abs(board.cells[from(m)])]
    else if(killers&&m===killers[2*ply])rank=18000
    else if(killers&&m===killers[2*ply+1])rank=17000
    else if(history)rank=history[historyIndex(board,m)]
    let j=i
    while(j&&priority[j-1]<rank){
      priority[j]=priority[j-1]
      moves[j]=moves[j-1]
      j--
    }
    priority[j]=rank
    moves[j]=m
  }
}

// Return exact scores for the best 'count' root moves, in stable order.
// 'prune: false' is a deliberately slow control for verification.
export function runSearch(board,{
  depth=3,count=1,prune=true,ordered=true,quiescence=false,qLimit=8,ms=Infinity,nodes:limit=Infinity,
  clockClaims=false,exactEndings=false,pawnEndings=false,lmr=false,lazyQuiet=false,killers=false,history=false,pvs=false,
  rootOrder=false,positional=false,weights,table=false,tableBits=16,iterative=ms<Infinity||limit<Infinity,onIteration,stopRequested
}={},probe){
  if(!Number.isInteger(qLimit)||qLimit<0||qLimit>64||!Number.isInteger(depth)||depth<1||depth>100||!Number.isInteger(count)||count<1||
     !(ms>=0)||!(limit===Infinity||Number.isSafeInteger(limit)&&limit>=1))
    throw Error('Invalid search limits')
  const start=performance.now()
  // A finite extension also bounds chains of captures with checking evasions.
  const extra=quiescence?qLimit:0
  const pv=Array.from({length:depth+extra+1},()=>[])
  const lists=Array.from({length:depth+extra+1},()=>[])
  const raw=positional?evaluator(weights):material
  // A static leaf or a stand-pat score can overlook a quiet declaration.
  // The draw is an option, so it is a lower bound for the side to move.
  const evaluate=clockClaims?b=>{
    const score=raw(b)
    return score<0&&b.half===99&&b.canDeclareFifty()?0:score
  }:raw
  const cache=table&&prune?new Table(tableBits,limit):null
  const hash=cache?new HashTrail(board,depth):null
  let hints=0,cutoffs=0,reduced=0,restored=0
  const priority=[]
  const refutations=killers?new Int32Array(2*depth):null
  const frequency=history?new Int32Array(13*128):null
  function reward(move,ply,remaining){
    if(promotion(move)||move&EP||board.cells[to(move)])return
    if(refutations&&move!==refutations[2*ply]){
      refutations[2*ply+1]=refutations[2*ply]
      refutations[2*ply]=move
    }
    if(frequency){
      const index=historyIndex(board,move)
      frequency[index]+=remaining**2
      if(frequency[index]>=16384){
        for(let i=0;i<frequency.length;i++)frequency[i]>>=1
      }
    }
  }
  const deadline=start+ms,stop=Symbol('stop')
  const rootPly=board.ply
  let nodes=0,target=0,horizon=0
  function enter(){
    if(nodes>=limit||(nodes%128===0&&(performance.now()>=deadline||stopRequested?.())))throw stop
    nodes++
  }
  function visit(ply,alpha,beta,skip=0){
    enter()
    const line=pv[ply]
    line.length=0
    const remaining=target-ply-skip
    const leaf=ply+skip===horizon
    // If this position can be claimed, either the mover could have
    // declared the intended move or the opponent can now take the draw.
    const draw=board.dead()||board.half>=100||board.threefold()
    const originalAlpha=alpha
    let hint=0,bestMove=0
    if(cache&&remaining>0&&!draw){
      hash.advance(board,ply)
      hint=cache.hint(hash,ply)
      if(hint){
        hints++
        const bound=cache.cutoff(hash,ply,board.half,remaining,alpha,beta)
        if(bound!==undefined){cutoffs++;return bound}
      }
    }
    // In check, every legal evasion must be searched. Otherwise a quiet
    // leaf may stand pat, but only after ruling out stalemate.
    const stand=!draw&&!leaf&&remaining<=0&&!board.inCheck()
    let best=stand?evaluate(board):-INF
    if(stand&&prune&&best>alpha)alpha=best
    let legal=0
    const late=lmr&&prune&&remaining>=3&&alpha+1===beta&&!board.inCheck()
    if(lazyQuiet&&stand&&prune&&best>=beta)return board.canMoveOutOfCheck()?best:0
    const candidates=board.candidates(lists[ply],lazyQuiet&&stand)
    if(ordered&&!draw&&!leaf)
      order(board,candidates,priority,hint,remaining>0&&refutations,remaining>0&&frequency,ply)
    for(const move of candidates){
      const quiet=stand&&!promotion(move)&&!(move&EP)&&!board.cells[to(move)]
      board.push(move)
      if(board.inCheck(-board.turn)){board.pop();continue}
      legal++
      if(stand&&prune&&best>=beta){board.pop();return best}
      if(quiet){
        board.pop()
        if(ordered)break
        continue
      }
      if(leaf||draw){
        board.pop()
        return draw?0:evaluate(board)
      }
      // Test later moves in a one-centipawn window. A promising move still
      // inside the full window needs an exact re-search before updating PV.
      const scout=pvs&&prune&&remaining>0&&best!==-INF&&alpha+1<beta
      let score
      if(late&&legal>3&&!promotion(move)&&!board.stack[board.ply-1].captured&&!board.inCheck()){
        reduced++
        score=-visit(ply+1,-beta,-alpha,skip+1)
        if(score>alpha){
          restored++
          score=-visit(ply+1,-beta,-alpha,skip)
        }
      }else{
        score=-visit(ply+1,scout?-alpha-1:-beta,-alpha,skip)
        if(scout&&score>alpha&&score<beta)score=-visit(ply+1,-beta,-alpha,skip)
      }
      board.pop()
      if(score>best){
        bestMove=move
        best=score
        line.length=0
        line.push(move,...pv[ply+1])
        if(prune&&best>alpha){
          alpha=best
          if(alpha>=beta){
            if(remaining>0&&(killers||history))reward(move,ply,remaining)
            break
          }
        }
      }
    }
    if(!legal){
      if(lazyQuiet&&stand)return board.canMoveOutOfCheck()?best:0
      return board.inCheck()?ply-MATE:0
    }
    if(cache&&remaining>0)cache.save(hash,ply,board.half,remaining,originalAlpha,beta,best,bestMove)
    return best
  }

  const terminal=board.outcome()
  const legal=terminal?[]:board.legalMoves()
  // A legal fallback for budgets that cannot even fit one complete ply.
  // Its nominal score is never broadcast as a completed analysis.
  let lines=legal.slice(0,count).map(move=>({score:0,pv:[uci(move)]}))
  let completed=0,staticOnly=false,previous=0,solved=false
  // A capture storm can consume the entire budget before depth one. In
  // bounded searches first rank all moves without tactical extensions.
  const safety=iterative&&extra>0&&(ms<Infinity||limit<Infinity)
  try{
    if(exactEndings&&probe&&legal.length&&limit>legal.length){
      const batch=probe(board,legal,count,MATE,()=>{
        if(nodes>=limit||nodes%128===0&&(performance.now()>=deadline||stopRequested?.()))return false
        nodes++
        return true
      },pawnEndings)
      if(batch){
        solved=true
        lines=batch
        completed=1
        onIteration?.({lines,depth:completed,nodes,solved})
      }
    }
    for(let pass=iterative?(safety?0:1):depth;!solved&&legal.length&&pass<=depth;pass++){
      enter()
      target=Math.max(1,pass)
      horizon=pass?target+extra:1
      if(rootOrder)order(board,legal,priority,previous)
      const batch=[]
      let leader=0
      for(const move of legal){
        const threshold=prune&&batch.length===count?batch.at(-1).score:-INF
        board.push(move)
        const scout=pvs&&threshold!==-INF
        let score=-visit(1,scout?-threshold-1:-INF,-threshold)||0
        if(scout&&score>threshold)score=-visit(1,-INF,-threshold)||0
        board.pop()
        if(score<=threshold)continue
        if(!batch.length||score>batch[0].score)leader=move
        batch.push({score,pv:[move,...pv[1]].map(uci)})
        batch.sort((a,b)=>b.score-a.score)
        if(batch.length>count)batch.pop()
      }
      previous=leader
      lines=batch
      completed=target
      staticOnly=!pass
      if(!staticOnly)onIteration?.({lines,depth:completed,nodes})
    }
  }catch(error){
    if(error!==stop)throw error
  }finally{
    while(board.ply>rootPly)board.pop()
  }
  if(staticOnly)onIteration?.({lines,depth:completed,nodes})
  return {lines,depth:completed,nodes,hints,cutoffs,reduced,restored,staticOnly,solved,terminal,ms:performance.now()-start}
}
