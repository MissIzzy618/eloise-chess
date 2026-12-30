import {frozen} from './wall.mjs'

// Signed pieces, White positive. a1 = 0, h8 = 119. Off-board mask 0x88.
export const PAWN=1, KNIGHT=2, BISHOP=3, ROOK=4, QUEEN=5, KING=6
export const START='rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
export const letters=' pnbrqk'
const files='abcdefgh'
const knight=[33,31,18,14,-14,-18,-31,-33]
const diagonal=[17,15,-15,-17], straight=[16,1,-1,-16]
const all=[...diagonal,...straight]
export const dirs=[null,null,knight,diagonal,straight,all,all]
const rights=new Uint8Array(128).fill(15)
for(const [sq,mask] of [[4,3],[0,2],[7,1],[116,12],[112,8],[119,4]])rights[sq]^=mask

// Moves pack two 7-bit squares, a promotion piece and two special flags.
export const EP=1<<17, CASTLE=1<<18
const pack=(a,b)=>a|(b<<7)
export const from=m=>m&127, to=m=>(m>>7)&127, promotion=m=>(m>>14)&7
export const name=sq=>files[sq&7]+((sq>>4)+1)
export const uci=m=>name(from(m))+name(to(m))+(letters[promotion(m)]||'').trim()
export const square=s=>files.indexOf(s[0])+16*(Number(s[1])-1)

function pawnMove(list,a,b){
  const move=pack(a,b)
  if(b<8||b>=112){
    for(let p=QUEEN;p>=KNIGHT;p--)list.push(move|(p<<14))
  }else list.push(move)
}

// Every reply must leave dead material. En passant leaves a pawn.
function forcedCapture(board,first){
  if(!board.cells[to(first)])return false
  const ends=m=>{
    if(!board.cells[to(m)]||promotion(m))return false
    board.push(m)
    try{return board.insufficient()}finally{board.pop()}
  }
  if(!ends(first))return false
  for(const m of board.legalMoves())if(m!==first&&!ends(m))return false
  return true
}

export class Board{
  constructor(fen=START){
    const fields=fen.trim().split(/\s+/)
    const [pieces,turn,castle,ep,half,full]=fields
    const ranks=pieces.split('/')
    if(fields.length!==6||ranks.length!==8||!/^([wb])$/.test(turn)||
       !/^(-|K?Q?k?q?)$/.test(castle)||!/^(-|[a-h][36])$/.test(ep)||
       !/^\d+$/.test(half)||!/^\d+$/.test(full)||+full<1||
       !Number.isSafeInteger(+half)||!Number.isSafeInteger(+full))throw Error('Invalid FEN')
    this.cells=new Int8Array(128)
    this.turn=turn==='w'?1:-1
    this.castle=0
    this.ep=ep==='-'?-1:square(ep)
    this.half=+half
    this.full=+full
    this.white=this.black=-1
    this.stack=[]
    this.ply=0
    for(let i=0;i<8;i++){
      let x=0
      for(const c of ranks[i]){
        if(/[1-8]/.test(c)){x+=Number(c);continue}
        const p=letters.indexOf(c.toLowerCase()),sq=(7-i)*16+x++
        if(p<1||x>8||(p===PAWN&&(i===0||i===7)))throw Error('Invalid FEN piece')
        const side=c===c.toUpperCase()?1:-1
        this.cells[sq]=side*p
        if(p===KING){
          const k=side===1?'white':'black'
          if(this[k]!==-1)throw Error('Duplicate king')
          this[k]=sq
        }
      }
      if(x!==8)throw Error('Invalid FEN rank')
    }
    if(this.white<0||this.black<0||this.inCheck(-this.turn))throw Error('Invalid king position')
    for(let i=0;i<4;i++){
      if(!castle.includes('KQkq'[i]))continue
      const base=i<2?0:112,side=i<2?1:-1
      if(this.cells[base+4]!==side*KING||this.cells[base+(i%2?0:7)]!==side*ROOK)
        throw Error('Invalid castling rights')
      this.castle|=1<<i
    }
    if(this.ep>=0&&((this.ep>>4)!==(this.turn===1?5:2)||this.cells[this.ep]||
       this.cells[this.ep-this.turn*16]!==-this.turn||this.cells[this.ep+this.turn*16]))
      throw Error('Invalid en passant target')
  }

  fen(){
    const ranks=[]
    for(let y=7;y>=0;y--){
      let row='',empty=0
      for(let x=0;x<8;x++){
        const p=this.cells[y*16+x]
        if(!p){empty++;continue}
        if(empty){row+=empty;empty=0}
        row+=p>0?letters[p].toUpperCase():letters[-p]
      }
      ranks.push(row+(empty||''))
    }
    const castle=[...'KQkq'].filter((_,i)=>this.castle&(1<<i)).join('')
    return [ranks.join('/'),this.turn===1?'w':'b',castle||'-',this.ep<0?'-':name(this.ep),this.half,this.full].join(' ')
  }

  attacked(sq,side){
    const cells=this.cells
    const behind=sq-side*16
    if(cells[behind-1]===side||cells[behind+1]===side)return true
    for(const d of knight)if(cells[sq+d]===side*KNIGHT)return true
    for(let i=0;i<8;i++){
      const step=all[i]
      let b=sq+step
      if(cells[b]===side*KING)return true
      while(!(b&0x88)&&!cells[b])b+=step
      if(b&0x88)continue
      const p=cells[b]*side
      if(p===QUEEN||p===(i<4?BISHOP:ROOK))return true
    }
    return false
  }

  inCheck(side=this.turn){return this.attacked(side===1?this.white:this.black,-side)}

  // Outside check, an ordinary move by a non-king piece starting off
  // every king ray proves mobility.
  // Exclude en passant and castling.
  canMoveOutOfCheck(){
    const cells=this.cells,side=this.turn,king=side===1?this.white:this.black
    for(let i=0;i<120;i++){
      if(i&8){i+=7;continue}
      const a=side===1?i:119-i,piece=cells[a]*side
      if(piece<=0||piece===KING)continue
      const dx=(a&7)-(king&7),dy=(a>>4)-(king>>4)
      if(!dx||!dy||dx===dy||dx===-dy)continue
      if(piece===PAWN){
        if(!cells[a+side*16])return true
      }else{
        for(const d of dirs[piece]){
          const b=a+d
          if(!(b&0x88)&&cells[b]*side<=0)return true
        }
      }
    }
    return this.legalMoves(true).length>0
  }

  // Test pins and en passant after pushing each candidate.
  candidates(list=[],tactical=false){
    list.length=0
    const side=this.turn,cells=this.cells
    for(let a=0;a<120;a++){
      if(a&8){a+=7;continue}
      const piece=cells[a]*side
      if(piece<=0)continue
      if(piece===PAWN){
        const b=a+16*side
        if(!cells[b]){
          if(!tactical||b<8||b>=112)pawnMove(list,a,b)
          if(!tactical&&(a>>4)===(side===1?1:6)&&!cells[b+16*side])list.push(pack(a,b+16*side))
        }
        for(let c=b-1;c<=b+1;c+=2){
          if(c&0x88)continue
          if(c===this.ep)list.push(pack(a,c)|EP)
          else if(cells[c]*side<0)pawnMove(list,a,c)
        }
        continue
      }
      for(const d of dirs[piece]){
        for(let b=a+d;!(b&0x88);b+=d){
          const p=cells[b]*side
          if(p<0||(!p&&!tactical))list.push(pack(a,b))
          if(p||piece===KING||piece===KNIGHT)break
        }
      }
      if(piece===KING&&!tactical){
        const mask=side===1?this.castle:this.castle>>2
        if(!(mask&3)||this.attacked(a,-side))continue
        if((mask&1)&&!cells[a+1]&&!cells[a+2]&&!this.attacked(a+1,-side))
          list.push(pack(a,a+2)|CASTLE)
        if((mask&2)&&!cells[a-1]&&!cells[a-2]&&!cells[a-3]&&!this.attacked(a-1,-side))
          list.push(pack(a,a-2)|CASTLE)
      }
    }
    return list
  }

  // Only push generated moves. Use play() for external input.
  push(move){
    const a=from(move),b=to(move),cells=this.cells,p=cells[a],side=this.turn
    const cap=move&EP?b-16*side:b
    const state=this.stack[this.ply]??={}
    this.ply++
    state.move=move
    state.piece=p
    state.captured=cells[cap]
    state.ep=this.ep
    state.half=this.half
    state.castle=this.castle
    this.castle&=rights[a]&rights[b]
    this.ep=Math.abs(p)===PAWN&&Math.abs(a-b)===32?(a+b)>>1:-1
    this.half=Math.abs(p)===PAWN||state.captured?0:this.half+1
    if(side===-1)this.full++
    cells[a]=cells[cap]=0
    cells[b]=promotion(move)*side||p
    if(p===KING)this.white=b
    if(p===-KING)this.black=b
    if(move&CASTLE){
      cells[b>a?a+3:a-4]=0
      cells[(a+b)>>1]=side*ROOK
    }
    this.turn=-side
  }

  pop(){
    if(!this.ply)throw Error('Cannot undo initial position')
    const state=this.stack[--this.ply],move=state.move
    const a=from(move),b=to(move),cells=this.cells,side=this.turn=-this.turn
    if(side===-1)this.full--
    this.castle=state.castle
    this.ep=state.ep
    this.half=state.half
    cells[a]=state.piece
    cells[b]=0
    cells[move&EP?b-16*side:b]=state.captured
    if(state.piece===KING)this.white=a
    if(state.piece===-KING)this.black=a
    if(move&CASTLE){
      cells[b>a?a+3:a-4]=side*ROOK
      cells[(a+b)>>1]=0
    }
    return move
  }

  legalMoves(firstOnly=false){
    const list=this.candidates()
    let n=0
    for(const move of list){
      this.push(move)
      const legal=!this.inCheck(-this.turn)
      this.pop()
      if(legal){
        list[n++]=move
        if(firstOnly)break
      }
    }
    list.length=n
    return list
  }

  play(text){
    const move=this.legalMoves().find(m=>uci(m)===text)
    if(!move)throw Error('Illegal move '+text+' in '+this.fen())
    this.push(move)
    return move
  }

  // Ignore unavailable en passant rights, including pinned captures.
  legalEp(){
    const b=this.ep
    if(b<0)return -1
    const c=b-16*this.turn,cells=this.cells
    for(let a=c-1;a<=c+1;a+=2){
      if(cells[a]!==this.turn)continue
      cells[a]=cells[c]=0
      cells[b]=this.turn
      const safe=!this.inCheck()
      cells[a]=this.turn
      cells[c]=-this.turn
      cells[b]=0
      if(safe)return b
    }
    return -1
  }

  // Two cycles of at least four plies. In the last cycle only,
  // require arrival at the final source and departure from its target.
  threefold(){
    if(this.half<8||this.ply<8)return false
    const end=Math.max(0,this.ply-this.half)+4
    const move=this.stack[this.ply-1].move,a=from(move),b=to(move)
    let arrived=false,left=false
    for(let i=this.ply-3;i>=end;i-=2){
      const prior=this.stack[i].move
      if(to(prior)===a)arrived=true
      if(from(prior)===b)left=true
      if(arrived&&left)return this.repetitions()>=3
    }
    return false
  }

  repetitions(){
    const end=Math.max(0,this.ply-this.half)
    if(this.ply-end<4)return 1
    // Only reversible quiet moves can occur here. Reconstruct the earlier
    // placements exactly, stopping at a loss of castling rights.
    const prev=this.cells.slice()
    let count=1
    for(let i=this.ply-1;i>=end;i--){
      const s=this.stack[i]
      if(s.castle!==this.castle)break
      prev[from(s.move)]=s.piece
      prev[to(s.move)]=0
      if((this.ply-i)%2||this.ply-i<4)continue
      let j=0
      while(j<120&&prev[j]===this.cells[j])j++
      if(j!==120)continue
      if(s.ep>=0){
        this.ep=s.ep
        const possible=this.legalEp()>=0
        this.ep=-1
        if(possible)continue
      }
      count++
    }
    return count
  }

  insufficient(){
    let bishops=0,knights=0
    for(let i=0;i<120;i++){
      const p=Math.abs(this.cells[i])
      if(!p||p===KING)continue
      if(p===BISHOP)bishops|=1<<((i^(i>>4))&1)
      else if(p===KNIGHT)knights++
      else return false
    }
    return bishops?bishops!==3&&!knights:knights<=1
  }

  dead(){
    if(this.insufficient())return 'insufficient'
    if(frozen(this))return 'locked pawns'
  }

  outcome(){
    const first=this.legalMoves(true)[0]
    if(!first)return this.inCheck()?{reason:'checkmate',winner:-this.turn}:{reason:'stalemate'}
    const reason=this.dead()
    if(reason)return {reason}
    if(forcedCapture(this,first))return {reason:'forced capture'}
    if(this.half>=150)return {reason:'75 moves'}
    if(this.repetitions()>=5)return {reason:'fivefold'}
  }

  // At halfmove 99 a claim requires a legal quiet non-pawn move.
  canDeclareFifty(){
    if(this.half!==99)return false
    for(const m of this.candidates()){
      if(Math.abs(this.cells[from(m)])===PAWN||this.cells[to(m)])continue
      this.push(m)
      const legal=!this.inCheck(-this.turn)
      this.pop()
      if(legal)return true
    }
    return false
  }

  claim(move){
    if(move)this.push(move)
    const reason=this.half>=100?'50 moves':this.repetitions()>=3?'threefold':undefined
    if(move)this.pop()
    return reason
  }
}

// Perft counts legal move paths irrespective of draw claims or adjudication.
export function perft(board,depth){
  if(!Number.isInteger(depth)||depth<0)throw Error('Invalid depth')
  const lists=Array.from({length:depth+1},()=>[])
  function walk(d){
    if(!d)return 1
    let count=0
    for(const move of board.candidates(lists[d])){
      board.push(move)
      if(!board.inCheck(-board.turn))count+=d===1?1:walk(d-1)
      board.pop()
    }
    return count
  }
  return walk(depth)
}
