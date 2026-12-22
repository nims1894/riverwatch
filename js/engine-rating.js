/* RiverWatch Engine Rating v0.2 — Harbor 2040 mission fit, historical price-only, zero-rate proxy. */
(function(root){
"use strict";
// Power is historical price CAGR divided by the card's approved planning CAGR.
// Common risk limits deliberately do not excuse speculative assets for their role.
const P=[{key:"power",weight:.20,anchors:[-.5,0,.5,.85,1.10]},{key:"efficiency",weight:.15,anchors:[-.5,0,.35,.7,1.1]},{key:"stability",weight:.20,anchors:[45,30,20,12,5]},{key:"durability",weight:.30,anchors:[70,50,35,20,10]},{key:"recovery",weight:.15,anchors:[1008,756,504,252,63]}];
const YEARS=[1,3,5], W=[.15,.35,.50], DAY=86400000;
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
const stdev=a=>{if(a.length<2)return null;const m=mean(a);return Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/(a.length-1));};
function score(v,anchors){if(!Number.isFinite(v))return null;let x=v,a=anchors;if(a[0]>a[4]){x=-v;a=a.map(n=>-n);}if(x<=a[0])return 0;if(x>=a[4])return 100;for(let i=0;i<4;i++)if(x<=a[i+1])return 25*(i+(x-a[i])/(a[i+1]-a[i]));return null;}
function cutoff(date,years){const d=new Date(date+"T00:00:00Z"),day=d.getUTCDate();d.setUTCDate(1);d.setUTCFullYear(d.getUTCFullYear()-years);d.setUTCDate(Math.min(day,new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate()));return +d;}
function windowRows(series,years){if(!series?.dates?.length)return null;const rows=series.dates.map((d,i)=>[d,series.values[i]]).filter(([d,p])=>Number.isFinite(Date.parse(d))&&Number.isFinite(p)&&p>0).sort((a,b)=>a[0].localeCompare(b[0]));if(rows.length<2)return null;const start=cutoff(rows.at(-1)[0],years);if(Date.parse(rows[0][0])>start+7*DAY)return null;let i=rows.findIndex(([d])=>Date.parse(d)>=start);if(i<0)return null;if(i>0&&Date.parse(rows[i][0])!==start)i--;const out=rows.slice(i);if(out.length<220*years||Date.parse(out[0][0])<start-7*DAY)return null;return out;}
function metrics(rows,bench){
 if(!rows||rows.length<2)return null;
 const r=rows.slice(1).map(([,p],i)=>p/rows[i][1]-1),m=mean(r),sd=stdev(r),down=Math.sqrt(mean(r.map(v=>Math.min(v,0)**2))),year=(Date.parse(rows.at(-1)[0])-Date.parse(rows[0][0]))/(365.2425*DAY);
 if(!Number.isFinite(year)||year<=0)return null;
 const cagr=100*(Math.pow(rows.at(-1)[1]/rows[0][1],1/year)-1);
 let peak=rows[0][1],peakI=0,mdd=0,episode=0,completedRecovery=null,openRecovery=null;
 for(let i=1;i<rows.length;i++){const p=rows[i][1];if(p>=peak){if(episode>=.10-1e-12){completedRecovery=Math.max(completedRecovery??0,i-peakI);}peak=p;peakI=i;episode=0;}else{const dd=1-p/peak;episode=Math.max(episode,dd);mdd=Math.max(mdd,dd);}}
 if(episode>=.10-1e-12)openRecovery=rows.length-1-peakI;
 const recovery=completedRecovery==null?openRecovery:Math.max(completedRecovery,openRecovery??0),ongoing=openRecovery!=null;
 const monthly=[];let old=rows[0][1],month=rows[0][0].slice(0,7),prev=old;for(const [d,p] of rows.slice(1)){const k=d.slice(0,7);if(k!==month){monthly.push(prev/old-1);old=prev;month=k;}prev=p;} // completed monthly buckets only; omit partial first bucket
 if(monthly.length)monthly.shift();
 const sharpe0=sd>0?Math.sqrt(252)*m/sd:null,sortino0=down>0?Math.sqrt(252)*m/down:null,calmar=mdd>0?cagr/(100*mdd):null;
 let correlation=null,beta=null,tracking=null,alpha0=null;
 if(bench instanceof Map){const common=rows.filter(([d])=>Number.isFinite(bench.get(d))&&bench.get(d)>0);if(common.length>=rows.length*.95&&common.length>=220){const x=common.slice(1).map(([d],i)=>bench.get(d)/bench.get(common[i][0])-1),y=common.slice(1).map(([,p],i)=>p/common[i][1]-1),mx=mean(x),my=mean(y),sx=stdev(x),sy=stdev(y);const cov=x.reduce((s,v,i)=>s+(v-mx)*(y[i]-my),0)/(x.length-1);if(sx>0){beta=cov/(sx*sx);alpha0=252*(my-beta*mx)*100;if(sy>0)correlation=Math.max(-1,Math.min(1,cov/(sx*sy)));}tracking=stdev(y.map((v,i)=>v-x[i]))*Math.sqrt(252)*100;}}
 return {cagr,monthly:monthly.length?mean(monthly)*100:null,vol:sd==null?null:sd*Math.sqrt(252)*100,downside:down*Math.sqrt(252)*100,mdd:-100*mdd,sharpe0,sortino0,calmar,recovery,completedRecovery,openRecovery,ongoing,correlation,beta,tracking,alpha0,from:rows[0][0],to:rows.at(-1)[0],n:r.length};
}
function grade(n){return n==null?"—":n>=90?"S":n>=80?"A":n>=65?"B":n>=50?"C":"D";}
function evaluate(series,bench,planningCagr){
 const target=Number.isFinite(planningCagr)&&planningCagr>0?planningCagr:null;
 const periods=YEARS.map(y=>{const m=metrics(windowRows(series,y),bench);return m?{...m,powerAttainment:target==null?null:100*m.cagr/target}:null;}); const available=periods.filter(Boolean).length;
 const raw=m=>[target==null?null:m.cagr/target,m.sharpe0,m.downside,Math.abs(m.mdd),m.recovery];
 const axes=P.map((p,k)=>{let sum=0,w=0;periods.forEach((m,i)=>{if(!m)return;const v=score(raw(m)[k],p.anchors);if(v!=null){sum+=W[i]*v;w+=W[i];}});return {key:p.key,score:w?sum/w:null,weight:p.weight};});
 const weight=axes.reduce((s,a)=>s+(a.score==null?0:a.weight),0),total=available&&weight>=.8?axes.reduce((s,a)=>s+(a.score??0)*a.weight,0)/weight:null;
 const provisional=true; // close-only and zero-reference return efficiency are not total-return/risk-free adjusted.
 return {periods,axes,total,grade:grade(total),available,coverage:weight,planningCagr:target,provisional,ongoing:periods.some(m=>m?.ongoing),asOf:series?.dates?.at(-1)||null};
}
root.RWEngineRating={score,metrics,evaluate,grade,windowRows};
})(typeof window==="undefined"?globalThis:window);
