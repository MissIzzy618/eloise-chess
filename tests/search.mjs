import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Board,START} from '../dist/izzy/board.mjs'
import {search,material,MATE,profile} from '../dist/izzy/search.mjs'

test('material from each side and capture of an undefended queen',()=>{
  const b=new Board('4k3/8/8/8/8/8/3q4/3RK3 w - - 0 1')
  assert.equal(material(b),-400)
  const {lines}=search(b,{depth:2})
  assert.equal(lines[0].score,500)
  b.play(lines[0].pv[0])
  assert.equal(material(b),-500)
})

test('mate distance, terminal positions and move-count priority',()=>{
  const b=new Board()
  for(const move of ['f2f3','e7e5','g2g4'])b.play(move)
  assert.deepEqual(search(b,{depth:1}).lines,[{score:MATE-1,pv:['d8h4']}])
  b.play('d8h4')
  assert.equal(search(b).terminal.reason,'checkmate')
  const s=new Board('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1')
  assert.deepEqual(search(s).lines,[])
  assert.equal(search(s).terminal.reason,'stalemate')
  const m=new Board('7k/8/6K1/5Q2/8/8/8/8 w - - 149 76')
  assert.equal(search(m).lines[0].score,MATE-1)
})

test('alpha-beta matches exhaustive search including all three principal variations',()=>{
  let control=0,pruned=0
  for(const fen of [START,'8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
      '1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1','r3k2r/8/8/8/8/8/8/R3K2R b KQkq - 0 1']){
    const b=new Board(fen)
    const full=search(b,{depth:3,count:3,prune:false})
    const fast=search(b,{depth:3,count:3})
    assert.deepEqual(fast.lines,full.lines)
    assert.equal(b.fen(),fen)
    assert.equal(b.ply,0)
    assert.equal(new Set(fast.lines.map(line=>line.pv[0])).size,3)
    for(const line of fast.lines){
      const replay=new Board(fen)
      for(const move of line.pv)replay.play(move)
    }
    control+=full.nodes
    pruned+=fast.nodes
  }
  console.log({control,pruned})
  assert.ok(pruned<control)
})

test('iterative deepening only publishes complete batches and restores interrupted boards',()=>{
  const b=new Board()
  b.play('e2e4')
  const old=b.fen(),batches=[]
  const options={depth:3,count:3,iterative:true}
  const all=search(b,{...options,onIteration:result=>batches.push(result)})
  assert.deepEqual(batches.map(x=>x.depth),[1,2,3])
  for(const batch of batches){
    assert.deepEqual(batch.lines,search(b,{depth:batch.depth,count:3,iterative:false}).lines)
  }
  const short=search(b,{...options,nodes:all.nodes-1})
  assert.equal(short.nodes,all.nodes-1)
  assert.deepEqual(short.lines,batches[1].lines)
  assert.equal(short.depth,2)
  for(const budget of [{ms:0},{nodes:1}]){
    const fallback=search(b,{...options,...budget,onIteration:assert.fail})
    assert.equal(fallback.depth,0)
    assert.equal(fallback.lines.length,3)
    for(const line of fallback.lines)new Board(old).play(line.pv[0])
  }
  assert.equal(b.fen(),old)
  assert.equal(b.ply,1)
})

test('capture ordering preserves all fixed-depth root scores',()=>{
  for(const fen of [START,'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1',
      '4k3/P7/8/3pP3/8/8/8/4K3 w - d6 0 2']){
    const b=new Board(fen)
    const scores=ordered=>search(b,{depth:3,count:256,ordered}).lines.map(l=>[l.pv[0],l.score])
    assert.deepEqual(scores(true),scores(false))
  }
})

test('quiescence sees a defended pawn, quiet check evasions and stalemate',()=>{
  const b=new Board('4k3/3r4/8/3p4/8/8/8/3QK3 w - - 0 1')
  const q={depth:1,quiescence:true,count:256}
  const plain=search(b,{...q,quiescence:false})
  assert.equal(plain.lines[0].pv[0],'d1d5')
  const result=search(b,q)
  assert.notEqual(result.lines[0].pv[0],'d1d5')
  assert.deepEqual(result.lines.find(l=>l.pv[0]==='d1d5'),{score:-500,pv:['d1d5','d7d5']})
  const safe=new Board('7k/8/8/8/8/8/8/R3K3 w - - 0 1')
  const check=search(safe,q).lines.find(l=>l.pv[0]==='a1a8')
  assert.ok(check.pv.length>=2)
  const stale=new Board('7k/8/6K1/5Q2/8/8/8/8 w - - 0 1')
  assert.equal(search(stale,q).lines.find(l=>l.pv[0]==='f5f7').score,0)
  for(const board of [b,safe,stale]){
    const scores=opt=>search(board,{...q,...opt}).lines.map(l=>[l.pv[0],l.score])
    assert.deepEqual(scores({}),scores({ordered:false,prune:false}))
  }
})

test('a long promotion sequence cannot exhaust the budget before ranking root moves',()=>{
  const fen='1n2k1nB/Q4b2/2pq4/8/1P3p1p/P3P3/2pp1KPP/R4BR1 w - - 0 53'
  const b=new Board(fen),batches=[]
  const result=search(b,{depth:100,quiescence:true,nodes:5000,onIteration:x=>batches.push(x)})
  assert.equal(result.depth,1)
  assert.equal(result.staticOnly,true)
  assert.equal(result.nodes,5000)
  assert.equal(batches.length,1)
  assert.deepEqual(result.lines,search(b,{depth:1,quiescence:false}).lines)
  assert.equal(b.fen(),fen)
  const full=search(b,{depth:1,quiescence:true,nodes:6000})
  assert.equal(full.staticOnly,false)
  assert.deepEqual(full.lines,search(b,{depth:1,quiescence:true}).lines)
})

test('root ordering preserves exact MultiPV scores when stable ties change',()=>{
  const opts={depth:3,count:3,iterative:true,table:true,quiescence:true,positional:true}
  for(const fen of [START,'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8']){
    const board=new Board(fen)
    const scores=rootOrder=>search(board,{...opts,rootOrder}).lines.map(l=>l.score)
    assert.deepEqual(scores(true),scores(false))
    assert.equal(board.fen(),fen)
  }
})

test('quiet cutoff heuristics and null-window re-search preserve exact scores',()=>{
  const opts={depth:3,count:3,iterative:true,table:true,quiescence:true,positional:true,rootOrder:true}
  for(const fen of [START,'8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1']){
    const board=new Board(fen)
    const control=search(board,opts).lines.map(l=>l.score)
    for(let mask=1;mask<8;mask++){
      const r=search(board,{...opts,killers:!!(mask&1),history:!!(mask&2),pvs:!!(mask&4)})
      assert.deepEqual(r.lines.map(l=>l.score),control)
      for(const line of r.lines){
        const replay=new Board(fen)
        for(const m of line.pv)replay.play(m)
      }
      assert.equal(board.fen(),fen)
    }
  }
})

test('late move trials re-search fail highs, restore state and keep mating moves',()=>{
  const b=new Board()
  const options={...profile,lmr:true,depth:5,count:3}
  const result=search(b,options)
  assert.ok(result.reduced>0&&result.restored>0&&result.restored<=result.reduced)
  for(const {pv} of result.lines){
    const replay=new Board()
    for(const move of pv)replay.play(move)
  }
  assert.equal(b.fen(),START)
  const limited=search(b,{...options,nodes:result.nodes-1})
  assert.equal(limited.depth,4)
  assert.equal(limited.nodes,result.nodes-1)
  assert.equal(b.fen(),START)
  for(const move of ['f2f3','e7e5','g2g4'])b.play(move)
  const mate=search(b,{...options,nodes:5000})
  assert.deepEqual(mate.lines[0],{score:MATE-1,pv:['d8h4']})
})

test('Issue #1 leaf lower bound saves a winning pawn reset with a 50 or 100 node budget',()=>{
  for(const [fen,pawn,rook] of [
    ['7k/8/8/8/8/8/P7/R3KQ2 w - - 98 78','a2a4','a1b1'],
    ['r3kq2/p7/8/8/8/8/8/7K b - - 98 78','a7a5','a8b8']
  ]){
    const b=new Board(fen)
    for(const nodes of [50,100,200,500]){
      const r=search(b,{...profile,clockClaims:true,depth:100,nodes})
      assert.equal(r.lines[0].pv[0],pawn)
      assert.ok(r.lines[0].score>0)
      assert.ok(r.nodes<=nodes)
    }
    for(const quiescence of [false,true]){
      const r=search(b,{...profile,clockClaims:true,quiescence,depth:1,count:256})
      assert.equal(r.lines.find(x=>x.pv[0]===rook).score,0)
    }
    assert.equal(b.fen(),fen)
    assert.equal(b.ply,0)
  }
  const b=new Board('7k/8/6K1/5Q2/8/8/8/8 w - - 98 51')
  const mate=search(b,{...profile,exactEndings:false,clockClaims:true,depth:1})
  assert.equal(mate.lines[0].score,MATE-1)
})
