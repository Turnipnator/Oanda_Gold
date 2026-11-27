// Part 26: daily trend-following on gold, full Oanda history. Pre-registered in research_notes.md.
// Run: OANDA_API_KEY=... node research_daily_trend.mjs <cacheDir>
import fs from 'fs';
const dir=process.argv[2], cache=`${dir}/D.json`;
if(!fs.existsSync(cache)){
  const key=process.env.OANDA_API_KEY; let t='2000-01-01T00:00:00Z', all=[];
  for(;;){
    const r=await fetch(`https://api-fxpractice.oanda.com/v3/instruments/XAU_USD/candles?granularity=D&price=M&count=5000&from=${encodeURIComponent(t)}`,{headers:{Authorization:`Bearer ${key}`}});
    if(!r.ok) throw new Error('fetch '+r.status+' '+await r.text());
    const cs=(await r.json()).candles.filter(c=>c.complete), fresh=cs.filter(c=>!all.length||c.time>all.at(-1).time);
    all.push(...fresh.map(c=>({time:c.time,open:+c.mid.o,high:+c.mid.h,low:+c.mid.l,close:+c.mid.c})));
    if(cs.length<4999||!fresh.length) break; t=all.at(-1).time;
  }
  fs.writeFileSync(cache,JSON.stringify(all));
}
const D=JSON.parse(fs.readFileSync(cache)), N=D.length;
console.log(`Daily candles: ${N}, ${D[0].time.slice(0,10)} -> ${D.at(-1).time.slice(0,10)}, first close ${D[0].close}, last close ${D.at(-1).close}`);
const C=D.map(d=>d.close),O=D.map(d=>d.open),H=D.map(d=>d.high),L=D.map(d=>d.low),T=D.map(d=>d.time.slice(0,10));
const FF={2000:6.2,2001:3.9,2002:1.7,2003:1.1,2004:1.35,2005:3.2,2006:5.0,2007:5.0,2008:1.9,2009:0.16,2010:0.18,2011:0.10,2012:0.14,2013:0.11,2014:0.09,2015:0.13,2016:0.4,2017:1.0,2018:1.8,2019:2.2,2020:0.4,2021:0.08,2022:1.7,2023:5.0,2024:5.1,2025:4.2,2026:3.75};
const ff=i=>(FF[+T[i].slice(0,4)]??3)/100, MARK=0.025, COST=0.00025, VT=0.10, CAP=2.0;
const sma=(i,n)=>{let s=0;for(let k=i-n+1;k<=i;k++)s+=C[k];return s/n;};
const hi=(i,n)=>{let m=-1e9;for(let k=i-n;k<i;k++)m=Math.max(m,H[k]);return m;};   // prior n days, excl. today
const lo=(i,n)=>{let m=1e9;for(let k=i-n;k<i;k++)m=Math.min(m,L[k]);return m;};
const WARM=260;
// signal series: +1/-1/0 decided at close i
const RULES={
  'TSMOM-120':()=>{const s=[];for(let i=0;i<N;i++)s.push(i<WARM?0:Math.sign(C[i]/C[i-120]-1));return s;},
  'TSMOM-250':()=>{const s=[];for(let i=0;i<N;i++)s.push(i<WARM?0:Math.sign(C[i]/C[i-250]-1));return s;},
  'SMA 50/200':()=>{const s=[];for(let i=0;i<N;i++)s.push(i<WARM?0:Math.sign(sma(i,50)-sma(i,200)));return s;},
  'SMA 20/100':()=>{const s=[];for(let i=0;i<N;i++)s.push(i<WARM?0:Math.sign(sma(i,20)-sma(i,100)));return s;},
  'Price/SMA200':()=>{const s=[];for(let i=0;i<N;i++)s.push(i<WARM?0:Math.sign(C[i]-sma(i,200)));return s;},
  'Donchian 100/50':()=>{const s=[];let p=0;for(let i=0;i<N;i++){if(i<WARM){s.push(0);continue;}
    if(p===1&&C[i]<lo(i,50))p=0; if(p===-1&&C[i]>hi(i,50))p=0;
    if(C[i]>hi(i,100))p=1; else if(C[i]<lo(i,100))p=-1; s.push(p);}return s;},
  'ALWAYS LONG (benchmark)':()=>D.map((_,i)=>i<WARM?0:1),
};
const vol=i=>{let s=0;for(let k=i-19;k<=i;k++){const r=Math.log(C[k]/C[k-1]);s+=r*r;}return Math.sqrt(s/20*252);};
// simulate: returns daily net & gross-of-financing return arrays, plus trades
function sim(sig,mode){ // mode 'LS' | 'LF'
  const net=new Array(N).fill(0),gross=new Array(N).fill(0),longPnl=new Array(N).fill(0),shortPnl=new Array(N).fill(0),pos=new Array(N).fill(0);
  let w=0, trades=[], open=null;
  for(let i=WARM+1;i<N;i++){
    // decide at close i-1, execute at open i
    let dir=sig[i-1]; if(mode==='LF'&&dir<0)dir=0;
    const tgt=dir*Math.min(CAP,VT/Math.max(vol(i-1),1e-6));
    let nw=w;
    if(Math.sign(tgt)!==Math.sign(w)||(w!==0&&Math.abs(tgt-w)/Math.abs(w)>0.20)) nw=tgt;
    const overnight=w*(O[i]/C[i-1]-1), intraday=nw*(C[i]/O[i]-1), cost=Math.abs(nw-w)*COST;
    const days=(Date.parse(T[i])-Date.parse(T[i-1]))/864e5;
    const fin=(nw>0?nw*(ff(i)+MARK):Math.abs(nw)*(MARK-ff(i)))*days/365;
    gross[i]=overnight+intraday-cost; net[i]=gross[i]-fin;
    const part=(w>0?overnight:0)+(nw>0?intraday:0); longPnl[i]=part-(nw>0?fin:0)-(nw>0||w>0?cost*(Math.abs(nw)>0&&nw>0?1:0.5):0);
    shortPnl[i]=net[i]-longPnl[i];
    if(Math.sign(nw)!==Math.sign(w)){ if(open){open.exit=i;trades.push(open);open=null;} if(nw!==0)open={entry:i,dir:Math.sign(nw)}; }
    w=nw; pos[i]=w;
  }
  if(open){open.exit=N-1;open.live=true;trades.push(open);}
  return{net,gross,longPnl,shortPnl,pos,trades};
}
const idx=d=>{let k=T.findIndex(t=>t>=d);return k<0?N:k;};
function stats(r,a,b){ // on index range [a,b)
  const x=r.slice(a,b),n=x.length; if(n<30)return null;
  const m=x.reduce((s,v)=>s+v,0)/n, sd=Math.sqrt(x.reduce((s,v)=>s+(v-m)**2,0)/(n-1));
  let eq=1,pk=1,dd=0,uw=0,maxUw=0; for(const v of x){eq*=1+v; if(eq>pk){pk=eq;uw=0;}else{uw++;maxUw=Math.max(maxUw,uw);} dd=Math.max(dd,1-eq/pk);}
  const yrs=n/252; return{sh:sd?m/sd*Math.sqrt(252):0,cagr:eq**(1/yrs)-1,dd,uwYears:maxUw/252,tot:eq-1,n};
}
let seed=4242;const rnd=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/4294967296;};
function ciMean(r,a,b){const by={};for(let i=a;i<b;i++){(by[T[i].slice(0,7)]??=[]).push(r[i]);}const ms=Object.values(by),out=[];
  for(let k=0;k<5000;k++){let s=0,n=0;for(let j=0;j<ms.length;j++){const m=ms[Math.floor(rnd()*ms.length)];for(const v of m){s+=v;n++;}}out.push(s/n*252);}
  out.sort((x,y)=>x-y);return[out[250],out[4750]];}
const A=WARM+1, S=idx('2016-01-01'), E=N;
console.log(`TRAIN ${T[A]} -> ${T[S-1]} (${((S-A)/252).toFixed(1)}y), TEST ${T[S]} -> ${T[E-1]} (${((E-S)/252).toFixed(1)}y)`);
const pct=v=>(v*100).toFixed(1).padStart(6)+'%';
const res=[];
for(const [name,f] of Object.entries(RULES)){const sig=f();
  for(const mode of name.startsWith('ALWAYS')?['LF']:['LS','LF']){const s=sim(sig,mode);res.push({name:`${name} ${name.startsWith('ALWAYS')?'':mode}`.trim(),mode,s,bench:name.startsWith('ALWAYS')});}}
const row=(lab,r,a,b)=>{const n=stats(r.net,a,b),g=stats(r.gross,a,b);return `${lab.padEnd(26)} Sharpe ${n.sh.toFixed(2).padStart(5)} (gross-fin ${g.sh.toFixed(2).padStart(5)})  CAGR ${pct(n.cagr)}  maxDD ${pct(n.dd)}  underwater ${n.uwYears.toFixed(1)}y`;};
for(const [lab,a,b] of [['TRAIN',A,S],['TEST',S,E],['FULL',A,E]]){console.log(`\n=== ${lab} (net of costs and financing) ===`);for(const r of res)console.log(row(r.name,r.s,a,b));}
// plain 1x buy & hold unfinanced
const bh=new Array(N).fill(0);for(let i=A;i<N;i++)bh[i]=C[i]/C[i-1]-1;
for(const [lab,a,b] of [['TRAIN',A,S],['TEST',S,E],['FULL',A,E]]){const s=stats(bh,a,b);console.log(`1x buy&hold unfinanced ${lab}: Sharpe ${s.sh.toFixed(2)} CAGR ${pct(s.cagr)} maxDD ${pct(s.dd)} underwater ${s.uwYears.toFixed(1)}y`);}
// pass bar
const cand=res.filter(r=>!r.bench).map(r=>({r,tr:stats(r.s.net,A,S).sh})).sort((x,y)=>y.tr-x.tr);
const best=cand[0].r, bench=res.find(r=>r.bench);
const te=stats(best.s.net,S,E), bt=stats(bench.s.net,S,E), c=ciMean(best.s.net,S,E), cb=ciMean(bench.s.net,S,E);
console.log(`\n=== PASS BAR ===\nTRAIN ranking: ${cand.map(x=>x.r.name+' '+x.tr.toFixed(2)).join(' | ')}`);
console.log(`TRAIN-best: ${best.name}  TRAIN Sharpe ${cand[0].tr.toFixed(2)} (benchmark TRAIN ${stats(bench.s.net,A,S).sh.toFixed(2)})`);
console.log(`(a) TRAIN>0: ${cand[0].tr>0}   (b) TEST Sharpe ${te.sh.toFixed(2)}, mean ann. return 90% CI [${pct(c[0])}, ${pct(c[1])}] -> ${te.sh>0&&c[0]>0}   (c) vs benchmark TEST Sharpe ${bt.sh.toFixed(2)} (CI [${pct(cb[0])}, ${pct(cb[1])}]) -> ${te.sh>bt.sh}`);
// difference CI: best minus benchmark in TEST
const diff=best.s.net.map((v,i)=>v-bench.s.net[i]), cd=ciMean(diff,S,E);
console.log(`    TEST mean annual return, rule minus benchmark: 90% CI [${pct(cd[0])}, ${pct(cd[1])}]`);
// details for TRAIN-best and its LS/LF sibling
const show=[best,res.find(r=>r.name===best.name.replace(/ L[SF]$/,best.mode==='LS'?' LF':' LS'))];
for(const r of show){
  const tr=r.s.trades, hold=tr.map(t=>t.exit-t.entry), yrs=(E-A)/252;
  const wins=tr.filter(t=>t.dir*(C[t.exit]/O[t.entry]-1)>0).length;
  const inMkt=r.s.pos.slice(A).filter(p=>p!==0).length/(E-A);
  console.log(`\n--- ${r.name}: ${tr.length} trades (${(tr.length/yrs).toFixed(1)}/yr), ${wins} winners (${(100*wins/tr.length).toFixed(0)}%), avg hold ${(hold.reduce((a,b)=>a+b,0)/hold.length).toFixed(0)} trading days, median ${hold.sort((a,b)=>a-b)[hold.length>>1]}, in market ${(inMkt*100).toFixed(0)}% of days`);
  for(const [lab,a,b] of [['TRAIN',A,S],['TEST',S,E]]){const sumL=r.s.longPnl.slice(a,b).reduce((x,y)=>x+y,0),sumS=r.s.shortPnl.slice(a,b).reduce((x,y)=>x+y,0),y=(b-a)/252;
    console.log(`  ${lab}: long leg ${pct(sumL/y)}/yr, short leg ${pct(sumS/y)}/yr (simple sum of daily net returns)`);}
  const yr={};for(let i=A;i<E;i++){const y=T[i].slice(0,4);yr[y]??={r:1,b:1,g:1};yr[y].r*=1+r.s.net[i];yr[y].b*=1+bench.s.net[i];yr[y].g*=1+bh[i];}
  console.log('  year   rule   bench(vol-tgt long)  gold 1x');for(const[y,v]of Object.entries(yr))console.log(`  ${y} ${pct(v.r-1)} ${pct(v.b-1)}            ${pct(v.g-1)}`);
  const a24=idx('2024-12-01');const s24=stats(r.s.net,a24,E),b24=stats(bench.s.net,a24,E),g24=stats(bh,a24,E);
  console.log(`  Last 24 months (from 2024-12-01): rule total ${pct(s24.tot)} maxDD ${pct(s24.dd)} | benchmark ${pct(b24.tot)} maxDD ${pct(b24.dd)} | gold 1x ${pct(g24.tot)} maxDD ${pct(g24.dd)}`);
  console.log('  Trades since 2024-06:');for(const t of tr.filter(t=>T[t.exit]>='2024-06-01'))console.log(`   ${t.dir>0?'LONG ':'SHORT'} ${T[t.entry]} @${O[t.entry].toFixed(0)} -> ${t.live?'OPEN ':''}${T[t.exit]} @${C[t.exit].toFixed(0)}  ${(t.dir*(C[t.exit]/O[t.entry]-1)*100).toFixed(1)}% price move, ${t.exit-t.entry}d, weight now ${r.s.pos[t.exit].toFixed(2)}`);
}
