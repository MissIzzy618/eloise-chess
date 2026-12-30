// One synchronous search per module. The fallback also handles reentry.
import {uci} from './board.mjs'
import {endingSquare,four} from './ending-material.mjs'
import {defaults} from './eval.mjs'
const maxPly=108
const rowLength=maxPly+2
const names=Object.keys(defaults)
const standard={quiescence:true,qLimit:8,table:true,positional:true,rootOrder:true,pvs:true,
  history:true,iterative:true,lazyQuiet:true,clockClaims:true}
function compatible(options){
  if(!options||options.lmr||options.killers)return false
  if(options.ordered!==undefined&&options.ordered!==true||options.prune!==undefined&&options.prune!==true)return false
  for(const k in standard)if(options[k]!==standard[k])return false
  return true
}
export function kernel(bytes,reference,trace){
  const module=new WebAssembly.Module(bytes)
  const imports=WebAssembly.Module.imports(module)
  if(bytes.byteLength>65536||imports.length!==1||imports[0].module!=='env'||
    imports[0].name!=='stopping'||imports[0].kind!=='function')throw Error('Unexpected search module')
  let busy=false,deadline=Infinity,stop,last
  const stopping=()=>+(performance.now()>=deadline||!!stop?.())
  const api=new WebAssembly.Instance(module,{env:{stopping}}).exports
  const input=api.input(),output=api.output()
  const metric=i=>api.metric(i)>>>0
  function search(b,options,probe){
    const fallback=reason=>{
      const result=reference(b,options,probe)
      last=reason
      return result
    }
    if(busy||!compatible(options))return fallback('settings')
    const {weights,depth=3,count=1,nodes=Infinity,ms=Infinity,tableBits=16,onIteration}=options
    if(!Number.isInteger(depth)||depth<1||depth>100||!Number.isInteger(count)||count<1||count>3||
       !Number.isInteger(tableBits)||tableBits<1||tableBits>16||!(ms>=0)||typeof ms!=='number'||
       !(nodes===Infinity||Number.isInteger(nodes)&&nodes>=1&&nodes<=0xffffffff)||
       b.half>149||b.full>0x3fffffff)return fallback('limits')
    const settings={...defaults,...weights}
    if(Object.keys(settings).length!==names.length)return fallback('weights')
    const vector=names.map(name=>settings[name])
    if(!vector.every(x=>Number.isInteger(x)&&x>=0&&x<=300))return fallback('weights')
    if(options.exactEndings&&(endingSquare(b,options.pawnEndings)>=0||
        four(b,options)))return fallback('exact')
    const start=performance.now()
    if(b.outcome())return fallback('terminal')
    const legal=b.legalMoves()
    const args=[b.turn,b.castle,b.ep,b.half,b.full,count,nodes===Infinity?0xffffffff:nodes,tableBits,...vector]
    new Int8Array(api.memory.buffer,input,128).set(b.cells)
    if(api.begin(...args)!==legal.length)return fallback('unsupported')
    const first=Math.max(0,b.ply-b.half)
    for(let i=first;i<b.ply;i++){
      const u=b.stack[i]
      if(!api.prior(u.move,u.piece,u.castle,u.ep))return fallback('unsupported')
    }
    // The table may grow memory during setup, invalidating old typed views.
    const view=new Int32Array(api.memory.buffer,output,3*rowLength)
    function line(i){
      const k=i*rowLength,n=view[k+1]
      if(n<1||n>maxPly)throw Error('Invalid search line')
      const pv=[]
      for(let j=0;j<n;j++)pv.push(uci(view[k+2+j]))
      return {score:view[k],pv}
    }
    const initial=Number.isFinite(ms)||Number.isFinite(nodes)?0:1
    let lines=legal.slice(0,count).map(move=>({score:0,pv:[uci(move)]}))
    let completed=0,staticOnly=false
    busy=true
    deadline=start+ms
    stop=options.stopRequested
    try{
      trace?.start(b,args,first,initial,depth)
      for(let pass=initial;pass<=depth;pass++){
        const n=api.iterate(pass)
        if(n<0||n>count||metric(5)!==b.ply-first)throw Error('Invalid search state')
        trace?.pass(pass,n,api,view)
        if(!n)break
        lines=Array.from({length:n},(_,i)=>line(i))
        completed=pass||1
        staticOnly=!pass
        if(pass)onIteration?.({lines,depth:completed,nodes:metric(0)})
      }
      if(staticOnly)onIteration?.({lines,depth:completed,nodes:metric(0)})
      last='compiled'
      return {lines,depth:completed,nodes:metric(0),hints:metric(1),cutoffs:metric(2),
        reduced:0,restored:0,staticOnly,solved:false,terminal:undefined,ms:performance.now()-start}
    }finally{
      busy=false
      stop=undefined
    }
  }
  return {search,path:()=>last,storage:()=>({bytes:api.memory.buffer.byteLength,table:metric(3),used:metric(4)})}
}
