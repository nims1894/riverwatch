

(() => {
  const endpoint = 'https://script.google.com/macros/s/AKfycbzti_EgjTcAEzb-hWRStcuwXGo4Z48pRhLg9zJMF15HLN-tOA2RaKLeECS2OJvpcl3hHA/exec';
  const keys = ['marketCsvUrl','portfolioCsvUrl','manualConfigCsvUrl','riverCalibrationCsvUrl','portfolioConfigCsvUrl','controlRulesCsvUrl','openSeaLogbookCsvUrl','marketPeakCsvUrl','voyagePlanCsvUrl'];
  const form = document.getElementById('rwLoginForm'), message = document.getElementById('rwAuthMessage'), submit = document.getElementById('rwSignIn'), password = document.getElementById('rwPassword');
  let auth, api, activeUser, cache, flight, opened=false, epoch=0, resolveReady;
  const ready = new Promise(resolve => {resolveReady=resolve;});
  const CACHE_TTL = 10 * 60 * 1000;
  const isActive = () => Boolean(activeUser && document.body.dataset.rwLocked !== 'true');
  function syncAuthBootStage() {
    if(typeof window.setBootState !== 'function')return;
    const stage=document.body.dataset.rwAuthStage;
    if(stage==='checking') window.setBootState('syncing','INITIALIZING');
    else if(stage==='error') window.setBootState('failed','CORE SYNC FAILED');
  }
  window.addEventListener('DOMContentLoaded',()=>setTimeout(syncAuthBootStage,0));
  function purgeHistory() {
    window.RWPriceHistory?.purge();
    try { localStorage.removeItem("rw.power-trend.v1"); } catch {}
  }
  function lock(stage='login') {
    document.body.dataset.rwLocked='true';
    document.body.dataset.rwAuthStage=stage;
    document.getElementById('rwLogin').hidden=stage!=='login';
    cache=null; flight=null; window.RWPriceHistory?.reset(); window.dispatchEvent(new Event('rw-scope-clear'));
    syncAuthBootStage();
  }
  function checking() {
    document.body.dataset.rwLocked='true';
    document.body.dataset.rwAuthStage='checking';
    document.getElementById('rwLogin').hidden=true;
    syncAuthBootStage();
  }
  async function fetchBundle(user) {
    let token;
    try {token = await user.getIdToken();} catch(e) {throw Object.assign(new Error('인증을 갱신할 수 없습니다.'),{denied:true});}
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),45000);
    try {
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action:'bundle',idToken:token}),cache:'no-store',credentials:'omit',signal:controller.signal});
      if(!response.ok) throw new Error('서버 연결 실패');
      const result=await response.json();
      if(result.error==='UNAUTHORIZED') throw Object.assign(new Error('등록된 계정의 접근 권한이 없습니다.'),{denied:true});
      if(result.ok!==true || !['captain','crew'].includes(result.role) || !keys.every(k=>typeof result.csv?.[k]==='string'&&result.csv[k].trim())) throw new Error('데이터 동기화 실패');
      return result;
    } finally {clearTimeout(timer);}
  }
  async function logout() {
    window.RWResume?.clear(); purgeHistory(); lock(); epoch++; activeUser=null;
    try {await api.signOut(auth); location.reload();} catch {message.textContent='로그아웃 실패 · 인터넷 연결을 확인하고 다시 시도하세요.'; document.getElementById('rwRetry').hidden=false;}
  }
  async function refreshBundle(force=false) {
    await ready;
    if(!isActive()) throw new Error('Authentication required');
    if(flight) {await flight; return true;}
    if(!force && cache && Date.now()-cache.time<CACHE_TTL) return false;
    const user=activeUser, generation=epoch;
    const request=fetchBundle(user).then(result=>{
      if(epoch!==generation || activeUser!==user || !isActive()) throw new Error('Session changed');
      cache={data:result.csv,time:Date.now(),role:result.role};
      window.dispatchEvent(new Event('rw-scope-refresh'));
    }).catch(e=>{if(e.denied && epoch===generation) void logout();throw e;})
      .finally(()=>{if(flight===request)flight=null;});
    flight=request;
    await request;
    return true;
  }
  async function fetchPriceHistory(tickers) {
    await ready;
    if(!isActive()) throw new Error('Authentication required');
    if(!Array.isArray(tickers) || !tickers.length || tickers.length>20) throw new Error('Invalid tickers');
    const symbols=[...new Set(tickers.map(t=>String(t).trim().toUpperCase()))];
    if(symbols.some(t=>! /^[A-Z0-9][A-Z0-9.-]{0,14}$/.test(t))) throw new Error('Invalid ticker');
    const user=activeUser, generation=epoch;
    const active=()=>epoch===generation && activeUser===user && isActive();
    const token=await user.getIdToken();
    if(!active()) throw new Error('Session changed');
    const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),45000);
    try {
      const response=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action:'history',idToken:token,tickers:symbols}),cache:'no-store',credentials:'omit',signal:controller.signal});
      if(!active()) throw new Error('Session changed');
      if(!response.ok) throw new Error('Price history request failed');
      const result=await response.json();
      if(!active()) throw new Error('Session changed');
      if(result.error==='UNAUTHORIZED'){void logout();throw new Error('Access denied');}
      if(result.ok!==true || !['captain','crew'].includes(result.role) || typeof result.history?.csv!=='string' || !Array.isArray(result.history.status)) throw new Error('Price history unavailable');
      return result.history;
    } finally {clearTimeout(timer);}
  }
  async function fetchLedgerView() {
    await ready;
    if(!isActive() || cache?.role!=='captain') throw new Error('Access denied');
    const user=activeUser,generation=epoch;
    const valid=()=>epoch===generation&&activeUser===user&&isActive()&&cache?.role==='captain';
    const token=await user.getIdToken();
    if(!valid())throw new Error('Session changed');
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),45000);
    try{
      const r=await fetch(endpoint,{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({action:'ledgerRead',idToken:token}),cache:'no-store',credentials:'omit',signal:controller.signal});
      if(!valid())throw new Error('Session changed');
      if(!r.ok)throw new Error('Ledger data unavailable');
      const d=await r.json();
      if(!valid())throw new Error('Session changed');
      if(d.error==='UNAUTHORIZED'){void logout();throw new Error('Access denied');}
      if(d.ok!==true||d.role!=='captain'||!Array.isArray(d.accounts)||!Array.isArray(d.assets)||!Array.isArray(d.holdings))throw new Error('Ledger data unavailable');
      return {accounts:d.accounts,assets:d.assets,holdings:d.holdings};
    }finally{clearTimeout(timer);}
  }
  window.RWSecure = {
    ready,
    isActive,
    history:fetchPriceHistory,
    role:()=>isActive()?cache?.role:null,
    ledgerView:fetchLedgerView,
    historyCacheOwner:()=>isActive()?activeUser.uid:null,
    refresh:refreshBundle,
    async csv(key) {
      await ready;
      if(!isActive()) throw new Error('Authentication required');
      if(!keys.includes(key)) throw new Error('Invalid dataset');
      if(!cache) await refreshBundle(false);
      if(!isActive() || !cache) throw new Error('Session changed');
      return cache.data[key];
    }
  };
  form.addEventListener('submit',async e=>{
    e.preventDefault(); if(!auth||!api)return; window.RWResume?.clear(); submit.disabled=true; message.textContent='인증 중…';
    try {
      await api.setPersistence(auth,document.getElementById('rwRemember').checked?api.browserLocalPersistence:api.browserSessionPersistence);
      await api.signInWithEmailAndPassword(auth,document.getElementById('rwEmail').value.trim(),password.value);
    } catch {message.textContent='로그인 실패 · 이메일과 비밀번호를 확인하세요.';submit.disabled=false;}
    finally {password.value='';}
  });
  document.getElementById('rwLogout').addEventListener('click',logout);
  document.getElementById('rwRetry').addEventListener('click',()=>location.reload());
  window.addEventListener('pageshow',e=>{if(e.persisted)location.reload();});
  window.addEventListener('pagehide',()=>{epoch++;lock();});
  (async()=>{
    try {
      const [app,sdk]=await Promise.all([
        import('https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js')
      ]);
      api=sdk; auth=api.getAuth(app.initializeApp({apiKey:'AIzaSyBOYvKDvKoQksC6m4WcH38OreZLucjp2a8',authDomain:'riverwatch-e520e.firebaseapp.com',projectId:'riverwatch-e520e',appId:'1:189106467833:web:1206d805b3eb1483dec328'},'riverwatch-secure-preview'));
      api.onAuthStateChanged(auth,async user=>{
        const generation=++epoch;
        if(!user){window.RWResume?.clear();if(opened)purgeHistory();activeUser=null;lock();if(opened){location.reload();return;}submit.disabled=false;message.textContent='등록된 계정으로 로그인하세요.';return;}
        if(opened&&user.uid!==activeUser?.uid){window.RWResume?.clear();purgeHistory();lock();location.reload();return;}
        submit.disabled=true;message.textContent='접근 권한 및 데이터 연결 확인 중…';
        checking();
        try {
          const result=await fetchBundle(user);
          if(generation!==epoch)return;
          activeUser=user;cache={data:result.csv,time:Date.now(),role:result.role};
          document.getElementById('rwRole').textContent=result.role.toUpperCase();
          document.getElementById('rwLogin').hidden=true;delete document.body.dataset.rwLocked;delete document.body.dataset.rwAuthStage;
          if(typeof window.setBootState==='function') window.setBootState('syncing','SYNCING CORE DATA');
          opened=true;resolveReady();
        } catch(e) {
          if(generation!==epoch)return;
          window.RWResume?.clear();lock(e.denied?'login':'error');message.textContent=e.denied?'접근 권한이 없습니다. 등록 계정을 확인하세요.':'데이터 연결에 실패했습니다. 다시 시도해 주세요.';
          document.getElementById('rwRetry').hidden=false;
          if(e.denied){try{await api.signOut(auth);}catch{}}
          submit.disabled=false;
        }
      });
    } catch {window.RWResume?.clear();lock('error');message.textContent='인증 모듈 로딩 실패 · 인터넷 연결을 확인하세요.';document.getElementById('rwRetry').hidden=false;}
  })();
})();
