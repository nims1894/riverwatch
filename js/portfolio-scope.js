/* RiverWatch account-scope calculation. No storage, no account credentials. */
(function(root){
 "use strict";
 const ids=new Set(["ALL","CAPTAIN","HATCHLINGS","HATCHLING01","HATCHLING02","HATCHLING03"]);
 function build(data,scope,portfolioConfig,portfolio){
  if(!ids.has(scope)||scope==="ALL")throw Error("Invalid scope");
  if(!Array.isArray(data?.accounts)||!Array.isArray(data?.assets)||!Array.isArray(data?.holdings))throw Error("Invalid account data");
  const accounts=data.accounts.filter(a=>a.active===true);
  const selected=new Set(accounts.filter(a=>scope==="CAPTAIN"?a.accountGroup==="CAPTAIN":scope==="HATCHLINGS"?a.accountGroup==="HATCHLING":a.accountId===scope).map(a=>a.accountId));
  if(!selected.size)throw Error("No matching accounts");
  const tickerMap=new Map(portfolio.map(p=>[String(p.holdingTicker||p.ticker).toUpperCase(),String(p.holdingGroup||p.groupId||p.ticker).toUpperCase()]));
  const groups=new Map(portfolioConfig.map(c=>[c.configId,c]));
  const assetMap=new Map(data.assets.map(a=>[a.ticker,a]));
  const groupMap=new Map(), seen=new Set();
  let value=0,cost=0,weighted=0;
  for(const h of data.holdings){
   if(!selected.has(h.accountId))continue;
   const k=h.accountId+"|"+h.ticker;if(seen.has(k))throw Error("Duplicate holding");seen.add(k);
   if(!Number.isFinite(h.quantity)||h.quantity<0||!Number.isFinite(h.avgPriceKRW)||h.avgPriceKRW<0)throw Error("Invalid holding");
   if(h.quantity===0)continue;
   const a=assetMap.get(h.ticker),group=tickerMap.get(h.ticker),cfg=groups.get(group);
   if(!a||!cfg||!Number.isFinite(a.priceKRW)||a.priceKRW<=0||!Number.isFinite(a.expectedCAGR))throw Error("Incomplete market data");
   const v=h.quantity*a.priceKRW,b=h.quantity*h.avgPriceKRW;
   value+=v;cost+=b;weighted+=v*a.expectedCAGR;
   if(!groupMap.has(group))groupMap.set(group,{ticker:group,configId:group,displayLabel:cfg.displayLabel||group,valueKRW:0,costBasisKRW:0,quantity:0,target:null,controlType:null,members:Object.create(null)});
   const g=groupMap.get(group);g.valueKRW+=v;g.costBasisKRW+=b;g.quantity+=h.quantity;
   const m=g.members[h.ticker]??={name:h.ticker,v:0,b:0,quantity:0};m.v+=v;m.b+=b;m.quantity+=h.quantity;
  }
  const holdings=portfolioConfig.filter(c=>groupMap.has(c.configId)).map(c=>{const g=groupMap.get(c.configId);return {...g,current:value>0?100*g.valueKRW/value:0}});
  return {value,cost,pnl:value-cost,returnPct:cost>0?100*(value/cost-1):null,expectedCAGR:value>0?100*weighted/value:null,holdings};
 }
 root.RWPortfolioScope={build};
})(typeof window==="undefined"?globalThis:window);
