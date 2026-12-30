// Original clock-aware KPK solver. A legal non-capturing king move spends
// one reversible ply. A pawn step resets that counter and advances the
// pawn to an already solved rank, or promotes into a solved material class.
import assert from 'node:assert/strict'
import {Board,KING,PAWN,ROOK,QUEEN,from,to,promotion} from '../../dist/izzy/board.mjs'
import {index,wide,small,DRAW,ILLEGAL} from '../../dist/izzy/three-index.mjs'
import {pawnIndex,BLOCK,PAWN_SIZE} from '../../dist/izzy/pawn-index.mjs'
import {solve} from '../three/build.mjs'

export function build(){
  const sliders={[QUEEN]:solve(QUEEN),[ROOK]:solve(ROOK)}
  // table[r][id] is the number of plies to mate with r reversible
  // plies left. r=0 is the boundary after an intended draw claim.
  const table=Array.from({length:101},()=>new Uint8Array(PAWN_SIZE).fill(ILLEGAL))
  const board=new Board()
  board.castle=0
  let legal=0,edges=0,draws=0,wins=0,longest=0,lastChanged=0
  const count=new Uint8Array(BLOCK)
  const kingMoves=new Uint16Array(BLOCK*8)
  const initial=new Uint8Array(BLOCK)
  const pawnBest=new Uint8Array(BLOCK)

  // Enumerate with the original move generator, retaining all king edges
  // and the shortest available conversion by any pawn step. A defender who
  // can take the pawn always draws. Minor-piece promotion is a dead draw.
  for(let block=23;block>=0;block--){
    const base=block*BLOCK,p=8*((block>>2)+1)+(block&3)
    initial.fill(ILLEGAL)
    pawnBest.fill(DRAW)
    count.fill(0)
    for(let a=0;a<64;a++)for(let k=0;k<64;k++){
      if(a===k||a===p||k===p)continue
      const pawn=wide(p)
      board.cells.fill(0)
      board.cells[board.white=wide(a)]=KING
      board.cells[board.black=wide(k)]=-KING
      board.cells[pawn]=PAWN
      for(const side of [1,-1]){
        board.turn=side
        if(board.inCheck(-side))continue
        const id=pawnIndex(a,p,k,side<0,false)-base
        assert.equal(id,128*a+2*k+Number(side<0))
        legal++
        const moves=board.legalMoves()
        edges+=moves.length
        initial[id]=!moves.length&&board.inCheck()?0:DRAW
        for(const move of moves){
          const target=small(to(move))
          if(to(move)===pawn){
            assert.equal(side,-1)
            count[id]=0
            break
          }
          if(from(move)!==pawn){
            const dest=side>0?128*target+2*k+1:128*a+2*target
            kingMoves[8*id+count[id]++]=dest
            continue
          }
          const piece=promotion(move)
          let d
          if(!piece){
            const next=pawnIndex(a,target,k,true,false)
            assert.ok(next>=base+BLOCK)
            d=table[100][next]
          }else if(sliders[piece])d=sliders[piece][index(a,target,k,true)]
          else d=DRAW
          assert.notEqual(d,ILLEGAL)
          pawnBest[id]=Math.min(pawnBest[id],d+1)
        }
      }
    }
    table[0].set(initial,base)
    for(let r=1;r<=100;r++){
      let changed=false
      const prev=table[r-1],current=table[r]
      for(let i=0;i<BLOCK;i++){
        let best=initial[i]
        if(best===ILLEGAL)continue
        if(i&1){
          // A losing defender maximizes resistance. A single draw suffices.
          if(count[i]){
            best=0
            for(let j=0;j<count[i];j++){
              const child=prev[base+kingMoves[8*i+j]]
              if(child>=DRAW){
                assert.equal(child,DRAW)
                best=DRAW
                break
              }
              best=Math.max(best,child+1)
            }
          }
        }else{
          best=pawnBest[i]
          for(let j=0;j<count[i];j++){
            const child=prev[base+kingMoves[8*i+j]]
            assert.notEqual(child,ILLEGAL)
            best=Math.min(best,child+1)
          }
        }
        assert.ok(best<=prev[base+i])
        if(best!==prev[base+i])changed=true
        current[base+i]=best
      }
      if(changed)lastChanged=Math.max(lastChanged,r)
      else{
        // A fixed point for this pawn square stays fixed. All pawn edges
        // are independent of r and the kings only use the preceding layer.
        const row=current.subarray(base,base+BLOCK)
        for(let n=r+1;n<=100;n++)table[n].set(row,base)
        break
      }
    }
    for(const d of table[100].subarray(base,base+BLOCK)){
      if(d===ILLEGAL)continue
      if(d===DRAW)draws++
      else{wins++;longest=Math.max(longest,d)}
    }
  }
  assert.equal(legal,wins+draws)
  return {table,stats:{legal,edges,wins,draws,longest,lastChanged}}
}
if(import.meta.main){
  const {table,stats}=build()
  const codes=new Map()
  const changes=[]
  for(let i=0;i<PAWN_SIZE;i++){
    let key=String.fromCharCode(table[0][i]),n=0
    for(let r=1;r<=stats.lastChanged;r++)if(table[r][i]!==table[r-1][i]){
      key+=String.fromCharCode(r,table[r][i])
      n++
    }
    codes.set(key,(codes.get(key)||0)+1)
    changes[n]=(changes[n]||0)+1
  }
  console.log({...stats,profiles:codes.size,changes})
}
