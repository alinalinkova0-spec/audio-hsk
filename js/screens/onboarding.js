import { safeStorage, getSavedEmail, setSavedName, loginByEmail, pushCloudState, findProfilesByNickname } from '../storage.js?v=13';
import { speak } from '../audio.js?v=13';
import { loadSRS, saveSRS } from '../srs.js?v=2';

function makeRandomGooseCode() {
  const n1 = Math.floor(1000 + Math.random() * 9000);
  const n2 = Math.floor(10 + Math.random() * 90);
  return `GOOSE-${n1}-${n2}`;
}

function normalizeGooseCode(raw) {
  const clean = String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!clean) return '';
  if (clean.startsWith('GOOSE-')) return clean;
  if (clean.startsWith('GOOSE')) return 'GOOSE-' + clean.slice(5).replace(/^-+/, '');
  return 'GOOSE-' + clean.replace(/^-+/, '');
}

export function renderOnboarding(app, ctx) {
  const {
    srs,
    allWords,
    uState,
    getSelectedLevel,
    setSelectedLevel,
    setSelectedLesson,
    downloadLevelsUpTo,
    syncUrlState,
    getTodayMood,
    setTodayMood,
    home
  } = ctx;

  const resetToFreshLevelPick = () => {
    safeStorage.removeItem('hsk_start_lvl');
    safeStorage.removeItem('hsk_lvl');
    safeStorage.removeItem('hsk_les');
    safeStorage.removeItem('hsk_daily_plan_v1');
    safeStorage.removeItem('hsk_settings_visited');
    if (uState && typeof uState === 'object') {
      delete uState.l;
      delete uState.les;
    }
    if (typeof setSelectedLevel === 'function') setSelectedLevel('all');
    if (typeof setSelectedLesson === 'function') setSelectedLesson(0);
    if (location.hash && location.hash.includes('?')) {
      history.replaceState(null, '', location.pathname + location.search + '#/');
    }
  };

  const hasAccount = !!getSavedEmail() || safeStorage.getItem('hsk_skip_email') === '1';
  const CODENAMES = [
    'Агент Утка',
    'Мастер Пиньиня',
    'Дракон HSK',
    'Лорд Иероглиф',
    'Император Тонов',
    'Шифу Аудирования',
    'Гусь из Пекина',
    'Тайная Панда',
    'Хранитель Тонов',
    'Нефритовый Гусь',
    'Капитан Улун',
    'Мастер Цзяоцзы',
    'Шпион из Хутунов',
    'Укротитель Тонов',
    'Магистр Иероглифов',
    'Агент Поднебесной',
    'Нефритовый Лис',
    'Гусь-Полиглот'
  ];

  if (!hasAccount) {
    app.innerHTML = `
<section class="hero" style="max-width:420px;margin:0 auto;padding:0 14px 4px;text-align:center;">
  <div style="width:230px;height:230px;margin:-6px auto 2px;display:flex;align-items:center;justify-content:center;">
    <img src="./js/geese/goose.jpg?v=2" alt="Гусь" onerror="this.style.display='none'" style="width:230px !important;height:230px !important;max-width:100%;max-height:100%;object-fit:contain;mix-blend-mode:multiply;pointer-events:none;user-select:none;">
  </div>
  <div style="display:flex;justify-content:center;">
    <h1 id="step1SayNiHao" title="Нажми, чтобы послушать" style="margin:0 0 6px;font-size:34px;font-weight:800;line-height:1.15;color:var(--jade);cursor:pointer;user-select:none;display:inline-flex;align-items:center;justify-content:center;gap:8px;padding-left:38px;">
      <span>你好！</span>
      <button type="button" aria-label="Послушать" style="background:#EDF5F0;border:1px solid #CFE2D7;border-radius:999px;width:32px;height:32px;padding:0;font-size:15px;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">🔊</button>
    </h1>
  </div>
  <p style="font-size:15px;line-height:1.45;color:var(--ru-color);margin:0 auto 10px;text-align:center;max-width:340px;">
    Это тренажёр по аудированию <b>1–6 HSK 3.0</b>.<br>
    Выбери имя — и получи <b>код</b> для сохранения прогресса.
  </p>

  <div class="box" style="text-align:left;padding:12px 14px;margin-bottom:8px;">
    <label for="step1NameInput" style="display:block;font-size:15px;font-weight:700;margin-bottom:5px;color:var(--fg);">Твоё имя или никнейм:</label>
    <div style="display:flex;gap:8px;margin-bottom:6px;">
      <input id="step1NameInput" type="text" placeholder="Введи имя или никнейм" style="flex:1;min-width:0;box-sizing:border-box;padding:11px 12px;border-radius:10px;border:1px solid var(--border);font-size:16px;background:#fff;color:var(--fg);">
      <button id="rollNameBtn" type="button" class="ghost" title="Придумать случайное имя" style="padding:0 13px;font-size:18px;font-weight:700;white-space:nowrap;">🎲</button>
    </div>
    <button id="step1StartBtn" class="cta" style="width:100%;padding:12px;font-size:16px;border:none;cursor:pointer;margin-top:0;">Создать код и начать →</button>
    <button id="step1GuestBtn" type="button" class="ghost" style="width:100%;padding:8px;font-size:14px;font-weight:600;color:var(--muted);margin-top:6px;">Просто попробовать</button>
  </div>
  <details class="box" style="text-align:left;padding:12px 14px;margin:0;background:#F7FAF8;border-color:#CFE2D7;">
    <summary style="cursor:pointer;font-size:15px;font-weight:800;color:var(--jade);text-align:center;list-style:none;">🔑 Уже есть аккаунт? ▾</summary>
    <div style="margin-top:10px;padding-top:10px;border-top:1px dashed #CFE2D7;">
      <p style="margin:0 0 8px;font-size:14px;color:var(--muted);">Укажи цифры кода из Настроек:</p>
      <div style="display:flex;align-items:stretch;gap:6px;">
        <div style="display:flex;align-items:center;flex:1;min-width:0;border:1px solid var(--border);border-radius:10px;background:#fff;overflow:hidden;">
          <span style="padding:8px 6px 8px 10px;font-size:13px;font-weight:800;color:var(--jade);background:#EDF5F0;border-right:1px solid var(--border);user-select:none;">GOOSE-</span>
          <input id="step1CodeInput" type="text" placeholder="1234-56" style="flex:1;min-width:0;border:none;outline:none;padding:8px 9px;font-size:13px;font-weight:700;text-transform:uppercase;background:#fff;color:var(--fg);">
        </div>
        <button id="step1RestoreBtn" class="ghost" style="padding:8px 12px;font-size:13px;font-weight:700;border-color:var(--jade);color:var(--jade);white-space:nowrap;">Войти →</button>
      </div>
      <div style="margin-top:8px;padding-top:8px;border-top:1px dashed #CFE2D7;">
        <div style="font-size:11px;font-weight:700;color:var(--muted);margin-bottom:4px;">Забыл код? Найти по никнейму:</div>
        <div style="display:flex;gap:6px;">
          <input id="step1FindNickInput" type="text" placeholder="Введи имя или никнейм" style="flex:1;min-width:0;box-sizing:border-box;padding:8px 10px;border-radius:10px;border:1px solid var(--border);font-size:13px;background:#fff;color:var(--fg);">
          <button id="step1FindNickBtn" type="button" class="ghost" style="padding:8px 11px;font-size:13px;font-weight:700;white-space:nowrap;">Найти</button>
        </div>
        <div id="step1NickResults" style="margin-top:6px;display:flex;flex-direction:column;gap:6px;"></div>
      </div>
    </div>
  </details>
  <div id="step1Status" style="font-size:12px;color:var(--jade);font-weight:600;margin-top:6px;text-align:center;"></div>
</section>`;

    const nameInput = app.querySelector('#step1NameInput');
    const rollBtn = app.querySelector('#rollNameBtn');
    const startBtn = app.querySelector('#step1StartBtn');
    const guestBtn = app.querySelector('#step1GuestBtn');
    const codeInput = app.querySelector('#step1CodeInput');
    const restoreBtn = app.querySelector('#step1RestoreBtn');
    const statusEl = app.querySelector('#step1Status');
    const sayHeading = app.querySelector('#step1SayNiHao');

    if (sayHeading) sayHeading.onclick = () => speak('你好！', { rate: 0.95 });

    rollBtn.onclick = () => {
      const pool = CODENAMES.filter(n => n !== nameInput.value.trim());
      nameInput.value = pool[Math.floor(Math.random() * pool.length)];
    };

    guestBtn.onclick = () => {
      const nameVal = (nameInput?.value || '').trim();
      resetToFreshLevelPick();
      if (nameVal) setSavedName(nameVal);
      safeStorage.setItem('hsk_skip_email', '1');
      syncUrlState();
      home();
    };

    const handleCreateNew = async () => {
      const nameVal = (nameInput?.value || '').trim();
      const autoCode = makeRandomGooseCode();
      resetToFreshLevelPick();
      if (nameVal) setSavedName(nameVal);
      safeStorage.setItem('hsk_user_email', autoCode);
      startBtn.disabled = true;
      guestBtn.disabled = true;
      statusEl.style.color = 'var(--jade)';
      statusEl.textContent = `Твой уникальный код ${autoCode} создан!`;
      pushCloudState(autoCode).catch(() => {});
      startBtn.disabled = false;
      guestBtn.disabled = false;
      syncUrlState();
      home();
    };

    const handleRestoreCode = async () => {
      const nameVal = (nameInput?.value || '').trim();
      const codeVal = normalizeGooseCode(codeInput?.value);
      if (codeVal === 'GOOSE-007') {
        const pin = prompt('Введи секретный PIN администратора:');
        if (pin !== '2020') {
          statusEl.style.color = '#B42318';
          statusEl.textContent = 'Неверный PIN-код для этого профиля';
          return;
        }
      }
      if (!codeVal || codeVal.length < 7) {
        statusEl.style.color = '#B42318';
        statusEl.textContent = 'Укажи цифры своего гусиного кода (например, 1234-56)';
        codeInput.focus();
        return;
      }

      restoreBtn.disabled = true;
      startBtn.disabled = true;
      guestBtn.disabled = true;
      statusEl.style.color = 'var(--jade)';
      statusEl.textContent = `Проверяем код ${codeVal}...`;

      try {
        const res = await loginByEmail(codeVal);
        if (!res || !res.ok || !res.restored) {
          statusEl.style.color = '#B42318';
          statusEl.textContent = (res && res.message)
            ? res.message
            : `Код ${codeVal} не найден или сервер не ответил. Проверь цифры и интернет.`;
          return;
        }
        safeStorage.setItem('hsk_user_email', codeVal);
        if (nameVal) {
          setSavedName(nameVal);
          pushCloudState(codeVal).catch(() => {});
        }

        statusEl.textContent = 'Прогресс найден! Восстанавливаем уровень и слова...';
        const freshSrs = loadSRS();
        Object.keys(srs).forEach(k => { delete srs[k]; });
        Object.assign(srs, freshSrs);
        const nextLvl = safeStorage.getItem('hsk_lvl') || safeStorage.getItem('hsk_start_lvl') || '1';
        setSelectedLevel(nextLvl);
        setSelectedLesson(+(safeStorage.getItem('hsk_les') || 0));
        await downloadLevelsUpTo(Number(nextLvl) || 1, statusEl).catch(() => {});

        syncUrlState();
        home();
      } catch (e) {
        statusEl.style.color = '#B42318';
        statusEl.textContent = 'Ошибка соединения с облаком. Проверь интернет и попробуй снова.';
      } finally {
        restoreBtn.disabled = false;
        startBtn.disabled = false;
        guestBtn.disabled = false;
      }
    };

    nameInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleCreateNew();
      }
    });
    codeInput.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleRestoreCode();
      }
    });

    const findNickInput = app.querySelector('#step1FindNickInput');
    const findNickBtn = app.querySelector('#step1FindNickBtn');
    const nickResultsEl = app.querySelector('#step1NickResults');

    const handleFindByNick = async () => {
      const nick = (findNickInput?.value || '').trim();
      if (!nick) {
        statusEl.style.color = '#B42318';
        statusEl.textContent = 'Введи имя или никнейм, который указывал раньше';
        findNickInput?.focus();
        return;
      }
      findNickBtn.disabled = true;
      nickResultsEl.innerHTML = '';
      statusEl.style.color = 'var(--jade)';
      statusEl.textContent = `Ищем профиль «${nick}»...`;
      const found = await findProfilesByNickname(nick);
      findNickBtn.disabled = false;

      if (!found.ok) {
        statusEl.style.color = '#B42318';
        statusEl.textContent = 'Не удалось связаться с облаком, проверь интернет';
        return;
      }
      if (!found.items.length) {
        statusEl.style.color = '#B42318';
        statusEl.textContent = `Профиль с именем «${nick}» не найден`;
        return;
      }

      statusEl.textContent = found.items.length === 1
        ? 'Нашли твой профиль! Нажми, чтобы войти:'
        : `Найдено профилей: ${found.items.length}. Выбери свой:`;

      nickResultsEl.innerHTML = found.items.map(item => `
        <button type="button" data-pick-code="${item.code}" class="ghost" style="width:100%;text-align:left;padding:9px 11px;border-radius:10px;background:#fff;border:1.5px solid var(--jade);display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;">
          <div style="min-width:0;">
            <div style="font-size:13px;font-weight:800;color:var(--fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${item.name} · <span style="color:var(--jade);">${item.code}</span></div>
            <div style="font-size:11px;color:var(--muted);">HSK ${item.lvl} · слов в словаре: ${item.wordsCount}${item.dateStr ? ` · был(а) ${item.dateStr}` : ''}</div>
          </div>
          <span style="font-size:12px;font-weight:800;color:var(--jade);white-space:nowrap;">Войти →</span>
        </button>
      `).join('');

      nickResultsEl.querySelectorAll('[data-pick-code]').forEach(btn => {
        btn.onclick = () => {
          const pickedCode = btn.dataset.pickCode;
          codeInput.value = pickedCode.replace(/^GOOSE-/, '');
          handleRestoreCode();
        };
      });
    };
    if (findNickBtn) findNickBtn.onclick = handleFindByNick;
    if (findNickInput) {
      findNickInput.addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleFindByNick();
        }
      });
    }
    startBtn.onclick = handleCreateNew;
    restoreBtn.onclick = handleRestoreCode;
    return true;
  }

  let userStartLvl = Number(safeStorage.getItem('hsk_start_lvl') || 0);
  const savedLvl = Number(safeStorage.getItem('hsk_lvl') || 0);
  const hasRealProgress = Object.keys(srs).length > 0
    || safeStorage.getItem('hsk_settings_visited') === '1';

  if (!userStartLvl && ((savedLvl >= 1 && savedLvl <= 6) || hasRealProgress)) {
    userStartLvl = (savedLvl >= 1 && savedLvl <= 6) ? savedLvl : 1;
  }
  if (userStartLvl >= 1 && userStartLvl <= 6) {
    safeStorage.setItem('hsk_start_lvl', String(userStartLvl));
    if (!safeStorage.getItem('hsk_lvl') || safeStorage.getItem('hsk_lvl') === 'all') {
      safeStorage.setItem('hsk_lvl', String(userStartLvl));
      setSelectedLevel(String(userStartLvl));
    }
  }
  syncUrlState();

  if (!userStartLvl) {
    let pickedLvl = 0;
    app.innerHTML = `
  <section class="hero" style="max-width:420px;margin:0 auto;padding:10px 14px 16px;text-align:center;">
    <div style="width:190px;height:190px;margin:0 auto;display:flex;align-items:center;justify-content:center;">
      <img src="./js/geese/goose_level.jpg" alt="Выбор уровня" onerror="this.style.display='none'" style="max-width:100%;max-height:100%;object-fit:contain;mix-blend-mode:multiply;pointer-events:none;user-select:none;">
    </div>
    <h1 style="margin:10px 0 14px;font-size:26px;font-weight:800;line-height:1.2;text-align:center;">Выбери свой уровень</h1>
    <div class="box" style="text-align:left;margin:0;padding:14px;">
      <div style="font-weight:700;font-size:16px;margin-bottom:10px;text-align:center;">С какого уровня начнём?</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:9px;">
        <button class="ans" data-pick-lvl="1" style="padding:13px 8px;font-size:17px;font-weight:700;text-align:center;">🌱 HSK 1</button>
        <button class="ans" data-pick-lvl="2" style="padding:13px 8px;font-size:17px;font-weight:700;text-align:center;">🌿 HSK 2</button>
        <button class="ans" data-pick-lvl="3" style="padding:13px 8px;font-size:17px;font-weight:700;text-align:center;">🌳 HSK 3</button>
        <button class="ans" data-pick-lvl="4" style="padding:13px 8px;font-size:17px;font-weight:700;text-align:center;">🎋 HSK 4</button>
        <button class="ans" data-pick-lvl="5" style="padding:13px 8px;font-size:17px;font-weight:700;text-align:center;">⛰️ HSK 5</button>
        <button class="ans" data-pick-lvl="6" style="padding:13px 8px;font-size:17px;font-weight:700;text-align:center;">🐉 HSK 6</button>
      </div>
      <label id="prevLvlsWrap" style="display:none;align-items:center;justify-content:space-between;gap:10px;margin-top:12px;padding:10px 12px;border-radius:12px;background:#FAFBF9;border:1px solid var(--border);cursor:pointer;">
        <span style="font-size:13px;font-weight:600;color:var(--fg);line-height:1.3;">Отметить прошлые уровни пройденными</span>
        <span style="position:relative;display:inline-flex;align-items:center;flex-shrink:0;">
          <input type="checkbox" id="markPrevLvlsToggle" style="position:absolute;opacity:0;width:0;height:0;">
          <span style="width:42px;height:24px;border-radius:999px;background:#D5D0C3;transition:background .2s;display:inline-flex;align-items:center;padding:3px;box-sizing:border-box;">
            <span style="width:18px;height:18px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,0.2);transition:transform .2s;transform:translateX(0);"></span>
          </span>
        </span>
      </label>
      <div style="text-align:center;margin-top:12px;padding-top:10px;border-top:1px solid var(--border);">
        <div id="testHintLabel" style="font-size:14px;color:var(--muted);margin-bottom:6px;">Не знаешь свой уровень?</div>
        <button id="startPlacementBtn" type="button" class="ghost" style="width:100%;padding:12px;font-size:15px;font-weight:700;border-color:var(--jade);color:var(--jade);">Пройти тест (18 вопросов)</button>
        <button id="confirmLevelNextBtn" type="button" class="primary" style="display:none;width:100%;padding:13px;font-size:16px;">Дальше →</button>
      </div>
    </div>
    <p id="welcomeLoadStatus" style="font-size:13px;color:var(--jade);font-weight:600;margin-top:8px;"></p>
  </section>`;
    const prevWrap = app.querySelector('#prevLvlsWrap');
    const prevToggle = app.querySelector('#markPrevLvlsToggle');
    const testHintEl = app.querySelector('#testHintLabel');
    const placementBtn = app.querySelector('#startPlacementBtn');
    const nextBtn = app.querySelector('#confirmLevelNextBtn');
    const lvlButtons = app.querySelectorAll('[data-pick-lvl]');
    if (prevToggle) {
      prevToggle.onchange = () => {
        const track = prevToggle.nextElementSibling;
        if (track) {
          track.style.background = prevToggle.checked ? 'var(--jade)' : '#D5D0C3';
          if (track.firstElementChild) track.firstElementChild.style.transform = prevToggle.checked ? 'translateX(18px)' : 'translateX(0)';
        }
      };
    }

    lvlButtons.forEach(btn => {
      btn.onclick = () => {
        const clicked = Number(btn.dataset.pickLvl);
        pickedLvl = (pickedLvl === clicked) ? 0 : clicked;

        lvlButtons.forEach(b => {
          const active = pickedLvl > 0 && Number(b.dataset.pickLvl) === pickedLvl;
          b.style.borderColor = active ? 'var(--jade)' : 'var(--border)';
          b.style.background = active ? '#EDF5F0' : '#FAFBF9';
          b.style.color = active ? 'var(--jade)' : 'var(--fg)';
        });
        if (prevWrap) {
          prevWrap.style.display = pickedLvl > 1 ? 'flex' : 'none';
        }
        if (testHintEl) testHintEl.style.display = pickedLvl ? 'none' : 'block';
        if (placementBtn) placementBtn.style.display = pickedLvl ? 'none' : 'inline-flex';
        if (nextBtn) {
          nextBtn.style.display = pickedLvl ? 'inline-flex' : 'none';
          if (pickedLvl) nextBtn.textContent = `Дальше с HSK ${pickedLvl} →`;
        }
      };
    });

    if (nextBtn) {
      nextBtn.onclick = async () => {
        if (!pickedLvl) return;
        const st = app.querySelector('#welcomeLoadStatus');
        app.querySelectorAll('button').forEach(b => (b.disabled = true));
        await downloadLevelsUpTo(pickedLvl, st);
        if (prevToggle && prevToggle.checked && pickedLvl > 1) {
          const list = (Array.isArray(window.__ALL_WORDS) && window.__ALL_WORDS.length)
            ? window.__ALL_WORDS
            : allWords;
          for (const w of list) {
            if (Number(w.level) < pickedLvl && (!srs[w.id] || srs[w.id].reps < 2)) {
              srs[w.id] = { reps: 2, interval: 6, ef: 2.5, due: Date.now() + 6 * 86400000, autoMarked: true };
            }
          }
          saveSRS(srs);
        }
        safeStorage.setItem('hsk_start_lvl', String(pickedLvl));
        setSelectedLevel(String(pickedLvl));
        setSelectedLesson(0);
        safeStorage.setItem('hsk_lvl', String(pickedLvl));
        safeStorage.setItem('hsk_les', '0');
        syncUrlState();
        home();
      };
    }
    if (placementBtn) {
      placementBtn.onclick = () => {
        location.hash = '#/placement';
      };
    }
    return true;
  }

  const curMood = getTodayMood();
  if (!curMood) {
    const curLvlNum = Number(getSelectedLevel()) || userStartLvl || 1;
    const knownSet = new Set(
      allWords.filter(w => srs[w.id] && srs[w.id].reps >= 1).map(w => w.hanzi)
    );
    const knowsAll = wordsList => wordsList.every(w => knownSet.has(w));

    const MOODS = Array.of(
      {
        id: 'high',
        img: './js/geese/goose_mood_high.jpg',
        ru: 'Готова изучать китайский язык!',
        zh: '我准备好学习汉语了！',
        py: 'Wǒ zhǔnbèi hǎo xuéxí Hànyǔ le!',
        hideHelper: curLvlNum >= 2 || knowsAll(Array.of('我', '准备', '好', '学习', '汉语', '了'))
      },
      {
        id: 'normal',
        img: './js/geese/goose_mood_normal.jpg',
        ru: 'Могу уделить немного времени',
        zh: '我能抽出一点儿时间',
        py: 'Wǒ néng chōuchū yīdiǎnr shíjiān',
        hideHelper: curLvlNum >= 4 || knowsAll(Array.of('我', '能', '抽出', '一点儿', '时间'))
      },
      {
        id: 'tired',
        img: './js/geese/goose_mood_tired.jpg',
        ru: 'Совсем без сил',
        zh: '我好累啊',
        py: 'Wǒ hǎo lèi a',
        hideHelper: curLvlNum >= 3 || knowsAll(Array.of('我', '好', '累', '啊'))
      }
    );

    const moodButtonsHtml = MOODS.map(m => {
      const textHtml = m.hideHelper
        ? `<div style="font-size:19px;font-weight:700;color:var(--fg);line-height:24px;">${m.zh}</div>`
        : `<div style="font-size:18px;font-weight:700;color:var(--fg);line-height:24px;">${m.zh}</div>
           <div style="font-size:13px;color:var(--jade);font-weight:600;margin-top:2px;">${m.py}</div>
           <div style="font-size:14px;color:var(--muted);margin-top:3px;">${m.ru}</div>`;
      return `<button class="ans" data-mood="${m.id}" data-mood-img="${m.img}" data-say-zh="${m.zh.trim()}" style="width:100%;text-align:center;padding:12px 14px;border-radius:14px;">${textHtml}</button>`;
    }).join('');

    app.innerHTML = `
      <section class="hero" style="max-width:420px;margin:0 auto;padding:10px 16px 12px;">
        <div id="moodGooseBox" style="width:200px;height:200px;margin:0 auto 8px;display:flex;align-items:center;justify-content:center;">
          <img id="moodGooseImg" src="./js/geese/goose_mood.jpg" alt="Гусь настроения" style="max-width:100%;max-height:100%;object-fit:contain;mix-blend-mode:multiply;pointer-events:none;user-select:none;">
        </div>
        <h2 style="margin:0 0 4px;font-size:24px;line-height:1.25;text-align:center;">Какой ты сегодня?</h2>
        <p style="margin:0 0 12px;font-size:13px;line-height:1.4;color:var(--muted);text-align:center;">
          Выбирай настроение — так я смогу подобрать твой идеальный <b>план на сегодня</b> (А если оно изменилось? Ты всегда сможешь поменять его в Настройках)
        </p>
        <div class="box" style="margin:0;padding:12px;">
          <div style="display:flex;flex-direction:column;gap:9px;">
            ${moodButtonsHtml}
          </div>
        </div>
      </section>`;

    let moodLocked = false;
    app.querySelectorAll('[data-mood]').forEach(btn => {
      btn.onclick = async () => {
        if (moodLocked) return;
        moodLocked = true;
        setTodayMood(btn.dataset.mood);
        btn.classList.add('ok');
        btn.style.borderColor = 'var(--jade)';
        btn.style.background = '#EDF5F0';

        const gooseImgEl = app.querySelector('#moodGooseImg');
        if (gooseImgEl) gooseImgEl.src = btn.dataset.moodImg;

        const playRes = speak(btn.dataset.sayZh, { rate: 0.95 });
        if (playRes && typeof playRes.then === 'function') {
          await playRes;
        } else {
          await new Promise(r => setTimeout(r, 2000));
        }
        setTimeout(() => home(), 900);
      };
    });
    return true;
  }

  return false;
}
