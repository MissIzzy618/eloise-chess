// Opposite-color major and minor, indexed by minor-side king, turn,
// minor, major and major-side king. A diagonal anchor leaves a symmetry.
import {index} from './three-index.mjs'

const full=64**3,half=(full+8**3)/2
export const size=2*(6*full+4*half)
const table=(rows,split,digest)=>Object.freeze({bytes:size*2+rows*101,split,digest})
export const tables=Object.freeze({
  qb:table(6088,false,'ee1eed1471a908ebf157990b095208d0e22e1bff052d30fa3ebef9910145a2b5'),
  qn:table(3726,false,'dc58183b039255d79a3be57e455e6426bb4cda7809013c699fd608f6c8033b8c'),
  rb:table(1036,true,'bc80f25f73fdc0e9096488b3af711557644ebeb98880d71bf1a0d3afe8f92b6c'),
  rn:table(6952,true,'6cb23e21b687344e78b932c48eb81ca5ae52a676d1e00afef39e357b264be291')
})
const transpose=s=>(s&7)*8+(s>>3)
// When a square is fixed by reflection, compare the next pair of
// coordinates. Otherwise all remaining coordinates are unconstrained.
function offsets(free,fixed){
  const result=new Uint32Array(64)
  let i=0
  for(let s=0;s<64;s++){
    result[s]=i
    i+=s<transpose(s)?free:s===transpose(s)?fixed:0
  }
  return result
}
const outer=offsets(4096,2080),middle=offsets(64,36),inner=offsets(1,1)
const bases=new Uint32Array(11)
for(let i=0;i<10;i++)bases[i+1]=bases[i]+2*([0,2,5,9].includes(i)?half:full)

function folded(y,x,a){
  const ty=transpose(y),tx=transpose(x),ta=transpose(a)
  if(y>ty)return outer[ty]+tx*64+ta
  if(y<ty)return outer[y]+x*64+a
  const start=outer[y]
  if(x>tx)return start+middle[tx]+ta
  if(x<tx)return start+middle[x]+a
  return start+middle[x]+inner[Math.min(a,ta)]
}

export function row(data,split,king,major,minor,other,defending){
  const normalized=index(king,major,other,false)
  const k=normalized>>>13,a=(normalized>>>7)&63
  const x=(normalized>>>1)&63,y=(index(king,minor,other,false)>>>1)&63
  const span=(bases[k+1]-bases[k])/2
  const i=bases[k]+Number(defending)*span+(span===full?y*4096+x*64+a:folded(y,x,a))
  const id=split?data[i]|(data[size+i]<<8):data[i*2]|(data[i*2+1]<<8)
  return size*2+id*101
}

export function score(data,split,king,major,minor,other,defending,clock){
  const code=data[row(data,split,king,major,minor,other,defending)+100-clock]
  if(code===128||code===undefined||clock<0||clock>100)throw Error('Invalid major versus minor lookup')
  return code>=128?code-256:code
}
