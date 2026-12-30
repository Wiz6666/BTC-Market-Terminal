// node benchmarks/refresh.cjs [v5.0.0.html] [candidate.html]
// Each navigation runs in a fresh context. The cold-start and tab smoke tests
// use the exact input bytes. Only the scheduled-work replay gets a test hook.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const hash = s => createHash('sha256').update(s).digest('hex');
const root = path.resolve(__dirname, '..');
const html = [
  process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8')
    : execFileSync('git', ['show', 'v5.0.0:index.html'], {cwd:root, encoding:'utf8'}),
  fs.readFileSync(process.argv[3] || path.join(root, 'index.html'), 'utf8')
];
const endpoint = 'http://127.0.0.1:9999/index.html';
const viewport = {width: 1440, height: 900};
const coldPairs = 8, renderPairs = 4, runs = 60, warmup = 20;
const report = {
  sha256: { before: hash(html[0]), after: hash(html[1]) },
  viewport, coldPairs, renderPairs, runs, warmup,
  methodology: [
    'Single Chrome process with a fresh browser context, local intercepted HTML and empty storage on each navigation. All outside HTTP and WebSocket requests blocked.',
    'Cold = unmodified page, no cached market records. Navigation start to first completed dashboard initialization and Chromium first-contentful-paint. Does not include launching Chrome or downloading external feeds.',
    'Replay = running production functions synchronously in the dashboard script scope. Synthetic 25 h, 12 venues x 9000 trade buckets, 6 OI histories, price and premium histories, 1000 15-minute candles. Default Markets tab and 15-minute window.',
    'Each simulated second updates prices and trades. Every 5 s refresh the timeframe table and charts. Every 10 s maintain history and check alerts. Reading offsetHeight includes layout in the timing.',
    'Excludes seed and trade generation, network time, asynchronous polling, storage, browser paint/compositing and event-loop waiting from replay measurements. Reported times cover script execution and layout.',
    'Each replay runs the original interval callbacks vs the new heartbeat with simulated due times, sampling rendered output every tick. Alternate A/B then B/A order. Durations in milliseconds. Summaries pool ticks. Relative ratio = baseline divided by candidate.',
  ],
  errors: [], tabs: [], cold: [], replay: []
};
function replay(warmup, runs) {
  // This function is evaluated inside the page's existing lexical scope.
  const base = Date.UTC(2026,11,15,5,5,0), actualNow = Date.now;
  let clock=base, seed=564713;
  const random=() => (seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296;
  Date.now = () => clock;
  try {
    for (const v of ALLV) {
      const a=S.tr[v]=[];
      for(let i=8999;i>=0;i--) a.push([clock-i*B,random()**2*500000,random()**2*500000]);
      S.feeds[v]={ok:true,last:clock};
    }
    for (const [j,v] of PERP.entries()) {
      const a=S.oiH[v]=[];
      for(let i=2999;i>=0;i--) a.push([clock-i*30000,13000+j*2000+Math.sin(i*.001)*200+random()*35]);
      S.oi[v]=a.at(-1)[1]; S.fr[v]=.009+j*.0004; S.mk[v]=65010+j; S.ix[v]=65000;
    }
    S.pxH=[]; S.bsH=[]; S.rgH.us=[]; S.rgH.kr=[];
    for(let i=8999;i>=0;i--){
      const t=clock-i*B;
      S.pxH.push([t,65000+Math.sin(i/240)*500+random()*15]);
      S.bsH.push([t,random()*6]); S.rgH.us.push([t,random()*4]); S.rgH.kr.push([t,random()*.4]);
    }
    S.liq=Array.from({length:240},(_,i)=>[clock-(239-i)*360000,i%2?'L':'S',random()*150000,'by',65000]);
    S.big=Array.from({length:8},(_,i)=>({t:clock-i*15000,v:ALLV[i],buy:i%2===1,usd:120000+random()*90000,px:65000}));
    S.px=65000; S.pxAt=clock; S.frAt=clock; S.nextFund=clock+4*H1; S.started=clock;
    S.day={t0:Math.floor(clock/D1)*D1,open:64500,hi:65700,lo:64100,atr:650,got:clock};
    const iv=CFG.cgIv, k=CG.k[iv]={bars:[],src:Array.from({length:4},()=>new Map()),bad:[false,false,false,false],at:clock,fullAt:clock};
    for(let i=999;i>=0;i--) {
      const t=cgStart(clock,iv)-i*CGI[iv], o=65000+Math.sin(i*.11)*400, c=o+random()*55;
      k.bars.push({t,o,c,l:o-20,h:c+30});
      for(const src of k.src) src.set(t,[random()*3e6,random()*3e6]);
    }
    CG.ver++; CG.err[iv]=''; CS.s=0; S.anOI=oiAnom(); render(); renderMTF(); charts();
    const flush=()=>document.documentElement.offsetHeight;
    flush();
    const times=[], snapshots=[];
    const tick=window.__dashboardClock();
    for(let i=1; i<=warmup+runs; i++){
      clock=base+i*1000+500;
      S.px=65000+Math.sin(i*.3)*14+random()*25; S.pxAt=clock; S.frAt=clock;
      for(const v of ALLV) {
        S.feeds[v].last=clock;
        trade(v,v+'-'+i,S.px,random()*50000/S.px,random()<.5,'',clock);
      }
      if(i%10===0) {
        k.bars.at(-1).c=S.px; k.at=clock; CG.ver++;
        for(const src of k.src) src.get(k.bars.at(-1).t)[i%3===0?0:1]+=random()*50000;
      }
      if(i%30===0) for(const v of PERP) {S.oi[v]+=random()*15-7; S.oiH[v].push([clock,S.oi[v]]);}
      const start=performance.now();
      tick(i);
      const height=flush();
      const elapsed=performance.now()-start;
      if(i>warmup) {
        times.push(+elapsed.toFixed(3));
        snapshots.push({
          height, chart:document.querySelectorAll('#cvd-c path, #cvd-c rect, #cvd-c line').length,
          text:['px','pxchg','oi-t','k-mtf','bt-t','lev-t','cg-t','cvd-v','ls-t','prem-t','lq-t','lq-top','chips','bs-v'].map(id=>document.getElementById(id).textContent)
        });
      }
    }
    return {times,snapshots};
  } finally { Date.now=actualNow; }
}
const views={main:10,flow:1,trader:2,whale:2};
async function trial(browser,variant,phase,pair) {
  const ctx=await browser.newContext({viewport,serviceWorkers:'block',locale:'zh-CN',timezoneId:'Asia/Shanghai'});
  const version=['before','after'][variant];
  let document=html[variant].replaceAll('\r',''), blockedHttp=0, blockedWS=0;
  if(phase==='replay') {
    const marker='// ---------- 启动 ----------';
    assert.equal(document.split(marker).length,2);
    let makeClock='heartbeat';
    if(!variant) {
      const first=document.search(/setInterval\(\(\) => \{\s+const t = N\(\); for \(const v in S\.pend\)/);
      const end=document.indexOf('    setInterval(pollOI,',first);
      assert(first>0&&end>first);
      const registrations=document.slice(first,end);
      makeClock='()=>{const steps=[],setInterval=(run,ms)=>steps.push([run,ms/1000]);'+registrations+'setInterval(render,1000);setInterval(()=>{renderMTF();charts();},5000);return i=>{for(const [run,period] of steps)if(i%period===0)run()};}';
    }
    document=document.replace(marker,()=> 'window.__dashboardClock='+makeClock+';\n'+marker);
    document=document.replace(marker,()=> 'window.__runDashboardReplay='+replay.toString()+';\n'+marker);
  }
  await ctx.route('**/*',r=>{
    if(r.request().url()===endpoint && r.request().resourceType()==='document')
      return r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:document});
    blockedHttp++; return r.abort('blockedbyclient');
  });
  await ctx.routeWebSocket(/.*/, ws=>{blockedWS++;ws.close();});
  await ctx.addInitScript(()=>{
    const obs=new MutationObserver(()=>{
      if(document.querySelector('#cols .card.enter') && document.querySelector('#chips .chip')) {
        window.__initializedAt=performance.now(); obs.disconnect();
      }
    });
    obs.observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  });
  const page=await ctx.newPage();
  const error=message=>report.errors.push({version,phase,pair,message});
  page.on('pageerror',err=>error(err.stack||err.message));
  page.on('console',msg=>{
    if(msg.type()==='error' && !/Failed to load resource|ERR_BLOCKED_BY_CLIENT|WebSocket connection|blocked by CORS/.test(msg.text())) error(msg.text());
  });
  try {
    await page.goto(endpoint,{waitUntil:'load',timeout:8000});
    await page.waitForFunction(()=>window.__initializedAt && performance.getEntriesByName('first-contentful-paint').length,null,{timeout:5000});
    if(phase==='cold') {
      const nav=await page.evaluate(()=>{
        const n=performance.getEntriesByType('navigation')[0];
        return {domReady:n.domContentLoadedEventEnd,load:n.loadEventEnd,initialized:window.__initializedAt,fcp:performance.getEntriesByName('first-contentful-paint')[0].startTime};
      });
      report.cold.push({version,pair,...nav,blockedHttp,blockedWS});
      if(pair===1) {
        for (const view of ['main','flow','trader','whale','main']) {
          const tab=page.locator('.tab[data-view="'+view+'"]');
          if(await tab.getAttribute('aria-selected')!=='true') await tab.click({timeout:3000});
          assert.equal(await tab.getAttribute('aria-selected'),'true');
          const cards=await page.locator('#cols .card:visible').evaluateAll(els=>els.map(el=>el.id));
          assert.equal(cards.length,views[view]);
          report.tabs.push({version,view,cards});
        }
      }
    } else {
      const data=await page.evaluate(([warmup,runs])=>window.__runDashboardReplay(warmup,runs),[warmup,runs]);
      assert(data.snapshots.every(s=>s.chart>0 && s.height>0));
      report.replay.push({version,pair,times:data.times,snapshots:hash(JSON.stringify(data.snapshots)),chartElements:data.snapshots.at(-1).chart,blockedHttp,blockedWS});
    }
    assert.equal(await page.locator('#sm-err, #etf-err').count(),0);
  } finally { await ctx.close(); }
}
function stats(xs) {
  const values=xs.slice().sort((a,b)=>a-b), n=values.length;
  const round=x=>+x.toFixed(3);
  return {n,mean:round(values.reduce((a,b)=>a+b,0)/n),median:round((values[(n-1)>>1]+values[n>>1])/2),p95:values[Math.ceil(.95*n)-1]};
}
function summarize() {
  const metrics={};
  function add(key,fn) {
    const [before,after]=['before','after'].map(v=>stats(fn(v)));
    metrics[key]={before,after,meanRatio:+(before.mean/after.mean).toFixed(2),medianRatio:+(before.median/after.median).toFixed(2)};
  }
  for(const k of ['domReady','load','initialized','fcp']) add(k,v=>report.cold.filter(r=>r.version===v).map(r=>r[k]));
  for(const [k,test] of Object.entries({allTicks:i=>true,regular:i=>i%5!==0,withMTF:i=>i%10===5,withMTFAndMaintenance:i=>i%10===0})) {
    add(k,v=>report.replay.filter(r=>r.version===v).flatMap(r=>r.times.filter((t,i)=>test(i+1+warmup))));
  }
  report.summary=metrics;
  report.matchingSnapshots=new Set(report.replay.map(r=>r.snapshots)).size===1;
  console.log(JSON.stringify(report,null,2));
}
(async()=>{
  const browser=await chromium.launch({headless:true,...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']});
  report.version=browser.version();
  try {
    for (const phase of ['cold','replay']) {
      for(let pair=1;pair<=(phase==='cold'?coldPairs:renderPairs);pair++) {
        for (const variant of pair%2?[0,1]:[1,0]) await trial(browser,variant,phase,pair);
      }
    }
    summarize();
    assert.equal(report.errors.length,0);
    assert(report.matchingSnapshots,'Rendered content differs');
  } finally {
    await browser.close();
  }
})().catch(e=>{console.error(e);process.exitCode=1;});
