// KPK. Normalize to White moving up a..d. Only a file reflection and
// changing both colors with a rank reflection preserve pawn movement.
export const BLOCK=64*64*2,PAWN_SIZE=24*BLOCK
export function pawnIndex(a,p,k,defending,black){
  const flip=(black?56:0)^((p&4)?7:0)
  a^=flip
  k^=flip
  p^=flip
  return (((p>>3)-1)*4+(p&7))*BLOCK+128*a+2*k+Number(defending)
}
