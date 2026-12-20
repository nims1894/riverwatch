/* TrimDeck: closing prices from the authenticated history endpoint only. */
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
          if(rows.size)source.set(ticker,rows);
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
      for(const ticker of new Set([...source.keys(),...failures.keys()])){
        tickers[ticker]={rows:[...(source.get(ticker)||[])],updated:updated.get(ticker)||0,failed:failures.get(ticker)||0,status:states.get(ticker)?.slice(0,3)||null};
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
    const tickers=getTickers(row), rev=generation;
    if(!tickers.length || !window.RWSecure?.isActive())return;
    await hydrate();
    if(generation!==rev||!window.RWSecure?.isActive())return;
    if(typeof onCache==="function")onCache();
    const now=Date.now();
    const waits=[...new Set(tickers.map(t=>pending.get(t)).filter(Boolean))];
    const missing=tickers.filter(t=>!pending.has(t)&&(!updated.has(t)||cycle(updated.get(t))!==cycle(now))&&(!failures.has(t)||now-failures.get(t)>=RETRY));
    if(missing.length){
      const request=Promise.resolve().then(()=>window.RWSecure.history(missing)).then(result=>{
        if(generation!==rev||!window.RWSecure.isActive())return;
        const incoming=parseHistory(result.csv);
        const received=Date.now();
        const newStates=new Map(result.status.filter(s=>Array.isArray(s)&&s.length>=3).map(s=>[String(s[0]).toUpperCase(),s]));
        for(const ticker of missing){
          if(newStates.has(ticker))states.set(ticker,newStates.get(ticker));
          const map=incoming.get(ticker);
          if(map?.size){
            const previous=source.get(ticker)||new Map();
            map.forEach((v,d)=>previous.set(d,v));
            source.set(ticker,previous);
            updated.set(ticker,received);
            failures.delete(ticker);
          }else{failures.set(ticker,received);}
        }
        persist();
      }).catch(()=>{
        if(generation===rev){missing.forEach(t=>failures.set(t,Date.now()));persist();}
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
  function drawBack(cv,row,period="3M") {
    const c=cv.getContext("2d");c.setTransform(3,0,0,3,0,0);c.clearRect(0,0,200,270);
    c.save();c.beginPath();c.roundRect(1,1,198,268,13);c.clip();
    const accent=accentFor(row);
    const g=c.createLinearGradient(0,0,180,230);g.addColorStop(0,"#122437");g.addColorStop(.5,"#07101e");g.addColorStop(1,"#0c1c2c");c.fillStyle=g;c.fillRect(0,0,200,270);
    const aura=c.createRadialGradient(100,81,1,100,81,111);aura.addColorStop(0,accent+"32");aura.addColorStop(1,accent+"00");c.fillStyle=aura;c.fillRect(0,0,200,160);
    c.strokeStyle=accent+"30";c.lineWidth=.6;for(let j=-120;j<240;j+=10){c.beginPath();c.moveTo(j,0);c.lineTo(j+72,72);c.stroke();}
    c.beginPath();c.roundRect(7,7,186,256,10);c.strokeStyle=accent+"60";c.lineWidth=1;c.stroke();
    c.beginPath();c.roundRect(1,1,198,268,13);c.strokeStyle=accent;c.lineWidth=1.5;c.stroke();
    const text=(s,x,y,size,color,weight=500,align="left",max=174)=>{c.font=weight+" "+size+"px system-ui,sans-serif";c.fillStyle=color;c.textAlign=align;c.fillText(s,x,y,max);};
    const tickers=getTickers(row),series=buildSeries(source,tickers,period);
    text(String(row.name),15,31,19,"#e9f7ff",700,"left",128);
    text(tickers.length>1?tr("EQUAL-WEIGHT INDEX","동일 비중 지수"):tr("DAILY CLOSE · USD","일별 종가 · USD"),15,50,10,"#9ab9cb",600);
    text(period,15,72,11,"#87b8cf",700);
    if(series&&warning(row))text(tr("LAST DATA","기존 데이터"),185,72,10,"#e6b578",600,"right");
    if(series){
      text(percent(series.change),15,102,24,series.change>=0?"#ff939b":"#82b9ff",700);
      drawPlot(c,series,15,115,170,102,false,accent);
      text(series.dates[0].slice(5),15,232,10,"#9ab9cb");
      text(series.dates.at(-1).slice(5),185,232,10,"#9ab9cb",500,"right");
      text(number(series.values.at(-1)),15,252,14,"#e9f7ff",700);
      text(series.group?"BASE 100":"USD",185,251,10,"#9ab9cb",500,"right");
    }else{
      text(unavailable(row),100,140,13,"#a9c6d7",600,"center");
      text(tr("Tap to return","터치하여 돌아가기"),100,160,10,"#7ea3b8",500,"center");
    }
    c.restore();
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
  function show(row,initialPeriod="3M",symbol=null) {
    if(!window.RWSecure?.isActive())return;
    close();
    dialog=document.createElement("dialog");dialog.className="rw-history-dialog";const accent=accentFor(row);dialog.style.setProperty("--rw-history-accent",accent);
    const title=document.createElement("h2");
    if(symbol)title.append(symbol);
    const name=document.createElement("span");name.className="rw-history-name";name.textContent=row.name;title.append(name);
    const head=document.createElement("div");head.className="rw-history-head";head.append(title);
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
    const canvas=document.createElement("canvas");canvas.className="rw-history-plot";canvas.width=720;canvas.height=380;
    const details=document.createElement("div");details.className="rw-history-details";
    const range=document.createElement("input");range.type="range";range.min="0";range.setAttribute("aria-label",tr("Inspect close by date","날짜별 종가 확인"));
    let period=initialPeriod, series=null, extremesData=null;
    const renderPoint=i=>{
      if(!series)return;
      const c=canvas.getContext("2d");c.setTransform(2,0,0,2,0,0);c.clearRect(0,0,360,190);
      const {point,lo,hi}=drawPlot(c,series,8,10,300,150,true,accent);
      c.font="10px system-ui";c.fillStyle="#9ab9cb";
      for(let j=0;j<=3;j++)c.fillText(number(hi-(hi-lo)*j/3),314,14+j*50,44);
      const long=["1Y","3Y","5Y","ALL"].includes(period);c.fillText(long?series.dates[0]:series.dates[0].slice(5),8,180);c.textAlign="right";c.fillText(long?series.dates.at(-1):series.dates.at(-1).slice(5),308,180);c.textAlign="left";
      if(extremesData){
        for(const [idx,color] of [[extremesData.highIndex,"#ff8993"],[extremesData.lowIndex,"#83b9ff"]]){
          const [px,py]=point(series.values[idx],idx);
          c.beginPath();c.arc(px,py,5,0,Math.PI*2);c.fillStyle="#081522";c.fill();c.strokeStyle=color;c.lineWidth=1.6;c.stroke();
          c.beginPath();c.arc(px,py,1.8,0,Math.PI*2);c.fillStyle=color;c.fill();
        }
      }
      const [x,y]=point(series.values[i],i);c.strokeStyle="#82a9bf";c.setLineDash([3,3]);c.beginPath();c.moveTo(x,10);c.lineTo(x,160);c.stroke();c.setLineDash([]);c.fillStyle=accent;c.beginPath();c.arc(x,y,3.5,0,Math.PI*2);c.fill();
      details.replaceChildren();
      const line=document.createElement("p");line.textContent=series.dates[i]+" · "+number(series.values[i])+(series.group?"":" USD");details.append(line);
      if(series.group)series.components.forEach((s,j)=>{const span=document.createElement("span");span.style.color=colors[(j+1)%colors.length];span.textContent=s.name+" "+number(s.values[i]);details.append(span);});
    };
    const redraw=()=>{
      if(!dialog?.isConnected)return;
      const tickers=getTickers(row);series=buildSeries(source,tickers,period);
      note.textContent=tickers.length>1?tr("Equal-weight price index · Base 100 · Not portfolio return","동일 비중 가격 지수 · 기준 100 · 실제 투자수익률 아님"):tr("Daily close · USD · No dividends included","일별 종가 · USD · 배당 미포함");
      const all=buildSeries(source,tickers,"ALL");
      [...tabs.children].forEach(b=>{
        const p=b.textContent;
        b.setAttribute("aria-pressed",String(p===period));
        if(p==="3Y"||p==="5Y"){
          const cutoff=new Date(cutoffFor(p,new Date())+"T00:00:00Z");cutoff.setUTCDate(cutoff.getUTCDate()+7);
          b.disabled=!all||all.dates[0]>dateKey(cutoff);
          b.title=b.disabled?tr("Available when sufficient history accumulates","데이터 누적 후 선택 가능"):"";
        }
      });
      canvas.hidden=!series;range.hidden=!series;details.hidden=!series;extremes.hidden=!series;extremesData=extrema(series);
      result.textContent=series?number(series.values.at(-1))+(series.group?"":" USD")+"  "+percent(series.change):unavailable(row);
      if(series&&warning(row))note.textContent+=" · "+tr("Last valid data retained","마지막 정상 데이터 유지");
      if(series&&extremesData){
        highBox.heading.textContent=series.group?tr("HIGH INDEX","최고 지수"):tr("HIGH CLOSE","최고 종가");
        lowBox.heading.textContent=series.group?tr("LOW INDEX","최저 지수"):tr("LOW CLOSE","최저 종가");
        highBox.value.textContent=number(extremesData.high)+(series.group?"":" USD");
        lowBox.value.textContent=number(extremesData.low)+(series.group?"":" USD");
        highBox.date.textContent=extremesData.highDate;lowBox.date.textContent=extremesData.lowDate;
        range.max=String(series.dates.length-1);range.value=range.max;renderPoint(Number(range.value));
      }
    };
    Object.keys(periods).forEach(p=>{const b=document.createElement("button");b.type="button";b.textContent=p;b.onclick=()=>{period=p;redraw();};tabs.append(b);});
    const jumpTo=index=>{if(!series||!Number.isInteger(index))return;range.value=String(index);renderPoint(index);};
    highBox.button.onclick=()=>jumpTo(extremesData?.highIndex);
    lowBox.button.onclick=()=>jumpTo(extremesData?.lowIndex);
    range.oninput=()=>renderPoint(Number(range.value));
    canvas.onclick=e=>{if(!series)return;const r=canvas.getBoundingClientRect();const i=Math.max(0,Math.min(series.dates.length-1,Math.round(((e.clientX-r.left)*360/r.width-8)/300*(series.dates.length-1))));range.value=String(i);renderPoint(i);};
    dialog.append(head,note,tabs,result,extremes,canvas,range,details);
    document.body.append(dialog);const current=dialog;
    current.addEventListener("close",()=>{if(dialog===current)dialog=null;current.remove();unlockPageScroll(current);});
    current.addEventListener("cancel",e=>{e.preventDefault();close(true);});
    current.addEventListener("click",e=>{if(e.target===current){const r=current.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close(true);}});
    lockPageScroll(current);try{current.showModal();}catch(error){if(dialog===current)dialog=null;current.remove();unlockPageScroll(current);throw error;}redraw();load(row,()=>{if(dialog===current)redraw();}).then(()=>{if(dialog===current)redraw();});
  }
  function close(animated=false){const d=dialog;dialog=null;if(!d)return;const finish=()=>{try{if(d.open)d.close();}finally{d.remove();unlockPageScroll(d);}};if(animated&&d.open&&typeof d.animate==="function"){try{d.animate([{transform:"translateY(0)"},{transform:"translateY(105%)"}],{duration:230,easing:"ease-in",fill:"forwards"}).finished.then(finish,finish);return;}catch{}}finish();}
  function reset(){generation++;source.clear();pending.clear();updated.clear();states.clear();failures.clear();ownerScope=null;hydration=null;close();}
  function purge(){reset();clearDisk();}
  window.RWPriceHistory={load,drawBack,show,close,reset,purge,parseHistory,buildSeries,extrema};
})();
