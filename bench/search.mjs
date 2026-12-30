import {Board} from '../dist/izzy/board.mjs'
import {search,profile} from '../dist/izzy/search.mjs'
import {positions} from './suite.mjs'
import assert from 'node:assert/strict'

const options={...profile,...JSON.parse(process.argv[2]??'{"depth":3}')}
const repeats=Number(process.argv[3]??3)
assert.ok(Number.isInteger(repeats)&&repeats>0)
let control
const times=[]
for(let run=0;run<=repeats;run++){
  const rows=[]
  let ms=0,nodes=0
  for(const [id,fen] of positions){
    const b=new Board(fen)
    const result=search(b,options)
    assert.equal(b.fen(),fen)
    for(const line of result.lines){
      const replay=new Board(fen)
      for(const move of line.pv)replay.play(move)
    }
    ms+=result.ms
    nodes+=result.nodes
    rows.push({id,depth:result.depth,nodes:result.nodes,lines:result.lines})
  }
  if(!run){control=rows;continue}
  assert.deepEqual(rows,control)
  times.push(ms)
  if(run===repeats){
    const median=times.slice().sort((a,b)=>a-b)[Math.floor(repeats/2)]
    console.log(JSON.stringify({node:process.version,options,rows,nodes,times,median,nps:Math.round(1000*nodes/median)}))
  }
}
