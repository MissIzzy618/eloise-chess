// Equal material after color normalization. The table stores a one-byte row
// number per placement. Values in its row run from zero to 100 plies left.
import {index} from './three-index.mjs'
const size=10*64**3
export const tables={
  rr:{bytes:size+138*101,digest:'d4e9c685069c686558e3955240fafc21df68447a4e1f8c76d0f23385d249d300'},
  qq:{bytes:size+110*101,digest:'e777b97d7fa71d488d42b674caf138955dd43556ce3010669ba1b5f7ae40774b'}
}
const reflect=s=>(s>>3)|((s&7)<<3)
export function row(data,king,own,other,defender){
  const pos=index(king,own,defender,false)
  const base=pos>>>13
  let a=(pos>>>7)&63,x=(pos>>>1)&63,y=(index(king,other,defender,false)>>>1)&63
  if(base===0||base===2||base===5||base===9){
    const b=reflect(a),u=reflect(x),v=reflect(y)
    if(b*4096+u*64+v<a*4096+x*64+y){a=b;x=u;y=v}
  }
  return size+data[((base*64+y)*64+x)*64+a]*101
}
export function score(data,king,own,other,defender,half){
  if(!Number.isInteger(half)||half<0||half>100)throw Error('Invalid reversible budget')
  const code=data[row(data,king,own,other,defender)+100-half]
  if(code===128||code===undefined)throw Error('Invalid equal-material position')
  return code<128?code:code-256
}
