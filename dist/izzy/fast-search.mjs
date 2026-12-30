// Load both independent optional modules concurrently. The exact endgame
// probes and unsupported configurations stay on the ordinary path.
import {verified,ready as evaluatorReady} from './fast-eval.mjs'
import {runSearch as ordinary} from './search-core.mjs'
import {kernel} from './compiled-search.mjs'

const expected='98d721c9b99727f8eb8bb7f7b41634a1a8ab7c2673812a8b023035aa8bb49dd5'
const length=19174
export let accelerated
const searchReady=verified('search.wasm',expected,length).then(bytes=>{
  if(bytes)accelerated=kernel(bytes,ordinary)
}).catch(()=>{})
export const ready=Promise.all([evaluatorReady,searchReady])

export function runSearch(board,options,probe){
  return (accelerated?.search??ordinary)(board,options,probe)
}

export function path(){return accelerated?.path()??'js'}
