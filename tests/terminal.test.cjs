const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8').replaceAll('\r', '')
const script = html.split('<script>')[1].split('</script>')[0]
const read = name => {
  const m = script.match(new RegExp('^      (?:function ' + name + '\\([^\n]*(?:\\}$|\\{[^]*?^      \\}$)|const ' + name + ' ?=[^\n]+$)', 'm'))
  assert.ok(m, name)
  return m[0]
}

// Exercise production functions directly, without starting network clients or timers.
function market() {
  const names = ('quad idxLE trimA bucket covStart addTrade win agg share srt fillTr median needFor ' +
    'flowPrefix flowBaseline flowRank flowAnom cgKey cgCum dsNum estimateFunding ' +
    'smRevive smRevivePos smThin isPerp sgn smStats atS evalAlerts alStats').split(' ')
  const state = { tr: { a: [], b: [] }, ls0: {}, pxH: [] }
  const now = { t: 1700000000000 }
  const log = []
  const constants = ['MIN','CS','liveRun','SMK'].map(read)
  const api = Function('S','clock','ALOG', [
    '"use strict";', ...constants, 'let flowClosedBefore=0;',
    'const N=()=>clock.t, blockedLog=a=>a.blocked, saveAl=()=>{};',
    ...names.map(read), 'return {' + names.join(',') + ',B,RET,flowHistory,liveRun,CS};'
  ].join('\n'))(state, now, log)
  return { ...api, state, now, log }
}
const random = seed => n => (seed = Math.imul(seed,1664525) + 1013904223 >>> 0) % n

test('single-file script parses and all four routes exist', () => {
  new vm.Script(script)
  for (const id of ['main','flow','trader','whale']) assert.ok(html.includes('data-view="' + id + '"'))
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc\s*=/i)
})

test('invalid observations cannot trigger a directional label, even by coercion', () => {
  const { quad } = market()
  for (const bad of [undefined,null,'',false,true,[],{},[1],'1',0n,Symbol(),Infinity,-Infinity,NaN]) {
    for (const x of [-1,0,1]) {
      assert.equal(quad(x,bad),null)
      assert.equal(quad(bad,x),null)
    }
  }
})

test('price and OI signs, strict thresholds, precedence and adjacent floats', () => {
  const { quad } = market()
  const around = x => {
    const buf = new Float64Array([x]), u = new BigUint64Array(buf.buffer)
    u[0]--
    const below = buf[0]
    u[0] += 2n
    return [below, x, buf[0], 0, Number.MIN_VALUE, Number.MAX_VALUE].flatMap(v => [v,-v])
  }
  const grid = [['NS','F0','LD'],['F+','F0','F-'],['NL','F0','SC']]
  for (const p of around(.05)) for (const o of around(.1)) {
    const code = grid[p<=-.05?0:p>=.05?2:1][o>=.1?0:o<=-.1?2:1]
    assert.equal(quad(p,o)[2],code)
  }
})

test('late and duplicate ticks preserve sorted unique 10 s buckets and cash totals', () => {
  const { B, state, now, addTrade, idxLE, fillTr } = market()
  assert.equal(B,10000)
  const r=random(139), totals=new Map()
  for (let i=0;i<2000;i++) {
    const t=now.t-r(1000000), key=t-t%B, u=r(5000)+1, buy=r(11)>4
    const row=totals.get(key)||[key,0,0]
    row[buy?1:2]+=u
    totals.set(key,row)
    addTrade('a',u,buy,t)
  }
  const rows=state.tr.a
  assert.deepEqual(rows,[...totals.values()].sort((a,b)=>a[0]-b[0]))
  for (let i=0;i<500;i++) {
    const t=now.t-r(1200000)
    assert.equal(idxLE(rows,t),rows.findLastIndex(x=>x[0]<=t))
  }
  const history=[[now.t-1200000,1200000,300,180]]
  fillTr('a',history)
  assert.equal(fillTr('a',history),0)
  assert.deepEqual(state.tr.a.filter(x=>totals.has(x[0])),rows)
})

test('every complete/partial/absent market subset, zero volume stays undefined', () => {
  const { agg } = market()
  const ids=['a','b','c','d','e','f']
  for (let mask=0;mask<3**ids.length;mask++) {
    const x=ids.map((id,i)=>Math.floor(mask/3**i)%3), best=Math.max(...x)
    const w=Object.fromEntries(ids.map((id,i)=>[id,{b:2**i,s:1,full:x[i]===2,has:x[i]!==0}]))
    const a=agg(ids,w), use=ids.filter((id,i)=>best && x[i]===best)
    assert.deepEqual(a.use,use)
    assert.equal(a.n,use.reduce((sum,v)=>sum+w[v].b-1,0))
    if (!use.length) assert.ok(Number.isNaN(a.sh))
  }
})

test('rolling caches agree with cold recomputation on trims, gaps, fills, late updates and rollover', () => {
  const m=market(), r=random(12), start=m.now.t, ids=['a','b']
  for (const id of ids) for (let i=650;i>=0;i--) {
    if (id==='b' && i===120) continue
    m.addTrade(id,1+r(50000)/3,r(11)>5,start-i*m.B)
  }
  const sample=() => ids.map(id=>m.flowAnom([id],{[id]:m.win(id,300)},300))
  for (let i=0;i<240;i++) {
    m.now.t=start+i*1000
    m.addTrade('a',r(2000)+1,i%3>0,m.now.t-(i%7?0:r(900000)))
    if (i===4) m.addTrade('b',4000,true,start-120*m.B)
    if (i===14) m.fillTr('a',[[start-700*m.B,60000,50,45]])
    if (i%10===0) m.trimA(m.state.tr.a,m.now.t-620*m.B)
    if (i===70) m.addTrade('b',1,false,m.now.t)
    const warm=sample()
    m.flowHistory.clear()
    for (const id of ids) m.liveRun.delete(m.state.tr[id])
    assert.deepEqual(warm,sample())
    assert.equal(m.covStart('a'),m.covStart('a',m.now.t))
  }
  const tied=[0,0,1,1,1,5]
  for(const value of [-1,0,1,2,5,6]) assert.equal(m.flowRank(tied,true,value),tied.filter(v=>v<value).length/tied.length)
})

test('CVD starts, UTC day and Monday resets, no values beyond right edge', () => {
  const { cgCum }=market(), r=random(34), hour=3600000
  const bars=Array.from({length:420},(_,i)=>({t:Date.UTC(2025,0,1)+i*hour}))
  const g={b:bars.map(()=>r(200)),s:bars.map(()=>r(400))}
  for (const anchor of ['view','all','day','week']) for (const left of [0,20,125,277]) {
    const out=cgCum(g,bars,left,400,anchor)
    let sum=0
    for (let i=0;i<=400;i++) {
      const d=new Date(bars[i].t)
      if ((anchor==='view'&&i===left)||(!d.getUTCHours()&&(anchor==='day'||(anchor==='week'&&d.getUTCDay()===1)))) sum=0
      sum+=g.b[i]-g.s[i]
      if(i>=left) assert.equal(out[i],sum)
    }
    assert.ok(Number.isNaN(out[401]))
  }
})

test('funding requires 480 consecutive closed minutes, resets on gaps, caps both signs', () => {
  const { estimateFunding }=market()
  for(const p of [-1,0,1]) {
    const rows=Array.from({length:960},(_,i)=>[(1+i)*60000,p,p,p,p,0,0,0,1])
    const end=961*60000
    assert.equal(estimateFunding(rows,480*60000).length,0)
    const all=estimateFunding(rows,end)
    assert.equal(all.length,481)
    for(const [,v] of all) assert.ok(Math.abs(v-(p===0?.01:p*.3))<1e-9)
    rows[479][8]=0
    assert.equal(estimateFunding(rows,end).length,1)
  }
})

test('alert horizons are independent, omit blocked events and never peek ahead', () => {
  const { now,log,state,evalAlerts,alStats }=market()
  const t=now.t
  for(const kind of ['up','dn','neutral']) log.push({kind,t,cat:'x',px:100})
  log.push({...log[0],blocked:true})
  state.pxH=[[t+900000,101],[t+3600001,95]]
  now.t+=900000
  evalAlerts()
  assert.equal(alStats().x.n15,2)
  assert.equal(alStats().x.h15,1)
  assert.equal(alStats().x.n60,0)
  now.t=t+3601000
  evalAlerts()
  assert.equal(alStats().x.n60,0)
  now.t=t+26*3600000
  evalAlerts()
  assert.equal(log[0].r60,null)
  assert.equal(alStats().x.n,3)
})

test('wallet state survives sparse cache data and distinguishes unknown from all-win', () => {
  const { smRevive,smRevivePos,smStats }=market()
  const e={pos:{ps:[null,{},0,{c:'ETH',szi:'0'},{c:'BTC',szi:'-2',liq:null}]}}
  smRevivePos(e)
  assert.equal(e.pos.ps.length,1)
  assert.equal(e.pos.btc.szi,-2)
  assert.ok(Number.isNaN(e.pos.btc.liq))
  for(let n=1;n<=32;n++) {
    const fills=[0,1,2].map((i)=>({coin:'BTC',time:1000+i*60000,sz:1,px:10,side:i===1?'A':'B',
      startPosition:i===1?1:0,fee:.25,closedPnl:i===1?n:0}))
    const st=smStats(fills.reverse())
    assert.equal(st.n,1)
    assert.equal(st.pnl,n-.5)
    const saved=JSON.parse(JSON.stringify(st))
    smRevive(saved)
    assert.equal(saved.pf,Infinity)
    assert.equal(saved.btc.pf,Infinity)
    const partial=smStats(fills.slice(0,2))
    assert.equal(partial.n,0)
    assert.ok(Number.isNaN(partial.wr))
  }
})

test('a taker group never merges across venues, order IDs or sides', () => {
  for (const same of [true,false]) for (const side of [true,false]) for (const venue of ['a','b']) {
    const m=market(), {state,now}=m
    state.big=[]
    state.pend={}
    const place=Function('S','N','addTrade','isBlocked',[read('flush'),read('bigFeed'),read('trade'),
      'return {trade,flush}'].join('\n'))(state,()=>now.t,m.addTrade,()=>false)
    place.trade('a','x',25000,1,true,'',now.t)
    place.trade(venue,same?'x':'y',12500,2,side,'',now.t)
    place.flush('a')
    place.flush('b')
    const merge=same && side && venue==='a'
    assert.equal(state.big.length,Number(merge))
    if (merge) assert.equal(state.big[0].usd,50000)
    for (const id of ['a','b']) {
      const row=state.tr[id][0]||[0,0,0]
      assert.equal(row[1],25000*(Number(id==='a')+Number(venue===id && side)))
      assert.equal(row[2],25000*Number(venue===id && !side))
    }
  }
})

test('changing the window rechecks coverage without losing short history', () => {
  const { now,B,win,addTrade,agg }=market(), ids=['a','b']
  for (let i=0;i<=360;i++) {
    addTrade('a',10,true,now.t-i*B)
    if(i<=30) addTrade('b',5,false,now.t-i*B)
  }
  for (const w of [300,900,3600,300,14400,86400,300]) {
    const v=Object.fromEntries(ids.map(id=>[id,win(id,w)]))
    const actual=agg(ids,v)
    assert.deepEqual(actual.use,w>300 && w<=3600?['a']:ids)
    assert.equal(actual.full,w<=3600)
  }
})

test('WebSocket retries back off, valid messages update freshness and stop cancels pending reconnects', () => {
  const sockets=[],timers=[],S={feeds:{}}
  let t=100
  class FakeSocket {
    constructor(){ sockets.push(this) }
    close(){ this.onclose({code:1006}) }
  }
  const ws=Function('S','N','WebSocket','setTimeout',read('ws')+'\nreturn ws')(
    S,()=>t,FakeSocket,(run,delay)=>timers.push({run,delay}))
  const conn=ws('a','offline',null,m=>m.valid)
  for(let i=0;i<9;i++) {
    sockets.at(-1).close()
    const {run,delay}=timers.shift()
    assert.equal(delay,Math.min(1000*2**i,30000))
    run()
  }
  const socket=sockets.at(-1)
  socket.onopen()
  for (const data of ['{','{"valid":false}']) socket.onmessage({data})
  assert.equal(S.feeds.a.last,0)
  socket.onmessage({data:'{"valid":true}'})
  assert.equal(S.feeds.a.last,t)
  socket.close()
  assert.equal(S.feeds.a.ok,false)
  assert.equal(timers[0].delay,1000)
  conn.stop()
  t++
  timers.shift().run()
  socket.onmessage({data:'{"valid":true}'})
  assert.equal(S.feeds.a.last,t-1)
  assert.equal(sockets.length,10)
})
