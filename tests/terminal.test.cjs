const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8').replaceAll('\r', '')
const script = html.split('<script>')[1].split('</script>')[0]
const read = name => {
  const m = script.match(new RegExp('^([ \\t]*)(?:function ' + name + '\\([^\n]*(?:\\}$|\\{[^]*?^\\1\\}$)|const ' + name + ' ?=[^\n]+$)', 'm'))
  assert.ok(m, name)
  return m[0]
}

function compile(...args) {
  const body=args.pop(), imports=script.match(/^  const \{max,.*$/m)[0]
  return Function(...args,'"use strict";\n'+imports+'\n'+body)
}

// Exercise production functions directly, without starting network clients or timers.
function market() {
  const names = ('quad idxLE trimA tradeBucket bucket continuous covStart addTrade win agg share srt fillTr median needFor ' +
    'flowPrefix flowBaseline selectMedian flowRank anomalyWindow flowAnom oiCov oiAnom cgKey cumulativeStart cgCum dsNum estimateFunding ' +
    'smRevive smRevivePos smThin isPerp sgn smStats atS evalAlerts alStats').split(' ')
  const state = { tr: { a: [], b: [] }, ls0: {}, pxH: [] }
  const now = { t: 1700000000000 }
  const log = []
  const constants = ['MIN','CS','liveRun','SMK','PERP','TFS'].map(read)
  const api = compile('S','clock','ALOG', [
    '"use strict";', ...constants, 'let flowClosedBefore=0;',
    'const N=()=>clock.t, blockedLog=a=>a.blocked, saveAl=()=>{};',
    ...names.map(read), 'return {' + names.join(',') + ',B,RET,flowHistory,liveRun,CS,PERP,TFS};'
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
  for(const value of [-1,0,1,2,5,6]) assert.equal(m.flowRank(tied,value),tied.filter(v=>v<value).length/tied.length)
})

test('bucket reuse preserves the original addition order across rolls, late edits and table replacement', () => {
  const m=market(), ids=['b','a'], r=random(793), {tr}=m.state
  let t0=m.now.t-9000*m.B
  for (const v of ids) for(let i=0;i<=9001;i++){
    if(i%19===7 && v==='b') continue
    tr[v].push([t0+i*m.B, r(1e9)/37, r(1e9)/13])
  }
  for(let i=0;i<48;i++){
    if(i%4!==0) t0+=m.B
    const n=8997+i%4
    for (const v of ids){
      m.trimA(tr[v],t0)
      m.addTrade(v, r(3000)/7, i%2===0, t0+(n-1)*m.B)
      if(i%8===3) m.addTrade(v, r(2000)/3, false, t0+301*m.B)
      if(i%11===2) tr[v]=tr[v].map(([t,b,s])=>[t,b+1,s])
    }
    const h=m.flowPrefix(ids,t0,n)
    let p=0,q=0
    const cursors=[0,0]
    for(let j=0;j<n;j++){
      let net=0,vol=0
      for(let k=0;k<ids.length;k++){
        const row=tr[ids[k]][cursors[k]]
        if(!row || row[0]!==t0+j*m.B) continue
        cursors[k]++
        net+=row[1]-row[2]
        vol+=row[1]+row[2]
      }
      p+=net; q+=vol
      assert.equal(h.P[j+1],p)
      assert.equal(h.Q[j+1],q)
    }
  }
})

test('OI minute scan agrees with endpoint lookup through partial coverage, gaps, ties and stale quotes', () => {
  const {now,state,PERP,TFS,oiAnom,atS,median,needFor,RET}=market(), r=random(170)
  const t=now.t+23957, min=60000
  now.t=t
  for(let trial=0;trial<10;trial++){
    state.oiH={}
    const start={}
    for(const [i,v] of PERP.entries()){
      const h=state.oiH[v]=[]
      const end=t-(trial===1 || (trial===2&&i<3)?120001:r(120001))
      for(let j=0;j<(trial===0?0:trial===3?5:3000);j++){
        if(trial===4 && i<3 && j>=10 && j<24) continue
        const value=trial===5?1000:trial===6&&j%173===8?0:trial===7&&j===0?NaN:1000+r(10000)/3
        h.push([end-j*30000,value])
      }
      h.reverse()
      start[v]=Infinity
      if(h.length && t-end<=120000){
        start[v]=end
        for(let j=h.length-2;j>=0&&h[j+1][0]-h[j][0]<=390000;j--) start[v]=h[j][0]
      }
    }
    for(const w of TFS){
      const out=oiAnom(w), need=needFor(w), live=PERP.filter(v=>isFinite(start[v]))
      if(need>RET-10*min){assert.deepEqual(out,{na:1}); continue}
      if(!live.length){assert.equal(out,null); continue}
      const sub=live.filter(v=>start[v]<=t-need)
      if(!sub.length){
        assert.deepEqual(out,{wait:Math.max(1,Math.ceil((Math.min(...live.map(v=>start[v]))+need-t)/min))})
        continue
      }
      const first=Math.max(...sub.map(v=>start[v]))
      const total=at=>sub.reduce((sum,v)=>{
        const value=atS(state.oiH[v],at,420000)
        return value>0?sum+value:NaN
      },0)
      const change=at=>(total(at)/total(at-w*1000)-1)*100
      const cur=change(t), samples=[]
      for(let e=first+w*1000;e<=t-w*500;e+=min){
        const v=change(e)
        if(isFinite(v)) samples.push(Math.abs(v))
      }
      if(!isFinite(cur)||samples.length<20){assert.deepEqual(out,{wait:1}); continue}
      const md=median(samples)
      assert.deepEqual(out,{cur,score:md>0?Math.abs(cur)/md:NaN,
        rank:samples.filter(x=>x<Math.abs(cur)).length/samples.length,
        sub,partial:sub.length<live.length,hrs:(t-first)/3600000})
    }
  }
})

test('cached number and Shanghai time formatters match native output including midnight and invalid inputs', () => {
  const {num,hms}=compile(['decimals','num','clockFormat','hms'].map(read).join('\n')+'\nreturn {num,hms}')()
  for(const d of [0,1,2,3,4,8]) for(const x of [null,NaN,Infinity,-Infinity,'12',-0,1e-8,-1.235,1212345.55555,1e17]){
    assert.equal(num(x,d),x!=null&&isFinite(x)?x.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d}):'—')
  }
  for(const t of [NaN,0,-1,'invalid',Date.UTC(2025,6,3,16),Date.UTC(2025,6,3,15,59,59)]){
    assert.equal(hms(t),new Date(t).toLocaleTimeString('zh-CN',{hour12:false,timeZone:'Asia/Shanghai',hour:'2-digit',minute:'2-digit',second:'2-digit'}))
  }
})

test('restoring cached trades only replaces the final bucket when its volume grew', () => {
  const s={tr:{a:[[1,7,2]]},pxH:[[1,10]]}, live={x:[[1,7,2]]}
  const rows=[[1,2,2],[1,3,9],[2,8,2],[2,5,1],[4,3,4],null]
  const storage={getItem:()=>JSON.stringify({t:2,tr:{a:rows},cgl:{x:rows},px:[[1,2],[2,23],[4,200]]})}
  const restore=compile('S','CGL','localStorage',[
    'const N=()=>3, RET=100, ALLV=["a"];',read('storeKeys'),read('readJSON'),read('loadTail'),'return loadTail'
  ].join('\n'))(s,live,storage)
  restore(); restore()
  assert.deepEqual(s.tr.a,[[1,3,9],[2,8,2]])
  assert.deepEqual(live.x,[[1,7,2],[2,8,2]])
  assert.deepEqual(s.pxH,[[1,10],[2,23]])
})

test('CVD reuse ends on delayed data, bar close, a forced redraw or a different market', () => {
  const bars=[{t:0}], k={bars,at:0}, cfg={cgIv:'1m',cgMk:['bn:p']}
  const cg={k:{'1m':k},ver:1,err:{},cur:{bars,i1:0,sel:[{src:'kl'}]}}
  const tv={}, clock={now:0}
  // Stop immediately when the real render path requests a fresh data series.
  const draw=compile('CG','CFG','TV','clock',[
    'const N=()=>clock.now, $=()=>({}), cgUI=()=>{}, inView=()=>true, panels={view:"main"};',
    'const CGI={"1m":60000}, cgData=()=>{throw Error("rebuild")};',
    read('cgRender'),'return cgRender'
  ].join('\n'))(cg,cfg,tv,clock)
  const refresh=(force=false)=>assert.throws(()=>draw(force,420),/rebuild/)
  refresh()
  Object.assign(tv,{updated:0,closed:false,stale:false})
  clock.now=45000
  draw(false,420)
  clock.now=48000
  refresh()
  tv.stale=true
  clock.now=60000
  refresh()
  tv.closed=true
  clock.now=63000
  draw(false,420)
  refresh(true)
  cg.ver++
  refresh()
  assert.throws(()=>draw(false,360),/rebuild/)
  cfg.cgMk=['okx:p']
  cg.cur.sel=[{src:'okx'}]
  refresh()
  clock.now=66000
  refresh()
})

test('incremental market bars equal a fresh fold through trims, gaps, late fills and interval changes', () => {
  const clock={t:1700000000000,live:true}, id='by:p', sessions={}, book={[id]:[]}
  const names='MIN CGI cgStart idxLE trimA tradeBucket continuous liveRun liveBars cgT cgCov cgLiveBars'
  const {cgT,cgLiveBars,cgStart,trimA,CGI,B}=compile('CGL','clock','marketSessions',[
    'const N=()=>clock.t,cgM=()=>({extra:true}),isStreaming=()=>clock.live;',
    ...names.split(' ').map(read),'return {cgT,cgLiveBars,cgStart,trimA,CGI,B}'
  ].join('\n'))(book,clock,sessions)
  const rnd=random(746)
  function check(iv) {
    const {m,cs,last,has}=cgLiveBars(id,iv), expected=new Map()
    let start=Infinity,end=-Infinity
    for(const [t,b,s] of book[id]){
      if(t>end+B)start=t
      end=t
      const k=cgStart(t,iv),[x,y]=expected.get(k)||[0,0]
      expected.set(k,[x+b,y+s])
    }
    assert.deepEqual(m,expected)
    start=Math.max(start,sessions[id]?.start||0)
    assert.equal(cs,start)
    assert.equal(last,end)
    for(const t of expected.keys()){
      const close=t+CGI[iv]
      assert.equal(has(t),start<t&&Math.min(close,clock.t)<=end+B+2000&&(close<=clock.t||clock.live))
    }
  }
  check('1m')
  for(const iv of Object.keys(CGI)){
    for(let i=0;i<100;i++){
      clock.t+=i===21?4*B:3000
      clock.live=i%5!==0
      cgT(id,clock.t,rnd(100000)/37,i%3===0)
      check(iv)
      if(i===22||i===69)cgT(id,clock.t-2*B,123.456,true)
      if(i===44)book[id]=book[id].map(x=>x.slice())
      if(i===61)sessions[id]={start:clock.t}
      if(i%4===0)trimA(book[id],clock.t-100*B)
      check(iv)
    }
  }
  trimA(book[id],clock.t+B)
  check('1w')
  cgT(id,clock.t,7,false)
  check('1w')
})

test('exchange callbacks preserve BTC, dollar face values, CVD eligibility and liquidation side', () => {
  const feeds={}, fills=[], cvd=[], liqs=[], t=1700000000000
  const S={oi:{},mk:{},ix:{},fr:{},feeds:{},rest:{}}
  const ws=(id,url,open,receive)=>{feeds[id]=receive}
  compile('ws','S','trade','cgT','addLiq',[
    'const WSH={},rgSync=()=>{},N=()=>1700000000000,setOI=(id,x)=>S.oi[id]=x;',
    ...['recordFill','subscribe','updateDollar','start'].map(read),'start()'
  ].join('\n'))(ws,S,(...x)=>fills.push(x),(...x)=>cvd.push(x),(...x)=>liqs.push(x))
  const price=66234.56, q=2.51, data=[{p:String(price),v:String(q),T:t,i:'x',S:'Buy'}]
  feeds.by({topic:'tickers.BTCUSDT',data:{openInterest:'30',markPrice:'65000'}})
  assert.equal(S.oi.by,15)
  feeds.by({topic:'tickers.BTCUSDT',data:{singleOpenInterest:'19'}})
  assert.equal(S.oi.by,19)
  assert.equal(S.mk.by,65000)
  feeds.byi({topic:'publicTrade.BTCUSD',data})
  feeds.bys({topic:'publicTrade.BTCUSDC',data})
  feeds.by({topic:'publicTrade.BTCUSDT',data})
  feeds.byi({topic:'allLiquidation.BTCUSD',data})
  for(const instId of ['BTC-USDT-SWAP','BTC-USD-SWAP','BTC-USDT','BTC-USDC']){
    feeds.okx({arg:{channel:'trades',instId},data:[{ts:t,px:price,sz:q,side:'sell',tradeId:'23'}]})
  }
  feeds.bnc({data:{e:'aggTrade',a:15,p:price,q,T:t,m:true}})
  assert.deepEqual(fills.map(([v,,px,qty,buy])=>[v,px,qty,buy]),[
    ['by',price,q/price,true],['bys',price,q,true],['by',price,q,true],
    ['okx',price,q*.01,false],['okx',price,q*100/price,false],
    ['okxs',price,q,false],['okxs',price,q,false],['bn',price,q*100/price,false]
  ])
  assert.deepEqual(cvd,[['by:p',t,q,true],['by:p',t,price*q,true],
    ['okx:p',t,price*q*.01,false],['okx:p',t,q*100,false],['okx:s',t,price*q,false]])
  assert.deepEqual(liqs,[[t,true,q,'Bybit',price]])
})

test('CSV exports preserve quoting, nulls, embedded line breaks and the UTF-8 marker', () => {
  const csv=compile(read('csv')+'\nreturn csv')()
  assert.equal(csv([['BTC,USD','a"b',null],[0,'换\n行',false]]),
    '\ufeff"BTC,USD","a""b",""\r\n"0","换\n行","false"')
})

test('minute labels match Shanghai time through eviction, out-of-order updates and midnight', () => {
  const {hm,hms}=compile(['MIN','clockFormat','hms','minuteLabels','hm'].map(read).join('\n')+
    '\nreturn {hm,hms}')()
  const t=Date.UTC(2026,11,26,16)
  for(let i=600;i>=-10;i--){
    for(const at of [t+i*60000,t+i*60000+59999])assert.equal(hm(at),hms(at).slice(0,5))
  }
})

test('shared window cursors match independent folds at exact cutoffs, around gaps and after late trades', () => {
  const {state,now,win,TFS,addTrade,B}=market(), r=random(712)
  const avg=compile(read('avgOver')+'\nreturn avgOver')()
  for(const length of [0,1,30,31,90,1441,8642]) {
    const rows=state.tr.a=Array.from({length},(_,i)=>[now.t-(length-1-i)*B,r(100)/7,r(100)/9])
    for(let pass=0;pass<3;pass++) {
      if(pass===1) addTrade('a',0.25,false,now.t-300000)
      if(pass===2) { rows.splice(4,8); now.t+=11000 }
      const cursor={}, mean={}
      for(const w of TFS) {
        const cut=now.t-w*1000
        const actual=win('a',w,null,cursor,now.t)
        assert.deepEqual(actual,win('a',w))
        const sum=(a,k)=>a.reduceRight((s,x)=>s+x[k],0)
        const buckets=rows.filter(x=>x[0]>cut-B)
        assert.equal(actual.b,sum(buckets,1))
        assert.equal(actual.s,sum(buckets,2))
        const samples=rows.filter(x=>x[0]>=cut),from=samples[0]?.[0]??null
        assert.deepEqual(avg(rows,w,now.t,mean),{
          v:sum(samples,1)/samples.length, part:from===null||from>cut+Math.max(90000,w*100), from
        })
      }
      now.t+=1000
    }
  }
})

test('partition median and strict percentile agree with a sorted copy including ties', () => {
  const {selectMedian,flowRank}=market(), r=random(990)
  for(let n=1;n<=205;n++) for(const f of [i=>i,i=>n-i,()=>7,()=>r(11),()=>r(100000)/37]) {
    const xs=Float64Array.from({length:n},(_,i)=>f(i)), sorted=xs.slice().sort()
    const median=(sorted[(n-1)>>1]+sorted[n>>1])/2
    assert.equal(selectMedian(xs),median)
    for(const x of [-1,median,sorted[n-1],1e6]) assert.equal(flowRank(xs,x),sorted.filter(v=>v<x).length/n)
  }
})

test('open interest keeps fresh totals but only compares matched endpoints', () => {
  const t=1700000000000,cut=t-300000
  const s={oi:{a:120,b:70,c:90,d:40},oiH:{
    a:[[cut-420000,100],[t,120]],b:[[cut-420001,50],[t,70]],
    c:[[cut,70],[t-120000,90]],d:[[cut,50],[t-119999,40]]
  }}
  const positions=compile('S','PERP',['idxLE','atS','oiLive','positionsAt'].map(read).join('\n')+'\nreturn positionsAt')(s,Object.keys(s.oi))
  const p=positions(t,cut)
  assert.deepEqual(p.miss,['c'])
  assert.deepEqual(p.ocUse,['a','d'])
  assert.equal(p.tot,230)
  assert.equal(p.rows[1][2],null)
  assert.equal(p.oc,(160/150-1)*100)
  assert.equal(positions(t+120000,cut).oc,null)
})

test('liquidation tape expires by event time, re-buckets, and accepts out-of-order appends', () => {
  const S={liq:[]}, CFG={liqWin:900}, base=1700000000000
  const {liquidations,liqPeriods,LQW}=compile('S','CFG',[
    ...['MIN','TFS','LQW','liqPeriods'].map(read),'let tape=null;',read('liquidations'),
    'return {liquidations,liqPeriods,LQW}'
  ].join('\n'))(S,CFG)
  assert.equal(liquidations(base),liquidations(base+1))
  const ages=[-1001,0,1,59999,60000,60001,...liqPeriods.flatMap(w=>[w*1000-1,w*1000])]
  S.liq=ages.map((ms,i)=>[base-ms,i%2?'L':'S',1+i%7])
  function verify(t) {
    const a=liquidations(t), window=w=>S.liq.filter(x=>t-w*1000<x[0]&&x[0]<=t)
    for(const w of liqPeriods) assert.deepEqual(a.amounts[w],['L','S'].map(side=>
      window(w).reduce((z,x)=>z+(side===x[1]?x[2]:0),0)))
    const w=CFG.liqWin, [,step,n]=LQW[w], bins={L:Array(n).fill(0),S:Array(n).fill(0)}
    for(const [at,side,v] of window(w)) bins[side][Math.ceil((at-(t-w*1000))/step)-1]+=v
    assert.deepEqual([...a.Lb],bins.L)
    assert.deepEqual([...a.Sb],bins.S)
    assert.deepEqual(a.top,window(w).sort((x,y)=>y[2]-x[2]).slice(0,5))
  }
  for(const w of Object.keys(LQW)) {
    CFG.liqWin=+w
    for(const dt of [0,1,1000,1001,59999,60000,60001,86400000,-1]) verify(base+dt)
    S.liq.push([base-1700,'S',11]); verify(base-1)
    S.liq.shift(); verify(base-1)
  }
})

test('heartbeat runs maintenance once on crossings, skips missed periods and recovers from clock rollback', () => {
  let clock=0
  const calls=[]
  const beat=compile('N','processTick','maintainHistory','render',read('MIN')+'\n'+read('heartbeat')+'\nreturn heartbeat()')(
    ()=>clock,t=>calls.push(t),()=>calls.push('history'),full=>calls.push(full))
  for(const t of [1000,4999,5000,9999,10000,97000,97001,100000,8000,9000,13000]) {
    clock=t
    beat()
  }
  assert.deepEqual(calls,[1000,false,4999,false,5000,true,9999,false,10000,'history',true,
    97000,'history',true,97001,false,100000,'history',true,8000,'history',true,9000,false,13000,true])
})

test('packed and legacy history preserve inclusive cuts, duplicates, precision and truncated tails', () => {
  const {tradeImage,readTrades}=compile(['idxLE','srt','tradeImage','readTrades'].map(read).join('\n')+
    '\nreturn {tradeImage,readTrades}')()
  const rows=[[2,0,4],[4,2.4,1.5],[4,1.125,0.75],[7,1e11,1e-8],[11,0,0]]
  for(const cut of [0,2,3,4,7,11,12]) for(const round of [false,true]) {
    const expected=rows.filter(x=>x[0]>=cut).map(([t,b,s])=>round?[t,Math.round(b),Math.round(s)]:[t,b,s])
    const data=structuredClone(tradeImage(rows,cut,round,true))
    assert.ok(data instanceof Float64Array)
    assert.deepEqual(readTrades(data,cut,11),expected)
    assert.deepEqual(tradeImage(rows,cut,round,false),expected)
    assert.deepEqual(readTrades(JSON.parse(JSON.stringify(expected)),cut,11),expected)
  }
  assert.deepEqual(readTrades(new Float64Array([5,1,-1,4,3,2,6,7]),4,6,true),[[4,3,2]])
  assert.deepEqual(readTrades([null,'bad',[8,1,1],[4,3,2],[6,0,1]],4,7),[[4,3,2],[6,0,1]])
  assert.deepEqual(readTrades(undefined,0,11),[])
})

test('candle flow uses quote units for linear markets and contract face for inverse markets', () => {
  const klineFlow=compile(read('dsNum')+'\n'+read('klineFlow')+'\nreturn klineFlow')()
  const candle=[0,0,0,0,0,'11',0,'57.5',0,'3','22.5']
  for(const extend of [false,true]) {
    assert.deepEqual(klineFlow(candle,100,extend),[300,800])
    assert.deepEqual(klineFlow(candle,undefined,extend),[22.5,35])
    for(const bad of [null,'',undefined,NaN,Infinity,-1,58]) {
      const invalid=candle.slice()
      invalid[10]=bad
      assert.equal(klineFlow(invalid,undefined,extend),undefined)
    }
  }
})

test('smart wallet alerts keep BTC separate, batch four other positions and respect the log cap', () => {
  const SM={ev:[],ver:0}, alerts=[]
  const update=compile('SM','alerts',[
    ...['MIN','whKind','SM_OPEN'].map(read),
    'const S={px:60000}, N=()=>1700000000000, isBlocked=a=>a==="blocked", watchOn=()=>false, whAllowed=()=>true;',
    'const smCount=()=>true, observeFocus=()=>{}, smSave=()=>{}, smRefresh=()=>{}, alertFire=(...a)=>alerts.push(a);',
    'const smName=e=>e.a, num=String, usd=String, fq=String, fp=String, posTxt=()=>"";',
    read('smUpdate'),'return smUpdate'
  ].join('\n'))(SM,alerts)
  const run=(a,n,keep=true)=>{
    const ps=Array.from({length:n+1},(_,i)=>({c:i?'asset'+i:'BTC',szi:10,entry:60000,ntl:i?10000:600000}))
    update({a,keep,pos:{ps:[],t:1}},{btc:ps[0],ps,t:2})
  }
  run('blocked',2)
  assert.equal(SM.ev.length,0)
  run('alpha',3)
  assert.deepEqual(SM.ev.map(x=>x.c),['asset3','asset2','asset1','BTC'])
  assert.equal(alerts.length,4)
  run('beta',4)
  assert.deepEqual(SM.ev.slice(0,2).map(x=>x.c),['','BTC'])
  assert.equal(alerts.length,6)
  assert.equal(alerts.at(-1)[0],'smmbeta')
  for(let n=0;n<90;n++) run('gamma',1,false)
  assert.equal(SM.ev.length,80)
  assert.ok(SM.ev.every(x=>x.a==='gamma'&&x.silent&&x.c==='BTC'))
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
    const place=compile('S','N','addTrade','isBlocked',[read('flush'),read('bigFeed'),read('trade'),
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
  const ws=compile('S','N','WebSocket','setTimeout',read('channel')+'\n'+read('ws')+'\nreturn ws')(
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
