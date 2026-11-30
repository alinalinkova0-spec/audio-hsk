import { storageReady, safeStorage, getSavedEmail, pushCloudState, pullCloudState } from './storage.js?v=13';
import { renderSettings } from './screens/settings.js?v=15';
import { renderStats } from './screens/stats.js?v=4';
import { words as defaultWords } from './data.js?v=2';
import { renderLiveChinese } from './screens/live.js?v=3';
import { renderPlacementTest, renderLevelUpTest } from './screens/tests.js?v=6';
import { loadSRS } from './srs.js?v=2';
import { stopAudio, playFeedback } from './audio.js?v=13';
import { syncRemoteWordFixes, flushPendingReports } from './feedback.js?v=2';
import { loadLevelData } from './lesson-engine.js?v=3';
import { getInstallBoxHtml, bindInstallActions, getNotifyGooseIcon } from './core/pwa-install.js?v=1';
import { getDaily, getTodayMoodKey, getTodayMood } from './core/daily-plan.js?v=1';
import { runTrainingMode } from './core/session-runner.js?v=1';
import { renderTodayScreen } from './core/today-screen.js?v=7';

const SB_URL = 'https://' + 'srtoxpakayozfeqxjqdd.supabase.co';
const SB_KEY = 'sb_publishable_EvXS1QB5OMOKnK8poiXCTQ_VXMcefQ2';
const VOCAB_CACHE_NAME = 'hsk_vocab_offline_v1';
const VOCAB_CACHE_REQ = '/__hsk_vocab_offline__.json';

let allWords = defaultWords.map(w => ({ ...w, level: 4 }));
window.__ALL_WORDS = allWords;
let selectedLevel = safeStorage.getItem('hsk_lvl') || 'all';
let selectedLesson = +(safeStorage.getItem('hsk_les') || 0);
let lastMode = safeStorage.getItem('hsk_mode') || 'words';
const app = document.getElementById('app');
const srs = loadSRS();

if (!safeStorage.getItem('hsk_start_date')) {
  safeStorage.setItem('hsk_start_date', new Date().toISOString());
}

function readUrlState() {
  try {
    const h = String(location.hash || '');
    const qIdx = h.indexOf('?');
    if (qIdx === -1) return {};
    const params = new URLSearchParams(h.slice(qIdx + 1));
    return {
      l: params.get('l') || '',
      les: params.get('les') || '',
      m: params.get('m') || '',
      me: params.get('me') || '',
      mr: params.get('mr') || ''
    };
  } catch {
    return {};
  }
}

function syncUrlState() {
  try {
    const h = String(location.hash || '#/');
    const base = h.split('?').at(0) || '#/';
    const params = new URLSearchParams();
    const lvl = safeStorage.getItem('hsk_lvl') || safeStorage.getItem('hsk_start_lvl');
    if (lvl && lvl !== 'all') params.set('l', lvl);
    const les = safeStorage.getItem('hsk_les');
    if (les) params.set('les', les);
    const mood = getTodayMood();
    if (mood) params.set('m', mood);
    if (safeStorage.getItem('hsk_morning_reset') === '1') params.set('mr', '1');
    const qs = params.toString();
    history.replaceState(null, '', qs ? `${base}?${qs}` : base);
  } catch {}
}

function saveVocab(list) {
  allWords = list;
  window.__ALL_WORDS = list;
  try {
    if ('caches' in window) {
      caches.open(VOCAB_CACHE_NAME).then(cache => {
        cache.put(VOCAB_CACHE_REQ, new Response(JSON.stringify(list), {
          headers: { 'Content-Type': 'application/json' }
        }));
      }).catch(() => {});
    }
  } catch {}
}

async function restoreVocabFromCache() {
  try {
    if (!('caches' in window)) return false;
    const cache = await caches.open(VOCAB_CACHE_NAME);
    const resp = await cache.match(VOCAB_CACHE_REQ);
    if (!resp) return false;
    const saved = await resp.json();
    if (Array.isArray(saved) && saved.length > 20) {
      allWords = saved;
      window.__ALL_WORDS = saved;
      return true;
    }
  } catch {}
  return false;
}
async function downloadLevelsUpTo(maxLvl, stEl) {
  const levels = Array.from({ length: maxLvl }, (_, idx) => idx + 1);
  if (stEl) stEl.textContent = `Загрузка уровней HSK 1–${maxLvl}...`;
  const merged = [];
  const seen = new Set();
  for (const lvl of levels) {
    const pkg = await loadLevelData(lvl);
    for (const w of pkg.words) {
      if (!seen.has(w.id)) {
        seen.add(w.id);
        merged.push(w);
      }
    }
  }
  if (merged.length > 0) saveVocab(merged);
  if (stEl) stEl.textContent = `Готово! Загружено ${merged.length} слов (HSK 1–${maxLvl}).`;
  return merged;
}

function getLevelProgress(lvl) {
  const lvlWords = allWords.filter(w => Number(w.level) === lvl);
  if (!lvlWords.length) return 0;
  const knownHanzi = new Set(
    allWords.filter(w => w.hanzi && srs[w.id] && srs[w.id].reps >= 1).map(w => w.hanzi)
  );
  const known = lvlWords.filter(w => (srs[w.id] && srs[w.id].reps >= 1) || (w.hanzi && knownHanzi.has(w.hanzi))).length;
  return Math.round((known / lvlWords.length) * 100);
}
function markTodayVisit() {
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  let days = [];
  try {
    days = JSON.parse(safeStorage.getItem('hsk_visit_days_v1') || '[]');
    if (!Array.isArray(days)) days = [];
  } catch {
    days = [];
  }
  if (!days.includes(todayStr)) {
    days.push(todayStr);
    days.sort();
    safeStorage.setItem('hsk_visit_days_v1', JSON.stringify(days));
  }
  return days;
}

function home() {
  renderTodayScreen({
    app,
    srs,
    getAllWords: () => allWords,
    getSelectedLevel: () => selectedLevel,
    setSelectedLevel: v => { selectedLevel = v; },
    getSelectedLesson: () => selectedLesson,
    setSelectedLesson: v => { selectedLesson = v; },
    getLevelProgress,
    downloadLevelsUpTo,
    readUrlState,
    syncUrlState,
    markTodayVisit,
    home
  });
}

function startMode(mode, extraRun = false) {
  runTrainingMode(mode, extraRun, {
    app,
    srs,
    getSelectedLevel: () => selectedLevel,
    getSelectedLesson: () => selectedLesson,
    getAllWords: () => allWords,
    getLevelProgress,
    setLastMode: m => { lastMode = m; },
    home,
    router
  });
}

function router() {
  stopAudio();
  const h = location.hash.replace(/^#\/?/, '').split('?').at(0);
  if (h === 'session') startMode(lastMode);
  else if (['words', 'blitz', 'phrases', 'stories', 'mistakes'].includes(h)) startMode(h);
  else if (h === 'placement') renderPlacementTest(app, {
    downloadLevelsUpTo,
    setSelectedLevel: v => { selectedLevel = v; },
    setSelectedLesson: v => { selectedLesson = v; },
    home
  });
  else if (h === 'levelup') renderLevelUpTest(app, {
    getSelectedLevel: () => selectedLevel,
    setSelectedLevel: v => { selectedLevel = v; },
    setSelectedLesson: v => { selectedLesson = v; },
    downloadLevelsUpTo,
    getAllWords: () => allWords
  });
  else if (h === 'stats') renderStats(app, { srs, getAllWords: () => allWords, saveVocab, markTodayVisit });
  else if (h === 'settings') renderSettings(app, {
    srs,
    getSelectedLevel: () => selectedLevel,
    setSelectedLevel: v => { selectedLevel = v; },
    setSelectedLesson: v => { selectedLesson = v; },
    downloadLevelsUpTo,
    getTodayMoodKey,
    getInstallBoxHtml,
    bindInstallActions,
    getNotifyGooseIcon,
    home
  });
  else if (h === 'live') renderLiveChinese(app, { getAllWords: () => allWords, SB_URL, SB_KEY });
  else {
    home();
    const em = getSavedEmail();
    if (em) {
      pullCloudState(em).then(res => {
        const stillHome = !location.hash.replace(/^#\/?/, '').split('?').at(0);
        if (res && res.ok && res.found && stillHome) home();
      }).catch(() => {});
    }
  }
}

let lastSfxTime = 0;
new MutationObserver(mutations => {
  if (Date.now() - lastSfxTime < 150) return;
  let hasBad = false;
  let hasOk = false;
  for (const m of mutations) {
    const el = m.target;
    if (el.classList && el.classList.contains('answer')) {
      if (el.classList.contains('bad')) hasBad = true;
      else if (el.classList.contains('ok')) hasOk = true;
    }
  }
  if (hasBad) { lastSfxTime = Date.now(); playFeedback(false); }
  else if (hasOk) { lastSfxTime = Date.now(); playFeedback(true); }
}).observe(app, { subtree: true, attributes: true, attributeFilter: ['class'] });

window.addEventListener('hashchange', router);
window.addEventListener('pagehide', stopAudio);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopAudio();
  } else {
    const em = getSavedEmail();
    const curHash = location.hash.replace(/^#\/?/, '').split('?').at(0);
    const inActiveSession = ['session', 'words', 'blitz', 'phrases', 'stories', 'mistakes'].includes(curHash);
    if (em) {
      pullCloudState(em).then(res => {
        if (res && res.ok && !inActiveSession) router();
      }).catch(() => {});
    }
  }
});

document.querySelectorAll('#topMenu a').forEach(a => {
  a.addEventListener('click', () => {
    const m = document.getElementById('topMenu');
    if (m) m.removeAttribute('open');
    if (a.getAttribute('href') === '#/') {
      location.hash = '#/';
      home();
    }
  });
});

let lastKnownDay = getTodayMoodKey();
setInterval(() => {
  const curDay = getTodayMoodKey();
  if (curDay !== lastKnownDay) {
    lastKnownDay = curDay;
    if (!location.hash.replace(/^#\/?/, '')) home();
  }
  if (safeStorage.getItem('hsk_rem_on') !== '1') return;
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const target = safeStorage.getItem('hsk_rem_time') || '19:00';
  const now = new Date();
  const hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
  const todaySentKey = 'hsk_rem_sent_' + now.toISOString().slice(0, 10);
  if (hhmm === target && !safeStorage.getItem(todaySentKey)) {
    const d = getDaily();
    const doneAll = d.words >= 12 && d.blitz >= 10 && d.phrases >= 4 && d.stories >= 2;
    safeStorage.setItem(todaySentKey, '1');
    if (!doneAll) {
      new Notification('HSK 3.0 听力训练 🦆', {
        body: 'Пора размять слух! План на сегодня ещё ждёт тебя.',
        icon: getNotifyGooseIcon()
      });
    }
  }
}, 30000);

function showUpdateBanner(worker) {
  if (!worker || document.getElementById('pwaUpdateBanner')) return;
  const bar = document.createElement('div');
  bar.id = 'pwaUpdateBanner';
  bar.style.cssText = 'position:fixed;left:12px;right:12px;bottom:14px;max-width:400px;margin:0 auto;z-index:9999;background:#1E2A24;color:#FFFDF9;padding:12px 14px;border-radius:16px;box-shadow:0 8px 24px rgba(0,0,0,0.22);display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:14px;';
  bar.innerHTML = `
    <span style="font-weight:600;line-height:1.3;">🦆 Доступно обновление!</span>
    <button type="button" id="pwaApplyUpdateBtn" style="background:var(--jade);color:#fff;border:none;border-radius:10px;padding:8px 14px;font-size:13px;font-weight:700;cursor:pointer;white-space:nowrap;">Обновить</button>
  `;
  document.body.appendChild(bar);
  bar.querySelector('#pwaApplyUpdateBtn').onclick = () => {
    bar.querySelector('#pwaApplyUpdateBtn').textContent = 'Обновляем...';
    worker.postMessage({ type: 'SKIP_WAITING' });
  };
}

if ('serviceWorker' in navigator) {
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (refreshing) return;
    refreshing = true;
    location.reload();
  });

  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(reg => {
    if (reg.waiting) showUpdateBanner(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const newWorker = reg.installing;
      if (!newWorker) return;
      newWorker.addEventListener('statechange', () => {
        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
          showUpdateBanner(newWorker);
        }
      });
    });
    reg.update();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') reg.update();
    });
  }).catch(() => {});
}

function bootRouter() {
  try {
    const restoredLvl = safeStorage.getItem('hsk_lvl') || safeStorage.getItem('hsk_start_lvl');
    const restoredLes = safeStorage.getItem('hsk_les');
    const restoredMode = safeStorage.getItem('hsk_mode');
    if (restoredLvl) selectedLevel = restoredLvl;
    if (restoredLes !== null) selectedLesson = Number(restoredLes) || 0;
    if (restoredMode) lastMode = restoredMode;
    const freshSrs = loadSRS();
    if (freshSrs && typeof freshSrs === 'object') Object.assign(srs, freshSrs);
    markTodayVisit();
    router();
  } catch (err) {
    if (app) {
      app.innerHTML = `<section class="hero"><h2>Ошибка запуска</h2><p>${err && err.message ? err.message : err}</p><button class="btn primary" onclick="location.reload()">Обновить</button></section>`;
    }
  }
}

bootRouter();
Promise.race([storageReady.catch(() => {}), new Promise(r => setTimeout(r, 500))]).then(() => {
  bootRouter();
  const savedMail = getSavedEmail();
  if (!savedMail) return;
  pullCloudState(savedMail).then(async res => {
    if (res.ok && res.found) {
      const freshSrs = loadSRS();
      Object.keys(srs).forEach(k => { delete srs[k]; });
      Object.assign(srs, freshSrs);
      const newLvl = safeStorage.getItem('hsk_lvl') || safeStorage.getItem('hsk_start_lvl') || selectedLevel;
      const lvlChanged = String(newLvl) !== String(selectedLevel);
      selectedLevel = newLvl;
      selectedLesson = +(safeStorage.getItem('hsk_les') || selectedLesson);
      if (lvlChanged || allWords.length <= 25) await downloadLevelsUpTo(selectedLevel).catch(() => {});
      const curHash = location.hash.replace(/^#\/?/, '').split('?').at(0);
      if (!['session', 'words', 'blitz', 'phrases', 'stories', 'mistakes'].includes(curHash)) router();
    }
  }).catch(() => {});
});

window.addEventListener('online', () => {
  markTodayVisit();
  const em = getSavedEmail();
  if (em) pushCloudState(em).catch(() => {});
  if (!location.hash.replace(/^#\/?/, '').split('?').at(0)) home();
});
window.addEventListener('offline', () => {
  if (!location.hash.replace(/^#\/?/, '').split('?').at(0)) home();
});

restoreVocabFromCache().then(async restored => {
  const curLvl = Number(safeStorage.getItem('hsk_lvl') || safeStorage.getItem('hsk_start_lvl') || 1);
  if (!restored && curLvl > 0 && navigator.onLine) await downloadLevelsUpTo(curLvl).catch(() => {});
  await syncRemoteWordFixes(allWords).catch(() => {});
  flushPendingReports().catch(() => {});
  if (!location.hash.replace(/^#\/?/, '').split('?').at(0)) home();
});

