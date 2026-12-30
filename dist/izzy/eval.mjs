import {compiled} from './fast-eval.mjs'
import {PAWN,KNIGHT,BISHOP,ROOK,QUEEN,KING,dirs} from './board.mjs'

export const values=[0,100,320,330,500,900,0]
const phaseUnits=[0,0,1,1,2,4,0]
const mobilityUnits=[0,0,4,4,2,1,0]
const threats=[0,0,3,3,4,6,0]
const passed=[0,3,6,12,24,42,75,0]
const center=[0,1,2,3,3,2,1,0]
const distance=(a,b)=>Math.max(Math.abs((a&7)-(b&7)),Math.abs((a>>4)-(b>>4)))

export function material(board){
  let total=0
  for(let i=0;i<120;i++){
    const p=board.cells[i]
    if(p)total+=p>0?values[p]:-values[-p]
  }
  return total*board.turn||0
}

// Percentages, with a common neutral scale for ablations and tuning.
export const defaults=Object.freeze({placement:100,pawns:100,mobility:100,safety:100,ending:100})

// Scratch files use a one-file border. Each bit denotes a pawn's rank.
// One evaluator belongs to one search, so leaves reuse the same storage.
export function evaluator(settings={},backend=compiled){
  const weights={...defaults,...settings}
  for(const [key,n] of Object.entries(weights)){
    if(!Object.hasOwn(defaults,key)||!Number.isInteger(n)||n<0||n>300)
      throw Error('Invalid evaluation weight '+key)
  }
  if(backend)return backend(weights)
  const white=new Uint8Array(10),black=new Uint8Array(10)
  const pieces=new Uint8Array(64)
  // Bit 0 marks White pawn control, bit 1 Black. The 0x88 padding
  // keeps off-file attacks disjoint from playable squares.
  const controlled=new Uint8Array(128)
  return function evaluate(board,detail){
    const cells=board.cells
    white.fill(0)
    black.fill(0)
    controlled.fill(0)
    let phase=0,base=0,n=0,whiteBishops=0,blackBishops=0
    for(let s=0;s<120;s++){
      const p=cells[s]
      if(!p)continue
      pieces[n++]=s
      const type=Math.abs(p)
      base+=p>0?values[type]:-values[type]
      phase+=phaseUnits[type]
      if(type===PAWN){
        ;(p>0?white:black)[1+(s&7)]|=1<<(s>>4)
        const target=s+16*p,bit=p>0?1:2
        controlled[target-1]|=bit
        controlled[target+1]|=bit
      }
      if(type===BISHOP){
        if(p>0)whiteBishops++
        else blackBishops++
      }
    }
    // 24 phase units at the start. Promotions may temporarily exceed it.
    phase=Math.min(24,phase)
    let placement=30*((whiteBishops>=2)-(blackBishops>=2))
    let pawns=0,mobility=0,safety=0,ending=0
    for(let i=0;i<n;i++){
      const s=pieces[i],type=Math.abs(cells[s]),side=cells[s]>0?1:-1
      const x=s&7,y=s>>4,file=x+1,rank=side>0?y:7-y
      const own=side>0?white:black,enemy=side>0?black:white
      const central=center[x]+center[y],forward=side*16
      if(type===PAWN){
        placement+=side*(center[x]*Math.min(3,rank)*2+rank*2)
        const ahead=side>0?255<<(y+1):(1<<y)-1
        const neighbors=own[file-1]|own[file+1]
        if(!neighbors)pawns-=side*12
        if(own[file]&ahead)pawns-=side*16
        else if(!((enemy[file-1]|enemy[file]|enemy[file+1])&ahead)){
          pawns+=side*passed[rank]
          ending+=side*passed[rank]
        }
        if(neighbors&((1<<y)|(1<<(y-side))))pawns+=side*7
        if(cells[s+forward])pawns-=side*4
        continue
      }
      if(type===KING){
        ending+=side*10*central
        // Prefer a sheltered flank in the middlegame.
        safety+=side*((rank===0&&[1,2,6].includes(x)?18:0)-5*central)
        for(let f=Math.max(0,x-1);f<=Math.min(7,x+1);f++){
          const front=s+forward+f-x
          if(cells[front]===side)safety+=side*13
          else if(cells[front+forward]===side)safety+=side*6
          if(!own[f+1])safety-=side*10
        }
        continue
      }
      if(type===KNIGHT)placement+=side*(10*central-30)
      if(type===BISHOP)placement+=side*(4*central-12)
      if(type===ROOK){
        if(!own[file])placement+=side*(enemy[file]?10:20)
        if(rank===6)placement+=side*16
      }
      const king=side>0?board.black:board.white
      const enemyBit=side>0?2:1
      let reach=0,pressure=0
      for(const step of dirs[type]){
        for(let b=s+step;!(b&0x88);b+=step){
          if(cells[b]*side>0)break
          if(!(controlled[b]&enemyBit))reach++
          if(distance(b,king)<=1)pressure++
          if(cells[b]||type===KNIGHT)break
        }
      }
      mobility+=side*reach*mobilityUnits[type]
      safety+=side*pressure*threats[type]
    }
    // In a winning ending, bring our king closer to the weaker king.
    if(Math.abs(base)>=400)ending+=Math.sign(base)*8*(7-distance(board.white,board.black))
    safety=Math.trunc(safety*phase/24)
    ending=Math.trunc(ending*(24-phase)/24)
    if(detail)Object.assign(detail,{base,placement,pawns,mobility,safety,ending,phase})
    const scaled=weights.placement*placement+weights.pawns*pawns+weights.mobility*mobility+
      weights.safety*safety+weights.ending*ending
    return (base+Math.trunc(scaled/100))*board.turn||0
  }
}
