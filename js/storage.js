import { createCloudSync } from './storage-cloud.js?v=1';
const memoryStorage = {};
const DB_NAME = 'hsk_trainer_backup';
const STORE_NAME = 'kv';
const CACHE_BACKUP = 'hsk_state_cache_v1';
const CACHE_URL = '/__hsk_state_backup__.json';
const EMAIL_KEY = 'hsk_user_email';
function getCookie(key) {
  try {
    const match = document.cookie.match(new RegExp('(?:^|; )' + encodeURIComponent(key) + '=([^;]*)'));
    return match ? decodeURIComponent(match) : null;
  } catch (e) {
    return null;
  }
}
function setCookie(key, value) {
  try {
    if (String(value).length > 1000) return;
    document.cookie = `${encodeURIComponent(key)}=${encodeURIComponent(value)}; max-age=31536000; path=/; SameSite=Lax`;
  } catch (e) {}
}
function removeCookie(key) {
  try {
    document.cookie = `${encodeURIComponent(key)}=; max-age=0; path=/; SameSite=Lax`;
  } catch (e) {}
}

let cacheWriteTimer = null;
function scheduleCacheBackup() {
  if (!('caches' in window)) return;
  if (cacheWriteTimer) clearTimeout(cacheWriteTimer);
  cacheWriteTimer = setTimeout(() => {
    try {
      const snapshot = Object.assign({}, memoryStorage);
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (k) snapshot[k] = window.localStorage.getItem(k);
      }
      caches.open(CACHE_BACKUP).then(cache => {
        cache.put(CACHE_URL, new Response(JSON.stringify(snapshot), {
          headers: { 'Content-Type': 'application/json' }
        }));
      }).catch(() => {});
    } catch (e) {}
  }, 50);
}

async function restoreFromCacheStorage() {
  try {
    if (!('caches' in window)) return;
    const cache = await caches.open(CACHE_BACKUP);
    const resp = await cache.match(CACHE_URL);
    if (!resp) return;
    const data = await resp.json();
    if (!data || typeof data !== 'object') return;
    Object.entries(data).forEach(([k, v]) => {
      if (v !== null && v !== undefined) {
        const strV = String(v);
        if (k === EMAIL_KEY && (strV.includes('HSK_UID') || strV.includes(';'))) return;
        if (k === 'hsk_user_name' && (strV.includes('hsk_uid_') || strV.includes(';'))) return;
        memoryStorage[k] = strV;
        try {
          if (!window.localStorage.getItem(k)) window.localStorage.setItem(k, strV);
        } catch (e) {}
      }
    });
  } catch (e) {}
}

let dbPromise = null;
function openBackupDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject();
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => { dbPromise = null; reject(); };
  });
  return dbPromise;
}

function writeBackupDB(key, value) {
  openBackupDB().then(db => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    if (value === null) tx.objectStore(STORE_NAME).delete(key);
    else tx.objectStore(STORE_NAME).put(String(value), key);
  }).catch(() => {});
}

function setLongCookie(name, val) {
  try {
    if (!val) {
      document.cookie = `${name}=; max-age=0; path=/; SameSite=Lax`;
    } else {
      document.cookie = `${name}=${encodeURIComponent(val)}; max-age=31536000; path=/; SameSite=Lax`;
    }
  } catch {}
}

function getLongCookie(name) {
  try {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    const val = m && m[1] ? decodeURIComponent(m[1]) : '';
    if (!val || val.includes('hsk_uid_') || val.includes(';')) return '';
    return val;
  } catch {
    return '';
  }
}

export function normalizeGooseCode(raw) {
  let clean = String(raw || '').trim().toUpperCase();
  clean = clean.replace(/^ГУСЬ[-\s_]*/i, 'GOOSE-');
  clean = clean.replace(/[^A-Z0-9-@._]/g, '');
  if (!clean) return '';
  if (!clean.startsWith('GOOSE-') && !clean.includes('@')) {
    clean = 'GOOSE-' + clean;
  }
  return clean.slice(0, 36);
}

export function generateGooseCode() {
  const num = Math.floor(1000 + Math.random() * 9000);
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const c1 = chars.charAt(Math.floor(Math.random() * chars.length));
  const c2 = chars.charAt(Math.floor(Math.random() * chars.length));
  return `GOOSE-${num}-${c1}${c2}`;
}
(() => {
  try {
    const curMail = window.localStorage.getItem(EMAIL_KEY) || '';
    if (curMail.includes('HSK_UID') || curMail.includes(';')) {
      window.localStorage.removeItem(EMAIL_KEY);
      setLongCookie('hsk_uid_mail', '');
    }
    const curName = window.localStorage.getItem('hsk_user_name') || '';
    if (curName.includes('hsk_uid_') || curName.includes(';')) {
      window.localStorage.removeItem('hsk_user_name');
      setLongCookie('hsk_uid_name', '');
    }
    const cEmail = getLongCookie('hsk_uid_mail');
    const cName = getLongCookie('hsk_uid_name');
    if (cEmail) {
      memoryStorage[EMAIL_KEY] = cEmail;
      if (!window.localStorage.getItem(EMAIL_KEY)) window.localStorage.setItem(EMAIL_KEY, cEmail);
    }
    if (cName) {
      memoryStorage['hsk_user_name'] = cName;
      if (!window.localStorage.getItem('hsk_user_name')) window.localStorage.setItem('hsk_user_name', cName);
    }
  } catch {}
})();

export const storageReady = Promise.race([
  Promise.all([
    restoreFromCacheStorage(),
    openBackupDB().then(db => new Promise(resolve => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const keysReq = store.getAllKeys();
      const valsReq = store.getAll();
      tx.oncomplete = () => {
        const keys = keysReq.result || Array.of();
        const vals = valsReq.result || Array.of();
        keys.forEach((rawKey, idx) => {
          const k = String(rawKey);
          const v = String(vals.at(idx));
          if (k === EMAIL_KEY && (v.includes('HSK_UID') || v.includes(';'))) return;
          if (k === 'hsk_user_name' && (v.includes('hsk_uid_') || v.includes(';'))) return;
          memoryStorage[k] = v;
          try {
            if (!window.localStorage.getItem(k)) window.localStorage.setItem(k, v);
          } catch (err) {}
        });
        scheduleCacheBackup();
        resolve();
      };
      tx.onerror = () => resolve();
    })).catch(() => {})
  ]),
  new Promise(resolve => setTimeout(resolve, 1500))
]);

let cloudTimer = null;
let isApplyingRemote = false;

function scheduleCloudSync() {
  if (isApplyingRemote) return;
  const email = getSavedEmail();
  if (!email) return;
  if (cloudTimer) clearTimeout(cloudTimer);
  cloudTimer = setTimeout(() => {
    pushCloudState(email).catch(() => {});
  }, 800);
}

function pruneOldDailyKeys() {
  try {
    const now = new Date();
    const eff = new Date(now.getTime() - 4 * 3600 * 1000);
    const todayStr = eff.toISOString().slice(0, 10);
    const toRemove = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (!k) continue;
      if ((k.startsWith('hsk_daily_') && !k.includes('goal') && !k.includes('plan')) || k.startsWith('hsk_mood_')) {
        if (!k.endsWith(todayStr)) toRemove.push(k);
      }
      if (k === 'hsk_vocab_v14' || k.startsWith('hsk_words_lvl_')) {
        toRemove.push(k);
      }
    }
    toRemove.forEach(k => {
      delete memoryStorage[k];
      try { window.localStorage.removeItem(k); } catch {}
    });
  } catch {}
}
pruneOldDailyKeys();

export const safeStorage = {
  getItem(key) {
    try {
      const val = window.localStorage.getItem(key);
      if (val !== null) return val;
    } catch (e) {}
    if (Object.prototype.hasOwnProperty.call(memoryStorage, key)) {
      return memoryStorage[key];
    }
    const cVal = getCookie(key);
    if (cVal !== null) {
      memoryStorage[key] = cVal;
      return cVal;
    }
    return null;
  },
  setItem(key, value) {
    const strVal = String(value);
    memoryStorage[key] = strVal;
    try {
      window.localStorage.setItem(key, strVal);
    } catch (e) {
      pruneOldDailyKeys();
      try { window.localStorage.setItem(key, strVal); } catch {}
    }
    setCookie(key, strVal);
    writeBackupDB(key, strVal);
    scheduleCacheBackup();
    if (!isApplyingRemote && key !== 'hsk_last_cloud_sync' && key !== 'hsk_state_ts' && key !== EMAIL_KEY) {
      const nowTs = String(Date.now());
      memoryStorage['hsk_state_ts'] = nowTs;
      try { window.localStorage.setItem('hsk_state_ts', nowTs); } catch (e) {}
      scheduleCloudSync();
    }
  },
  removeItem(key) {
    delete memoryStorage[key];
    try {
      window.localStorage.removeItem(key);
    } catch (e) {}
    removeCookie(key);
    writeBackupDB(key, null);
    scheduleCacheBackup();
  }
};

export function getSavedEmail() {
  const raw = (safeStorage.getItem(EMAIL_KEY) || '').trim();
  if (!raw || raw.includes('HSK_UID') || raw.includes(';')) return '';
  return raw.includes('@') ? raw.toLowerCase() : normalizeGooseCode(raw);
}

export function getSavedName() {
  const raw = (safeStorage.getItem('hsk_user_name') || '').trim();
  if (!raw || raw.includes('hsk_uid_') || raw.includes(';')) return '';
  return raw;
}

export function setSavedName(name) {
  const clean = String(name || '').trim();
  if (clean && !clean.includes('hsk_uid_') && !clean.includes(';')) {
    safeStorage.setItem('hsk_user_name', clean);
    setLongCookie('hsk_uid_name', clean);
  }
}

export const {
  pushCloudState,
  pullCloudState,
  loginByEmail,
  findProfilesByNickname
} = createCloudSync({
  safeStorage,
  getSavedEmail,
  getSavedName,
  setSavedName,
  normalizeGooseCode,
  setLongCookie,
  scheduleCacheBackup,
  setApplyingRemote: v => { isApplyingRemote = v; }
});
export function logoutEmail() {
  if (cloudTimer) {
    clearTimeout(cloudTimer);
    cloudTimer = null;
  }
  if (cacheWriteTimer) {
    clearTimeout(cacheWriteTimer);
    cacheWriteTimer = null;
  }
  isApplyingRemote = true;
  try {
    Object.keys(memoryStorage).forEach(k => delete memoryStorage[k]);
    try { window.localStorage.clear(); } catch {}
    try {
      document.cookie.split(';').forEach(c => {
        const name = c.split('=').at(0).trim();
        if (name) {
          document.cookie = `${name}=; max-age=0; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
        }
      });
    } catch {}
    if ('caches' in window) {
      caches.delete(CACHE_BACKUP).catch(() => {});
    }
    openBackupDB().then(db => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
    }).catch(() => {});
  } finally {
    isApplyingRemote = false;
  }
}
