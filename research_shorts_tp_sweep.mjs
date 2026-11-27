// Part 25: TP sweep for shorts with the RSI floor removed. Signals/costs identical to
// research_shorts_decline.mjs (Part 21/24); only the take-profit multiple varies.
// Run: ALLOW_SHORT=true EMA_TREND_ADX_MIN=20 EMA_TREND_MAX_SL=2000 node research_shorts_tp_sweep.mjs <dataDir>
import fs from 'fs';
const R='/Users/paulturner/Oanda_Gold/src/';
const Config=(await import(R+'config.js')).default;
const TA=(await import(R+'technical_analysis.js')).default;
const Strat=(await import(R+'ema_trend_strategy.js')).default;
const SP=process.argv[2];
Object.assign(Config,{EMA_TREND_RSI_OS:0,EMA_TREND_RSI_BUY_MAX:100,EMA_TREND_RSI_SELL_MIN:0,EMA_TREND_RSI_OB:100,EMA_TREND_LEG_FILTER_ENFORCE:false});
const LIVE={os:15,buyMax:60,sellMin:45,ob:85};
const TPS=[0.5,1,1.5,2,3,4,5,Infinity];
const silent={info(){},error(){},warn(){},debug(){}};
const H1=JSON.parse(fs.readFileSync(`${SP}/H1.json`)),H4=JSON.parse(fs.readFileSync(`${SP}/H4.json`)),M5=JSON.parse(fs.readFileSync(`${SP}/M5.json`));
const M5t=M5.map(c=>Date.parse(c.time));
const ta=new TA(silent),strat=new Strat(silent,ta); strat.saveState=()=>{};
const minSL=Config.pipsToPrice(Config.EMA_TREND_MIN_SL),maxSL=Config.pipsToPrice(Config.EMA_TREND_MAX_SL);
const uk=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',hour:'numeric',hourCycle:'h23'});
const m5After=t=>{let lo=0,hi=M5t.length;while(lo<hi){const m=(lo+hi)>>1;if(M5t[m]<=t)lo=m+1;else hi=m;}return lo;};
function resolve(isLong,entry,sl,ms,rr){
  const s=isLong?entry-sl:entry+sl,tp=isLong?entry+rr*sl:entry-rr*sl;
  for(let i=m5After(ms);i<M5.length;i++){const b=M5[i],t=M5t[i];
    if(t-ms>120*3600e3)return{R:(isLong?b.open-entry:entry-b.open)/sl,ex:'TIME',t};
    if(isLong?b.low<=s:b.high>=s)return{R:-1,ex:'STOP',t};
    if(rr!==Infinity&&(isLong?b.high>=tp:b.low<=tp))return{R:rr,ex:'TP',t};}
  const l=M5[M5.length-1];return{R:(isLong?l.close-entry:entry-l.close)/sl,ex:'OPEN',t:M5t.at(-1)};
}
const sigs={0:[],15:[]};
for(let i=250;i<H1.length;i++){
  const bar=H1[i],bt=Date.parse(bar.time),win=H1.slice(i-249,i+1);
  const htf=H4.filter(c=>Date.parse(c.time)+4*3600e3<=bt).slice(-140);
  let a;try{a={indicators:ta.getLatestIndicators(win)};}catch{continue;}
  strat.lastSignalCandleTime=null;
  const res=strat.evaluateSetup(a,win,htf); if(!res.signal)continue;
  const isLong=res.signal==='LONG',sl=Math.max(minSL,Math.min(maxSL,strat.lastATR*Config.EMA_TREND_ATR_SL_MULT));
  for(const D of [0,15]){
    const fill=bt+3600e3+D*60e3,k=m5After(fill-1);if(k>=M5.length)continue;
    const h=+uk.format(new Date(fill)),dow=new Date(fill).getUTCDay(); if(h<8||h>=22||dow===0||dow===6)continue;
    const entry=M5[k].open,o={};
    for(const rr of TPS){const r=resolve(isLong,entry,sl,fill,rr);o[rr]={R:r.R-0.30/sl,ex:r.ex,exitT:r.t};}
    sigs[D].push({fill,sig:res.signal,rsi:a.indicators.rsi,leg:!!res.legWouldBlock,o});
  }
}
const liveOK=s=>!s.leg&&(s.sig==='LONG'?s.rsi>=LIVE.os&&s.rsi<=LIVE.buyMax:s.rsi>=LIVE.sellMin&&s.rsi<=LIVE.ob);
// sequence with a per-signal TP choice: tpOf(s) -> rr
const seq=(set,tpOf)=>{let busy=0;const k=[];for(const s of set){if(s.fill<busy)continue;const r=s.o[tpOf(s)];k.push({fill:s.fill,R:r.R,ex:r.ex,sig:s.sig});busy=r.exitT+2*3600e3;}return k;};
const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:NaN;
const TRAIN=[Date.parse('2024-12-01T00:00:00Z'),Date.parse('2025-12-01T00:00:00Z')],TEST=[Date.parse('2025-12-01T00:00:00Z'),Date.parse('2099-01-01T00:00:00Z')];
const inW=(t,w)=>t.filter(x=>x.fill>=w[0]&&x.fill<w[1]);
const fmt=t=>{if(!t.length)return 'n=  0'.padEnd(34);const Rs=t.map(x=>x.R),gw=Rs.filter(r=>r>0).reduce((a,b)=>a+b,0),gl=-Rs.filter(r=>r<=0).reduce((a,b)=>a+b,0);
  return `n=${String(t.length).padStart(3)} E ${mean(Rs).toFixed(3).padStart(6)} sum ${Rs.reduce((a,b)=>a+b,0).toFixed(1).padStart(6)} PF ${(gl?gw/gl:9.99).toFixed(2)}`.padEnd(34);};
// month-block bootstrap of E[R]
let seed=12345;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
function ci(t){const by={};for(const x of t){const m=new Date(x.fill).toISOString().slice(0,7);(by[m]??=[]).push(x.R);}
  const ms=Object.values(by);if(ms.length<2)return[NaN,NaN];const out=[];
  for(let b=0;b<5000;b++){let s=0,n=0;for(let i=0;i<ms.length;i++){const m=ms[Math.floor(rnd()*ms.length)];for(const r of m){s+=r;n++;}}if(n)out.push(s/n);}
  out.sort((a,b)=>a-b);return[out[Math.floor(out.length*0.05)],out[Math.floor(out.length*0.95)]];}
const SETS={
  'PRIMARY shorts, no RSI floor, leg on':s=>s.sig==='SHORT'&&!s.leg&&s.rsi<=85,
  'blocked slice only (RSI<45), leg on':s=>s.sig==='SHORT'&&!s.leg&&s.rsi<45,
  'live-band shorts (RSI 45-85), leg on':s=>s.sig==='SHORT'&&liveOK(s),
  'shorts, no RSI floor, NO leg filter':s=>s.sig==='SHORT'&&s.rsi<=85,
};
const lab=rr=>rr===Infinity?'none':rr+'R';
for(const [name,f] of Object.entries(SETS)){
  console.log(`\n=== ${name} (sequenced) ===`);
  console.log('TP    | TRAIN +0                          | TRAIN +15                         | TEST +0                           | TEST +15');
  for(const rr of TPS){const row=[];for(const w of [TRAIN,TEST])for(const D of [0,15])row.push(fmt(inW(seq(sigs[D].filter(f),()=>rr),w)));
    console.log(lab(rr).padEnd(5),'|',row.join(' | '));}
}
// Pass-bar evaluation on PRIMARY
const P=SETS['PRIMARY shorts, no RSI floor, leg on'];
const tr=TPS.map(rr=>({rr,e:mean(inW(seq(sigs[15].filter(P),()=>rr),TRAIN).map(x=>x.R))})).sort((a,b)=>b.e-a.e);
const best=tr[0].rr;
console.log(`\nTRAIN-optimal TP (primary, +15): ${lab(best)} with TRAIN E[R] ${tr[0].e.toFixed(3)}; ranking: ${tr.map(x=>lab(x.rr)+' '+x.e.toFixed(2)).join(', ')}`);
for(const D of [0,15]){const t=inW(seq(sigs[D].filter(P),()=>best),TEST),c=ci(t);console.log(`  TEST +${D}: ${fmt(t)} 90% CI [${c[0].toFixed(3)}, ${c[1].toFixed(3)}]`);}
const te=TPS.map(rr=>({rr,e:mean(inW(seq(sigs[15].filter(P),()=>rr),TEST).map(x=>x.R))})).sort((a,b)=>b.e-a.e);
console.log(`TEST-optimal TP (hindsight, info only): ${lab(te[0].rr)} E[R] ${te[0].e.toFixed(3)}; its TRAIN E[R] ${tr.find(x=>x.rr===te[0].rr).e.toFixed(3)}`);
for(const D of [0,15]){const t=inW(seq(sigs[D].filter(P),()=>te[0].rr),TEST),c=ci(t);console.log(`  TEST +${D} at ${lab(te[0].rr)}: 90% CI [${c[0].toFixed(3)}, ${c[1].toFixed(3)}]`);}
// Whole book: live rules alone vs live longs(2R)+live shorts(2R) + blocked shorts at TP x
console.log('\n=== WHOLE BOOK (sequenced): live rules at 2R vs live + floor-removed shorts at TP x (longs stay 2R) ===');
for(const D of [0,15]){
  const base=seq(sigs[D].filter(liveOK),()=>2);
  console.log(` fill +${D}: live only           TRAIN ${fmt(inW(base,TRAIN))} TEST ${fmt(inW(base,TEST))}`);
  for(const rr of TPS){const b=seq(sigs[D].filter(s=>s.sig==='LONG'?liveOK(s):P(s)),s=>s.sig==='LONG'?2:rr);
    console.log(` fill +${D}: + shorts TP ${lab(rr).padEnd(5)}   TRAIN ${fmt(inW(b,TRAIN))} TEST ${fmt(inW(b,TEST))}`);}
}
