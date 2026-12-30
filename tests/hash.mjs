import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Board,START} from '../dist/izzy/board.mjs'
import {HashTrail,Table} from '../dist/izzy/hash.mjs'
import {search,MATE} from '../dist/izzy/search.mjs'

function lanes(trail,i=0){return [trail.lo[i],trail.hi[i]]}
function key(board){return lanes(new HashTrail(board,0))}

test('Zobrist includes side, castling and only effective en passant',()=>{
  const start=new Board()
  assert.notDeepEqual(key(start),key(new Board(START.replace(' w ',' b '))))
  assert.notDeepEqual(key(start),key(new Board(START.replace('KQkq','KQq'))))
  for(const [fen,equal] of [
    ['k7/8/8/KpP4r/8/8/8/8 w - b6 0 2',true],
    ['k7/8/8/KpP5/8/8/8/8 w - b6 0 2',false]]){
    const same=key(new Board(fen)).join()===key(new Board(fen.replace('b6','-'))).join()
    assert.equal(same,equal)
  }
})

test('incremental and recomputed keys agree through specials, siblings and undo',()=>{
  let seed=618
  for(const fen of [START,'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1',
      '1r2k3/P7/8/3pP3/8/8/8/4K3 w - d6 0 2','4k3/8/8/8/3Pp3/8/7p/4K3 b - d3 0 2']){
    const board=new Board(fen),trail=new HashTrail(board,80)
    for(let i=1;i<=80;i++){
      const legal=board.legalMoves()
      if(!legal.length)break
      for(const move of legal){
        board.push(move)
        trail.advance(board,i)
        assert.deepEqual(lanes(trail,i),key(board),board.fen())
        board.pop()
        assert.deepEqual(lanes(trail,i-1),key(board))
      }
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      board.push(legal[seed%legal.length])
      trail.advance(board,i)
    }
  }
})

test('table restricts cutoffs by path, depth, window and draw clock',()=>{
  function trail(line){
    const board=new Board(),hash=new HashTrail(board,4)
    for(const move of line.split(' ')){
      board.play(move)
      hash.advance(board,board.ply)
    }
    return hash
  }
  const a=trail('g1f3 g8f6 b1c3 b8c6'),b=trail('b1c3 b8c6 g1f3 g8f6')
  assert.deepEqual(lanes(a,4),lanes(b,4))
  assert.notEqual(a.context[4],b.context[4])
  const tt=new Table(1)
  tt.save(a,4,4,3,0,30,50,123)
  assert.equal(tt.hint(b,4),123)
  assert.equal(tt.cutoff(b,4,4,3,0,30),undefined)
  assert.equal(tt.cutoff(a,4,5,3,0,30),undefined)
  assert.equal(tt.cutoff(a,4,4,2,0,30),undefined)
  assert.equal(tt.cutoff(a,4,4,3,0,60),undefined)
  assert.equal(tt.cutoff(a,4,4,3,60,70),undefined)
  assert.equal(tt.cutoff(a,4,4,3,0,30),50)
  tt.save(a,4,4,3,0,30,-10,123)
  assert.equal(tt.cutoff(a,4,4,3,0,30),-10)
  assert.equal(tt.cutoff(a,4,4,3,-30,-20),undefined)
  tt.save(a,4,4,3,0,30000,MATE-7,123)
  a.lo[2]=a.lo[4];a.hi[2]=a.hi[4];a.context[2]=a.context[4]
  assert.equal(tt.cutoff(a,2,4,3,0,30),MATE-5)
})

test('even two-slot collisions preserve top-three scores and root moves',()=>{
  for(const fen of [START,'8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1',
      '4k3/8/8/8/8/8/8/R3K2R w KQ - 97 51']){
    const board=new Board(fen)
    const scores=tableBits=>search(board,{
      depth:4,iterative:true,count:3,table:!!tableBits,tableBits
    }).lines.map(l=>[l.score,l.pv[0]])
    const plain=scores(0)
    assert.deepEqual(scores(1),plain)
    assert.deepEqual(scores(16),plain)
    assert.equal(board.fen(),fen)
  }
})

const tableBytes=t=>Object.values(t).reduce((n,v)=>n+(ArrayBuffer.isView(v)?v.byteLength:0),0)
test('node-bounded table preserves logical slots and caps allocation',()=>{
  const baseline=tableBytes(new Table(16))
  assert.equal(baseline,1376256)
  for(const n of [1,2,100,2000,5000,20000]){
    const tt=new Table(16,n)
    assert.equal(tt.mask,65535)
    assert.equal(tableBytes(tt),65536*2+(n+1)*21)
    assert.ok(tableBytes(tt)<=baseline/2)
  }
  for(const n of [1.5,0,-1,NaN])assert.throws(()=>new Table(16,n))
  for(const n of [32769,65535,Infinity])assert.equal(tableBytes(new Table(16,n)),baseline)
  assert.equal(new Table(1,1).address,null)
  assert.equal(new Table(18,65536).address,null)
})
test('compact slots replace only their own collisions and preserve all bounds',()=>{
  const normal=new Table(12),compact=new Table(12,1024)
  const hash={lo:[0],hi:[0],context:[0]}
  let state=618
  for(let n=0;n<65536;n++){
    state=(Math.imul(state,1664525)+1013904223)>>>0
    hash.lo[0]=(state&0xfffff000)|(n%1024)
    hash.hi[0]=state^0x618
    hash.context[0]=state+1|0
    const score=state%60001-30000
    assert.equal(compact.hint(hash,0),normal.hint(hash,0))
    for(const t of [normal,compact])t.save(hash,0,n%100,n%8+1,-50,50,score,n+1)
    assert.equal(compact.hint(hash,0),n+1)
    for(const alpha of [-100,-50,0,50,100]){
      const args=[hash,0,n%100,n%8+1,alpha,alpha+1]
      assert.equal(compact.cutoff(...args),normal.cutoff(...args))
    }
    hash.context[0]^=1
    assert.equal(compact.cutoff(hash,0,n%100,n%8+1,0,1),undefined)
    hash.hi[0]^=1
    assert.equal(compact.hint(hash,0),0)
  }
  assert.equal(compact.used,1024)
  hash.lo[0]=4095
  assert.equal(compact.hint(hash,0),0)
  assert.throws(()=>compact.save(hash,0,0,1,0,1,1,1),/More table slots/)
})
test('last 16-bit record is writable, readable and replaceable',()=>{
  const tt=new Table(17,65535),hash={lo:[0],hi:[5],context:[1]}
  for(let j=0;j<65535;j++){
    hash.lo[0]=j
    tt.save(hash,0,0,1,-10,10,1,j+1)
  }
  assert.equal(tt.hint(hash,0),65535)
  assert.equal(tt.address[65534],65535)
  tt.save(hash,0,0,1,-10,10,2,901)
  assert.equal(tt.hint(hash,0),901)
  assert.equal(tt.used,65535)
})
