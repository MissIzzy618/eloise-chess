import {KING,PAWN,QUEEN,ROOK,letters} from './board.mjs'

export const routes=Object.freeze({
  bn:'bishopKnight',qr:'queenRook',rr:'equalSliders',qq:'equalSliders',
  qb:'majorMinor',qn:'majorMinor',rb:'majorMinor',rn:'majorMinor'
})

// Two pieces are ordered by type. Only bishop and knight share a side.
export function pieces({cells}){
  let x=-1,y=-1
  for(let i=0;i<120;i++){
    if(!cells[i]||Math.abs(cells[i])===KING)continue
    if(x<0)x=i
    else if(y<0)y=i
    else return
  }
  if(y<0)return x
  if(Math.abs(cells[y])>Math.abs(cells[x]))[x,y]=[y,x]
  const kind=letters[Math.abs(cells[x])]+letters[Math.abs(cells[y])]
  if((cells[x]*cells[y]>0)===(kind==='bn'))return {kind,x,y}
}

export function lonePiece(board){
  const p=pieces(board)
  return typeof p==='number'?p:-2
}

export function endingSquare(b,pawns){
  if(b.castle||b.half>=100)return -1
  const p=lonePiece(b)
  if(p<0)return -1
  const t=Math.abs(b.cells[p])
  return t===QUEEN||t===ROOK||t===PAWN&&pawns?p:-1
}

export function four(b,options){
  if(b.castle||b.half>=100)return
  const kind=pieces(b)?.kind
  const flag=routes[kind]
  if(flag&&options[flag])return kind
}
