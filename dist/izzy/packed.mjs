// Bound the output before trusting gzip metadata. Both browser and Node
// verify the decompressed bytes against the pinned table fingerprint.
export async function unpack(stream,size,digest,name){
  const reader=stream.pipeThrough(new DecompressionStream('gzip')).getReader()
  const bytes=new Uint8Array(size)
  let i=0
  for(;;){
    const {done,value}=await reader.read()
    if(done)break
    if(i+value.length>size){
      await reader.cancel()
      throw Error('Invalid '+name+' length')
    }
    bytes.set(value,i)
    i+=value.length
  }
  if(i!==size)throw Error('Truncated '+name+' data')
  const sum=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  if([...sum].map(x=>x.toString(16).padStart(2,'0')).join('')!==digest)
    throw Error('Invalid '+name+' data')
  return bytes
}

export async function load(file,decode){
  if(!globalThis.crypto?.subtle||typeof DecompressionStream==='undefined')return
  const url=new URL(file,import.meta.url)
  if(url.protocol==='file:'){
    const {readFile}=await import('node:fs/promises')
    return decode(new Blob([await readFile(url)]).stream())
  }
  const controller=new AbortController()
  const timer=setTimeout(()=>controller.abort(),8000)
  try{
    const response=await fetch(url,{signal:controller.signal})
    if(!response.ok)throw Error('Ending data unavailable')
    return await decode(response.body)
  }finally{clearTimeout(timer)}
}
