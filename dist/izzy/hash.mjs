import {from,to,CASTLE,EP,ROOK} from './board.mjs'

// Two 32-bit lanes avoid BigInt arithmetic in the inner search. The stream
// is fixed across browsers, Node versions and trials.
const RIGHTS=12*128,FILE=RIGHTS+16,SIDE=FILE+8
const keys=new Int32Array(2*(SIDE+1))
let seed=0x6182026
for(let i=0;i<keys.length;i++){
  seed=(seed+0x9e3779b9)|0
  let x=Math.imul(seed^(seed>>>16),0x21f0aaad)
  x=Math.imul(x^(x>>>15),0x735a2d97)
  keys[i]=x^(x>>>15)
}
const piece=(p,s)=>((p>0?p-1:5-p)*128+s)*2
const file=s=>(FILE+(s&7))*2

// Indexed by search ply. Popping a move requires no hash updates.
// The board hash is reusable for move hints. Scores also need the clock
// and the path through positions since the last capture or pawn move.
export class HashTrail{
  constructor(board,maxPly){
    this.lo=new Int32Array(maxPly+1)
    this.hi=new Int32Array(maxPly+1)
    this.ep=new Int8Array(maxPly+1)
    this.context=new Int32Array(maxPly+1)
    const castle=(RIGHTS+board.castle)*2
    const ep=this.ep[0]=board.legalEp()
    for(let lane=0;lane<2;lane++){
      let h=keys[castle+lane]
      if(board.turn===-1)h^=keys[SIDE*2+lane]
      if(ep>=0)h^=keys[file(ep)+lane]
      for(let s=0;s<120;s++){
        if(board.cells[s])h^=keys[piece(board.cells[s],s)+lane]
      }
      ;(lane?this.hi:this.lo)[0]=h
    }
    // The table lives for one search, so history before the root is fixed.
    this.context[0]=board.half?0x618:0
  }

  advance(board,ply){
    const prev=board.stack[board.ply-1]
    const m=prev.move,a=from(m),b=to(m)
    const first=piece(prev.piece,a),last=piece(board.cells[b],b)
    const old=this.ep[ply-1],ep=this.ep[ply]=board.legalEp()
    for(let lane=0;lane<2;lane++){
      const trail=lane?this.hi:this.lo
      let h=trail[ply-1]^keys[2*SIDE+lane]^keys[first+lane]^keys[last+lane]
      if(prev.captured)h^=keys[piece(prev.captured,m&EP?b+16*board.turn:b)+lane]
      if(m&CASTLE){
        const rook=-board.turn*ROOK
        h^=keys[piece(rook,b>a?a+3:a-4)+lane]^keys[piece(rook,(a+b)>>1)+lane]
      }
      if(prev.castle!==board.castle)
        h^=keys[2*(RIGHTS+prev.castle)+lane]^keys[2*(RIGHTS+board.castle)+lane]
      if(old>=0)h^=keys[file(old)+lane]
      if(ep>=0)h^=keys[file(ep)+lane]
      trail[ply]=h
    }
    this.context[ply]=board.half?
      Math.imul(this.context[ply-1]^this.lo[ply-1],0x9e3779b1)^this.hi[ply-1]:0
  }
}

const EXACT=1,UPPER=2,LOWER=3
// Only use scores at identical remaining depth. Normalize mate scores so
// an entry can be read at a different distance from the current root.
const adjust=(value,ply)=>Math.abs(value)>29000?value+Math.sign(value)*ply:value

export class Table{
  constructor(bits,limit=Infinity){
    if(!Number.isInteger(bits)||bits<1||bits>20)throw Error('Invalid table size')
    if(limit!==Infinity&&(!Number.isSafeInteger(limit)||limit<1))throw Error('Invalid table limit')
    const slots=1<<bits
    this.mask=slots-1
    // Each save belongs to a charged visit, so there can be at most
    // limit distinct slots. Keep the direct table for unbounded searches.
    // Record 0 is always empty. The largest directory entry is 65,535.
    this.address=slots>=4&&limit<=slots/2&&limit<=65535?new Uint16Array(slots):null
    this.used=0
    const size=this.address?limit+1:slots
    this.lo=new Int32Array(size)
    this.hi=new Int32Array(size)
    this.context=new Int32Array(size)
    this.clock=new Uint8Array(size)
    this.moves=new Int32Array(size)
    this.values=new Int16Array(size)
    this.bounds=new Uint8Array(size)
    this.depth=new Uint8Array(size)
  }

  hint(hash,ply){
    const slot=hash.lo[ply]&this.mask
    const i=this.address?this.address[slot]:slot
    return this.lo[i]===hash.lo[ply]&&this.hi[i]===hash.hi[ply]?this.moves[i]:0
  }

  // Caller has already matched both lanes. Avoid score cutoffs inside
  // the principal variation, so exact lines are reconstructed in full.
  cutoff(hash,ply,clock,depth,alpha,beta){
    const slot=hash.lo[ply]&this.mask
    const i=this.address?this.address[slot]:slot
    if(this.depth[i]!==depth||this.clock[i]!==clock||this.context[i]!==hash.context[ply])return
    const score=adjust(this.values[i],-ply)
    if((score<=alpha&&this.bounds[i]!==LOWER)||(score>=beta&&this.bounds[i]!==UPPER))
      return score
  }

  save(hash,ply,clock,depth,alpha,beta,score,move){
    const slot=hash.lo[ply]&this.mask
    let i=slot
    if(this.address){
      i=this.address[slot]
      if(!i){
        if(this.used+1>=this.lo.length)throw Error('More table slots than visits')
        i=this.address[slot]=++this.used
      }
    }
    this.lo[i]=hash.lo[ply]
    this.hi[i]=hash.hi[ply]
    this.context[i]=hash.context[ply]
    this.clock[i]=clock
    this.moves[i]=move
    this.values[i]=adjust(score,ply)
    this.bounds[i]=score<=alpha?UPPER:score>=beta?LOWER:EXACT
    this.depth[i]=depth
  }
}
