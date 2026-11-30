import { safeStorage, getSavedEmail } from '../storage.js?v=13';
import { renderOnboarding } from '../screens/onboarding.js?v=20';
import { renderMonthVisitCalendarHtml, getHolidayForDate } from '../screens/stats.js?v=2';
import { speak } from '../audio.js?v=13';
import { immerseText, loadLevelData, getLessonBundle } from '../lesson-engine.js?v=4';
import { getEffectiveDateStr } from './pwa-install.js?v=1';
import { getDaily, getTodayMood, setTodayMood, getDynamicPlan } from './daily-plan.js?v=1';
import { getDailyFortune } from './daily-quote.js?v=1';
import { renderInteractiveSentence, bindInteractiveSentence } from '../screens/exercises/card-shared.js?v=4';

export function renderTodayScreen(ctx) {
  const {
    app, srs, getAllWords, getSelectedLevel, setSelectedLevel,
    getSelectedLesson, setSelectedLesson, getLevelProgress,
    downloadLevelsUpTo, readUrlState, syncUrlState, markTodayVisit, home
  } = ctx;

  const allWords = getAllWords();
  const uState = readUrlState();
  const handled = renderOnboarding(app, {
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
  });
  if (handled) return;

  const userStartLvl = Number(safeStorage.getItem('hsk_start_lvl') || 1);
  const p1 = getLevelProgress(1);
  const p2 = getLevelProgress(2);
  const p3 = getLevelProgress(3);
  const p4 = getLevelProgress(4);
  const p5 = getLevelProgress(5);
  const p6 = getLevelProgress(6);

  const pctMap = { 1: p1, 2: p2, 3: p3, 4: p4, 5: p5, 6: p6 };
  let maxUnlocked = Math.max(
    1,
    Number(safeStorage.getItem('hsk_unlocked_lvl') || 0),
    Number(safeStorage.getItem('hsk_start_lvl') || 1)
  );
  while (maxUnlocked < 6 && (pctMap[maxUnlocked] || 0) >= 80) {
    maxUnlocked += 1;
  }
  safeStorage.setItem('hsk_unlocked_lvl', String(maxUnlocked));

  let selectedLevel = getSelectedLevel();
  if (!selectedLevel || selectedLevel === 'all' || Number(selectedLevel) > maxUnlocked) {
    selectedLevel = String(Math.min(maxUnlocked, userStartLvl || 1));
    setSelectedLevel(selectedLevel);
    safeStorage.setItem('hsk_lvl', selectedLevel);
  }

  const filtered = allWords.filter(w => String(w.level) === String(selectedLevel));

  if (navigator.onLine && !window.__ALL_UNLOCKED_LOADING) {
    const levelsToLoad = [];
    for (let l = 1; l <= maxUnlocked; l++) {
      const cnt = allWords.filter(w => String(w.level) === String(l)).length;
      if (cnt <= 25) levelsToLoad.push(l);
    }
    if (levelsToLoad.length > 0) {
      window.__ALL_UNLOCKED_LOADING = true;
      Promise.all(levelsToLoad.map(l => loadLevelData(l).catch(() => null)))
        .then(pkgs => {
          window.__ALL_UNLOCKED_LOADING = false;
          let added = false;
          const titlesMap = (window.__LESSON_TITLES = window.__LESSON_TITLES || {});
          for (const pkg of pkgs) {
            if (!pkg) continue;
            const k = String(pkg.level);
            titlesMap[k] = titlesMap[k] || {};
            if (Array.isArray(pkg.lessons)) {
              pkg.lessons.forEach(les => {
                if (les && les.id && les.title) titlesMap[k][les.id] = les.title;
              });
            }
            if (Array.isArray(pkg.words)) {
              for (const w of pkg.words) {
                if (!allWords.some(x => x.id === w.id)) {
                  allWords.push(w);
                  added = true;
                }
              }
            }
          }
          if (added) {
            window.__ALL_WORDS = allWords;
            if (!location.hash.replace(/^#\/?/, '').split('?').at(0)) home();
          }
        })
        .catch(() => { window.__ALL_UNLOCKED_LOADING = false; });
    }
  }
  const stepSize = 16;
  const maxExplicitLesson = filtered.reduce((m, w) => Math.max(m, Number(w.lesson) || 0), 0);
  const titleCache = (window.__LESSON_TITLES = window.__LESSON_TITLES || {});
  const curLvlKey = String(selectedLevel);
  titleCache[curLvlKey] = titleCache[curLvlKey] || {};
  const cachedTitlesCount = Object.keys(titleCache[curLvlKey]).length;

  const lessonCount = Math.max(
    maxExplicitLesson,
    cachedTitlesCount,
    Math.max(1, Math.ceil(filtered.length / stepSize))
  );

  let selectedLesson = getSelectedLesson();
  if (selectedLesson >= lessonCount) {
    selectedLesson = 0;
    setSelectedLesson(0);
  }

    const knownHanziSet = new Set(
    allWords.filter(w => w.hanzi && srs[w.id] && srs[w.id].reps >= 1).map(w => w.hanzi)
  );
  const isWordKnown = w => Boolean((srs[w.id] && srs[w.id].reps >= 1) || (w.hanzi && knownHanziSet.has(w.hanzi)));
  const getLessonPct = idx => {
    const explicit = filtered.filter(w => Number(w.lesson) === idx + 1);
    const slice = explicit.length ? explicit : filtered.slice(idx * stepSize, (idx + 1) * stepSize);
    if (!slice.length) return 0;
    const known = slice.filter(isWordKnown).length;
    return Math.round((known / slice.length) * 100);
  };

  let lessonAutoBanner = '';
  if (getLessonPct(selectedLesson) >= 100) {
    const allIndices = Array.from({ length: lessonCount }, (_, i) => i);
    const nextAfter = allIndices.find(i => i > selectedLesson && getLessonPct(i) < 100);
    const nextUnfinished = nextAfter !== undefined ? nextAfter : allIndices.find(i => getLessonPct(i) < 100);
    if (nextUnfinished !== undefined && nextUnfinished !== selectedLesson) {
      const finishedNum = selectedLesson + 1;
      selectedLesson = nextUnfinished;
      setSelectedLesson(selectedLesson);
      safeStorage.setItem('hsk_les', String(selectedLesson));
      lessonAutoBanner = `<div style="margin:6px auto 0;padding:8px 12px;border-radius:10px;background:#EDF5F0;border:1px solid #B7DEC6;font-size:13px;font-weight:600;color:var(--jade);max-width:420px;">🎉 Урок ${finishedNum} пройден на 100%! Открыли следующий — <b>Урок ${selectedLesson + 1}</b></div>`;
    }
  }

  const lessonOptions = Array.from({ length: lessonCount }, (_, idx) => {
    const pct = getLessonPct(idx);
    const sel = idx === selectedLesson ? 'selected' : '';
    const title = titleCache[curLvlKey][idx + 1] || `Урок ${idx + 1}`;
    return `<option value="${idx}" ${sel}>${title} — ${pct}%</option>`;
  }).join('');

  const visitedDays = typeof markTodayVisit === 'function' ? markTodayVisit() : [];
  const nowObj = new Date();
  const ymPrefix = `${nowObj.getFullYear()}-${String(nowObj.getMonth() + 1).padStart(2, '0')}-`;
  const daysInCurMonth = new Date(nowObj.getFullYear(), nowObj.getMonth() + 1, 0).getDate();
  const monthVisitsCount = visitedDays.filter(dayStr => String(dayStr).startsWith(ymPrefix)).length;
  const d = getDaily();
  const curMood = getTodayMood();
  const curLvlNum = Number(selectedLevel) || 1;
  const plan = getDynamicPlan(getLessonPct(selectedLesson));
  const examDateStr = safeStorage.getItem('hsk_exam_date') || '';
  let examBannerHtml = '';
  if (examDateStr) {
    const todayZero = new Date();
    todayZero.setHours(0, 0, 0, 0);
    const examZero = new Date(examDateStr + 'T00:00:00');
    const daysLeft = Math.ceil((examZero - todayZero) / 86400000);
    if (daysLeft > 0) {
      const lvlPool = allWords.filter(w => String(w.level) === String(selectedLevel));
      const remWords = lvlPool.filter(w => (srs[w.id]?.reps || 0) < 1).length;
      const examMinWords = Math.min(80, Math.max(8, Math.ceil(remWords / daysLeft)));
      plan.tasks.forEach(t => {
        if (t.id === 'words') {
          t.goal = curMood === 'tired' ? examMinWords : Math.max(t.goal, examMinWords);
        }
      });
      const finalWordsGoal = plan.tasks.find(t => t.id === 'words')?.goal || examMinWords;
      examBannerHtml = `<div style="margin:6px auto 0;padding:6px 12px;border-radius:10px;background:#FFF4E6;border:1px solid #F3D19E;color:#8A4B08;font-size:13px;font-weight:700;display:inline-block;">🎯 До экзамена: ${daysLeft} дн. · минимум ${examMinWords} сл./день (сегодня: ${finalWordsGoal})</div>`;
    } else if (daysLeft === 0) {
      examBannerHtml = `<div style="margin:6px auto 0;padding:6px 12px;border-radius:10px;background:#EDF5F0;border:1px solid var(--jade);color:var(--jade);font-size:13px;font-weight:700;display:inline-block;">🎉 Экзамен уже сегодня! Удачи, ты справишься!</div>`;
    }
  }
  const taskButtons = plan.tasks.map((t, idx) => {
    const doneCount = d[t.id] || 0;
    const isDone = doneCount >= t.goal;
    const cleanTitle = immerseText(t.title.replace(/^\d+\.\s*/, ''), srs);
    const numBadge = isDone
      ? `<span style="width:26px;height:26px;border-radius:50%;background:var(--jade);color:#fff;display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;flex-shrink:0;">✓</span>`
      : `<span style="width:26px;height:26px;border-radius:50%;background:#EDF5F0;color:var(--jade);display:inline-flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;flex-shrink:0;">${idx + 1}</span>`;
    const todayColor = isDone ? 'var(--jade)' : (doneCount > 0 ? 'var(--beak)' : 'var(--fg)');
    return `
      <button class="ans" data-mode="${t.id}" style="display:grid;grid-template-columns:1fr 56px 56px;align-items:center;gap:6px;padding:12px 14px;border-color:${isDone ? 'var(--jade)' : ''};background:${isDone ? '#F4FAF6' : ''};">
        <span style="display:flex;align-items:center;gap:10px;font-size:15px;font-weight:600;color:var(--fg);text-align:left;line-height:1.25;">
          ${numBadge}
          <span>${cleanTitle}</span>
        </span>
        <span style="text-align:center;font-size:16px;font-weight:700;color:${todayColor};">${doneCount}</span>
        <span style="text-align:center;font-size:15px;font-weight:600;color:var(--muted);">${t.goal}</span>
      </button>`;
  }).join('');

  let hardCount = 0;
  try {
    const hArr = JSON.parse(safeStorage.getItem('hsk_hard_words_v1') || '[]');
    if (Array.isArray(hArr)) hardCount = hArr.filter(id => allWords.some(w => w.id === id)).length;
  } catch {}
  const mistakesBtnHtml = hardCount > 0
    ? `<button class="ans" data-mode="mistakes" style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-color:#F3D19E;background:#FFF8EB;margin-top:2px;">
         <span style="display:flex;align-items:center;gap:10px;font-size:15px;font-weight:700;color:#B45309;">
           <span style="width:26px;height:26px;border-radius:50%;background:#FDE68A;color:#92400E;display:inline-flex;align-items:center;justify-content:center;font-size:13px;">🔁</span>
           <span>Работа над ошибками</span>
         </span>
         <span style="font-size:15px;font-weight:800;color:#B45309;padding-right:8px;">${hardCount}</span>
       </button>`
    : '';

  const hr = new Date().getHours();
  const isPlanDoneToday = plan.tasks.every(t => (d[t.id] || 0) >= t.goal);
  const nextLessonIdx = Math.min(lessonCount - 1, Number(selectedLesson) + 1);
  const hasNextLesson = nextLessonIdx > Number(selectedLesson);
  const allDoneBannerHtml = isPlanDoneToday
    ? `<div class="box" style="margin:6px auto 10px;padding:12px;background:#EDF5F0;border:1.5px solid var(--jade);text-align:center;">
         <div style="font-size:16px;font-weight:800;color:var(--jade);margin-bottom:4px;">🎉 На сегодня всё выполнено!</div>
         <div style="font-size:13px;color:var(--muted);margin-bottom:${hasNextLesson ? '10px' : '0'};">План на день закрыт. Можно закрепить ошибки или открыть следующий урок:</div>
         ${hasNextLesson ? `<button class="btn primary" id="nextLessonQuickBtn" style="width:100%;padding:10px 14px;font-size:14px;">Урок ${nextLessonIdx + 1} →</button>` : ''}
       </div>`
    : '';

  const surpriseKey = `hsk_surprise_hr_${getEffectiveDateStr()}`;
  let surpriseHr = Number(safeStorage.getItem(surpriseKey));
  if (!surpriseHr) {
    const daySlots = Array.of(10, 11, 14, 15, 16, 17, 18, 19, 20);
    surpriseHr = daySlots.at(Math.floor(Math.random() * daySlots.length));
    safeStorage.setItem(surpriseKey, String(surpriseHr));
  }

  let gooseImg = './js/geese/goose.jpg';
  if (isPlanDoneToday) gooseImg = './js/geese/goose_plan_done.gif';
  else if (hr >= 6 && hr < 10) gooseImg = './js/geese/goose_morning.jpg';
  else if (hr >= 12 && hr < 14) gooseImg = './js/geese/goose_lunch.jpg';
  else if (hr >= 21 || hr < 6) gooseImg = './js/geese/goose_night.jpg';
  else if (hr === surpriseHr || curMood === 'tired') gooseImg = './js/geese/goose_bonsai.jpg';
  const todayHoliday = getHolidayForDate();
  const fallbackGooseImg = gooseImg;
  if (todayHoliday && !isPlanDoneToday) {
    gooseImg = `./js/geese/goose_${todayHoliday.id}.jpg`;
  }
  const streak = Number(safeStorage.getItem('hsk_streak') || 0);
  const nextLvl = curLvlNum + 1;
  const canLevelUp = streak >= 10 && curLvlNum < 6;
  const levelUpBanner = canLevelUp
    ? `<div class="box" style="width:100%;max-width:420px;margin:12px auto 0;background:#FFF8E7;border-color:#F59E0B;text-align:left;padding:12px;">
         <div style="font-weight:700;font-size:14px;color:#B45309;">🔥 Отличная серия: ${streak} верных ответов подряд!</div>
         <div style="font-size:13px;color:var(--fg);margin:4px 0 8px;">Хочешь пройти быстрый тест из 10 слов, чтобы досрочно открыть <b>HSK ${nextLvl}</b>?</div>
         <a href="#/levelup" class="cta" style="padding:8px 14px;font-size:13px;display:inline-block;">🚀 Проверить и открыть HSK ${nextLvl}</a>
       </div>`
    : '';

  const offlineBadgeHtml = !navigator.onLine
    ? `<div style="margin:0 auto 6px;padding:5px 12px;border-radius:999px;background:#FFF4E6;border:1px solid #F3D19E;display:inline-block;font-size:12px;font-weight:700;color:#8A4B08;">📴 Офлайн-режим: прогресс сохраняется на телефоне</div>`
    : '';

  const settingsHintHtml = (!examBannerHtml && !safeStorage.getItem('hsk_settings_visited'))
    ? `<div style="margin:8px auto 0;padding:7px 12px;border-radius:10px;background:#F3EFE4;font-size:12px;color:var(--muted);max-width:420px;">Хочешь поменять уровень, звук или напоминания? Загляни в <a href="#/settings" style="color:var(--jade);font-weight:700;">Настройки</a></div>`
    : '';
  const fortuneHanzi = getDailyFortune(selectedLevel);
  const fortuneBubbleHtml = `
    <style>
      #fortuneHanziLine {
        width: 100%;
        max-width: 100%;
        font-size: 18px !important;
        line-height: 1.5 !important;
      }
    </style>
    <div style="position:relative;width:100%;max-width:360px;margin:14px auto 4px;padding:12px 42px 12px 14px;background:#FFFDF7;border:1.5px solid #E6DEC8;border-radius:18px;box-shadow:0 3px 10px rgba(0,0,0,0.03);text-align:center;box-sizing:border-box;">
      <button id="fortuneSpeakBtn" type="button" title="Послушать предсказание" style="position:absolute;top:8px;right:8px;width:28px;height:28px;border-radius:50%;border:1px solid var(--border);background:#EDF5F0;color:var(--jade);font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0;z-index:2;">🔊</button>
      <div id="fortuneHanziLine" style="font-weight:800;color:var(--hanzi-color);">
        ${renderInteractiveSentence(fortuneHanzi)}
      </div>
      <div style="position:absolute;bottom:-8px;left:50%;transform:translateX(-50%) rotate(45deg);width:14px;height:14px;background:#FFFDF7;border-right:1.5px solid #E6DEC8;border-bottom:1.5px solid #E6DEC8;"></div>
    </div>`;

  app.innerHTML = `
    <section class="hero">
      ${offlineBadgeHtml}
      <div class="controls" style="display:flex;justify-content:center;align-items:center;gap:6px;flex-wrap:wrap;margin:2px auto 6px;">
        <select id="lvlSel" style="width:auto;min-width:118px;max-width:146px;padding:8px 8px;font-size:14px;text-align:center;">
          ${Array.of(1, 2, 3, 4, 5, 6).map(lvl => {
            const locked = lvl > maxUnlocked;
            return `<option value="${lvl}" ${selectedLevel === String(lvl) ? 'selected' : ''} ${locked ? 'disabled' : ''}>${locked ? '🔒 ' : ''}HSK ${lvl} (${pctMap[lvl]}%)</option>`;
          }).join('')}
        </select>
        <select id="lesSel" style="width:auto;min-width:118px;max-width:180px;padding:8px 8px;font-size:14px;text-align:center;">${lessonOptions}</select>
        <button id="openCalendarBtn" type="button" class="ghost" title="Календарь посещений" style="padding:8px 10px;font-size:13px;font-weight:700;border-color:var(--jade);color:var(--jade);background:#EDF5F0;white-space:nowrap;">📅 ${monthVisitsCount}/${daysInCurMonth}</button>
      </div>
      <div id="homeCalendarModal" style="display:none;max-width:420px;margin:6px auto 4px;">
        ${typeof markTodayVisit === 'function' ? renderMonthVisitCalendarHtml(markTodayVisit) : ''}
      </div>
      ${levelUpBanner}
      ${lessonAutoBanner}
      <div style="width:100%;max-width:420px;margin:6px auto 0;display:flex;flex-direction:column;gap:8px;">
        ${allDoneBannerHtml}
        <div style="display:grid;grid-template-columns:1fr 56px 56px;align-items:baseline;gap:6px;margin-top:4px;padding:0 14px;">
          <span style="font-size:14px;font-weight:700;color:var(--fg);text-align:left;">План на сегодня:</span>
          <span style="font-size:11px;font-weight:600;color:var(--muted);text-align:center;">Сегодня</span>
          <span style="font-size:11px;font-weight:600;color:var(--muted);text-align:center;">Норма</span>
        </div>
        ${taskButtons}
        ${mistakesBtnHtml}
      </div>
      ${examBannerHtml}
      ${settingsHintHtml}
      ${fortuneBubbleHtml}
      <div style="width:100%;max-width:240px;margin:10px auto 0;text-align:center;">
        <img src="${gooseImg}" onerror="this.onerror=null;this.src='${fallbackGooseImg}';" alt="Гусь-помощник" style="width:100%;height:auto;mix-blend-mode:multiply;pointer-events:none;user-select:none;display:block;">
      </div>
    </section>`;

  const calBtn = app.querySelector('#openCalendarBtn');
  const calModal = app.querySelector('#homeCalendarModal');
  if (calBtn && calModal) {
    calBtn.onclick = () => {
      calModal.style.display = calModal.style.display === 'none' ? 'block' : 'none';
    };
  }
  const fortuneLine = app.querySelector('#fortuneHanziLine');
  if (fortuneLine) bindInteractiveSentence(fortuneLine, allWords);
  const fortuneSpeakBtn = app.querySelector('#fortuneSpeakBtn');
  if (fortuneSpeakBtn) {
    fortuneSpeakBtn.onclick = () => speak(fortuneHanzi, { rate: 0.9, instant: true });
  }
  app.querySelectorAll('[data-hol-say]').forEach(btn => {
    btn.onclick = () => speak(btn.dataset.holSay, { rate: 0.9, instant: true });
  });
  app.querySelector('#lvlSel').onchange = async e => {
    setSelectedLevel(e.target.value);
    setSelectedLesson(0);
    safeStorage.setItem('hsk_lvl', e.target.value);
    safeStorage.setItem('hsk_start_lvl', e.target.value);
    safeStorage.setItem('hsk_les', '0');
    history.replaceState(null, '', '#/');
    await downloadLevelsUpTo(Number(e.target.value) || 1).catch(() => {});
    home();
  };

  app.querySelector('#lesSel').onchange = e => {
    setSelectedLesson(+e.target.value);
    safeStorage.setItem('hsk_les', String(+e.target.value));
    history.replaceState(null, '', '#/');
    home();
  };

  const nextLesBtn = app.querySelector('#nextLessonQuickBtn');
  if (nextLesBtn) nextLesBtn.onclick = () => {
    setSelectedLesson(nextLessonIdx);
    safeStorage.setItem('hsk_les', String(nextLessonIdx));
    history.replaceState(null, '', '#/');
    home();
  };

  app.querySelectorAll('[data-mode]').forEach(btn => {
    btn.onclick = () => {
      location.hash = '#/' + btn.dataset.mode;
    };
  });

  if (navigator.onLine) {
    const prefetchNearby = () => {
      const curIdx = Number(selectedLesson) || 0;
      const nearby = [curIdx, curIdx + 1, curIdx + 2, curIdx - 1].filter(i => i >= 0 && i < lessonCount);
      nearby.forEach(i => { getLessonBundle(Number(selectedLevel) || 1, i).catch(() => {}); });
    };
    if ('requestIdleCallback' in window) {
      requestIdleCallback(prefetchNearby, { timeout: 2000 });
    } else {
      setTimeout(prefetchNearby, 1200);
    }
  }
}
