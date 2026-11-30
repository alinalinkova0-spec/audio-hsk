const SB_URL = 'https://' + 'srtoxpakayozfeqxjqdd.supabase.co';
const SB_KEY = 'sb_publishable_EvXS1QB5OMOKnK8poiXCTQ_VXMcefQ2';
const EMAIL_KEY = 'hsk_user_email';
const SYNC_KEYS = [
  'hsk_user_name', 'hsk_start_lvl', 'hsk_unlocked_lvl', 'hsk_lvl', 'hsk_les', 'hsk_mode', 'srs_hsk4_v1', 'hsk_srs_v1', 'hsk_visit_days_v1',
  'hsk_tired_streak', 'hsk_morning_reset', 'hsk_exam_date',
  'hsk_daily_goal', 'hsk_daily_plan_v1', 'hsk_streak', 'hsk_weakness_v1',
  'hsk_tone_ru', 'hsk_settings_visited', 'hsk_sfx_off', 'hsk_sfx_theme',
  'hsk_rem_on', 'hsk_rem_time', 'hsk_rem_freq', 'hsk_show_progress',
  'hsk_start_date', 'hsk_hard_words_v1', 'hsk_program', 'hsk_auto_speak_ui'
];

function fetchWithTimeout(url, options = {}, ms = 12000) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { ...options, signal: ctrl.signal }).finally(() => clearTimeout(id));
}

function collectLocalProfileState(safeStorage) {
  const state = {};
  for (const k of SYNC_KEYS) {
    const val = safeStorage.getItem(k);
    if (val !== null && val !== undefined) state[k] = val;
  }
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && (k.startsWith('hsk_daily_') || k.startsWith('hsk_mood_'))) {
        state[k] = window.localStorage.getItem(k);
      }
    }
  } catch (e) {}
  state.__updated_at = Number(safeStorage.getItem('hsk_state_ts') || Date.now());
  return state;
}

function mergeProfileStates(localState, remoteState, preferLocalSettings = false) {
  const locTs = Number(localState?.__updated_at || 0);
  const remTs = Number(remoteState?.__updated_at || 0);
  const localIsEmpty = !localState?.hsk_start_lvl && (!localState?.srs_hsk4_v1 || localState.srs_hsk4_v1 === '{}');
  const remoteIsNewer = localIsEmpty || (!preferLocalSettings && (remTs > locTs));
  const merged = remoteIsNewer
    ? { ...(localState || {}), ...(remoteState || {}) }
    : { ...(remoteState || {}), ...(localState || {}) };

  try {
    const locSrs = JSON.parse(localState?.srs_hsk4_v1 || '{}');
    const remSrs = JSON.parse(remoteState?.srs_hsk4_v1 || '{}');
    const allIds = new Set([...Object.keys(locSrs), ...Object.keys(remSrs)]);
    const mergedSrs = {};
    allIds.forEach(id => {
      const a = locSrs[id];
      const b = remSrs[id];
      if (!a) { mergedSrs[id] = b; return; }
      if (!b) { mergedSrs[id] = a; return; }
      const repsA = Number(a.reps || 0);
      const repsB = Number(b.reps || 0);
      const dueA = Number(a.due || 0);
      const dueB = Number(b.due || 0);
      mergedSrs[id] = (repsA > repsB || (repsA === repsB && dueA >= dueB)) ? a : b;
    });
    if (Object.keys(mergedSrs).length > 0) {
      merged.srs_hsk4_v1 = JSON.stringify(mergedSrs);
    }
  } catch {}

  const allKeys = new Set([...Object.keys(localState || {}), ...Object.keys(remoteState || {})]);
  allKeys.forEach(k => {
    if (k.startsWith('hsk_daily_') && !k.includes('goal') && !k.includes('plan')) {
      try {
        const dA = JSON.parse(localState?.[k] || '{}');
        const dB = JSON.parse(remoteState?.[k] || '{}');
        const fields = new Set([...Object.keys(dA), ...Object.keys(dB)]);
        const resDay = {};
        fields.forEach(f => {
          resDay[f] = Math.max(Number(dA[f] || 0), Number(dB[f] || 0));
        });
        merged[k] = JSON.stringify(resDay);
      } catch {}
    }
  });

  try {
    const hA = JSON.parse(localState?.hsk_hard_words_v1 || '[]');
    const hB = JSON.parse(remoteState?.hsk_hard_words_v1 || '[]');
    merged.hsk_hard_words_v1 = JSON.stringify(Array.from(new Set([...(Array.isArray(hA) ? hA : []), ...(Array.isArray(hB) ? hB : [])])));
  } catch {}

  try {
    const locDays = JSON.parse(localState?.hsk_visit_days_v1 || '[]');
    const remDays = JSON.parse(remoteState?.hsk_visit_days_v1 || '[]');
    const unionDays = Array.from(new Set([
      ...(Array.isArray(locDays) ? locDays : []),
      ...(Array.isArray(remDays) ? remDays : [])
    ])).sort();
    if (unionDays.length > 0) {
      merged.hsk_visit_days_v1 = JSON.stringify(unionDays);
    }
  } catch {}

  const maxUnlockedMerged = Math.max(
    Number(localState?.hsk_unlocked_lvl || 0),
    Number(remoteState?.hsk_unlocked_lvl || 0),
    Number(localState?.hsk_start_lvl || 1),
    Number(remoteState?.hsk_start_lvl || 1)
  );
  if (maxUnlockedMerged > 1) {
    merged.hsk_unlocked_lvl = String(maxUnlockedMerged);
  }
  merged.__updated_at = Math.max(locTs, remTs, Date.now());
  return merged;
}
export function createCloudSync({
  safeStorage,
  getSavedEmail,
  getSavedName,
  setSavedName,
  normalizeGooseCode,
  setLongCookie,
  scheduleCacheBackup,
  setApplyingRemote
}) {
  function applyRemoteProfileState(remoteState, preferLocalSettings = false) {
    if (!remoteState || typeof remoteState !== 'object') return;
    const localState = collectLocalProfileState(safeStorage);
    const merged = mergeProfileStates(localState, remoteState, preferLocalSettings);
    setApplyingRemote(true);
    try {
      Object.entries(merged).forEach(([k, v]) => {
        if (v !== null && v !== undefined) {
          safeStorage.setItem(k, String(v));
        }
      });
    } finally {
      setApplyingRemote(false);
    }
  }

  async function pushCloudState(emailInput) {
    const raw = String(emailInput || getSavedEmail()).trim();
    if (!raw) return { ok: false };
    const email = raw.includes('@') ? raw.toLowerCase() : normalizeGooseCode(raw);

    setApplyingRemote(true);
    try {
      safeStorage.setItem(EMAIL_KEY, email);
    } finally {
      setApplyingRemote(false);
    }
    setLongCookie('hsk_uid_mail', email);
    const curName = getSavedName();
    if (curName) setLongCookie('hsk_uid_name', curName);
    scheduleCacheBackup();

    let stateObj = collectLocalProfileState(safeStorage);
    let matchedDbEmail = email;

    try {
      const prevRes = await fetchWithTimeout(
        `${SB_URL}/rest/v1/user_profiles?email=ilike.${encodeURIComponent(email)}&select=email,state&limit=1`,
        { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } },
        2500
      );
      if (prevRes.ok) {
        const rows = await prevRes.json().catch(() => []);
        if (Array.isArray(rows) && rows.length > 0) {
          if (rows.at(0).email) matchedDbEmail = rows.at(0).email;
          if (rows.at(0).state) {
            stateObj = mergeProfileStates(stateObj, rows.at(0).state, true);
            applyRemoteProfileState(stateObj, true);
          }
        }
      }
    } catch {}

    const baseHeaders = {
      apikey: SB_KEY,
      Authorization: `Bearer ${SB_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation'
    };

    try {
      let res = await fetchWithTimeout(`${SB_URL}/rest/v1/user_profiles?email=eq.${encodeURIComponent(matchedDbEmail)}`, {
        method: 'PATCH',
        headers: baseHeaders,
        body: JSON.stringify({ state: stateObj, updated_at: new Date().toISOString() })
      }, 4500);

      if (!res.ok) {
        res = await fetchWithTimeout(`${SB_URL}/rest/v1/user_profiles?email=eq.${encodeURIComponent(matchedDbEmail)}`, {
          method: 'PATCH',
          headers: baseHeaders,
          body: JSON.stringify({ state: stateObj })
        }, 4500);
      }

      if (res.ok) {
        const updatedRows = await res.json().catch(() => []);
        if (Array.isArray(updatedRows) && updatedRows.length > 0) {
          const nowTime = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
          safeStorage.setItem('hsk_last_cloud_sync', nowTime);
          return { ok: true };
        }
      }

      let ins = await fetchWithTimeout(`${SB_URL}/rest/v1/user_profiles`, {
        method: 'POST',
        headers: baseHeaders,
        body: JSON.stringify({ email, state: stateObj, updated_at: new Date().toISOString() })
      }, 12000);

      if (!ins.ok) {
        ins = await fetchWithTimeout(`${SB_URL}/rest/v1/user_profiles`, {
          method: 'POST',
          headers: baseHeaders,
          body: JSON.stringify({ email, state: stateObj })
        }, 12000);
      }

      if (!ins.ok) {
        const errTxt = await ins.text().catch(() => '');
        return { ok: false, error: `HTTP ${ins.status}: ${errTxt}` };
      }

      const nowTime = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      safeStorage.setItem('hsk_last_cloud_sync', nowTime);
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e && e.message };
    }
  }

  async function pullCloudState(emailInput) {
    const raw = String(emailInput || getSavedEmail()).trim();
    if (!raw) return { ok: false, found: false };
    const email = raw.includes('@') ? raw.toLowerCase() : normalizeGooseCode(raw);

    try {
      const res = await fetchWithTimeout(
        `${SB_URL}/rest/v1/user_profiles?email=ilike.${encodeURIComponent(email)}&select=email,state&limit=1`,
        {
          method: 'GET',
          headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }
        },
      12000  
      );
      if (!res.ok) return { ok: false, found: false };
      const rows = await res.json();
      if (Array.isArray(rows) && rows.length > 0 && rows.at(0).state) {
        applyRemoteProfileState(rows.at(0).state, false);
        setApplyingRemote(true);
        try {
          safeStorage.setItem(EMAIL_KEY, email);
          safeStorage.setItem('hsk_last_cloud_sync', new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }));
        } finally {
          setApplyingRemote(false);
        }
        return { ok: true, found: true };
      }
      return { ok: true, found: false };
    } catch (e) {
      return { ok: false, found: false };
    }
  }

  async function loginByEmail(codeInput) {
    const code = normalizeGooseCode(codeInput);
    if (!code || code.length < 4) {
      return { ok: false, message: 'Введи гусиный код (например, GOOSE-1234-56)' };
    }
    const enteredName = getSavedName();
    const pulled = await pullCloudState(code);
    if (pulled.ok && pulled.found) {
      setApplyingRemote(true);
      try {
        safeStorage.setItem(EMAIL_KEY, code);
      } finally {
        setApplyingRemote(false);
      }
      setLongCookie('hsk_uid_mail', code);
      if (enteredName && !getSavedName()) setSavedName(enteredName);
      return { ok: true, restored: true, message: `Код ${code} подключён! Профиль и имя восстановлены ✓` };
    }
    if (pulled.ok && !pulled.found) {
      return { ok: false, restored: false, reason: 'not_found', message: `Код ${code} не найден. Проверь цифры или создай новый профиль.` };
    }
    return { ok: false, restored: false, message: 'Не удалось связаться с облаком — попробуй ещё раз' };
  }
  async function findProfilesByNickname(nickname) {
    const clean = String(nickname || '').trim();
    if (!clean) return { ok: false, items: [] };
    try {
      const query = `${SB_URL}/rest/v1/user_profiles?state->>hsk_user_name=ilike.*${encodeURIComponent(clean)}*&select=email,state,updated_at&limit=10`;
      const res = await fetchWithTimeout(query, {
        method: 'GET',
        headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` }
      }, 12000);
      if (!res.ok) return { ok: false, items: [] };
      const rows = await res.json();
      if (!Array.isArray(rows)) return { ok: true, items: [] };
      const items = rows
        .filter(r => r && r.email && String(r.email).toUpperCase().startsWith('GOOSE-') && String(r.email).toUpperCase() !== 'GOOSE-007')
        .map(r => {
          const st = r.state || {};
          const name = st.hsk_user_name || 'Без имени';
          const lvl = st.hsk_lvl || st.hsk_start_lvl || '1';
          let wordsCount = 0;
          try {
            wordsCount = Object.keys(JSON.parse(st.srs_hsk4_v1 || '{}')).length;
          } catch {}
          const dateStr = r.updated_at
            ? new Date(r.updated_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })
            : '';
          return { code: String(r.email).toUpperCase(), name, lvl, wordsCount, dateStr };
        });
      return { ok: true, items };
    } catch (e) {
      return { ok: false, items: [] };
    }
  }
  return { pushCloudState, pullCloudState, loginByEmail, findProfilesByNickname };
}
