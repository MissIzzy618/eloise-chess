// The KQvKR lookup uses compact
// squares in 0..63. Identify turn by reference to the rook side.
import {index} from './three-index.mjs'
const size=10*64**3*2
export const bytes=2*size+3562*101
export const digest='3baa645b48196b6f567a1ba5afe8c03545b959488441a763d3541e668ddfcb83'
const transpose=s=>((s&7)<<3)|(s>>3)
export function row(data,king,queen,rook,defender,defending){
  const normalized=index(king,queen,defender,false)
  const anchor=normalized>>>13
  let a=(normalized>>>7)&63,q=(normalized>>>1)&63
  let r=(index(king,rook,defender,false)>>>1)&63
  if(anchor===0||anchor===2||anchor===5||anchor===9){
    const x=transpose(a),y=transpose(q),z=transpose(r)
    if(x*4096+y*64+z<a*4096+q*64+r){a=x;q=y;r=z}
  }
  const i=((((anchor*2+Number(defending))*64+q)*64+r)*64+a)
  const id=data[i]|(data[size+i]<<8)
  return size*2+id*101
}
export function score(data,king,queen,rook,defender,defending,half){
  const code=data[row(data,king,queen,rook,defender,defending)+100-half]
  if(code===128||code===undefined)throw Error('Invalid queen against rook position')
  return code>=128?code-256:code
}
