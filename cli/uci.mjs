// Run as "node cli/uci.mjs". Only the search thread touches the position
// during a search. stdin stays available for isready and stop.
import {Worker,isMainThread,parentPort} from 'node:worker_threads'
import {createInterface} from 'node:readline'
import {engineName,version,short,project} from '../dist/identity.mjs'
import {Board,START} from '../dist/izzy/board.mjs'
import {profile,search,MATE} from '../dist/izzy/search.mjs'

function score(value){
  if(Math.abs(value)<MATE-256)return 'cp '+value
  const n=Math.ceil((MATE-Math.abs(value))/2)
  return 'mate '+(value<0?-n:n)
}

function budget(args,side){
  const limits={depth:100}
  for(let i=0;i<args.length;i++){
    const key=args[i]
    if(key==='infinite')continue
    if(!['depth','nodes','movetime','wtime','btime','winc','binc','movestogo'].includes(key))
      throw Error('Unsupported go parameter '+key)
    const n=Number(args[++i])
    if(!Number.isSafeInteger(n)||n<0)throw Error('Invalid limit '+key)
    limits[key]=n
  }
  const left=limits[side+'time']
  if(limits.movetime!=null)limits.ms=limits.movetime
  else if(left!=null){
    // Keep a small move overhead and reserve time for subsequent turns.
    const available=Math.max(0,left-25)
    const share=available/(limits.movestogo||28)+.75*(limits[side+'inc']??0)
    limits.ms=Math.floor(Math.min(available,share))
  }
  if(!limits.depth||limits.nodes===0)throw Error('Depth and nodes must be positive')
  return {depth:Math.min(100,limits.depth),nodes:limits.nodes,ms:limits.ms}
}

function position(args){
  const form=args.shift()
  if(form!=='startpos'&&form!=='fen')throw Error('Expected startpos or fen')
  const board=new Board(form==='fen'?args.splice(0,6).join(' '):START)
  if(args.length&&args.shift()!=='moves')throw Error('Expected moves')
  for(const move of args)board.play(move)
  return board
}

if(!isMainThread){
  parentPort.on('message',({board,options,stop,hold})=>{
    // structured clone transfers the arrays and complete reversible history.
    Object.setPrototypeOf(board,Board.prototype)
    const start=performance.now()
    const result=search(board,{
      ...profile,...options,
      stopRequested:()=>Atomics.load(stop,0)!==0,
      onIteration({lines,depth,nodes}){
        const time=Math.max(1,Math.round(performance.now()-start))
        const nps=Math.round(nodes*1000/time)
        for(const [i,line] of lines.entries()){
          parentPort.postMessage('info depth '+depth+' multipv '+(i+1)+' score '+score(line.score)+
            ' nodes '+nodes+' nps '+nps+' time '+time+' pv '+line.pv.join(' '))
        }
      }
    })
    // A completed proof, terminal position or depth limit can finish
    // before stop. Only the search worker waits. isready stays responsive.
    if(hold)Atomics.wait(stop,0,0)
    parentPort.postMessage('bestmove '+(result.lines[0]?.pv[0]??'0000'))
  })
}else{
  const worker=new Worker(new URL(import.meta.url))
  const input=createInterface({input:process.stdin})
  let board=new Board(),count=1,tableBits=16,closed=false,infinite=false
  const jobs=[]
  function stop(){
    for(const flag of jobs){
      Atomics.store(flag,0,1)
      Atomics.notify(flag,0)
    }
  }
  function close(){
    closed=true
    if(infinite)stop()
    if(!jobs.length)worker.terminate()
  }
  worker.on('message',line=>{
    console.log(line)
    if(line.startsWith('bestmove ')){
      jobs.shift()
      if(closed)close()
    }
  })
  input.on('close',close)
  input.on('line',line=>{
    const [cmd,...args]=line.trim().split(/\s+/)
    try{
      if(cmd==='uci'){
        console.log('id name '+engineName+' '+version+' '+short)
        console.log('id author '+project)
        console.log('option name MultiPV type spin default 1 min 1 max 16')
        console.log('option name Hash type spin default 2 min 1 max 32')
        console.log('uciok')
      }else if(cmd==='isready')console.log('readyok')
      else if(cmd==='setoption'){
        const [name,option,keyword,value]=args
        if(name!=='name'||keyword!=='value'||!/^\d+$/.test(value))return
        if(option==='MultiPV')count=Math.max(1,Math.min(+value,16))
        if(option==='Hash')tableBits=Math.floor(Math.log2(Math.max(1,Math.min(+value,32))*2**20/21))
      }else if(cmd==='ucinewgame'){
        stop()
        board=new Board()
      }else if(cmd==='position'){
        const next=position(args)
        stop()
        board=next
      }else if(cmd==='go'){
        const limits=budget(args,board.turn===1?'w':'b')
        stop()
        infinite=args.includes('infinite')||!args.length
        const flag=new Int32Array(new SharedArrayBuffer(4))
        jobs.push(flag)
        worker.postMessage({board,options:{...limits,count,tableBits},stop:flag,hold:infinite})
      }else if(cmd==='stop')stop()
      else if(cmd==='quit'){
        stop()
        input.close()
        worker.terminate()
        process.stdin.unref?.()
      }
    }catch(e){
      console.log('info string '+e.message)
      if(cmd==='go')console.log('bestmove 0000')
    }
  })
}
