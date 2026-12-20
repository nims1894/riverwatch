// Navigation/session continuity: only page name and a recent timestamp are persisted.
(() => {
  const pages = ['dashboardPage','boatyardPage','logbookPage'];
  const key = 'riverwatch.resume.v1.' + location.pathname.replace(/index\.html$/, '');
  const maxAge = 30 * 60 * 1000;
  let wanted = null, eligible = false, current = null, work = null;
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    const age = Date.now() - Number(saved?.at);
    if (saved && pages.includes(saved.page) && age >= 0 && age <= maxAge) wanted = saved.page;
    else localStorage.removeItem(key);
  } catch {}
  if (wanted) document.body.dataset.rwResuming = 'true';
  const endResume = () => { delete document.body.dataset.rwResuming; };
  const clear = () => {
    eligible = false; wanted = null; current = null; endResume();
    try { localStorage.removeItem(key); } catch {}
  };
  const save = () => {
    if (!eligible || !pages.includes(current)) return;
    try { localStorage.setItem(key, JSON.stringify({page:current,at:Date.now()})); } catch {}
  };
  window.RWResume = {clear};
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
    endResume();
  };
  showIntro = function() {clear();originalShowIntro();};
  bootRiverWatch = async function() {
    await window.RWSecure.ready;
    if (!window.RWSecure.isActive()) {endResume();return;}
    try {
      await originalBoot();
      if (riverwatchBootReady && wanted && window.RWSecure.isActive()) await showDashboard(wanted);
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
  navigateAppPage = function(pageId) {
    if (!riverwatchBootReady || !window.RWSecure?.isActive() || !pages.includes(pageId)) return;
    if (current !== pageId) showAppPage(pageId);
    // Let the new page paint before requesting any network data.
    requestAnimationFrame(() => setTimeout(() => {void sync(false);}, 0));
  };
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
