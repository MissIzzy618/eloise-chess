// A sufficient certificate for a dead pawn ending. First prove that no
// pawn can move while the others remain. Then let each king walk without
// the opposing king, an overestimate of the squares it could ever reach.
// If even this cannot free a pawn, no future move can deliver check.
export function frozen(board){
  const cells=board.cells
  let pawns=false
  for(let a=0;a<120;a++){
    const side=cells[a]
    if(!side||Math.abs(side)===6)continue
    if(Math.abs(side)!==1)return false
    pawns=true
    const front=a+16*side
    if(Math.abs(cells[front])!==1||cells[front-1]===-side||cells[front+1]===-side)return false
  }
  if(!pawns||board.legalEp()>=0)return false
  for(const side of [1,-1]){
    const start=side===1?board.white:board.black
    const seen=new Uint8Array(128)
    seen[start]=1
    const queue=[start]
    for(const a of queue){
      for(const step of [1,-1,16,-16,15,-15,17,-17]){
        const b=a+step
        if((b&0x88)||seen[b]||cells[b]===side)continue
        const front=b+16*side
        if(cells[front-1]===-side||cells[front+1]===-side)continue
        if(cells[b]===-side)return false
        seen[b]=1
        queue.push(b)
      }
    }
  }
  return true
}
