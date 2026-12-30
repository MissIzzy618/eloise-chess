// Original retrograde solver. Run offline with Node. There is no online
// tablebase service, downloaded data, engine evaluation or search dependency.
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {Board,KING,QUEEN,ROOK,to,from} from '../../dist/izzy/board.mjs'
import {index,representatives,small,wide,SIZE,ILLEGAL,DRAW} from '../../dist/izzy/three-index.mjs'

export function solve(type){
  assert.ok(type===QUEEN||type===ROOK)
  assert.equal(representatives.length,10)
  const dist=new Uint8Array(SIZE).fill(ILLEGAL)
  const remaining=new Uint8Array(SIZE)
  const parents=Array.from({length:SIZE},()=>[])
  const queue=new Uint32Array(SIZE)
  let head=0,tail=0
  const board=new Board()
  board.castle=0
  for(const k of representatives)for(let a=0;a<64;a++)for(let p=0;p<64;p++){
    if(k===a||p===a||p===k)continue
    board.cells.fill(0)
    board.cells[board.white=wide(a)]=KING
    board.cells[board.black=wide(k)]=-KING
    board.cells[wide(p)]=type
    for(const side of [1,-1]){
      board.turn=side
      if(board.inCheck(-side))continue // the previous mover left its king attacked
      const id=index(a,p,k,side<0)
      assert.equal(dist[id],ILLEGAL)
      dist[id]=DRAW
      const moves=board.legalMoves()
      remaining[id]=moves.length
      if(!moves.length&&board.inCheck()){
        assert.equal(side,-1)
        dist[id]=0
        queue[tail++]=id
      }
      for(const move of moves){
        const dst=small(to(move))
        // Capturing the slider gives bare kings. Its draw edge stays in
        // the outdegree but never enters the queue of forced mates.
        if(side<0&&dst===p)continue
        const child=side<0?index(a,p,dst,false):small(from(move))===a?
          index(dst,p,k,true):index(a,dst,k,true)
        parents[child].push(id)
      }
    }
  }
  // Breadth first. Attacker needs one winning move, defender must have
  // no escape. Parallel edges to the same symmetry class count separately.
  while(head<tail){
    const child=queue[head++]
    for(const id of parents[child]){
      if(dist[id]!==DRAW)continue
      if((id&1)&&--remaining[id])continue
      dist[id]=dist[child]+1
      queue[tail++]=id
    }
  }
  for(let i=0;i<SIZE;i++){
    if(dist[i]===ILLEGAL)assert.equal(parents[i].length,0)
    else if(dist[i]!==DRAW)assert.notEqual(dist[i]%2,i%2)
  }
  return dist
}

// A dense table avoids sharing the symmetry or 0x88 logic with the
// independent checker. Layout is [attacker, slider, defender, turn].
export function expand(dist){
  const all=new Uint8Array(64**3*2)
  let i=0
  for(let a=0;a<64;a++)for(let p=0;p<64;p++)for(let k=0;k<64;k++){
    all[i++]=dist[index(a,p,k,false)]
    all[i++]=dist[index(a,p,k,true)]
  }
  return all
}

if(import.meta.main){
  assert.ok(process.argv[2],'Pass a directory for raw verification files')
  for(const type of [QUEEN,ROOK]){
    const name=type===QUEEN?'kqk':'krk'
    const dist=solve(type),full=expand(dist)
    writeFileSync(resolve(process.argv[2],name+'.bin'),full)
    const counts={}
    for(const d of full)counts[d]=(counts[d]??0)+1
    console.log(JSON.stringify({name,counts}))
  }
}
