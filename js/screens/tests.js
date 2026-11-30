import { safeStorage } from '../storage.js?v=13';
import { speak, mountAudioControl } from '../audio.js?v=13';
import { loadLevelData } from '../lesson-engine.js?v=2';
import { loadSRS } from '../srs.js?v=2';
import { renderCard, renderBlitzCard, renderReadCard, renderToneCard } from './card.js?v=70';
import { renderPhraseChoice, renderStoryCard } from './segment.js?v=18';

const PL_FIVE_TONES = Array.of(1, 2, 3, 4, 5);

function getPlToneSvg(toneNum) {
  const common = 'width="26" height="16" viewBox="0 0 28 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;"';
  if (toneNum === 1) return `<svg ${common}><line x1="4" y1="9" x2="24" y2="9"/><polyline points="19,4 24,9 19,14"/></svg>`;
  if (toneNum === 2) return `<svg ${common}><line x1="5" y1="15" x2="23" y2="3"/><polyline points="17,3 23,3 23,9"/></svg>`;
  if (toneNum === 3) return `<svg ${common}><polyline points="4,6 14,15 24,4"/><polyline points="18,4 24,4 24,10"/></svg>`;
  if (toneNum === 4) return `<svg ${common}><line x1="5" y1="3" x2="23" y2="15"/><polyline points="17,15 23,15 23,9"/></svg>`;
  return `<svg width="26" height="16" viewBox="0 0 28 18" fill="currentColor" style="display:inline-block;vertical-align:middle;"><circle cx="14" cy="9" r="3.2"/></svg>`;
}

function getPlToneNumbers(py, hanzi = '') {
  const toneChars = {
    1: 'āēīōūǖĀĒĪŌŪǕ',
    2: 'áéíóúǘÁÉÍÓÚǗ',
    3: 'ǎěǐǒǔǚǍĚǏǑǓǙ',
    4: 'àèìòùǜÀÈÌÒÙǛ'
  };
  const charCount = [...String(hanzi || '').replace(/[^\u4e00-\u9fa5]/g, '')].length;
  const vowelGroups = String(py || '').trim().match(/[a-züvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+/gi) || [];
  const extracted = [];
  for (const part of vowelGroups) {
    const marks = [...part].filter(ch => Object.values(toneChars).some(str => str.includes(ch)));
    if (marks.length > 0) {
      for (const m of marks) {
        for (const [t, chars] of Object.entries(toneChars)) {
          if (chars.includes(m)) { extracted.push(Number(t)); break; }
        }
      }
    } else {
      extracted.push(5);
    }
  }
  if (charCount > 0 && extracted.length < charCount) {
    while (extracted.length < charCount) extracted.push(5);
  }
  return charCount > 0 ? extracted.slice(0, charCount) : extracted;
}

export async function renderPlacementTest(app, ctx) {
  const { downloadLevelsUpTo, setSelectedLevel, setSelectedLesson, home } = ctx;
  app.innerHTML = `<section class="hero" style="max-width:420px;margin:0 auto;padding:56px 16px 20px;text-align:center;">
    <h2 style="margin:0 0 8px;font-size:24px;">Подготовка теста...</h2>
    <p id="plLoad" style="color:var(--muted);margin:0 0 14px;font-size:14px;"></p>
    <div style="width:240px;height:240px;margin:8px auto 0;mix-blend-mode:multiply;">
      <img src="./js/geese/goose_test.jpg" alt="Подготовка теста" style="width:100%;height:100%;object-fit:contain;display:block;">
    </div>
  </section>`;

  try {
    const host = 'raw.' + 'github' + 'usercontent.com';
    const ruUrl = 'https://' + host + '/LiudmilaLV/json_hsk/master/hsk.json';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const [resNew, resRu] = await Promise.all([
      fetch('./hsk.json?v=3'),
      fetch(ruUrl, { signal: ctrl.signal }).catch(() => null)
    ]).finally(() => clearTimeout(timer));
    if (!resNew.ok) throw new Error('HTTP ' + resNew.status);
    const raw = await resNew.json();
    const shortRu = str => {
      const firstMeaning = String(str || '')
        .split(/[,;/()]/)
        .map(s => s.trim())
        .find(Boolean) || '';
      return firstMeaning.split(/\s+/).slice(0, 2).join(' ');
    };
    const ruMap = new Map();
    if (resRu && resRu.ok) {
      try {
        const ruList = await resRu.json();
        ruList.forEach(w => {
          if (w.hanzi && w.translations && Array.isArray(w.translations.rus)) {
            ruMap.set(w.hanzi, {
              ru: shortRu(w.translations.rus.at(0)),
              pinyin: w.pinyin || ''
            });
          }
        });
      } catch {}
    }

    const byLvl = { lvl1: [], lvl2: [], lvl3: [], lvl4: [], lvl5: [], lvl6: [] };
    for (const item of raw) {
      let hanzi = '';
      let lvl = 0;
      let pinyin = '';
      if (item.hanzi && item.level) {
        hanzi = String(item.hanzi).trim();
        lvl = Number(item.level);
        pinyin = String(item.pinyin || '').trim();
      } else {
        const lvls = item.l || item.level || Array.of();
        lvl = Array.of(1, 2, 3, 4, 5, 6).find(n => lvls.includes('n' + n)) || 0;
        const forms = item.f || item.forms || Array.of();
        const form = forms.at(0) || {};
        hanzi = item.s || item.simplified || '';
        const rawI = Array.isArray(form.i) ? form.i.at(0) : form.i;
        pinyin = (typeof rawI === 'string' ? rawI : (rawI && (rawI.y || rawI.pinyin || rawI.p))) || form.p || '';
      }

      const key = 'lvl' + lvl;
      if (!hanzi || !byLvl[key]) continue;
      const found = ruMap.get(hanzi);
      const ru = (found && found.ru && /[а-яё]/i.test(found.ru)) ? found.ru : shortRu(item.ru || '');
      const finalPy = pinyin || (found && found.pinyin) || '';
      if (ru && /[а-яё]/i.test(ru)) {
        byLvl[key].push({ hanzi, pinyin: finalPy, ru, level: lvl });
      }
    }

    const testQueue = [];
    const pickOne = arr => arr.sort(() => Math.random() - 0.5).slice(0, 1);

    for (const lvl of Array.of(1, 2, 3, 4, 5, 6)) {
      const list = byLvl['lvl' + lvl];
      const third = Math.max(1, Math.floor(list.length / 3));
      const audioQ = pickOne(list.slice(0, third)).map(w => ({ ...w, qType: 'audio' }));
      const readQ = pickOne(list.slice(third, third * 2)).map(w => ({ ...w, qType: 'read' }));
      const tonePool = list.slice(third * 2).filter(w => {
        const ch = [...String(w.hanzi).replace(/[^\u4e00-\u9fa5]/g, '')];
        return ch.length >= 1 && getPlToneNumbers(w.pinyin, w.hanzi).length === ch.length;
      });
      const toneSrc = tonePool.length ? tonePool : list.slice(third * 2);
      const toneQ = pickOne(toneSrc).map(w => ({
        ...w,
        qType: getPlToneNumbers(w.pinyin, w.hanzi).length ? 'tone' : 'audio'
      }));
      testQueue.push(...audioQ, ...readQ, ...toneQ);
    }

    const validQueue = testQueue.filter(w => w.ru);
    const allRuPool = Array.from(new Set(
      [...byLvl.lvl1, ...byLvl.lvl2, ...byLvl.lvl3, ...byLvl.lvl4, ...byLvl.lvl5, ...byLvl.lvl6]
        .map(w => w.ru)
        .filter(Boolean)
    ));
    const recentRuShown = [];
    let idx = 0;
    const statsByLvl = {
      lvl1: { ok: 0, readOk: 0, earOk: 0 },
      lvl2: { ok: 0, readOk: 0, earOk: 0 },
      lvl3: { ok: 0, readOk: 0, earOk: 0 },
      lvl4: { ok: 0, readOk: 0, earOk: 0 },
      lvl5: { ok: 0, readOk: 0, earOk: 0 },
      lvl6: { ok: 0, readOk: 0, earOk: 0 }
    };
    function renderQuestion() {
      if (idx >= validQueue.length) {
        let readLvl = 1;
        let earLvl = 1;
        for (const lvl of Array.of(1, 2, 3, 4, 5)) {
          const st = statsByLvl['lvl' + lvl];
          if (st.readOk >= 1 && st.ok >= 1) readLvl = lvl + 1;
          else break;
        }
        for (const lvl of Array.of(1, 2, 3, 4, 5)) {
          const st = statsByLvl['lvl' + lvl];
          if (st.earOk >= 1 && st.ok >= 2) earLvl = lvl + 1;
          else break;
        }
        const detected = Math.max(readLvl, earLvl);
        const totalCorrect = Object.values(statsByLvl).reduce((acc, s) => acc + s.ok, 0);
        const totalQuestions = validQueue.length || 18;
        const earLagsBehind = earLvl < readLvl;

        app.innerHTML = `<section class="hero" style="max-width:420px;margin:0 auto;padding:14px 16px 24px;text-align:center;">
          <div style="width:180px;height:180px;margin:0 auto 6px;display:flex;align-items:center;justify-content:center;">
            <img src="./js/geese/goose_win.jpg" alt="Результат теста" onerror="this.src='./js/geese/goose_level.jpg'" style="max-width:100%;max-height:100%;object-fit:contain;mix-blend-mode:multiply;pointer-events:none;user-select:none;">
          </div>
          <div style="display:inline-block;padding:4px 12px;border-radius:999px;background:#EDF5F0;color:var(--jade);font-size:13px;font-weight:700;margin-bottom:6px;">
            Верно ${totalCorrect} из ${totalQuestions}
          </div>
          <h1 style="margin:0 0 8px;font-size:27px;line-height:1.2;color:var(--fg);">Твой уровень — <span style="color:var(--jade);">HSK ${detected}</span>!</h1>

          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:0 0 10px;">
            <div style="padding:9px 8px;border-radius:12px;background:#EDF5F0;border:1.5px solid #CFE2D7;">
              <div style="font-size:11px;font-weight:700;color:var(--muted);">📖 Чтение и слова</div>
              <div style="font-size:18px;font-weight:800;color:var(--jade);margin-top:2px;">HSK ${readLvl}</div>
            </div>
            <div style="padding:9px 8px;border-radius:12px;background:${earLagsBehind ? '#FFF4E6' : '#EDF5F0'};border:1.5px solid ${earLagsBehind ? '#F3D19E' : '#CFE2D7'};">
              <div style="font-size:11px;font-weight:700;color:var(--muted);">🎧 Слух и тоны</div>
              <div style="font-size:18px;font-weight:800;color:${earLagsBehind ? '#B45309' : 'var(--jade)'};margin-top:2px;">HSK ${earLvl}</div>
            </div>
          </div>

          <p style="margin:0 0 12px;font-size:13px;color:var(--muted);line-height:1.45;">
            ${earLagsBehind
              ? `Мы ставим <b>HSK ${detected}</b> по твоему словарному запасу, чтобы не учить базу с нуля, но автоматически усилим упор на <b>слух и тоны</b>!`
              : 'Отличный баланс чтения, слуха и тонов! Мы подобрали стартовый уровень по твоим ответам.'}
          </p>

          <div class="box" style="margin:0 0 14px;padding:12px;">
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;font-size:13px;">
              ${[1, 2, 3, 4, 5, 6].map(l => {
                const okCnt = statsByLvl['lvl' + l].ok;
                const isRec = l === detected;
                return `<div style="padding:7px 6px;border-radius:10px;border:1px solid ${isRec ? 'var(--jade)' : 'var(--border)'};background:${isRec ? '#EDF5F0' : '#FAFBF9'};">
                  <div style="font-weight:700;color:${isRec ? 'var(--jade)' : 'var(--fg)'};">HSK ${l}</div>
                  <div style="font-size:12px;color:var(--muted);">${okCnt}/3 верно</div>
                </div>`;
              }).join('')}
            </div>
          </div>

          <button id="acceptTestLevelBtn" type="button" class="primary" style="width:100%;padding:14px;font-size:16px;">
            Отлично, выбрать настроение и начать →
          </button>
          <button id="rejectTestLevelBtn" type="button" class="ghost" style="width:100%;margin-top:9px;padding:11px;font-size:14px;font-weight:600;color:var(--muted);">
            Не согласна, выбрать уровень вручную
          </button>
          <p id="plSaveStatus" style="font-size:13px;color:var(--jade);font-weight:600;margin-top:8px;min-height:18px;"></p>
        </section>`;

        const acceptBtn = app.querySelector('#acceptTestLevelBtn');
        const rejectBtn = app.querySelector('#rejectTestLevelBtn');
        const statusEl = app.querySelector('#plSaveStatus');

        acceptBtn.onclick = async () => {
          acceptBtn.disabled = true;
          rejectBtn.disabled = true;
          statusEl.textContent = `Загружаем материалы HSK ${detected}...`;
          await downloadLevelsUpTo(detected, statusEl);
          safeStorage.setItem('hsk_start_lvl', String(detected));
          setSelectedLevel(String(detected));
          setSelectedLesson(0);
          safeStorage.setItem('hsk_lvl', String(detected));
          safeStorage.setItem('hsk_les', '0');
          if (earLagsBehind) {
            try {
              const wk = JSON.parse(safeStorage.getItem('hsk_weakness_v1') || '{}');
              wk.toneErr = (wk.toneErr || 0) + 6;
              wk.audioErr = (wk.audioErr || 0) + 4;
              safeStorage.setItem('hsk_weakness_v1', JSON.stringify(wk));
            } catch {}
          }
          if (typeof ctx.setTodayMood === 'function') ctx.setTodayMood('');
          safeStorage.removeItem('hsk_today_mood');
          history.replaceState(null, '', '#/');
          home();
        };

        rejectBtn.onclick = () => {
          safeStorage.removeItem('hsk_start_lvl');
          safeStorage.removeItem('hsk_lvl');
          safeStorage.removeItem('hsk_today_mood');
          if (ctx.uState) ctx.uState.l = 0;
          setSelectedLevel('');
          history.replaceState(null, '', '#/');
          home();
        };
        return;
      }
      if (recentRuShown.includes(validQueue[idx].ru)) {
        const swapIdx = validQueue.findIndex((item, i) => i > idx && !recentRuShown.includes(item.ru));
        if (swapIdx !== -1) {
          const [picked] = validQueue.splice(swapIdx, 1);
          validQueue.splice(idx, 0, picked);
        }
      }
      const cur = validQueue[idx];
      const qType = cur.qType || 'audio';

      if (qType === 'tone') {
        const targetTones = getPlToneNumbers(cur.pinyin, cur.hanzi);
        const seqKey = seq => seq.join('-');
        const correctKey = seqKey(targetTones);
        const seqPool = new Map([[correctKey, targetTones]]);
        let guard = 0;
        while (seqPool.size < 4 && guard < 120) {
          guard += 1;
          const cand = targetTones.map(() => PL_FIVE_TONES.at(Math.floor(Math.random() * 5)));
          const k = seqKey(cand);
          if (!seqPool.has(k)) seqPool.set(k, cand);
        }
        const toneOptions = Array.from(seqPool.entries()).sort(() => Math.random() - 0.5);

        app.innerHTML = `<div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
            <span style="color:var(--accent);font-weight:800;font-size:15px;letter-spacing:0.5px;text-transform:uppercase;">ОПРЕДЕЛЕНИЕ УРОВНЯ · ТОНЫ</span>
            <span style="color:var(--muted);font-size:13px;font-weight:600;">${idx + 1} / ${validQueue.length}</span>
          </div>
          <div id="plAudioBox" class="card-audio" style="justify-content:center;"></div>
          <div style="text-align:center;font-size:38px;font-weight:800;color:var(--hanzi-color);margin:8px 0 4px;">${cur.hanzi}</div>
          <p class="prompt" style="text-align:center;">Выбери правильные тона услышанного слова</p>
          <div id="plAnswers" class="answers" style="grid-template-columns:1fr 1fr;gap:10px;"></div>
          <button id="plSkip" class="ghost" style="width:100%;margin-top:12px;font-size:15px;font-weight:600;background:#FBF4EA;border-color:#E5CFAF;color:#8A5A1E;">Не знаю</button>
        </div>`;

        let playCnt = 0;
        mountAudioControl(
          app.querySelector('#plAudioBox'),
          () => {
            const rate = playCnt % 2 === 1 ? 0.75 : 1.0;
            playCnt += 1;
            speak(cur.hanzi, { rate });
          },
          { autoPlay: true, showSpeed: false }
        );

        const ansBox = app.querySelector('#plAnswers');
        let locked = false;
        const showCorrect = () => {
          Array.from(ansBox.children).forEach(x => {
            if (x.dataset.seq === correctKey) x.classList.add('ok');
          });
        };

        toneOptions.forEach(([k, seq]) => {
          const b = document.createElement('button');
          b.className = 'answer';
          b.dataset.seq = k;
          b.style.minHeight = '54px';
          b.style.padding = '10px';
          b.style.display = 'flex';
          b.style.alignItems = 'center';
          b.style.justifyContent = 'center';
          b.style.textAlign = 'center';
          b.innerHTML = `<span style="display:inline-flex;align-items:center;justify-content:center;gap:8px;">${seq.map(t => getPlToneSvg(t)).join('')}</span>`;
          b.onclick = () => {
            if (locked) return;
            locked = true;
            const ok = k === correctKey;
            b.classList.add(ok ? 'ok' : 'bad');
            if (!ok) {
              showCorrect();
            } else {
              const st = statsByLvl['lvl' + cur.level];
              st.ok += 1;
              st.earOk += 1;
            }
            idx += 1;
            setTimeout(renderQuestion, 600);
          };
          ansBox.appendChild(b);
        });

        app.querySelector('#plSkip').onclick = () => {
          if (locked) return;
          locked = true;
          showCorrect();
          idx += 1;
          setTimeout(renderQuestion, 750);
        };
        return;
      }

      const freshPool = allRuPool.filter(r => r !== cur.ru && !recentRuShown.includes(r));
      const fallbackPool = allRuPool.filter(r => r !== cur.ru && recentRuShown.includes(r));
      const distractors = [
        ...freshPool.sort(() => Math.random() - 0.5),
        ...fallbackPool.sort(() => Math.random() - 0.5)
      ].slice(0, 3);
      const options = Array.of(cur.ru, ...distractors).sort(() => Math.random() - 0.5);

      options.forEach(r => {
        const pos = recentRuShown.indexOf(r);
        if (pos !== -1) recentRuShown.splice(pos, 1);
        recentRuShown.push(r);
      });
      while (recentRuShown.length > 8) recentRuShown.shift();

      const isRead = qType === 'read';
      app.innerHTML = `<div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;">
          <span style="color:var(--accent);font-weight:800;font-size:15px;letter-spacing:0.5px;text-transform:uppercase;">ОПРЕДЕЛЕНИЕ УРОВНЯ · ${isRead ? 'ЧТЕНИЕ' : 'СЛУХ'}</span>
          <span style="color:var(--muted);font-size:13px;font-weight:600;">${idx + 1} / ${validQueue.length}</span>
        </div>
        ${isRead
          ? `<div style="text-align:center;font-size:48px;font-weight:800;color:var(--hanzi-color);margin:14px 0 8px;line-height:1.15;">${cur.hanzi}</div>`
          : `<div id="plAudioBox" class="card-audio" style="justify-content:center;"></div>`}
        <p class="prompt" style="text-align:center;">${isRead ? 'Выбери перевод иероглифа' : 'Выбери перевод услышанного слова'}</p>
        <div id="plAnswers" class="answers" style="grid-template-columns:1fr 1fr;gap:10px;"></div>
        <button id="plSkip" class="ghost" style="width:100%;margin-top:12px;font-size:15px;font-weight:600;background:#FBF4EA;border-color:#E5CFAF;color:#8A5A1E;">Не знаю</button>
      </div>`;

      if (!isRead) {
        let playCnt = 0;
        mountAudioControl(
          app.querySelector('#plAudioBox'),
          () => {
            const rate = playCnt % 2 === 1 ? 0.75 : 1.0;
            playCnt += 1;
            speak(cur.hanzi, { rate });
          },
          { autoPlay: true, showSpeed: false }
        );
      }

      const ansBox = app.querySelector('#plAnswers');
      let locked = false;
      const showCorrect = () => {
        Array.from(ansBox.children).forEach(x => {
          if (x.textContent.trim() === cur.ru) x.classList.add('ok');
        });
      };
      options.forEach(opt => {
        const b = document.createElement('button');
        b.className = 'answer';
        b.style.fontSize = '16px';
        b.style.padding = '12px 10px';
        b.style.minHeight = '54px';
        b.style.display = 'flex';
        b.style.alignItems = 'center';
        b.style.justifyContent = 'center';
        b.style.textAlign = 'center';
        b.style.lineHeight = '1.25';
        b.textContent = opt;
        b.onclick = () => {
          if (locked) return;
          locked = true;
          const ok = opt === cur.ru;
          b.classList.add(ok ? 'ok' : 'bad');
          if (!ok) {
            showCorrect();
          } else {
            const st = statsByLvl['lvl' + cur.level];
            st.ok += 1;
            if (isRead) st.readOk += 1;
            else st.earOk += 1;
          }
          idx += 1;
          setTimeout(renderQuestion, 600);
        };
        ansBox.appendChild(b);
      });

      app.querySelector('#plSkip').onclick = () => {
        if (locked) return;
        locked = true;
        showCorrect();
        idx += 1;
        setTimeout(renderQuestion, 750);
      };
    }

    renderQuestion();
  } catch (e) {
    app.innerHTML = `<section class="hero"><h2>Не удалось загрузить тест</h2>
      <p style="color:var(--accent);">${e.message}</p>
      <a href="#/" class="cta">Назад</a></section>`;
  }
}

export async function renderLevelUpTest(app, ctx) {
  const { getSelectedLevel, setSelectedLevel, setSelectedLesson, downloadLevelsUpTo, getAllWords } = ctx;
  const curLvl = Number(getSelectedLevel()) || 1;
  const targetLvl = Math.min(6, curLvl + 1);

  app.innerHTML = `<section class="hero" style="max-width:420px;margin:0 auto;padding:32px 16px;text-align:center;">
    <h2 style="margin:0 0 8px;font-size:24px;">Экзамен на HSK ${targetLvl} 🚀</h2>
    <p id="luStatus" style="color:var(--muted);font-size:14px;">Собираем задания со всех уроков HSK ${curLvl}...</p>
  </section>`;

  try {
      const lessonPromises = Array.from({ length: 15 }, (_, idx) => idx + 1).map(num =>
      fetch(`./data/hsk${curLvl}/lesson${num}.json`).then(r => (r.ok ? r.json() : null)).catch(() => null)
    );
    const [curPkg, ...lessonFiles] = await Promise.all([
      loadLevelData(curLvl),
      ...lessonPromises,
      downloadLevelsUpTo(targetLvl, app.querySelector('#luStatus'))
    ]);

    const allWords = getAllWords();
    const srs = loadSRS();
    const shuffleArr = arr => arr.map(v => ({ r: Math.random(), v })).sort((a, b) => a.r - b.r).map(x => x.v);

    const wordsMap = new Map();
    const sentencesPool = [];
    const storiesPool = [];

    const addWords = list => {
      if (!Array.isArray(list)) return;
      for (const w of list) {
        if (w && w.id && /[а-яё]/i.test(w.ru)) {
          wordsMap.set(w.id, { ...w, level: curLvl });
        }
      }
    };

    if (curPkg) {
      addWords(curPkg.words);
      if (Array.isArray(curPkg.sentences)) sentencesPool.push(...curPkg.sentences);
      if (Array.isArray(curPkg.stories)) storiesPool.push(...curPkg.stories);
    }
    for (const lf of lessonFiles) {
      if (!lf) continue;
      addWords(lf.words);
      if (Array.isArray(lf.sentences)) sentencesPool.push(...lf.sentences);
      if (Array.isArray(lf.stories)) storiesPool.push(...lf.stories);
    }

    let levelWords = Array.from(wordsMap.values());
    if (levelWords.length < 12) {
      levelWords = allWords.filter(w => Number(w.level) <= curLvl && /[а-яё]/i.test(w.ru));
    }

    const pickedWords = shuffleArr(levelWords).slice(0, 11);
    const audioWords = pickedWords.slice(0, 3);
    const readWords = pickedWords.slice(3, 6);
    const toneWords = pickedWords.slice(6, 9);
    const blitzWords = pickedWords.slice(9, 11);

    const levelSentences = shuffleArr(sentencesPool).slice(0, 2);
    const levelStories = shuffleArr(storiesPool).slice(0, 1);

    const examSteps = [
      ...audioWords.map(w => ({ kind: 'card', word: w })),
      ...readWords.map(w => ({ kind: 'read', word: w })),
      ...toneWords.map(w => ({ kind: 'tone', word: w })),
      ...blitzWords.map(w => ({ kind: 'blitz', word: w })),
      ...levelSentences.map(s => ({ kind: 'phrase', sentence: s })),
      ...levelStories.map(st => ({ kind: 'story', story: st }))
    ];

    const totalTasks = examSteps.length;
    const passNeed = Math.max(1, Math.ceil(totalTasks * 0.78));
    let idx = 0;
    let score = 0;

    function renderStep() {
      if (idx >= totalTasks) {
        const passed = score >= passNeed;
        if (passed) {
          const prevUnlocked = Number(safeStorage.getItem('hsk_unlocked_lvl') || 1);
          if (targetLvl > prevUnlocked) safeStorage.setItem('hsk_unlocked_lvl', String(targetLvl));
          safeStorage.setItem('hsk_start_lvl', String(targetLvl));
          setSelectedLevel(String(targetLvl));
          setSelectedLesson(0);
          safeStorage.setItem('hsk_lvl', String(targetLvl));
          safeStorage.setItem('hsk_les', '0');
        }
        safeStorage.setItem('hsk_streak', '0');
        app.innerHTML = `<section class="hero" style="max-width:420px;margin:0 auto;padding:24px 16px;text-align:center;">
          <div style="width:190px;height:190px;margin:0 auto 8px;display:flex;align-items:center;justify-content:center;">
            <img src="./js/geese/${passed ? 'goose_win.jpg' : 'goose_level.jpg'}" alt="Итог экзамена" style="max-width:100%;max-height:100%;object-fit:contain;mix-blend-mode:multiply;">
          </div>
          <h1 style="margin:0 0 8px;">${passed ? `Уровень HSK ${targetLvl} открыт! 🎉` : 'Почти получилось! 💪'}</h1>
          <p style="font-size:16px;margin:8px 0;">Верных ответов: <b>${score} из ${totalTasks}</b> (нужно минимум ${passNeed})</p>
          <p style="font-size:14px;color:var(--muted);line-height:1.45;">${passed
            ? `Ты прошёл честный мини-экзамен по всем урокам HSK ${curLvl}! Словарь нового уровня уже загружен.`
            : `Экзамен охватывает все уроки HSK ${curLvl} без подсказок. Потренируйся ещё немного и попробуй снова!`}</p>
          <a href="#/" class="cta" style="margin-top:16px;display:inline-block;padding:13px 22px;text-decoration:none;">Перейти к занятиям</a>
        </section>`;
        return;
      }

      const step = examSteps[idx];
      const stepLabel = `Экзамен · ${idx + 1}/${totalTasks}`;
      const tempSrs = JSON.parse(JSON.stringify(srs));

      const onStepDone = () => {
        if (step.word) {
          const before = srs[step.word.id]?.reps || 0;
          const after = tempSrs[step.word.id]?.reps || 0;
          if (after > before) score += 1;
        } else if (step.sentence) {
          const before = srs[step.sentence.id]?.reps || 0;
          const after = tempSrs[step.sentence.id]?.reps || 0;
          if (after > before) score += 1;
        } else if (step.story) {
          const hadBad = Boolean(app.querySelector('.answer.bad'));
          const hadOk = Boolean(app.querySelector('.answer.ok'));
          if (hadOk && !hadBad) score += 1;
        }
        idx += 1;
        renderStep();
      };

      if (step.kind === 'card') {
        renderCard(app, step.word, tempSrs, onStepDone, { tier: 'hard', label: stepLabel, hideHints: true });
      } else if (step.kind === 'read') {
        renderReadCard(app, step.word, tempSrs, onStepDone, { label: stepLabel, hideHints: true });
      } else if (step.kind === 'tone') {
        renderToneCard(app, step.word, tempSrs, onStepDone, { label: stepLabel, hideHints: true });
      } else if (step.kind === 'blitz') {
        renderBlitzCard(app, step.word, tempSrs, onStepDone, { label: stepLabel, hideHints: true });
      } else if (step.kind === 'phrase') {
        renderPhraseChoice(app, step.sentence, sentencesPool, tempSrs, onStepDone, { isExam: true });
      } else if (step.kind === 'story') {
        renderStoryCard(app, storiesPool, {}, tempSrs, onStepDone, { story: step.story, label: stepLabel, isExam: true });
      }
    }

    renderStep();
  } catch (e) {
    app.innerHTML = `<section class="hero"><h2>Не удалось загрузить экзамен</h2>
      <p style="color:var(--accent);">${e.message}</p>
      <a href="#/" class="cta">Назад</a></section>`;
  }
}
