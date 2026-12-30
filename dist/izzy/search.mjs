// Synchronous entry for Node, UCI and versioned comparison runners.
// Play can use the same search without fetching endgame data at startup.
import {runSearch,ready} from './fast-search.mjs'
import {probe} from './three.mjs'
import {four} from './ending-material.mjs'
import {ending,majorKinds} from './major.mjs'
import {probe as pairProbe} from './bn.mjs'
import {probe as qrProbe} from './qr.mjs'
import {probe as rr} from './rr.mjs'
import {probe as qq} from './qq.mjs'
export {material,MATE,profile} from './search-core.mjs'

const endings={qr:qrProbe,bn:pairProbe,rr,qq}
await Promise.all([ready,...majorKinds.map(async kind=>{
  const entry=await ending(kind)
  endings[kind]=entry.probe
})])
export const majorAvailable=majorKinds.every(kind=>!!endings[kind])

export function search(board,options){
  const kind=options?.exactEndings&&four(board,options)
  return runSearch(board,options,endings[kind]??probe)
}
