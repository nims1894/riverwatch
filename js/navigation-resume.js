// Navigation/session continuity: only page name and a recent timestamp are persisted.
(() => {
  const pages = ['dashboardPage','boatyardPage','logbookPage'];
  const key = 'riverwatch.resume.v1.' + location.pathname.replace(/index\.html$/, '');
  const maxAge = 30 * 60 * 1000;
  const launchUrl = new URL(location.href);
  const widgetEntry = launchUrl.searchParams.get('entry') === 'widget';
  if (widgetEntry) {
    launchUrl.searchParams.delete('entry');
    try { history.replaceState(history.state, '', launchUrl.href); } catch {}
  }
  let wanted = null, eligible = false, current = null, work = null;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    const age = Date.now() - Number(saved?.at);
    if (saved && pages.includes(saved.page) && age >= 0 && age <= maxAge) wanted = saved.page;
    else localStorage.removeItem(key);
  } catch {}
  const appMode = window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true ||
    navigator.userAgentData?.mobile === true || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '');
  // Protect both installed mobile app and mobile widget browser launches.
  // On a real user tap, establish the floor and active entry with user activation.
  function ensureAppFirstScreen(gesture=false) {
    if (!appMode) return;
    try {
      const state = history.state || {};
      const guard = state.rwFirstScreen;
      const same = guard?.scope === key;
      const mark = (kind,armed) => ({scope:key,kind,armed});
      if (gesture && !(same && guard.armed)) {
        history.pushState({...state,rwFirstScreen:mark('floor',true)}, '');
        history.pushState({...state,rwFirstScreen:mark('active',true)}, '');
        return;
      }
      if (same && guard.kind === 'active') return;
      const armed = same && guard.armed === true;
      if (!(same && guard.kind === 'floor')) {
        history.replaceState({...state,rwFirstScreen:mark('floor',armed)}, '');
      }
      const next = {...state,rwFirstScreen:mark('active',armed)};
      if (eligible && pages.includes(current)) next.rwNav = {scope:key,page:current};
      history.pushState(next, '');
    } catch {}
  }
  ensureAppFirstScreen();
  document.addEventListener('click', event => {
    if (event.isTrusted) ensureAppFirstScreen(true);
  }, {capture:true,passive:true});
  const historyPage = state => state?.rwNav?.scope === key && pages.includes(state.rwNav.page) ? state.rwNav.page : null;
  const writeHistory = (page, push=false) => {
    if (!pages.includes(page)) return;
    try {
      const state = { ...(history.state || {}), rwNav:{scope:key,page} };
      delete state.rwDetail;
      if (push) history.pushState(state, '');
      else history.replaceState(state, '');
    } catch {}
  };
  // If a browser restores a particular history entry, respect that entry.
  if (wanted) wanted = historyPage(history.state) || wanted;
  if (wanted) document.body.dataset.rwResuming = 'true';
  const endResume = () => {
    delete document.body.dataset.rwResuming;
  };
  const clear = () => {
    eligible = false; wanted = null; current = null; endResume();
    try { localStorage.removeItem(key); } catch {}
  };
  const save = () => {
    if (!eligible || !pages.includes(current)) return;
    try { localStorage.setItem(key, JSON.stringify({page:current,at:Date.now()})); } catch {}
  };
  // A detail modal owns one history entry above the current page. Programmatic
  // close consumes it, and popstate closes the modal before page navigation.
  let detailEntry=false, detailBackPending=false;
  const isDetailState=state=>state?.rwDetail?.scope===key;
  function openDetail(){
    if(!eligible||!pages.includes(current))return;
    try{
      if(!isDetailState(history.state)){
        history.pushState({...history.state,rwNav:{scope:key,page:current},rwDetail:{scope:key}},'');
      }
      detailEntry=true;
    }catch{}
  }
  function closeDetail(){
    if(!detailEntry)return;
    detailEntry=false;
    if(isDetailState(history.state)){
      detailBackPending=true;
      try{history.back();}catch{detailBackPending=false;}
    }
  }
  window.RWResume = {clear,openDetail,closeDetail};
  const originalBootState = setBootState;
  // Keep the original checklist visible on a recent reentry, without replaying
  // its intermediate stages. Completion is shown only after a successful check.
  setBootState = function(state, text) {
    if (document.body.dataset.rwResuming === 'true' && state === 'syncing') {
      originalBootState('syncing', 'INITIALIZING');
      const monitor = document.getElementById('bootMonitor');
      if (monitor) monitor.dataset.state = 'resuming';
      return;
    }
    originalBootState(state, text);
  };
  const originalBoot = bootRiverWatch;
  const originalShowDashboard = showDashboard;
  const originalShowPage = showAppPage;
  const originalShowIntro = showIntro;
  showAppPage = function(pageId) {
    if (!pages.includes(pageId)) return;
    originalShowPage(pageId);
    current = pageId; save();
  };
  showDashboard = async function(pageId = wanted || 'dashboardPage') {
    if (!riverwatchBootReady || !window.RWSecure?.isActive()) return;
    await originalShowDashboard();
    eligible = true;
    if (pages.includes(pageId) && pageId !== 'dashboardPage') showAppPage(pageId);
    else {current = 'dashboardPage';save();}
    writeHistory(current);
    wanted = null;
    endResume();
  };
  showIntro = function() {clear();originalShowIntro();};
  bootRiverWatch = async function() {
    await window.RWSecure.ready;
    if (!window.RWSecure.isActive()) {endResume();return;}
    try {
      await originalBoot();
      // Explicit ENTER BRIDGE is required for both launch paths.
    } finally { endResume(); }
  };
  async function sync(force = false) {
    if (!riverwatchBootReady || !window.RWSecure?.isActive()) return false;
    if (work) return work;
    work = (async () => {
      if (!await window.RWSecure.refresh(force)) return false;
      if (!window.RWSecure.isActive()) return false;
      const ok = await initializeCoreData(true);
      if (!ok || !window.RWSecure.isActive()) return false;
      await initializeLogbookData();
      if (!window.RWSecure.isActive()) return false;
      runCalculationEngines();
      if (!document.getElementById('dashboard').classList.contains('hidden')) {
        renderDashboard();
        if (pages.includes(current)) originalShowPage(current);
      }
      return true;
    })().catch(() => false).finally(() => {work = null;});
    return work;
  }
  function scheduleSync() {
    requestAnimationFrame(() => setTimeout(() => {void sync(false);}, 0));
  }
  navigateAppPage = function(pageId) {
    if (!riverwatchBootReady || !eligible || !window.RWSecure?.isActive() || !pages.includes(pageId)) return;
    if (current !== pageId) {
      showAppPage(pageId);
      writeHistory(pageId, true);
    }
    scheduleSync();
  };
  window.addEventListener('popstate', event => {
    if(detailEntry||detailBackPending||window.RWPriceHistory?.isOpen()){
      if(!isDetailState(event.state)){
        detailEntry=false;detailBackPending=false;
        window.RWPriceHistory?.close(true,true);
        if(historyPage(event.state)===current)return;
      }
    }
    // Forward navigation to a previously dismissed modal must not leave
    // an invisible modal marker on top of the page.
    if(isDetailState(event.state)&&!window.RWPriceHistory?.isOpen()){
      const state={...event.state};delete state.rwDetail;
      try{history.replaceState(state,'');}catch{}
    }
    if (appMode && event.state?.rwFirstScreen?.scope === key &&
        event.state.rwFirstScreen.kind === 'floor') {
      // The active entry already exists immediately ahead. Reuse it instead
      // of adding a synthetic entry that mobile browsers may skip next time.
      history.forward();
      return;
    }
    const page = historyPage(event.state);
    if (!page || !eligible || !riverwatchBootReady || !window.RWSecure?.isActive()) return;
    if (page !== current) showAppPage(page);
    scheduleSync();
    // Normal back/forward does not push entries; the mobile-app floor is handled above.
  });
  refreshDashboard = async function() {
    const button = document.getElementById('refreshDashboardBtn');
    if (button) {button.disabled = true;button.classList.add('refreshing');}
    try {await sync(true);}
    finally {if (button) {button.disabled = false;button.classList.remove('refreshing');}}
  };
  window.addEventListener('pagehide', save, {capture:true});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save();
    else if (eligible && window.RWSecure?.isActive()) {save();void sync(false);}
  });
})();
