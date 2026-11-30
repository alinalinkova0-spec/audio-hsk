import { safeStorage } from '../storage.js?v=13';
import { saveSRS } from '../srs.js?v=2';
import { renderCard, renderBlitzCard, renderReadCard, renderToneCard } from '../screens/card.js?v=70';
import { renderPhraseChoice, renderStoryCard } from '../screens/segment.js?v=18';
import { stopAudio } from '../audio.js?v=13';
import { getLessonBundle, buildLessonSteps } from '../lesson-engine.js?v=4';
import { getDaily, addDaily, getDynamicPlan } from './daily-plan.js?v=1';

export async function runTrainingMode(mode, extraRun, ctx) {
  const { app, srs, getSelectedLevel, getSelectedLesson, getAllWords, getLevelProgress, setLastMode, home } = ctx;
  setLastMode(mode);
  safeStorage.setItem('hsk_mode', mode);
  const curLvl = Number(getSelectedLevel()) || 1;
  const bundle = await getLessonBundle(curLvl, getSelectedLesson());
  const knownCount = bundle.words.filter(w => srs[w.id] && srs[w.id].reps >= 1).length;
  const lessonPct = bundle.words.length ? Math.round((knownCount / bundle.words.length) * 100) : 0;
  const planNow = getDynamicPlan(lessonPct);
  const examDateStr = safeStorage.getItem('hsk_exam_date') || '';
  if (examDateStr) {
    const todayZero = new Date();
    todayZero.setHours(0, 0, 0, 0);
    const examZero = new Date(examDateStr + 'T00:00:00');
    const daysLeft = Math.ceil((examZero - todayZero) / 86400000);
    if (daysLeft > 0) {
      const lvlPool = getAllWords().filter(w => String(w.level) === String(curLvl));
      const remWords = lvlPool.filter(w => (srs[w.id]?.reps || 0) < 1).length;
      const examMinWords = Math.min(80, Math.max(8, Math.ceil(remWords / daysLeft)));
      const d = new Date();
      const moodKey = `hsk_mood_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const curMood = safeStorage.getItem(moodKey) || 'normal';
      planNow.tasks.forEach(t => {
        if (t.id === 'words') {
          t.goal = curMood === 'tired' ? examMinWords : Math.max(t.goal, examMinWords);
        }
      });
    }
  }
  const dStart = getDaily();
  const taskObj = planNow.tasks.find(t => t.id === mode);
  const taskGoal = taskObj ? taskObj.goal : (mode === 'words' ? 15 : mode === 'blitz' ? 12 : mode === 'stories' ? 2 : 5);
  const doneBefore = dStart[mode] || 0;
  const remainingForPlan = (extraRun || doneBefore >= taskGoal) ? taskGoal : Math.max(1, taskGoal - doneBefore);
  const steps = buildLessonSteps(mode, bundle, srs, remainingForPlan);
  if (!steps.length) {
    home();
    return;
  }
  let i = 0;

  function renderTaskFinishScreen() {
    if (mode === 'mistakes') {
      let remHard = 0;
      try {
        const hArr = JSON.parse(safeStorage.getItem('hsk_hard_words_v1') || '[]');
        if (Array.isArray(hArr)) remHard = hArr.filter(id => getAllWords().some(w => w.id === id)).length;
      } catch {}
      app.innerHTML = `<section class="hero" style="max-width:420px;margin:0 auto;padding:24px 16px;">
        <div style="width:100%;max-width:210px;margin:0 auto;">
          <img src="./js/geese/goose_win.jpg" alt="Ошибки отработаны" onerror="this.style.display='none'" style="width:100%;height:auto;mix-blend-mode:multiply;pointer-events:none;display:block;">
        </div>
        <h1 style="margin-top:10px;color:var(--jade);font-size:24px;">${remHard === 0 ? 'Все ошибки отработаны! 🎉' : 'Сессия завершена! ✓'}</h1>
        <p style="color:var(--muted);margin-top:6px;font-size:15px;">${remHard === 0 ? 'Список трудных слов полностью очищен.' : `Осталось разобрать трудных слов: <b>${remHard}</b>.`}</p>
        <div style="display:flex;flex-direction:column;gap:10px;max-width:340px;margin:18px auto 0;">
          ${remHard > 0 ? `<button id="goMoreBtn" type="button" class="primary" style="width:100%;padding:13px;">Продолжить разбор (${remHard})</button>` : ''}
          <button id="goMenuBtn" type="button" class="ghost" style="width:100%;padding:12px;">Вернуться в меню</button>
        </div>
      </section>`;
      const moreBtn = app.querySelector('#goMoreBtn');
      if (moreBtn) moreBtn.onclick = () => { stopAudio(); runTrainingMode('mistakes', true, ctx); };
      const menuBtn = app.querySelector('#goMenuBtn');
      if (menuBtn) menuBtn.onclick = () => {
        stopAudio();
        history.replaceState(null, '', '#/');
        home();
      };
      return;
    }

    const freshPlan = getDynamicPlan(lessonPct);
    const dNow = getDaily();
    const actualDoneCount = Math.max(dNow[mode] || 0, doneBefore + steps.length);
    const allTasksDone = freshPlan.tasks.every(t => {
      const val = t.id === mode ? actualDoneCount : (dNow[t.id] || 0);
      return val >= t.goal;
    });
    const curIdx = freshPlan.tasks.findIndex(t => t.id === mode);
    const nextSequential = curIdx >= 0 && curIdx + 1 < freshPlan.tasks.length
      ? freshPlan.tasks[curIdx + 1]
      : freshPlan.tasks.find(t => t.id !== mode && (dNow[t.id] || 0) < t.goal);

    if (allTasksDone && !extraRun) {
      app.innerHTML = `<section class="hero" style="max-width:420px;margin:0 auto;padding:24px 16px;">
        <div style="width:100%;max-width:240px;margin:0 auto;">
          <img src="./js/geese/goose_plan_done.gif" alt="План на сегодня выполнен" onerror="this.style.display='none'" style="width:100%;height:auto;mix-blend-mode:multiply;pointer-events:none;display:block;">
        </div>
        <h1 style="margin-top:12px;color:var(--jade);font-size:24px;">На сегодня всё выполнено! 🎉</h1>
        <p style="color:var(--muted);margin-top:6px;font-size:15px;">Весь твой план на день закрыт! Хочешь позаниматься ещё?</p>
        <div style="display:flex;flex-direction:column;gap:10px;max-width:340px;margin:18px auto 0;">
          ${nextSequential ? `<button id="goNextTaskBtn" type="button" class="cta" style="width:100%;margin:0;border:none;cursor:pointer;padding:13px;font-weight:700;">Перейти к следующему заданию →</button>` : ''}
          <button id="goMoreBtn" type="button" class="ghost" style="width:100%;margin:0;cursor:pointer;padding:12px;font-weight:700;border-color:var(--jade);color:var(--jade);background:#F3F9F5;">Сделать ещё +${taskGoal}</button>
          <button id="goMenuBtn" type="button" class="ghost" style="width:100%;padding:12px;color:var(--muted);">Вернуться в меню</button>
        </div>
      </section>`;
    } else {
      const nextLabel = nextSequential
        ? `Перейти к следующему заданию (${nextSequential.title.replace(/^\d+\.\s*/, '')}) →`
        : 'Перейти к следующему заданию →';
      app.innerHTML = `<section class="hero" style="max-width:420px;margin:0 auto;padding:24px 16px;">
        <div style="width:100%;max-width:210px;margin:0 auto;">
          <img src="./js/geese/goose_win.jpg" alt="Задание выполнено" onerror="this.style.display='none'" style="width:100%;height:auto;mix-blend-mode:multiply;">
        </div>
        <h1 style="margin-top:10px;color:var(--jade);font-size:24px;">Норма задания выполнена! ✓</h1>
        <p style="color:var(--muted);margin-top:6px;font-size:15px;">Выполнено по плану: <b>${actualDoneCount} / ${taskGoal}</b>. Что делаем дальше?</p>
        <div style="display:flex;flex-direction:column;gap:10px;max-width:340px;margin:18px auto 0;">
          ${nextSequential ? `<button id="goNextTaskBtn" type="button" class="cta" style="width:100%;margin:0;border:none;cursor:pointer;padding:13px;font-weight:700;">${nextLabel}</button>` : ''}
          <button id="goMoreBtn" type="button" class="ghost" style="width:100%;margin:0;cursor:pointer;padding:12px;font-weight:700;border-color:var(--jade);color:var(--jade);background:#F3F9F5;">Сделать ещё +${taskGoal}</button>
          <button id="goMenuBtn" type="button" class="ghost" style="width:100%;padding:12px;color:var(--muted);">Вернуться в меню</button>
        </div>
      </section>`;
    }

    const moreBtn = app.querySelector('#goMoreBtn');
    if (moreBtn) {
      moreBtn.onclick = () => {
        stopAudio();
        runTrainingMode(mode, true, ctx);
      };
    }
    const nextBtn = app.querySelector('#goNextTaskBtn');
    if (nextBtn && nextSequential) {
      nextBtn.onclick = () => {
        stopAudio();
        if (location.hash === '#/' + nextSequential.id) {
          runTrainingMode(nextSequential.id, false, ctx);
        } else {
          location.hash = '#/' + nextSequential.id;
        }
      };
    }
    const menuBtn = app.querySelector('#goMenuBtn');
    if (menuBtn) {
      menuBtn.onclick = () => {
        stopAudio();
        history.replaceState(null, '', '#/');
        home();
      };
    }
  }

  function next() {
    if (i > 0 && mode !== 'mistakes') {
      addDaily(mode, 1);
      saveSRS(srs);
    }
    if (i >= steps.length) {
      renderTaskFinishScreen();
      return;
    }
    const st = steps[i++];
    if (st.type === 'card') renderCard(app, st.word, srs, next, st.meta);
    else if (st.type === 'read') renderReadCard(app, st.word, srs, next, st.meta);
    else if (st.type === 'tone') renderToneCard(app, st.word, srs, next, st.meta);
    else if (st.type === 'blitz') renderBlitzCard(app, st.word, srs, next, st.meta);
    else if (st.type === 'story') renderStoryCard(app, st.pool || bundle.stories, { p1: getLevelProgress(1), p2: getLevelProgress(2), p3: getLevelProgress(3) }, srs, next, { story: st.story, label: `Урок ${bundle.lessonNum}` });
    else renderPhraseChoice(app, st.sentence, st.pool || bundle.sentences, srs, next);
  }
  next();
}
