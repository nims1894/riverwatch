/* TrimDeck: authenticated closing prices and OHLCV; no inferred candles. */
(() => {
  "use strict";
  const periods = {"1M":1,"3M":3,"6M":6,"1Y":12,"3Y":36,"5Y":60,"ALL":null};
  const colors = ["#71d8ed","#e6b578","#acaae9","#7ed6ad","#e7879b","#91b4fc"];
  const tr = (en,ko) => document.documentElement.lang.toLowerCase().startsWith("ko") ? ko : en;
  const number = n => n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
  const percent = n => (n>=0?"+":"")+n.toFixed(2)+"%";
  const dateKey = d => d.toISOString().slice(0,10);
  const accentFor = row => /^#[0-9a-f]{6}$/i.test(row?.historyAccent||"") ? row.historyAccent : colors[0];
  function cutoffFor(period,now){if(period==="ALL")return "0000-01-01";const d=new Date(now),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()-periods[period]);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return dateKey(d);}
  let source = new Map(), pending = new Map(), updated = new Map(), states = new Map(), failures = new Map(), generation = 0, dialog = null;
  const CACHE_KEY="riverwatch.ohlc.daily.v1", RETRY=15*60*1000;
  const candles=new Map(), candleChecked=new Map(), candleWarning=new Set();
  let ownerScope=null, hydration=null;
  // 00:00 UTC is 09:00 KST. Prices refresh once per daily collection cycle.
  const cycle = ms => dateKey(new Date(ms));
  function clearDisk(){
    try{localStorage.removeItem(CACHE_KEY);}catch{}
  }
  async function hydrate() {
    if(hydration)return hydration;
    const rev=generation;
    hydration=(async()=>{
      try{
        const owner=window.RWSecure?.historyCacheOwner();
        if(!owner||!globalThis.crypto?.subtle)return;
        const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("riverwatch.price-history:"+owner));
        if(generation!==rev||!window.RWSecure.isActive())return;
        ownerScope=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
        const raw=localStorage.getItem(CACHE_KEY);
        if(!raw)return;
        const saved=JSON.parse(raw);
        if(saved.version!==1||saved.owner!==ownerScope||!saved.tickers||typeof saved.tickers!=="object"){clearDisk();return;}
        const now=Date.now();
        for(const [ticker,item] of Object.entries(saved.tickers)){
          if(!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(ticker)||!item||!Array.isArray(item.rows))continue;
          const rows=new Map();
          for(const pair of item.rows){
            if(!Array.isArray(pair)||pair.length!==2)continue;
            const [date,close]=pair;
            if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(close)||close<=0)continue;
            const d=new Date(date+"T00:00:00Z");if(!Number.isFinite(+d)||dateKey(d)!==date||date>dateKey(new Date(now)))continue;
            rows.set(date,close);
          }
          if(rows.size){source.set(ticker,rows);ratingCache.clear();}
          const bars=new Map();
          for(const pair of (Array.isArray(item.ohlc)?item.ohlc:[])){
            if(Array.isArray(pair)&&validBar(pair[0],pair[1])&&pair[0]<=dateKey(new Date(now)))bars.set(pair[0],pair[1]);
          }
          if(bars.size){candles.set(ticker,bars);ratingCache.clear();}
          if(Number.isFinite(item.candleChecked)&&item.candleChecked<=now)candleChecked.set(ticker,item.candleChecked);
          if(item.candleWarning===true)candleWarning.add(ticker);
          if(rows.size&&Number.isFinite(item.updated)&&item.updated>0&&item.updated<=now)updated.set(ticker,item.updated);
          if(Number.isFinite(item.failed)&&item.failed>0&&item.failed<=now)failures.set(ticker,item.failed);
          if(Array.isArray(item.status)&&item.status[0]===ticker)states.set(ticker,item.status.slice(0,3));
        }
      }catch{/* Storage is optional; use the authenticated in-memory path. */}
    })();
    return hydration;
  }
  function persist() {
    if(!ownerScope||!window.RWSecure?.isActive())return;
    try{
      const tickers=Object.create(null);
      for(const ticker of new Set([...source.keys(),...failures.keys(),...candles.keys(),...candleChecked.keys()])){
        tickers[ticker]={rows:[...(source.get(ticker)||[])],updated:updated.get(ticker)||0,failed:failures.get(ticker)||0,status:states.get(ticker)?.slice(0,3)||null,ohlc:[...(candles.get(ticker)||[])],candleChecked:candleChecked.get(ticker)||0,candleWarning:candleWarning.has(ticker)};
      }
      // No holdings, quantities, account UID, balances, tokens or credentials.
      localStorage.setItem(CACHE_KEY,JSON.stringify({version:1,owner:ownerScope,tickers}));
    }catch{/* Quota/private mode: keep the last valid cache and continue in memory. */}
  }
  // The optional CSV contract is ticker,date,close (YYYY-MM-DD, USD closing price).
  function csvRows(text) {
    const lines = []; let row=[], field="", quoted=false;
    for(let i=0;i<text.length;i++){
      const c=text[i];
      if(c==='"'){if(quoted&&text[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}
      else if(c===","&&!quoted){row.push(field);field="";}
      else if((c==="\n"||c==="\r")&&!quoted){if(c==="\r"&&text[i+1]==="\n")i++;row.push(field);lines.push(row);row=[];field="";}
      else field+=c;
    }
    if(row.length||field){row.push(field);lines.push(row);}
    return lines;
  }
  function parseHistory(text) {
    const rows=csvRows(String(text||"")), out=new Map();
    const cols=(rows.shift()||[]).map(v=>v.replace(/^\uFEFF/,"").trim().toLowerCase());
    const t=cols.indexOf("ticker"),d=cols.indexOf("date"),p=cols.indexOf("close");
    if(Math.min(t,d,p)<0)return out;
    for(const row of rows){
      const ticker=String(row[t]||"").trim().toUpperCase(),date=String(row[d]||"").trim(),close=Number(String(row[p]||"").replace(/,/g,""));
      if(!ticker||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(close)||close<=0)continue;
      const parsed=new Date(date+"T00:00:00Z");
      if(!Number.isFinite(+parsed)||dateKey(parsed)!==date)continue;
      if(!out.has(ticker))out.set(ticker,new Map());
      out.get(ticker).set(date,close);
    }
    return out;
  }
  function validBar(date,b) {
    if(typeof date!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Array.isArray(b)||b.length!==5||!b.every(Number.isFinite))return false;
    const d=new Date(date+"T00:00:00Z"),[o,h,l,c,v]=b;
    return Number.isFinite(+d)&&dateKey(d)===date&&Math.min(o,h,l,c)>0&&h>=Math.max(o,l,c)&&l<=Math.min(o,h,c)&&v>=0;
  }
  function parseOHLC(text) {
    const rows=csvRows(String(text||"")),out=new Map();
    const cols=(rows.shift()||[]).map(v=>v.replace(/^\uFEFF/,"").trim().toLowerCase());
    const indexes=["ticker","date","open","high","low","close","volume"].map(k=>cols.indexOf(k));
    if(indexes.some(i=>i<0))return out;
    for(const row of rows){
      const [ticker,date,...fields]=indexes.map(i=>String(row[i]??"").trim());
      if(!/^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(ticker)||fields.some(v=>!v)||!validBar(date,fields.map(Number))||date>dateKey(new Date()))continue;
      if(!out.has(ticker))out.set(ticker,new Map());
      out.get(ticker).set(date,fields.map(Number));
    }
    return out;
  }
  // The detailed line and candle charts share the same validated OHLCV price
  // basis and date window. Close-only data is a fallback when OHLCV is absent.
  function buildDetailLine(tickers,period,now=new Date()) {
    if(tickers.length===1){
      const ticker=tickers[0],bars=candles.get(ticker);
      if(bars?.size){
        const closes=new Map([...bars].map(([date,bar])=>[date,bar[3]]));
        const line=buildSeries(new Map([[ticker,closes]]),tickers,period,now);
        if(line)return line;
      }
    }
    return buildSeries(source,tickers,period,now);
  }
  function buildCandleSeries(ticker,period,now=new Date()) {
    const full=[...(candles.get(ticker)||[])].filter(([d])=>d<=dateKey(now)).sort((a,b)=>a[0].localeCompare(b[0]));
    const cutoff=cutoffFor(period,now);
    const data=full.map(([date,b],i)=>{
      const averages=[20,60,120].map(n=>i+1<n?null:full.slice(i+1-n,i+1).reduce((s,v)=>s+v[1][3],0)/n);
      return {date,from:date,o:b[0],h:b[1],l:b[2],c:b[3],v:b[4],highDate:date,lowDate:date,averages};
    }).filter(b=>b.date>=cutoff);
    if(data.length<2)return null;
    let unit=data.length>400?"M":data.length>145?"W":"D";
    const bars=[];
    const key=b=>{if(unit==="M")return b.date.slice(0,7);if(unit==="D")return b.date;const d=new Date(b.date+"T00:00:00Z");d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return dateKey(d);};
    for(const b of data){
      const last=bars.at(-1),k=key(b);
      if(!last||last.key!==k){bars.push({...b,key:k});continue;}
      if(b.h>last.h){last.h=b.h;last.highDate=b.date;}
      if(b.l<last.l){last.l=b.l;last.lowDate=b.date;}
      last.c=b.c;last.v+=b.v;last.date=b.date;last.averages=b.averages;
    }
    if(bars.length<2)return null;
    return {group:false,candles:bars,unit,dates:bars.map(b=>b.date),values:bars.map(b=>b.c),components:[],change:(data.at(-1).c/data[0].c-1)*100};
  }
  function candleExtrema(series){
    let hi=0,lo=0;const b=series.candles;
    for(let i=1;i<b.length;i++){if(b[i].h>b[hi].h)hi=i;if(b[i].l<b[lo].l)lo=i;}
    return {highIndex:hi,lowIndex:lo,high:b[hi].h,low:b[lo].l,highDate:b[hi].highDate,lowDate:b[lo].lowDate};
  }
  function drawCandles(c,series,x,y,w,h,{compact=false,volume=false,lineMode=false,accent=colors[0]}={}){
    const bars=series.candles,ma=compact?[0]:[0,1,2],cols=["#e6b578","#4ccdc6","#b09ce8"];
    const all=bars.flatMap(b=>[b.h,b.l,...ma.map(j=>b.averages[j]).filter(Number.isFinite)]);
    let lo=Math.min(...all),hi=Math.max(...all),pad=Math.max((hi-lo)*.08,hi*.004,.01);lo-=pad;hi+=pad;
    const step=w/bars.length,bw=Math.max(.65,Math.min(8,step*.65)),point=(v,i)=>[x+(i+.5)*step,y+h-(v-lo)*h/(hi-lo)];
    c.strokeStyle="#38546a";c.lineWidth=.55;
    for(let j=0;j<=3;j++){const yy=y+j*h/3;c.beginPath();c.moveTo(x,yy);c.lineTo(x+w,yy);c.stroke();}
    if(lineMode){
      const shade=c.createLinearGradient(0,y,0,y+h);shade.addColorStop(0,accent+"44");shade.addColorStop(1,accent+"03");
      c.beginPath();bars.forEach((b,i)=>i?c.lineTo(...point(b.c,i)):c.moveTo(...point(b.c,i)));
      c.lineTo(point(bars.at(-1).c,bars.length-1)[0],y+h);c.lineTo(point(bars[0].c,0)[0],y+h);c.closePath();c.fillStyle=shade;c.fill();
      c.beginPath();bars.forEach((b,i)=>i?c.lineTo(...point(b.c,i)):c.moveTo(...point(b.c,i)));c.strokeStyle=accent;c.lineWidth=2.1;c.lineJoin="round";c.stroke();
    }else for(let i=0;i<bars.length;i++){
      const b=bars[i],px=point(b.c,i)[0],top=point(Math.max(b.o,b.c),i)[1],bottom=point(Math.min(b.o,b.c),i)[1];
      const col=b.c>=b.o?"#fa7383":"#589ef5";c.strokeStyle=col;c.fillStyle=col;c.lineWidth=Math.max(.6,Math.min(1,step*.3));
      c.beginPath();c.moveTo(px,point(b.h,i)[1]);c.lineTo(px,point(b.l,i)[1]);c.stroke();c.fillRect(px-bw/2,top,bw,Math.max(1,bottom-top));
    }
    for(const j of ma){c.beginPath();let starting=true;bars.forEach((b,i)=>{if(!Number.isFinite(b.averages[j])){starting=true;return;}const p=point(b.averages[j],i);if(starting){c.moveTo(...p);starting=false;}else c.lineTo(...p);});c.strokeStyle=cols[j];c.lineWidth=compact?1:1.2;c.stroke();}
    if(volume){const bottom=y+h+48,vmax=Math.max(1,...bars.map(b=>b.v));c.fillStyle="#9ab9cb";c.font="9px system-ui";c.fillText("VOL",x,y+h+12);for(let i=0;i<bars.length;i++){const b=bars[i],ht=b.v/vmax*30;c.fillStyle=b.c>=b.o?"#fa7383aa":"#589ef5aa";c.fillRect(point(b.c,i)[0]-bw/2,bottom-ht,bw,ht);}c.strokeStyle="#38546a";c.beginPath();c.moveTo(x,bottom);c.lineTo(x+w,bottom);c.stroke();}
    return {point,lo,hi};
  }
  function getTickers(row) { return [...new Set((row.historyTickers||[row.name]).map(s=>String(s||"").trim().toUpperCase()).filter(Boolean))]; }
  function buildSeries(history,tickers,period,now=new Date()) {
    if(!tickers.length||!tickers.every(t=>history.has(t)))return null;
    const end=dateKey(now),cutoff=cutoffFor(period,now);
    const first=history.get(tickers[0]);
    const dates=[...first.keys()].filter(d=>d>=cutoff&&d<=end&&tickers.every(t=>history.get(t).has(d))).sort();
    if(dates.length<2)return null;
    const group=tickers.length>1;
    const components=tickers.map(t=>({name:t,values:dates.map(d=>group?history.get(t).get(d)/history.get(t).get(dates[0])*100:history.get(t).get(d))}));
    const values=dates.map((_,i)=>components.reduce((sum,s)=>sum+s.values[i],0)/components.length);
    const change=(values.at(-1)/values[0]-1)*100;
    return {group,dates,values,components,change};
  }
  function extrema(series) {
    if(!series?.values?.length)return null;
    let highIndex=0,lowIndex=0;
    for(let i=1;i<series.values.length;i++){
      if(series.values[i]>series.values[highIndex])highIndex=i;
      if(series.values[i]<series.values[lowIndex])lowIndex=i;
    }
    return {highIndex,lowIndex,high:series.values[highIndex],low:series.values[lowIndex],highDate:series.dates[highIndex],lowDate:series.dates[lowIndex]};
  }
  async function load(row,onCache) {
    const members=getTickers(row), tickers=[...new Set([...members,"SPYM"])], rev=generation;
    if(!members.length || !window.RWSecure?.isActive())return;
    await hydrate();
    if(generation!==rev||!window.RWSecure?.isActive())return;
    if(typeof onCache==="function")onCache();
    const now=Date.now();
    const waits=[...new Set(tickers.map(t=>pending.get(t)).filter(Boolean))];
    const missing=tickers.filter(t=>!pending.has(t)&&(!updated.has(t)||cycle(updated.get(t))!==cycle(now)||!candleChecked.has(t)||cycle(candleChecked.get(t))!==cycle(now))&&(!failures.has(t)||now-failures.get(t)>=RETRY));
    if(missing.length){
      const request=Promise.resolve().then(()=>window.RWSecure.history(missing)).then(result=>{
        if(generation!==rev||!window.RWSecure.isActive())return;
        const incoming=parseHistory(result.csv), incomingCandles=parseOHLC(result.ohlcv?.csv);
        const received=Date.now();
        const newStates=new Map(result.status.filter(s=>Array.isArray(s)&&s.length>=3).map(s=>[String(s[0]).toUpperCase(),s]));
        for(const ticker of missing){
          if(newStates.has(ticker))states.set(ticker,newStates.get(ticker));
          candleChecked.set(ticker,received);
          const ohlc=incomingCandles.get(ticker);
          if(ohlc?.size){const old=candles.get(ticker)||new Map();ohlc.forEach((v,d)=>old.set(d,v));candles.set(ticker,old);ratingCache.clear();candleWarning.delete(ticker);}
          else candleWarning.add(ticker);
          const map=incoming.get(ticker);
          if(map?.size){
            const previous=source.get(ticker)||new Map();
            map.forEach((v,d)=>previous.set(d,v));
            source.set(ticker,previous);ratingCache.clear();
            updated.set(ticker,received);
            failures.delete(ticker);
          }else{failures.set(ticker,received);}
        }
        persist();
      }).catch(()=>{
        if(generation===rev){missing.forEach(t=>{failures.set(t,Date.now());candleWarning.add(t);});persist();}
      }).finally(()=>{
        if(generation===rev)missing.forEach(t=>{if(pending.get(t)===request)pending.delete(t);});
      });
      missing.forEach(t=>pending.set(t,request));
      waits.push(request);
    }
    await Promise.all(waits);
  }
  const unavailable = row => {
    const ts=getTickers(row);
    if(!ts.length)return tr("No holdings","보유 종목 없음");
    if(ts.some(t=>pending.has(t))||ts.some(t=>!updated.has(t)&&!failures.has(t)))return tr("Loading prices…","종가 불러오는 중…");
    if(ts.some(t=>failures.has(t)))return tr("Price history unavailable","종가 조회 실패");
    return tr("No data for this period","해당 기간 데이터 없음");
  };
  const warning = row => getTickers(row).some(t=>failures.has(t)||String(states.get(t)?.[1]||"").toUpperCase()==="FAILED");
  function bounds(series,components=false) {
    const all=series.values.concat(components&&series.group?series.components.flatMap(s=>s.values):[]);
    const lo=Math.min(...all), hi=Math.max(...all),pad=Math.max((hi-lo)*.12,hi*.008,0.01);
    return [lo-pad,hi+pad];
  }
  function drawPlot(c,series,x,y,w,h,components=false,accent=colors[0]) {
    const [lo,hi]=bounds(series,components);
    const point=(v,i)=>[x+i*w/(series.dates.length-1),y+h-(v-lo)*h/(hi-lo)];
    c.strokeStyle="#38546a";c.lineWidth=.6;
    for(let j=0;j<=3;j++){const yy=y+j*h/3;c.beginPath();c.moveTo(x,yy);c.lineTo(x+w,yy);c.stroke();}
    // Keep the same chart identity on the back and the expanded card.
    const shade=c.createLinearGradient(0,y,0,y+h);
    shade.addColorStop(0,accent+"55");shade.addColorStop(.6,accent+"20");shade.addColorStop(1,accent+"03");
    c.beginPath();
    series.values.forEach((v,i)=>{const p=point(v,i);i?c.lineTo(...p):c.moveTo(...p);});
    c.lineTo(x+w,y+h);c.lineTo(x,y+h);c.closePath();c.fillStyle=shade;c.fill();
    if(components&&series.group)series.components.forEach((s,j)=>{
      c.beginPath();s.values.forEach((v,i)=>{const p=point(v,i);i?c.lineTo(...p):c.moveTo(...p);});c.strokeStyle=colors[(j+1)%colors.length];c.lineWidth=1.2;c.globalAlpha=.7;c.stroke();c.globalAlpha=1;
    });
    c.beginPath();series.values.forEach((v,i)=>{const p=point(v,i);i?c.lineTo(...p):c.moveTo(...p);});
    c.strokeStyle=accent;c.lineWidth=2.1;c.lineJoin="round";c.stroke();
    return {point,lo,hi};
  }
  const ratingCache=new Map();
  const gradeColors={S:"#ffe194",A:"#cb9aff",B:"#72dced",C:"#9bc8b3",D:"#b6bfce","—":"#8297aa"};
  const axisLabels=()=>[["PWR",tr("Power","출력")],["EFF",tr("Efficiency","효율")],["STB",tr("Stability","안정성")],["DUR",tr("Durability","내구성")],["REC",tr("Recovery","회복력")]];
  // Existing planning assumptions from the 2026-12-20 CAGR review task.
  const EXPECTED_CAGR=Object.freeze({QQQM:12,SPYM:9.5,SCHD:9,IAUM:5,BITQ:13.5,NVDA:15,MSFT:13,GOOGL:13,PLTR:13});
  const EXPECTED_CAGR_AS_OF="2026-12-20";
  function rowWeights(row,tickers){
    if(tickers.length===1)return [1];
    const weights=tickers.map(t=>Number(row.historyWeights?.[t]));
    if(weights.some(w=>!Number.isFinite(w)||w<0))return null;
    const sum=weights.reduce((s,v)=>s+v,0);return sum>0?weights.map(w=>w/sum):null;
  }
  function expectedCagrInfo(row){
    const tickers=getTickers(row),weights=rowWeights(row,tickers);
    const config=typeof riverwatch!=="undefined"?riverwatch.manualConfig||{}:{};
    const mode=String(config.ENGINE_MODEL_MODE||"").trim().toUpperCase();
    const active=["MODEL","LEGACY","FALLBACK"].includes(mode);
    const rates=tickers.map(t=>active?config["ENGINE_MODEL_"+t]:EXPECTED_CAGR[t]);
    const date=String(config.ENGINE_MODEL_UPDATED_AT||config.ENGINE_POWER_REVIEW_DATE||"").slice(0,10);
    const valid=tickers.length>0&&weights&&rates.every(v=>v!==null&&v!==undefined&&v!==""&&Number.isFinite(Number(v)));
    return {value:valid?rates.reduce((s,v,i)=>s+weights[i]*Number(v),0):null,mode:active?mode:"PLAN",date:active?date:EXPECTED_CAGR_AS_OF};
  }
  function expectedCagr(row){return expectedCagrInfo(row).value;}
  function chooseRatingCloses(closeMap,candleMap){
    const close=closeMap||new Map(),ohlc=new Map([...candleMap||[]].filter(([,bar])=>Array.isArray(bar)&&Number.isFinite(bar[3])&&bar[3]>0).map(([d,bar])=>[d,bar[3]]));
    if(!close.size)return {map:ohlc,kind:ohlc.size?"OHLC":"—"};
    if(!ohlc.size)return {map:close,kind:"CLOSE"};
    const overlap=[...ohlc].filter(([d])=>close.has(d));
    const compatible=overlap.length>=5&&overlap.every(([d,v])=>Math.abs(v/close.get(d)-1)<=.0005);
    if(compatible)return {map:new Map([...ohlc,...close]),kind:"CLOSE + OHLC"};
    const last=m=>[...m.keys()].sort().at(-1),gap=(Date.parse(last(ohlc))-Date.parse(last(close)))/86400000;
    return gap>7||(gap>=-7&&ohlc.size>close.size)?{map:ohlc,kind:"OHLC"}:{map:close,kind:"CLOSE"};
  }
  function ratingFor(row){
    const tickers=getTickers(row),weights=rowWeights(row,tickers),key=JSON.stringify([tickers,weights]);
    if(ratingCache.has(key))return ratingCache.get(key);
    const inputs=tickers.map(t=>chooseRatingCloses(source.get(t),candles.get(t)));
    const history=new Map(tickers.map((t,i)=>[t,inputs[i].map]));
    let series=weights?buildSeries(history,tickers,"ALL"):null;
    if(series?.group&&weights)series={...series,values:series.dates.map((_,i)=>series.components.reduce((s,c,j)=>s+c.values[i]*weights[j],0))};
    const benchmark=chooseRatingCloses(source.get("SPYM"),candles.get("SPYM"));
    const result=window.RWEngineRating?.evaluate(series,benchmark.map)||null;
    if(result){result.historyFrom=series?.dates?.[0]||null;result.historyCount=series?.dates?.length||0;result.historySources=[...new Set(inputs.map(v=>v.kind))].join(" / ");ratingCache.set(key,result);}
    return result;
  }
  function drawBack(cv,row,period="3M") {
    const c=cv.getContext("2d");c.setTransform(3,0,0,3,0,0);c.clearRect(0,0,200,270);
    c.save();c.beginPath();c.roundRect(1,1,198,268,13);c.clip();
    const accent=accentFor(row),rating=ratingFor(row),grade=rating?.grade||"—",ink=gradeColors[grade];
    const g=c.createLinearGradient(0,0,180,230);g.addColorStop(0,"#122437");g.addColorStop(.5,"#07101e");g.addColorStop(1,"#0c1c2c");c.fillStyle=g;c.fillRect(0,0,200,270);
    const aura=c.createRadialGradient(100,110,1,100,110,114);aura.addColorStop(0,ink+"28");aura.addColorStop(1,ink+"00");c.fillStyle=aura;c.fillRect(0,0,200,235);
    c.strokeStyle=accent+"28";c.lineWidth=.6;for(let j=-120;j<240;j+=10){c.beginPath();c.moveTo(j,0);c.lineTo(j+72,72);c.stroke();}
    c.beginPath();c.roundRect(7,7,186,256,10);c.strokeStyle=ink+"70";c.lineWidth=1;c.stroke();
    c.beginPath();c.roundRect(1,1,198,268,13);c.strokeStyle=ink;c.lineWidth=grade==="S"?2:1.5;c.stroke();
    const text=(s,x,y,size,color,weight=500,align="left",max=174)=>{c.font=weight+" "+size+"px system-ui,sans-serif";c.fillStyle=color;c.textAlign=align;c.fillText(s,x,y,max);};
    text(String(row.name),15,29,18,"#e9f7ff",700,"left",127);
    text(tr("ENGINE RATING · 2040","2040 엔진 적합도"),15,45,9,"#9ab9cb",600);
    c.beginPath();c.roundRect(15,53,35,27,5);c.fillStyle=ink+"22";c.fill();c.strokeStyle=ink;c.stroke();
    text(grade,32.5,72,19,ink,800,"center",31);
    text(rating?.total!=null?rating.total.toFixed(1)+" / 100":"— / 100",58,72,17,ink,700,"left",125);
    const pts=(r,i)=>[100+49*r*Math.sin(2*Math.PI*i/5),153-49*r*Math.cos(2*Math.PI*i/5)];
    const poly=rs=>{c.beginPath();rs.forEach((r,i)=>{const [x,y]=pts(r,i);i?c.lineTo(x,y):c.moveTo(x,y);});c.closePath();};
    for(const r of [.2,.4,.6,.8,1]){poly([r,r,r,r,r]);c.strokeStyle="#476579";c.lineWidth=.55;c.stroke();}
    for(let i=0;i<5;i++){const [x,y]=pts(1,i);c.beginPath();c.moveTo(100,153);c.lineTo(x,y);c.strokeStyle="#476579";c.stroke();}
    const scores=rating?.axes.map(a=>a.score)||[null,null,null,null,null];
    if(scores.every(Number.isFinite)){poly(scores.map(v=>v/100));c.fillStyle=ink+"35";c.fill();c.strokeStyle=ink;c.lineWidth=1.8;c.stroke();}
    else{const known=scores.map((v,i)=>Number.isFinite(v)?i:null).filter(i=>i!==null);if(known.length>=2){for(let k=0;k<known.length;k++){if(known.length===2&&k===1)break;const i=known[k],j=known[(k+1)%known.length],gap=(j-i+5)%5!==1;const a=pts(scores[i]/100,i),b=pts(scores[j]/100,j);c.save();c.setLineDash(gap?[3,3]:[]);c.strokeStyle=gap?"#8297aa":ink;c.lineWidth=gap?1.1:1.8;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke();c.restore();}}}
    scores.forEach((v,i)=>{if(v==null)return;const [x,y]=pts(v/100,i);c.beginPath();c.arc(x,y,2.4,0,Math.PI*2);c.fillStyle=ink;c.fill();});
    const positions=[[100,89],[174,124],[151,204],[49,204],[26,124]];
    scores.forEach((v,i)=>{const [x,y]=positions[i];text(axisLabels()[i][0],x,y,9,"#a7c5d5",600,"center",48);text(v==null?(i===4&&rating?.available?"N/T":"N/A"):String(Math.round(v)),x,y+13,v==null?10:13,v==null?"#8297aa":ink,700,"center",41);});
    const status=rating?.available?tr("2040 FIT · PROVISIONAL","2040 적합도 · 잠정"):tr("INSUFFICIENT HISTORY","평가 데이터 부족");
    const knownCount=scores.filter(Number.isFinite).length;
    text(knownCount>0&&knownCount<5?tr("UNTESTED · DASHED LINK","미검증 · 점선 연결"):status,100,235,9,"#d4b68a",700,"center",176);
    text(rating?.asOf?rating.asOf+" · "+rating.available+"/3 "+tr("PERIODS","기간")+" · "+knownCount+"/5 "+tr("AXES","항목"):unavailable(row),100,250,9,"#9ab9cb",500,"center",174);
    if(warning(row))text(tr("LAST VALID DATA","마지막 정상 데이터"),100,260,8,"#e6b578",600,"center");
    c.restore();
  }
  function renderRatingPanel(panel,row){
    const rating=ratingFor(row),labels=axisLabels(),fmt=(v,p=false)=>v==null?"—":v.toFixed(2)+(p?"%":"");
    panel.replaceChildren();
    const title=document.createElement("h3");title.textContent=tr("ENGINE RATING · 2040","2040 엔진 적합도");panel.append(title);
    const badge=document.createElement("div");badge.className="rw-rating-banner";badge.style.setProperty("--rating-ink",gradeColors[rating?.grade||"—"]);const rank=document.createElement("strong");rank.textContent=(rating?.grade||"—")+"  "+(rating?.total==null?"—":rating.total.toFixed(1))+" / 100";const sub=document.createElement("small");sub.textContent=tr("2040 FIT · PROVISIONAL","2040 적합도 · 잠정");badge.append(rank,sub);panel.append(badge);
    const expected=document.createElement("div");expected.className="rw-rating-expected";
    const expectedLabel=document.createElement("span");expectedLabel.textContent=tr("EXPECTED CAGR","기대 CAGR");
    const expectedValue=document.createElement("strong");const expectation=expectedCagrInfo(row),estimate=expectation.value;expectedValue.textContent=estimate==null?"—":estimate.toFixed(2)+"%";
    const expectedBasis=document.createElement("small");
    const modeLabels={MODEL:tr("Model estimate","자동 보정 추정치"),LEGACY:tr("Legacy setting","기존 설정값"),FALLBACK:tr("Fallback setting","기존값 복구"),PLAN:tr("Planning assumption","계획 기준값")};
    expectedBasis.textContent=modeLabels[expectation.mode]+(expectation.date?" · "+expectation.date:"");
    expected.append(expectedLabel,expectedValue,expectedBasis);panel.append(expected);
    const note=document.createElement("p");note.textContent=tr("USD close only · dividends excluded · split adjustment unverified · 0% reference for efficiency. Not a forecast or an official rating.","USD 종가 기준 · 배당 미포함 · 분할 보정 미확인 · 효율 기준금리 0%. 미래 전망 또는 공식 등급이 아닙니다.");panel.append(note);
    if(rating?.asOf){const d=document.createElement("p");d.textContent=rating.asOf+" · "+rating.available+"/3 "+tr("periods · benchmark SPYM","기간 · 벤치마크 SPYM");panel.append(d);}
    if(rating?.historyFrom){const coverage=document.createElement("p");coverage.textContent=rating.historyFrom+" — "+rating.asOf+" · "+rating.historyCount.toLocaleString("en-US")+" "+tr("sessions","거래일")+" · "+rating.historySources;panel.append(coverage);}
    if(getTickers(row).length>1){const basis=document.createElement("p");basis.textContent=tr("Group rating uses current holding value weights as starting weights on the historical series; not realized portfolio performance.","그룹 평가는 현재 보유 평가금액 비중을 과거 시계열의 초기 비중으로 적용합니다. 실제 투자 수익률이 아닙니다.");panel.append(basis);}
    const grid=document.createElement("div");grid.className="rw-rating-axes";
    (rating?.axes||[]).forEach((axis,i)=>{const item=document.createElement("div");const label=document.createElement("span");label.textContent=labels[i][1]+" · "+Math.round(axis.weight*100)+"%";const val=document.createElement("strong");val.textContent=axis.score==null?(axis.key==="recovery"&&rating?.available?"N/T":"—"):axis.score.toFixed(1);item.append(label,val);grid.append(item);});panel.append(grid);
    const explanation=document.createElement("p");explanation.textContent=tr("Harbor 2040 · Common Power scale: historical price CAGR of 0 / 3 / 6 / 9 / 12% = 0 / 25 / 50 / 75 / 100 pts, capped at 100. Expected CAGR is a separate planning assumption. Risk limits are common to all cards. Efficiency uses Sharpe, Stability uses downside deviation, Durability uses MDD. Stability + Durability + Recovery = 65%.","2040 항해 기준 · 공통 출력 기준: 과거 가격 CAGR 0 / 3 / 6 / 9 / 12% = 0 / 25 / 50 / 75 / 100점, 최대 100점. 기대 CAGR은 별도 계획값. 위험 기준은 전 카드 공통. 효율은 샤프, 안정성은 하방편차, 내구성은 MDD 기준. 안정성·내구성·회복력 합계 65%.");panel.append(explanation);
    const methodology=document.createElement("p");methodology.textContent=tr("1Y / 3Y / 5Y weighted 15 / 35 / 50%. N/T = no drawdown of 10% or more; missing items are excluded and remaining weights normalized. Recovery uses the longer of completed and open drawdowns; an open duration is a lower bound, not a completed recovery.","1년/3년/5년 15/35/50% 가중. N/T = 10% 이상 낙폭 미경험. 미검증 항목은 제외하고 나머지 비중 재정규화. 회복력은 완료·진행 중 기간 중 긴 값을 사용하며 진행 중 경과기간은 최소치입니다.");panel.append(methodology);
    const t=document.createElement("table");t.className="rw-rating-table";const head=t.createTHead().insertRow();for(const s of [tr("Metric","지표"),"1Y","3Y","5Y"]){const th=document.createElement("th");th.scope="col";th.textContent=s;head.append(th);}
    const body=t.createTBody();const fields=[[tr("CAGR","연복리 수익률"),"cagr",true],[tr("Power score","출력 점수"),"powerScore"],[tr("Avg. monthly","월평균 수익률"),"monthly",true],[tr("Volatility","연환산 변동성"),"vol",true],[tr("Downside deviation","하방편차"),"downside",true],["MDD","mdd",true],[tr("Sharpe (0% ref.)","샤프 (0% 기준)"),"sharpe0"],[tr("Sortino (0% target)","소티노 (목표 0%)"),"sortino0"],["Calmar","calmar"],[tr("Max recovery (days)","최장 회복 (거래일)"),"completedRecovery"],[tr("Open drawdown (days)","회복 진행 (거래일)"),"openRecovery"],[tr("Correlation","상관계수"),"correlation"],["Beta","beta"],[tr("Tracking error","추적오차"),"tracking",true],[tr("Alpha (0% ref.)","알파 (0% 기준)"),"alpha0",true]];
    for(const [label,key,p] of fields){const r=body.insertRow();const th=document.createElement("th");th.scope="row";th.textContent=label;r.append(th);for(const m of (rating?.periods||[null,null,null])){const cell=r.insertCell();cell.textContent=key==="completedRecovery"?(m?.completedRecovery==null?(m&&m.recovery==null?"N/T":"—"):String(m.completedRecovery)):key==="openRecovery"?(m?.openRecovery==null?"—":String(m.openRecovery)+"+"):fmt(m?.[key],p);}}
    panel.append(t);
    const foot=document.createElement("p");foot.textContent=tr("S ≥90 · A ≥80 · B ≥65 · C ≥50 · D <50. + = recovery ongoing. Internal mission-fit bands; not survival probabilities or investment recommendations.","S 90↑ · A 80↑ · B 65↑ · C 50↑ · D 50 미만. +는 회복 진행 중. 내부 항해 적합도 기준이며 생존 확률 또는 매매 신호가 아닙니다.");panel.append(foot);
  }
  // Native modal dialogs make the background inert, but do not lock document scrolling.
  const scrollOwners=new Set();
  let savedPageScroll=null;
  function lockPageScroll(owner){
    if(scrollOwners.has(owner))return;
    scrollOwners.add(owner);
    if(scrollOwners.size!==1)return;
    const root=document.documentElement;
    savedPageScroll={x:window.scrollX,y:window.scrollY};
    root.style.setProperty("--rw-history-scroll-top",(-savedPageScroll.y)+"px");
    root.style.setProperty("--rw-history-scroll-left",(-savedPageScroll.x)+"px");
    root.style.setProperty("--rw-history-scrollbar-gap",Math.max(0,window.innerWidth-root.clientWidth)+"px");
    root.classList.add("rw-history-scroll-lock");
  }
  function unlockPageScroll(owner){
    if(!scrollOwners.delete(owner)||scrollOwners.size)return;
    const root=document.documentElement;
    const previous=savedPageScroll;savedPageScroll=null;
    root.classList.remove("rw-history-scroll-lock");
    for(const name of ["--rw-history-scroll-top","--rw-history-scroll-left","--rw-history-scrollbar-gap"])root.style.removeProperty(name);
    if(previous)window.scrollTo({left:previous.x,top:previous.y,behavior:"instant"});
  }
  const detailPrefs={period:null,view:"chart"};
  try{
    const saved=JSON.parse(localStorage.getItem("riverwatch.detail.view.v1")||"null");
    if(saved&&Object.hasOwn(periods,saved.period))detailPrefs.period=saved.period;
    if(saved?.view==="rating")detailPrefs.view="rating";
  }catch{}
  function saveDetailPrefs(){try{localStorage.setItem("riverwatch.detail.view.v1",JSON.stringify(detailPrefs));}catch{}}
  function show(row,initialPeriod="3M",symbol=null) {
    if(!window.RWSecure?.isActive())return;
    close(false,true); // Replacing a detail reuses the existing history entry.
    dialog=document.createElement("dialog");dialog.className="rw-history-dialog";const accent=accentFor(row);dialog.style.setProperty("--rw-history-accent",accent);
    const title=document.createElement("h2");
    if(symbol)title.append(symbol);
    const name=document.createElement("span");name.className="rw-history-name";name.textContent=row.name;title.append(name);
    const head=document.createElement("div");head.className="rw-history-head";head.append(title);
    const viewTabs=document.createElement("div");viewTabs.className="rw-history-view-tabs";viewTabs.setAttribute("role","tablist");viewTabs.setAttribute("aria-label",tr("Detail view","상세 보기"));
    const chartTab=document.createElement("button");chartTab.type="button";chartTab.textContent=tr("CHART","차트");chartTab.id="rw-detail-chart-tab";chartTab.setAttribute("role","tab");chartTab.setAttribute("aria-controls","rw-detail-chart");
    const ratingTab=document.createElement("button");ratingTab.type="button";ratingTab.textContent=tr("ENGINE RATING","엔진 평가");ratingTab.id="rw-detail-rating-tab";ratingTab.setAttribute("role","tab");ratingTab.setAttribute("aria-controls","rw-detail-rating");viewTabs.append(chartTab,ratingTab);head.append(viewTabs);
    const exit=document.createElement("button");exit.type="button";exit.className="rw-history-close";exit.textContent="×";exit.setAttribute("aria-label",tr("Close chart","차트 닫기"));exit.onclick=()=>close(true);head.append(exit);
    const note=document.createElement("p");note.className="rw-history-note";
    const tabs=document.createElement("div");tabs.className="rw-history-periods";
    const result=document.createElement("div");result.className="rw-history-value";
    const extremes=document.createElement("div");extremes.className="rw-history-extremes";extremes.setAttribute("aria-label",tr("Period high and low closing values","기간 최고 및 최저 종가"));
    const makeExtreme=(kind,label)=>{
      const button=document.createElement("button");button.type="button";button.className="rw-history-extreme "+kind;
      const heading=document.createElement("span");heading.className="rw-history-extreme-label";heading.textContent=label;
      const value=document.createElement("strong");const date=document.createElement("small");
      button.append(heading,value,date);extremes.append(button);return {button,value,date,heading};
    };
    const highBox=makeExtreme("high",tr("HIGH CLOSE","최고 종가")),lowBox=makeExtreme("low",tr("LOW CLOSE","최저 종가"));
    const canvas=document.createElement("canvas");canvas.className="rw-history-plot";canvas.width=720;canvas.height=496;
    const details=document.createElement("div");details.className="rw-history-details";
    const ratingPanel=document.createElement("section");ratingPanel.className="rw-rating-panel";
    const members=getTickers(row);let selectedRatingRow=row;
    const ratingPicker=document.createElement("select");ratingPicker.className="rw-rating-picker";ratingPicker.setAttribute("aria-label",tr("Rating asset","평가 대상"));
    if(members.length>1){for(const [value,label] of [["",tr("Group index","그룹 지수")],...members.map(t=>[t,t])]){const op=document.createElement("option");op.value=value;op.textContent=label;ratingPicker.append(op);}ratingPicker.onchange=()=>{selectedRatingRow=ratingPicker.value?{name:ratingPicker.value,historyTickers:[ratingPicker.value]}:row;renderRatingPanel(ratingPanel,selectedRatingRow);};}else ratingPicker.hidden=true;
    const range=document.createElement("input");range.type="range";range.min="0";range.setAttribute("aria-label",tr("Inspect close by date","날짜별 종가 확인"));
    const modes=document.createElement("div");modes.className="rw-history-modes";
    const toggle=document.createElement("div");toggle.className="rw-history-toggle";
    const lineMode=document.createElement("button");lineMode.type="button";lineMode.textContent="LINE";
    const candleMode=document.createElement("button");candleMode.type="button";candleMode.textContent="CANDLE";
    toggle.append(lineMode,candleMode);
    const legend=document.createElement("div");legend.className="rw-history-ma";legend.innerHTML='<span style="color:#e6b578">MA20</span><span style="color:#4ccdc6">MA60</span><span style="color:#b09ce8">MA120</span>';
    modes.append(toggle,legend);
    let period=detailPrefs.period||(Object.hasOwn(periods,initialPeriod)?initialPeriod:"3M"), series=null, extremesData=null, preference="candle", single=false, selectedDate=null;
    try{if(localStorage.getItem("rw-history-chart-mode")==="line")preference="line";}catch{}
    const setMode=mode=>{preference=mode;try{localStorage.setItem("rw-history-chart-mode",mode);}catch{}redraw(true);};
    lineMode.onclick=()=>setMode("line");candleMode.onclick=()=>setMode("candle");
    const renderPoint=i=>{
      if(!series)return;
      const hasBars=!!series.candles,isCandle=hasBars&&preference==="candle";
      selectedDate=series.dates[i];
      const logicalHeight=single?248:190,plotHeight=single?170:150;
      if(canvas.height!==logicalHeight*2)canvas.height=logicalHeight*2;
      canvas.dataset.geometry=single?"detail":"group";
      const c=canvas.getContext("2d");c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,360,logicalHeight);
      const {point,lo,hi}=hasBars?drawCandles(c,series,8,10,300,plotHeight,{volume:true,lineMode:!isCandle,accent}):drawPlot(c,series,8,10,300,plotHeight,true,accent);
      if(single&&!hasBars){
        c.font="9px system-ui";c.fillStyle="#9ab9cb";c.fillText("VOL —",8,192);
        c.strokeStyle="#38546a";c.beginPath();c.moveTo(8,228);c.lineTo(308,228);c.stroke();
      }
      c.font="10px system-ui";c.fillStyle="#9ab9cb";
      for(let j=0;j<=3;j++)c.fillText(number(hi-(hi-lo)*j/3),314,14+j*plotHeight/3,44);
      const long=["1Y","3Y","5Y","ALL"].includes(period),start=hasBars?series.candles[0].from:series.dates[0];c.fillText(long?start:start.slice(5),8,single?243:180);c.textAlign="right";c.fillText(long?series.dates.at(-1):series.dates.at(-1).slice(5),308,single?243:180);c.textAlign="left";
      if(extremesData){
        for(const [idx,color,kind] of [[extremesData.highIndex,"#ff8993","high"],[extremesData.lowIndex,"#83b9ff","low"]]){
          const [px,py]=point(isCandle?(kind==="high"?extremesData.high:extremesData.low):series.values[idx],idx);
          c.beginPath();c.arc(px,py,5,0,Math.PI*2);c.fillStyle="#081522";c.fill();c.strokeStyle=color;c.lineWidth=1.6;c.stroke();
          c.beginPath();c.arc(px,py,1.8,0,Math.PI*2);c.fillStyle=color;c.fill();
        }
      }
      const [x,y]=point(series.values[i],i);c.strokeStyle="#82a9bf";c.setLineDash([3,3]);c.beginPath();c.moveTo(x,10);c.lineTo(x,single?228:160);c.stroke();c.setLineDash([]);c.fillStyle=accent;c.beginPath();c.arc(x,y,3.5,0,Math.PI*2);c.fill();
      details.replaceChildren();
      const line=document.createElement("p");
      if(hasBars){
        const b=series.candles[i];line.textContent=(b.from!==b.date?b.from+" — ":"")+b.date+" · VOL "+b.v.toLocaleString("en-US");details.append(line);
        const stats=document.createElement("div");stats.className="rw-history-ohlc";
        for(const [k,v] of [["OPEN",b.o],["HIGH",b.h],["LOW",b.l],["CLOSE",b.c]]){const cell=document.createElement("span"),label=document.createElement("small"),value=document.createElement("strong");label.textContent=k;value.textContent=number(v);cell.append(label,value);stats.append(cell);}
        details.append(stats);
      }else{
        line.textContent=series.dates[i]+" · "+number(series.values[i])+(series.group?"":" USD")+(single?" · VOL —":"");details.append(line);
        if(single){
          const stats=document.createElement("div");stats.className="rw-history-ohlc";
          for(const [k,v] of [["OPEN",null],["HIGH",null],["LOW",null],["CLOSE",series.values[i]]]){
            const cell=document.createElement("span"),label=document.createElement("small"),val=document.createElement("strong");
            label.textContent=k;val.textContent=Number.isFinite(v)?number(v):"—";cell.append(label,val);stats.append(cell);
          }
          details.append(stats);
        }
      }
      if(series.group)series.components.forEach((s,j)=>{const span=document.createElement("span");span.style.color=colors[(j+1)%colors.length];span.textContent=s.name+" "+number(s.values[i]);details.append(span);});
    };
    const redraw=(preserveDate=false)=>{
      if(!dialog?.isConnected)return;
      if(activeView==="rating"){renderRatingPanel(ratingPanel,selectedRatingRow);return;}
      const tickers=getTickers(row),candle=tickers.length===1?buildCandleSeries(tickers[0],period):null;
      single=tickers.length===1;
      series=candle||buildDetailLine(tickers,period);
      const hasBars=!!series?.candles,isCandle=hasBars&&preference==="candle";modes.hidden=!single;legend.hidden=!hasBars;candleMode.disabled=!candle;
      note.classList.toggle("rw-detail-unified-note",single);
      lineMode.setAttribute("aria-pressed",String(!isCandle));candleMode.setAttribute("aria-pressed",String(isCandle));
      note.textContent=tickers.length>1?tr("Equal-weight price index · Base 100 · Not portfolio return","동일 비중 가격 지수 · 기준 100 · 실제 투자수익률 아님"):tr("Daily close · USD · No dividends included","일별 종가 · USD · 배당 미포함");
      if(hasBars){note.textContent=(series.unit==="D"?(isCandle?tr("Daily candle","일봉"):tr("Daily close","일별 종가")):series.unit==="W"?(isCandle?tr("Weekly candle","주봉"):tr("Weekly close","주별 종가")):(isCandle?tr("Monthly candle","월봉"):tr("Monthly close","월별 종가")))+" · USD · "+tr("MA based on daily closes","일별 종가 이동평균");if(candleWarning.has(tickers[0])||[...(source.get(tickers[0])||new Map()).keys()].some(d=>d>series.dates.at(-1)))note.textContent+=" · "+tr("Last valid data","마지막 정상 데이터");}
      const all=buildDetailLine(tickers,"ALL");
      [...tabs.children].forEach(b=>{
        const p=b.textContent;
        b.setAttribute("aria-pressed",String(p===period));
        if(p==="3Y"||p==="5Y"){
          const cutoff=new Date(cutoffFor(p,new Date())+"T00:00:00Z");cutoff.setUTCDate(cutoff.getUTCDate()+7);
          b.disabled=p!==period&&(!all||all.dates[0]>dateKey(cutoff));
          b.title=b.disabled?tr("Available when sufficient history accumulates","데이터 누적 후 선택 가능"):"";
        }
      });
      canvas.hidden=!series;range.hidden=!series;details.hidden=!series;extremes.hidden=!series;extremesData=isCandle?candleExtrema(series):extrema(series);
      result.textContent=series?number(series.values.at(-1))+(series.group?"":" USD")+"  "+percent(series.change):unavailable(row);
      if(series&&warning(row))note.textContent+=" · "+tr("Last valid data retained","마지막 정상 데이터 유지");
      if(series&&extremesData){
        highBox.heading.textContent=isCandle?tr("HIGH","최고가"):series.group?tr("HIGH INDEX","최고 지수"):tr("HIGH CLOSE","최고 종가");
        lowBox.heading.textContent=isCandle?tr("LOW","최저가"):series.group?tr("LOW INDEX","최저 지수"):tr("LOW CLOSE","최저 종가");
        highBox.value.textContent=number(extremesData.high)+(series.group?"":" USD");
        lowBox.value.textContent=number(extremesData.low)+(series.group?"":" USD");
        highBox.date.textContent=extremesData.highDate;lowBox.date.textContent=extremesData.lowDate;
        range.max=String(series.dates.length-1);const selected=preserveDate?series.dates.indexOf(selectedDate):-1;range.value=selected>=0?String(selected):range.max;renderPoint(Number(range.value));
      }
    };
    Object.keys(periods).forEach(p=>{const b=document.createElement("button");b.type="button";b.textContent=p;b.onclick=()=>{period=p;detailPrefs.period=p;saveDetailPrefs();redraw();};tabs.append(b);});
    const jumpTo=index=>{if(!series||!Number.isInteger(index))return;range.value=String(index);renderPoint(index);};
    highBox.button.onclick=()=>jumpTo(extremesData?.highIndex);
    lowBox.button.onclick=()=>jumpTo(extremesData?.lowIndex);
    range.oninput=()=>renderPoint(Number(range.value));
    canvas.onclick=e=>{if(!series)return;const r=canvas.getBoundingClientRect();const i=Math.max(0,Math.min(series.dates.length-1,(series.candles?Math.floor(((e.clientX-r.left)*360/r.width-8)/300*series.dates.length):Math.round(((e.clientX-r.left)*360/r.width-8)/300*(series.dates.length-1)))));range.value=String(i);renderPoint(i);};
    const chartView=document.createElement("section");chartView.id="rw-detail-chart";chartView.className="rw-history-view rw-chart-view";chartView.setAttribute("role","tabpanel");chartView.setAttribute("aria-labelledby",chartTab.id);chartView.append(note,result,extremes,tabs,modes,canvas,range,details);
    const ratingView=document.createElement("section");ratingView.id="rw-detail-rating";ratingView.className="rw-history-view rw-engine-view";ratingView.setAttribute("role","tabpanel");ratingView.setAttribute("aria-labelledby",ratingTab.id);ratingView.append(ratingPicker,ratingPanel);
    let activeView="chart";
    function selectView(view){activeView=view;detailPrefs.view=view;saveDetailPrefs();chartView.hidden=view!=="chart";ratingView.hidden=view!=="rating";chartTab.setAttribute("aria-selected",String(view==="chart"));ratingTab.setAttribute("aria-selected",String(view==="rating"));if(dialog?.isConnected){dialog.scrollTop=0;redraw();}}
    chartTab.onclick=()=>selectView("chart");ratingTab.onclick=()=>selectView("rating");
    viewTabs.addEventListener("keydown",e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"||e.key==="Home"||e.key==="End"){e.preventDefault();const v=e.key==="Home"?"chart":e.key==="End"?"rating":activeView==="chart"?"rating":"chart";selectView(v);(v==="chart"?chartTab:ratingTab).focus();}});
    dialog.append(head,chartView,ratingView);selectView(detailPrefs.view);
    document.body.append(dialog);const current=dialog;
    current.addEventListener("close",()=>{if(dialog===current){dialog=null;window.RWResume?.closeDetail();}current.remove();unlockPageScroll(current);});
    current.addEventListener("cancel",e=>{e.preventDefault();close(true);});
    current.addEventListener("click",e=>{if(e.target===current){const r=current.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close(true);}});
    lockPageScroll(current);try{current.showModal();}catch(error){if(dialog===current)dialog=null;current.remove();unlockPageScroll(current);throw error;}window.RWResume?.openDetail();redraw();load(row,()=>{if(dialog===current)redraw();}).then(()=>{if(dialog===current)redraw();});
  }
  function close(animated=false,fromHistory=false){const d=dialog;dialog=null;if(!d)return;if(!fromHistory)window.RWResume?.closeDetail();const finish=()=>{try{if(d.open)d.close();}finally{d.remove();unlockPageScroll(d);}};if(animated&&d.open&&typeof d.animate==="function"){try{d.animate([{transform:"translateY(0)"},{transform:"translateY(105%)"}],{duration:230,easing:"ease-in",fill:"forwards"}).finished.then(finish,finish);return;}catch{}}finish();}
  function reset(){generation++;source.clear();ratingCache.clear();candles.clear();candleChecked.clear();candleWarning.clear();pending.clear();updated.clear();states.clear();failures.clear();ownerScope=null;hydration=null;close();}
  function purge(){reset();clearDisk();}
  window.RWPriceHistory={load,drawBack,show,close,isOpen:()=>!!dialog,reset,purge,parseHistory,buildSeries,extrema,expectedCagr,chooseRatingCloses};
})();
