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
    document.body.dataset.rwWidgetEntry = 'true';
  }
  let wanted = null, eligible = false, current = null, work = null;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    const age = Date.now() - Number(saved?.at);
    if (saved && pages.includes(saved.page) && age >= 0 && age <= maxAge) wanted = saved.page;
    else localStorage.removeItem(key);
  } catch {}
  const appMode = window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
  // One guard entry protects the initial installed-app screen, without
  // intercepting exits from ordinary browser tabs.
  function ensureAppFirstScreen() {
    if (!appMode) return;
    try {
      const state = history.state || {};
      const guard = state.rwFirstScreen;
      if (guard?.scope === key && guard.kind === 'active') return;
      if (!(guard?.scope === key && guard.kind === 'floor')) {
        history.replaceState({...state,rwFirstScreen:{scope:key,kind:'floor'}}, '');
      }
      const next = {...state,rwFirstScreen:{scope:key,kind:'active'}};
      if (eligible && pages.includes(current)) next.rwNav = {scope:key,page:current};
      history.pushState(next, '');
    } catch {}
  }
  ensureAppFirstScreen();
  // A genuine tap helps browser implementations that restrict synthetic history.
  document.addEventListener('pointerdown', ensureAppFirstScreen, {passive:true});
  const historyPage = state => state?.rwNav?.scope === key && pages.includes(state.rwNav.page) ? state.rwNav.page : null;
  const writeHistory = (page, push=false) => {
    if (!pages.includes(page)) return;
    try {
      const state = { ...(history.state || {}), rwNav:{scope:key,page} };
      if (push) history.pushState(state, '');
      else history.replaceState(state, '');
    } catch {}
  };
  // If a browser restores a particular history entry, respect that entry.
  if (wanted) wanted = historyPage(history.state) || wanted;
  if (wanted) document.body.dataset.rwResuming = 'true';
  const endResume = () => {
    delete document.body.dataset.rwResuming;
    delete document.body.dataset.rwWidgetEntry;
    delete document.documentElement.dataset.rwWidgetLaunch;
  };
  const clear = () => {
    eligible = false; wanted = null; current = null; endResume();
    try { localStorage.removeItem(key); } catch {}
  };
  const save = () => {
    if (!eligible || !pages.includes(current)) return;
    try { localStorage.setItem(key, JSON.stringify({page:current,at:Date.now()})); } catch {}
  };
  window.RWResume = {clear};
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
  showDashboard = async function(pageId = 'dashboardPage') {
    if (!riverwatchBootReady || !window.RWSecure?.isActive()) return;
    await originalShowDashboard();
    eligible = true;
    if (pages.includes(pageId) && pageId !== 'dashboardPage') showAppPage(pageId);
    else {current = 'dashboardPage';save();}
    writeHistory(current);
    endResume();
  };
  showIntro = function() {clear();originalShowIntro();};
  bootRiverWatch = async function() {
    await window.RWSecure.ready;
    if (!window.RWSecure.isActive()) {endResume();return;}
    try {
      if (widgetEntry) document.body.dataset.rwWidgetEntry = 'true';
      await originalBoot();
      if (riverwatchBootReady && window.RWSecure.isActive()) {
        if (widgetEntry) await showDashboard('dashboardPage');
        else if (wanted) await showDashboard(wanted);
      }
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
    if (appMode && event.state?.rwFirstScreen?.scope === key &&
        event.state.rwFirstScreen.kind === 'floor') {
      ensureAppFirstScreen();
      return;
    }
    const page = historyPage(event.state);
    if (!page || !eligible || !riverwatchBootReady || !window.RWSecure?.isActive()) return;
    if (page !== current) showAppPage(page);
    scheduleSync();
    // Normal back/forward does not push entries; the installed-app floor is handled above.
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
