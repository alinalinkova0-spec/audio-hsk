import { safeStorage } from '../storage.js?v=13';
import { speak, speakDialog, mountAudioControl } from '../audio.js?v=13';
import { review, saveSRS } from '../srs.js';
const textDictCache = new Map();
let dictFetchPromise = null;
async function preloadWordsForText(text) {
  const cleanText = String(text || '');
  if (!cleanText) return;
  for (const w of (window.__ALL_WORDS || [])) {
    if (w.hanzi && cleanText.includes(w.hanzi)) textDictCache.set(w.hanzi, w);
  }
  const hasMissing = [...cleanText].some(ch => /[\u4e00-\u9fa5]/.test(ch) && !textDictCache.has(ch));
  if (!hasMissing) return;
  try {
    if (!dictFetchPromise) {
      dictFetchPromise = fetch('./hsk.json').then(r => (r.ok ? r.json() : []));
    }
    const all = await dictFetchPromise;
    if (Array.isArray(all)) {
      for (const w of all) {
        if (w.hanzi && cleanText.includes(w.hanzi)) {
          textDictCache.set(w.hanzi, { hanzi: w.hanzi, pinyin: w.pinyin, ru: w.ru });
        }
      }
    }
  } catch (_) {}
}

function makeClickableHanzi(text) {
  for (const w of (window.__ALL_WORDS || [])) {
    if (w.hanzi && !textDictCache.has(w.hanzi) && String(text || '').includes(w.hanzi)) {
      textDictCache.set(w.hanzi, w);
    }
  }
  if (!textDictCache.size) return text;
  const keys = Array.from(textDictCache.keys()).sort((a, b) => [...b].length - [...a].length);
  const chars = [...String(text || '')];
  let out = '';
  let idx = 0;
  while (idx < chars.length) {
    let matched = null;
    for (const k of keys) {
      const kLen = [...k].length;
      if (chars.slice(idx, idx + kLen).join('') === k) {
        matched = textDictCache.get(k);
        idx += kLen;
        break;
      }
    }
    if (matched) {
      const safePinyin = String(matched.pinyin || '').replace(/"/g, '&quot;');
      const safeRu = String(matched.ru || '').replace(/"/g, '&quot;');
      out += `<span class="hz-tap" data-hz="${matched.hanzi}" data-py="${safePinyin}" data-ru="${safeRu}" style="color:var(--hanzi-color);border-bottom:1.5px dashed var(--pinyin-color);cursor:pointer;padding:0 1px;border-radius:4px;">${matched.hanzi}</span>`;
    } else {
      out += chars[idx];
      idx += 1;
    }
  }
  return out;
}

function bindHanziTaps(container) {
  let popup = container.querySelector('#hzPopup');
  if (!popup) {
    popup = document.createElement('div');
    popup.id = 'hzPopup';
    popup.style.cssText = 'display:none;margin-top:8px;padding:8px 12px;background:#FFFDF9;border:1.5px solid var(--jade);border-radius:12px;font-size:14px;color:var(--ru-color);box-shadow:0 2px 8px rgba(0,0,0,0.06);';
    container.appendChild(popup);
  }
  container.querySelectorAll('.hz-tap').forEach(el => {
    el.onclick = () => {
      const hz = el.dataset.hz;
      const py = el.dataset.py;
      const ru = el.dataset.ru;
      speak(hz, { rate: 0.9 });
      popup.style.display = 'block';
      popup.innerHTML = `🔊 <b style="font-size:17px;color:var(--hanzi-color);">${hz}</b> <span style="color:var(--pinyin-color);font-weight:600;">${py}</span> — <b style="color:var(--ru-color);">${ru}</b>`;
    };
  });
}

function canShowChinese(text, srsState) {
  const allWords = window.__ALL_WORDS || [];
  if (!allWords.length || !srsState) return false;
  const known = allWords.filter(w => srsState[w.id] && srsState[w.id].reps >= 1 && text.includes(w.hanzi));
  if (!known.length) return false;
  const chars = String(text || '').replace(/[^\u4e00-\u9fa5]/g, '');
  if (!chars.length) return false;
  const covered = known.reduce((acc, w) => acc + w.hanzi.length, 0);
  return (covered / chars.length) >= 0.55;
}
let lastPhraseOptions = new Set();

export function renderPhraseChoice(root, s, allSentences, srsState, onDone) {
  preloadWordsForText(s.hanzi);
  const knowsPhrase = canShowChinese(s.hanzi, srsState);
  const useZhMode = Boolean(
    knowsPhrase &&
    s.zh_options &&
    s.zh_options.correct &&
    Array.isArray(s.zh_options.wrong) &&
    s.zh_options.wrong.length >= 3
  );

  let options = [];
  let correctText = '';

  if (useZhMode) {
    correctText = s.zh_options.correct;
    const wrongZh = s.zh_options.wrong.slice(0, 3);
    options = [correctText, ...wrongZh].sort(() => Math.random() - 0.5);
  } else if (Array.isArray(s.distractors) && s.distractors.length >= 3) {
    correctText = s.ru;
    const wrongRu = s.distractors.slice(0, 3);
    options = [correctText, ...wrongRu].sort(() => Math.random() - 0.5);
   } else {
    correctText = s.ru;
    const targetLen = String(s.ru || '').length;
    const targetWords = new Set(
      String(s.ru || '').toLowerCase().replace(/[^а-яёa-z0-9\s]/gi, '').split(/\s+/).filter(w => w.length >= 3)
    );
    const candidates = allSentences.filter(x => x.id !== s.id && x.ru && x.ru !== s.ru);
    const scored = candidates
      .map(x => {
        const lenDiff = Math.abs(String(x.ru).length - targetLen);
        const words = String(x.ru).toLowerCase().replace(/[^а-яёa-z0-9\s]/gi, '').split(/\s+/);
        const shared = words.filter(w => targetWords.has(w)).length;
        const recentPenalty = lastPhraseOptions.has(x.ru) ? 40 : 0;
        const score = lenDiff - shared * 12 + recentPenalty + Math.random() * 6;
        return { ru: x.ru, score };
      })
      .sort((a, b) => a.score - b.score);
    const pickedWrong = [];
    for (const item of scored) {
      if (!pickedWrong.includes(item.ru)) pickedWrong.push(item.ru);
      if (pickedWrong.length === 3) break;
    }
    options = [correctText, ...pickedWrong].sort(() => Math.random() - 0.5);
  }
  lastPhraseOptions = new Set(options);
  const promptText = useZhMode
    ? 'Прослушай фразу и выбери подходящий ответ на китайском'
    : 'Прослушай фразу и выбери перевод';
  root.innerHTML = `
    <div class="card">
      <div id="phraseAudioBox" class="card-audio"></div>
      <p class="task-prompt">${promptText}</p>
      <div id="listenFirstWrap" style="text-align:center;margin:8px 0 4px;">
        <button id="showOptionsBtn" type="button" class="ghost" style="padding:9px 16px;font-size:14px;font-weight:700;">Показать варианты →</button>
      </div>
      <div id="answers" class="answers" style="display:none;grid-template-columns:1fr;"></div>
      <button id="phraseIdkBtn" type="button" class="ghost idk-btn" style="display:none;">Я не знаю</button>
      <div id="reveal" class="reveal" hidden>
        <div id="phraseText" style="font-size:21px;font-weight:700;color:var(--hanzi-color);"></div>
        <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-top:10px;">
          ${s.pinyin ? '<button id="togglePhrasePyBtn" type="button" class="ghost" style="padding:6px 12px;font-size:13px;font-weight:700;">Пиньинь</button>' : ''}
          <button id="togglePhraseRuBtn" type="button" class="ghost" style="padding:6px 12px;font-size:13px;font-weight:700;">Перевод</button>
        </div>
        <div id="phraseExtraBox" style="margin-top:8px;text-align:center;">
          <div id="phrasePyVal" style="display:none;font-size:15px;font-weight:600;color:var(--pinyin-color);"></div>
          <div id="phraseRuVal" style="display:none;font-size:15px;color:var(--ru-color);margin-top:3px;"></div>
        </div>
        <button id="again" class="ghost" style="margin-top:10px;">↻ Прослушать ещё раз</button>
        <button id="nextPhraseBtn" class="cta" style="margin-top:10px;width:100%;border:none;cursor:pointer;padding:12px;">Дальше →</button>
      </div>
    </div>`;

  const listenFirstWrap = root.querySelector('#listenFirstWrap');
  const showOptionsBtn = root.querySelector('#showOptionsBtn');
  const answerEl = root.querySelector('#answers');
  const reveal = root.querySelector('#reveal');
  const phraseTextEl = root.querySelector('#phraseText');
  const idkBtn = root.querySelector('#phraseIdkBtn');
  let optionsRevealed = false;
  function revealOptions() {
    if (optionsRevealed) return;
    optionsRevealed = true;
    if (listenFirstWrap) listenFirstWrap.style.display = 'none';
    if (answerEl) answerEl.style.display = 'grid';
    if (idkBtn && !done) idkBtn.style.display = 'inline-flex';
  }
  if (showOptionsBtn) showOptionsBtn.onclick = revealOptions;
  const fallbackMs = Math.max(2500, Math.min(9000, [...String(s.hanzi || '')].length * 360 + 800));
  const revealTimer = setTimeout(revealOptions, fallbackMs);
  const audioCtrl = mountAudioControl(
    root.querySelector('#phraseAudioBox'),
    r => {
      const p = speak(s.hanzi, { rate: r, audio: s.audio });
      if (p && typeof p.then === 'function') {
        p.then(() => {
          clearTimeout(revealTimer);
          setTimeout(revealOptions, 250);
        }).catch(() => {});
      }
      return p;
    },
    { autoPlay: true }
  );
  let done = false;
  function finishPhrase(ok, viaIdk = false) {
    if (done) return;
    done = true;
    clearTimeout(revealTimer);
    revealOptions();
    if (idkBtn) idkBtn.style.display = 'none';
    if (viaIdk && answerEl) answerEl.style.display = 'none';
    const prevStreak = Number(safeStorage.getItem('hsk_streak') || 0);
    safeStorage.setItem('hsk_streak', ok ? String(prevStreak + 1) : '0');

    reveal.hidden = false;
    phraseTextEl.innerHTML = `<div>${makeClickableHanzi(s.hanzi)}</div>`;
    bindHanziTaps(reveal);

    const pyBtn = reveal.querySelector('#togglePhrasePyBtn');
    const ruBtn = reveal.querySelector('#togglePhraseRuBtn');
    const pyVal = reveal.querySelector('#phrasePyVal');
    const ruVal = reveal.querySelector('#phraseRuVal');

    if (pyBtn && pyVal) {
      pyVal.textContent = s.pinyin || '';
      pyBtn.onclick = () => {
        const opened = pyVal.style.display === 'block';
        pyVal.style.display = opened ? 'none' : 'block';
        pyBtn.style.background = !opened ? '#EDF5F0' : '';
        pyBtn.style.borderColor = !opened ? 'var(--jade)' : '';
        pyBtn.style.color = !opened ? 'var(--jade)' : '';
      };
    }

    if (ruBtn && ruVal) {
      ruVal.textContent = s.ru || '';
      ruBtn.onclick = () => {
        const opened = ruVal.style.display === 'block';
        ruVal.style.display = opened ? 'none' : 'block';
        ruBtn.style.background = !opened ? '#EDF5F0' : '';
        ruBtn.style.borderColor = !opened ? 'var(--jade)' : '';
        ruBtn.style.color = !opened ? 'var(--jade)' : '';
      };
    }

    if (srsState) {
      review(srsState, s.id, ok ? 2 : 0);
      saveSRS(srsState);
    }
    speak(s.hanzi, { rate: audioCtrl.getRate(), audio: s.audio });
  }

  if (idkBtn) {
    idkBtn.onclick = () => {
      if (done) return;
      Array.from(answerEl.children).forEach(x => {
        if (x.textContent === correctText) x.classList.add('ok');
      });
      finishPhrase(false, true);
    };
  }

  options.forEach(optText => {
    const b = document.createElement('button');
    b.className = 'answer';
    b.style.fontSize = useZhMode ? '18px' : '16px';
    b.style.padding = '13px 14px';
    b.textContent = optText;
    b.onclick = () => {
      if (done) return;
      const ok = optText === correctText;
      b.classList.add(ok ? 'ok' : 'bad');
      if (!ok) {
        Array.from(answerEl.children).forEach(x => {
          if (x.textContent === correctText) x.classList.add('ok');
        });
      }
      finishPhrase(ok, false);
    };
    answerEl.appendChild(b);
  });

  root.querySelector('#again').onclick = () => speak(s.hanzi, { rate: audioCtrl.getRate(), audio: s.audio });
  root.querySelector('#nextPhraseBtn').onclick = onDone;
}   
export function renderStoryCard(root, storiesList, progressMap, srsState, onDone, meta = {}) {
  const userLvl = Number(safeStorage.getItem('hsk_lvl') || safeStorage.getItem('hsk_start_lvl') || 1);
  let curKind = safeStorage.getItem('hsk_story_kind') || 'all';
  if (!Array.of('all', 'dialogue', 'text').includes(curKind)) curKind = 'all';
  const fixedItem = meta && meta.story ? meta.story : null;
  function render() {
    let item = fixedItem;
    if (!item) {
      let lvlPool = storiesList.filter(x => {
        const firstLvl = Number(String(x.level).split('-').at(0)) || 1;
        return firstLvl <= userLvl;
      });
      if (!lvlPool.length) lvlPool = storiesList;
      let pool = curKind === 'all' ? lvlPool : lvlPool.filter(x => x.kind === curKind);
      if (!pool.length) pool = lvlPool;

      item = pool.at(Math.floor(Math.random() * pool.length));
    }
    const fullStoryText = (item.lines || []).map(l => l.hanzi).join(' ');
    preloadWordsForText(fullStoryText);
    const headerBadge = fixedItem
      ? `<span style="font-size:13px;font-weight:700;color:var(--jade);">${meta.label || `Урок ${fixedItem.lesson || 1}`}</span>
         <span style="font-size:12px;font-weight:600;color:var(--muted);">${item.kind === 'dialogue' ? '💬 Диалог' : '📖 Мини-текст'}</span>`
      : `<span style="font-size:13px;font-weight:700;color:var(--jade);">Уровень: HSK ${userLvl}</span>
         <select id="storyKind" style="padding:8px 12px;border-radius:12px;border:1.5px solid var(--border);background:var(--card);color:var(--fg);font-size:13px;font-weight:600;">
           <option value="all" ${curKind === 'all' ? 'selected' : ''}>📚 Всё вместе</option>
           <option value="dialogue" ${curKind === 'dialogue' ? 'selected' : ''}>💬 Диалоги</option>
           <option value="text" ${curKind === 'text' ? 'selected' : ''}>📖 Тексты</option>
         </select>`;

    root.innerHTML = `
      <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;">
        ${headerBadge}
      </div>
        <div id="storyAudioBox" class="card-audio"></div>
        <div id="storyListenFirstWrap" style="text-align:center;margin:12px 0 4px;">
          <div style="font-size:13px;color:var(--muted);margin-bottom:8px;">Сначала прослушай весь текст до конца…</div>
          <button id="storyShowOptionsBtn" type="button" class="ghost" style="padding:9px 16px;font-size:14px;font-weight:700;">Показать вопрос и варианты →</button>
        </div>
        <div id="storyQuestionBlock" style="display:none;">
          <p class="prompt" style="font-weight:700;font-size:17px;margin-top:14px;">${item.question}</p>
          <div id="answers" class="answers" style="grid-template-columns:1fr;"></div>
          <button id="storyIdkBtn" type="button" class="ghost idk-btn">Я не знаю</button>
        </div>
        <div id="reveal" class="reveal" hidden>
          <div id="storyTranscript" style="text-align:left;background:#F7F2E7;padding:12px;border-radius:14px;font-size:15px;line-height:1.55;"></div>
          <button id="again" class="ghost" style="margin-top:10px;">↻ Прослушать ещё раз</button>
          <button id="nextStory" class="cta" style="margin-top:10px;width:100%;border:none;cursor:pointer;padding:12px;">Дальше →</button>
        </div>
      </div>`;
    const storyListenWrap = root.querySelector('#storyListenFirstWrap');
    const storyShowBtn = root.querySelector('#storyShowOptionsBtn');
    const storyQBlock = root.querySelector('#storyQuestionBlock');
    let storyOptionsRevealed = false;
    function revealStoryOptions() {
      if (storyOptionsRevealed) return;
      storyOptionsRevealed = true;
      if (storyListenWrap) storyListenWrap.style.display = 'none';
      if (storyQBlock) storyQBlock.style.display = 'block';
    }
    if (storyShowBtn) storyShowBtn.onclick = revealStoryOptions;
    const totalChars = [...String(fullStoryText || '')].length;
    const storyFallbackMs = Math.max(4000, Math.min(25000, totalChars * 340 + 1500));
    const storyRevealTimer = setTimeout(revealStoryOptions, storyFallbackMs);
    const audioCtrl = mountAudioControl(
      root.querySelector('#storyAudioBox'),
      r => {
        const payload = item.lines.map(l => ({ speaker: l.speaker, text: l.hanzi }));
        const p = speakDialog(payload, { rate: r, audio: item.audio });
        if (p && typeof p.then === 'function') {
          p.then(() => {
            clearTimeout(storyRevealTimer);
            setTimeout(revealStoryOptions, 300);
          }).catch(() => {});
        }
        return p;
      },
      { autoPlay: true }
    );
    const kindSel = root.querySelector('#storyKind');
    if (kindSel) kindSel.onchange = e => {
      curKind = e.target.value;
      safeStorage.setItem('hsk_story_kind', curKind);
      render();
    };

    const answerEl = root.querySelector('#answers');
    const idkBtn = root.querySelector('#storyIdkBtn');
    const reveal = root.querySelector('#reveal');
    let done = false;
    function finishStory(ok, clickedBtn = null) {
      if (done) return;
      done = true;
      if (idkBtn) idkBtn.style.display = 'none';
      clearTimeout(storyRevealTimer);
      revealStoryOptions();
      if (clickedBtn) clickedBtn.classList.add(ok ? 'ok' : 'bad');
      if (!ok) {
        const rightBtn = Array.from(answerEl.children).at(item.correct);
        if (rightBtn) rightBtn.classList.add('ok');
      }
            let showRuLines = false;
      const linesHtml = item.lines.map((l, lineIdx) => {
        const prefix = item.kind === 'dialogue' ? `<b style="color:var(--hanzi-color);">${l.speaker}:</b> ` : '';
        return `<div style="margin-bottom:10px;display:flex;align-items:flex-start;justify-content:space-between;gap:8px;">
          <div style="flex:1;min-width:0;">
            <div style="font-size:18px;font-weight:600;color:var(--hanzi-color);">${prefix}${makeClickableHanzi(l.hanzi)}</div>
            <div class="story-line-ru" style="display:none;font-size:14px;color:var(--ru-color);margin-top:3px;">${l.ru}</div>
          </div>
          <button type="button" class="ghost say-line-btn" data-line-idx="${lineIdx}" title="Прослушать фразу" style="padding:5px 9px;font-size:14px;flex-shrink:0;">🔊</button>
        </div>`;
      }).join('');

      reveal.hidden = false;
      const transcriptBox = reveal.querySelector('#storyTranscript');
      transcriptBox.innerHTML = `
        <div style="display:flex;justify-content:flex-end;margin-bottom:8px;">
          <button type="button" id="toggleStoryRuBtn" class="ghost" style="padding:5px 12px;font-size:13px;font-weight:700;">Перевод</button>
        </div>
        ${linesHtml}
      `;
      const toggleRuBtn = transcriptBox.querySelector('#toggleStoryRuBtn');
      if (toggleRuBtn) {
        toggleRuBtn.onclick = () => {
          showRuLines = !showRuLines;
          toggleRuBtn.style.background = showRuLines ? '#EDF5F0' : '';
          toggleRuBtn.style.borderColor = showRuLines ? 'var(--jade)' : '';
          toggleRuBtn.style.color = showRuLines ? 'var(--jade)' : '';
          transcriptBox.querySelectorAll('.story-line-ru').forEach(el => {
            el.style.display = showRuLines ? 'block' : 'none';
          });
        };
      }
      bindHanziTaps(transcriptBox);
      transcriptBox.querySelectorAll('.say-line-btn').forEach(btnLine => {
        btnLine.onclick = () => {
          const lineObj = item.lines[Number(btnLine.dataset.lineIdx)];
          if (lineObj) speak(lineObj.hanzi, { rate: 0.9, instant: true });
        };
      });
      reveal.querySelector('#again').onclick = () => audioCtrl.replay();
      reveal.querySelector('#nextStory').onclick = onDone;
    }
    if (idkBtn) idkBtn.onclick = () => finishStory(false, null);
    item.options.forEach((optText, idx) => {
      const btn = document.createElement('button');
      btn.className = 'answer';
      btn.style.fontSize = '16px';
      btn.style.padding = '14px';
      btn.textContent = optText;
      btn.onclick = () => finishStory(idx === item.correct, btn);
      answerEl.appendChild(btn);
    });
  }
  render();
}
