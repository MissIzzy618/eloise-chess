// Stratified by initial distance to mate. The defender always takes a
// draw if offered, otherwise chooses the longest available resistance.
import assert from 'node:assert/strict'
import {Board,KING,ROOK,QUEEN,uci} from '../../dist/izzy/board.mjs'
import {search,profile} from '../../dist/izzy/search.mjs'
import {solve,expand} from './build.mjs'
import {DRAW,small,wide} from '../../dist/izzy/three-index.mjs'

function startingPositions(type,table,seed){
  let state=seed
  const groups=[]
  for(let i=0;i<table.length;i+=2){
    const d=table[i]
    if(d>=DRAW)continue
    ;(groups[d]??=[]).push(i>>1)
  }
  const starts=[]
  for(let d=1;d<groups.length;d+=2){
    for(const strong of [1,-1]){
      state=(Math.imul(state,1664525)+1013904223)>>>0
      const i=groups[d][Math.floor(state/2**32*groups[d].length)]
      const b=new Board()
      b.cells.fill(0)
      b.castle=0
      b.turn=strong
      b.cells[b[strong>0?'white':'black']=wide(i>>12)]=strong*KING
      b.cells[b[strong>0?'black':'white']=wide(i&63)]=-strong*KING
      b.cells[wide((i>>6)&63)]=strong*type
      starts.push({fen:b.fen(),strong,dtm:d})
    }
  }
  return starts
}

function lookup(b,table,strong){
  let p=-1
  for(let i=0;i<120;i++)if(b.cells[i]&&Math.abs(b.cells[i])!==KING){p=small(i);break}
  if(p<0)return DRAW
  const a=small(strong>0?b.white:b.black)
  const k=small(strong>0?b.black:b.white)
  return table[2*((a*64+p)*64+k)+Number(b.turn!==strong)]
}

function longest(b,table,strong){
  let best=-1,choice
  for(const move of b.legalMoves()){
    b.push(move)
    const score=b.claim()?DRAW+1:lookup(b,table,strong)
    b.pop()
    if(score>best){
      best=score
      choice=move
    }
  }
  return uci(choice)
}

function convert(start,table,options){
  const {strong,fen,dtm}=start,b=new Board(fen)
  assert.equal(lookup(b,table,strong),dtm)
  let nodes=0,exact=0,turns=0,outcome,declaration
  const line=[]
  while(!outcome){
    let move
    if(b.turn===strong){
      const result=search(b,options)
      assert.ok(result.depth>0&&result.nodes<=options.nodes)
      nodes+=result.nodes
      move=result.lines[0].pv[0]
      turns++
    }else move=longest(b,table,strong)
    const before=lookup(b,table,strong)
    b.play(move)
    if(b.turn!==strong&&lookup(b,table,strong)===before-1)exact++
    outcome=b.outcome()
    const claim=b.claim()
    if(claim&&outcome?.reason!=='checkmate'){
      b.pop()
      declaration=move
      outcome={reason:claim}
    }else line.push(move)
    assert.ok(line.length<=100)
  }
  if(outcome.winner)assert.equal(outcome.winner,strong)
  return {...start,nodes,exact,turns,result:outcome.reason,declaration,line:line.join(' ')}
}

const options={...profile,depth:100,nodes:5000,...JSON.parse(process.argv[2]??'{}')}
const seed=Number(process.argv[3]??20261226)
const summary={},games=[]
for(const type of [QUEEN,ROOK]){
  const name=type===QUEEN?'kqk':'krk'
  const table=expand(solve(type))
  const starts=startingPositions(type,table,seed)
  const data=starts.map(start=>convert(start,table,options))
  games.push(...data)
  const wins=data.filter(g=>g.result==='checkmate')
  summary[name]={
    games:data.length,wins:wins.length,optimal:wins.filter(g=>g.line.split(' ').length===g.dtm).length,
    turns:data.reduce((s,g)=>s+g.turns,0),exact:data.reduce((s,g)=>s+g.exact,0),
    nodes:data.reduce((s,g)=>s+g.nodes,0)
  }
  console.error(name,summary[name])
}
console.log(JSON.stringify({options,seed,summary,games},null,2))
