// Use only a pinned, locally compiled Éloïse module. The host validates
// weights and creates the 0x88 board. This file also runs in browsers.
export function instantiate(bytes){
  const module=new WebAssembly.Module(bytes)
  if(WebAssembly.Module.imports(module).length)throw Error('Unexpected evaluator dependency')
  const {memory,position,details,evaluate}=new WebAssembly.Instance(module).exports
  const cells=new Int8Array(memory.buffer,position(),128)
  const values=new Int32Array(memory.buffer,details(),7)
  if(memory.buffer.byteLength>131072||bytes.byteLength>16384)throw Error('Evaluator size limit')
  return ({placement,pawns,mobility,safety,ending})=>(board,out)=>{
    cells.set(board.cells)
    const score=evaluate(board.white,board.black,board.turn,placement,pawns,mobility,safety,ending)
    if(out){
      const [base,pawnPlacement,structure,reach,danger,activity,phase]=values
      Object.assign(out,{base,placement:pawnPlacement,pawns:structure,mobility:reach,
        safety:Math.trunc(danger*phase/24),ending:Math.trunc(activity*(24-phase)/24),phase})
    }
    return score
  }
}

const expected='fedefb491e24b0ecc59f3e04520199c0d8695e367b85da8ece6b178f076f56fc'
const length=4272

async function read(file){
  const url=new URL(file,import.meta.url)
  if(url.protocol==='file:'){
    const {readFile}=await import('node:fs/promises')
    return readFile(url)
  }
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),750)
  try{
    const response=await fetch(url,{signal:controller.signal})
    if(!response.ok)throw Error('Engine module unavailable')
    return new Uint8Array(await response.arrayBuffer())
  }finally{clearTimeout(timer)}
}

export async function verified(file,expected,length){
  if(typeof WebAssembly==='undefined'||!globalThis.crypto?.subtle)return
  const bytes=await read(file)
  if(bytes.length!==length)return
  const sum=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  if([...sum].map(b=>b.toString(16).padStart(2,'0')).join('')!==expected)return
  return bytes
}

// No required network dependency. Only a verified copy can replace
// the equivalent JS implementation, and only between searches.
export let compiled
export const ready=verified('eval.wasm',expected,length).then(bytes=>{
  if(bytes)compiled=instantiate(bytes)
}).catch(()=>{})
