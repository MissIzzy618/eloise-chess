import {compiled} from './fast-eval.mjs'
import {ready,runSearch,path} from './fast-search.mjs'
import {Board} from './board.mjs'
import {MATE,profile} from './search-core.mjs'
import {endingSquare,four,routes} from './ending-material.mjs'

// The meter always favors White for a positive score.
function evaluation(score,turn){
  const cp=score*turn
  if(Math.abs(cp)>=MATE-256){
    const distance=Math.ceil((MATE-Math.abs(cp))/2)
    return {value:Math.sign(cp)*100,label:(cp<0?'−':'')+'M'+distance}
  }
  const label=(cp>=5?'+':'')+(Math.abs(cp)<5?0:cp/100).toFixed(1)
  return {value:cp/100,label}
}

export function serve(preloaded){
  const cache={}
  let recent
  const load=kind=>{
    const major=routes[kind]==='majorMinor'
    if(major&&recent!==kind){
      delete cache[recent]
      recent=kind
    }
    return cache[kind]??=new Promise(resolve=>{
      const timer=setTimeout(resolve,9500)
      const module=major?import('./major.mjs').then(m=>m.ending(kind)):import('./'+kind+'.mjs')
      module.then(m=>resolve(m.probe),()=>resolve()).finally(()=>clearTimeout(timer))
    })
  }
  self.onmessage=({data})=>ready.then(()=>handle(data))
    .catch(error=>setTimeout(()=>{throw error},0))
  return ready

  async function handle(data){
    const kind=data.prepare
    if(typeof kind==='string'&&Object.hasOwn(routes,kind)){
      await load(kind)
      self.postMessage({prepared:kind})
      return
    }
    const board=new Board(data.initialFen)
    for(const move of data.moves)board.play(move)
    const ending=four(board,profile)
    if(profile.exactEndings&&(ending||!preloaded&&endingSquare(board,profile.pawnEndings)>=0)){
      respond(board,data,await load(ending||'three'))
    }else respond(board,data,preloaded)
  }
}

function respond(board,{count,ms,nodes,depth=100},probe){
  const result=runSearch(board,{
    ...profile,depth,count,ms,nodes,
    onIteration({depth,lines}){
      const batch=lines.map(({score,pv})=>({ev:evaluation(score,board.turn),pv}))
      self.postMessage({depth,batch})
    }
  },probe)
  self.postMessage({done:true,move:result.lines[0]?.pv[0],depth:result.depth,
    nodes:result.nodes,ms:result.ms,solved:result.solved,backend:compiled?'wasm':'js',
    searchBackend:path()==='compiled'?'wasm':'js'})
}
