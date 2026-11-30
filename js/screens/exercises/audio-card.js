import { safeStorage } from '../../storage.js?v=13';
import { speak, mountAudioControl } from '../../audio.js?v=13';
import { review, saveSRS } from '../../srs.js';
import {
  shuffle,
  knowsWord,
  stripTones,
  recordWeakness,
  markHardWord,
  unmarkHardWord,
  renderInteractiveHanzi,
  bindInteractiveHanzi,
  renderReportFlag,
  markWordsShown,
  isRecentlyShown
} from './card-shared.js?v=1';

function pickDistractors(word, all) {
  const others = all.filter(w => w.id !== word.id && w.hanzi !== word.hanzi);
  const freshFirst = list => {
    const fresh = shuffle(list.filter(w => !isRecentlyShown(w)));
    const stale = shuffle(list.filter(w => isRecentlyShown(w)));
    return [...fresh, ...stale];
  };
  const wLen = [...word.hanzi].length;
  const wBase = stripTones(word.pinyin);
  const firstSyl = String(word.pinyin || '').trim().split(/\s+/).at(0) || '';
  const firstSylBase = stripTones(firstSyl);
  const wChars = [...word.hanzi];
  const wFirstChar = wChars.at(0);
  const wLastChar = wChars.at(wLen - 1);

  const sameLen = others.filter(w => [...w.hanzi].length === wLen);

  const homophones = sameLen.filter(w => wBase && stripTones(w.pinyin) === wBase);

  const closeTwins = sameLen.filter(w => {
    if (homophones.includes(w)) return false;
    const b = stripTones(w.pinyin);
    const sameFirstSyl = firstSylBase.length >= 2 && b.startsWith(firstSylBase);
    const sameChar = w.hanzi.includes(wFirstChar) || w.hanzi.includes(wLastChar);
    return sameFirstSyl || sameChar;
  });

  const sameInitial = sameLen.filter(w => {
    if (homophones.includes(w) || closeTwins.includes(w)) return false;
    const b = stripTones(w.pinyin);
    return wBase && b && b.at(0) === wBase.at(0);
  });

  const combined = [
    ...freshFirst(homophones),
    ...freshFirst(closeTwins),
    ...freshFirst(sameInitial),
    ...freshFirst(sameLen),
    ...freshFirst(others)
  ];

  const unique = [];
  const seen = new Set([word.hanzi]);
  for (const item of combined) {
    if (!seen.has(item.hanzi)) {
      seen.add(item.hanzi);
      unique.push(item);
    }
    if (unique.length === 3) break;
  }
  return unique;
}

export function renderCard(root, word, srsState, onDone, meta = {}) {
  const all = window.__ALL_WORDS || [];
  const tier = meta.tier || 'medium';
  const stepLabel = meta.label || '';
  const knowsFullIdk = knowsWord(srsState, all, '我')
    && (knowsWord(srsState, all, '不知道') || (knowsWord(srsState, all, '不') && knowsWord(srsState, all, '知道')))
    && knowsWord(srsState, all, '这个')
    && knowsWord(srsState, all, '词');
  const idkLabel = knowsFullIdk ? '我不知道这个词' : 'Я не знаю этого слова';
  const tierColors = { easy: '#1E7E5E', medium: '#B45309', hard: '#C83E37' };
  const tierNames = {
    easy: 'Разминка',
    medium: 'Средний',
    hard: 'Сложный (тоны и ловушки)'
  };

  root.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;font-size:13px;">
        <span style="color:${tierColors[tier]};font-weight:600;">${tierNames[tier]}</span>
        <span style="color:var(--muted);">${stepLabel}</span>
      </div>
      <div style="min-height:110px;display:flex;align-items:center;justify-content:center;">
        <div id="wordAudioBox" class="card-audio" style="width:100%;"></div>
      </div>
      <p class="task-prompt">Какое слово прозвучало?</p>
      <div class="answers" id="answers" style="grid-template-columns:1fr 1fr;gap:10px;"></div>
      <button id="idkBtn" type="button" class="ghost idk-btn">${idkLabel}</button>
      <div class="reveal" id="reveal" hidden>
        <div class="hanzi" id="hanzi"></div>
        <div class="grades" style="margin-top:14px;"></div>
      </div>
    </div>`;

  const answerEl = root.querySelector('#answers');
  const idkBtn = root.querySelector('#idkBtn');
  const reveal = root.querySelector('#reveal');
  let wordPlayCount = 0;
  const wordAudioBox = root.querySelector('#wordAudioBox');
    const audioCtrl = mountAudioControl(
    wordAudioBox,
    () => {
      const rate = wordPlayCount % 2 === 1 ? 0.75 : 1.0;
      wordPlayCount += 1;
      speak(word.hanzi, { rate, audio: word.audio });
    },
    { autoPlay: true, showSpeed: false }
  );
  let done = false;
  function openReveal(ok, wrongOption = null, viaIdk = false) {
    done = true;
    if (idkBtn) idkBtn.style.display = 'none';
    if (viaIdk && answerEl) answerEl.style.display = 'none';
    const prevStreak = Number(safeStorage.getItem('hsk_streak') || 0);
    safeStorage.setItem('hsk_streak', ok ? String(prevStreak + 1) : '0');
    if (!ok) {
      recordWeakness(word.id, 'audioErr');
      markHardWord(word.id);
    } else if (meta.clearHardOnOk) {
      unmarkHardWord(word.id);
    }
    review(srsState, word.id, ok ? 2 : 0);
    saveSRS(srsState);
    speak(word.hanzi, { rate: audioCtrl.getRate(), audio: word.audio });
    const wrongHint = (!ok && !viaIdk && wrongOption)
      ? `<div style="font-size:15px;color:#C83E37;margin-top:10px;font-family:'Inter',system-ui,sans-serif;letter-spacing:normal;">Твой выбор: <b>${wrongOption.hanzi}</b>${wrongOption.pinyin ? ` (${wrongOption.pinyin})` : ''}${wrongOption.ru ? ` — ${wrongOption.ru}` : ''}</div>`
      : '';
    reveal.hidden = false;
    reveal.querySelector('#hanzi').innerHTML = `
      ${renderInteractiveHanzi(word.hanzi)}
      <div class="task-meaning-box" style="font-family:'Inter',system-ui,sans-serif;letter-spacing:normal;">
        ${word.pinyin ? `<div class="task-meaning-pinyin">${word.pinyin}</div>` : ''}
        ${word.ru ? `<div class="task-meaning-ru">${word.ru}</div>` : ''}
      </div>
      ${wrongHint}
      <div id="optPreview" style="font-size:13px;color:var(--jade);margin-top:6px;font-family:'Inter',system-ui,sans-serif;letter-spacing:normal;"></div>
    `;
    bindInteractiveHanzi(reveal, all, audioCtrl.getRate());
    const gradesEl = reveal.querySelector('.grades');
    if (gradesEl) {
      gradesEl.style.display = 'block';
      gradesEl.innerHTML = `<button id="cardNextBtn" class="primary" style="width:100%;padding:13px;font-size:16px;">Дальше →</button>`;
      const nextBtn = gradesEl.querySelector('#cardNextBtn');
      if (nextBtn) nextBtn.onclick = onDone;
    }
    renderReportFlag(reveal, word);
  }

  if (idkBtn) {
    idkBtn.onclick = () => {
      if (done) return;
      Array.from(answerEl.children).forEach(b => {
        if (b.dataset.hanzi === word.hanzi) b.classList.add('ok');
      });
      openReveal(false, null, true);
    };
  }

  const fallbackExtras = Array.of(
    { id: 'x1', hanzi: '学习', pinyin: 'xuéxí', ru: 'учиться' },
    { id: 'x2', hanzi: '联系', pinyin: 'liánxì', ru: 'связываться' },
    { id: 'x3', hanzi: '练习', pinyin: 'liànxí', ru: 'тренироваться' }
  );
  const pool = all.length >= 4 ? all : [...all, ...fallbackExtras];
const distractors = pickDistractors(word, pool);
  const opts = shuffle(Array.of(word, ...distractors));
  markWordsShown(opts);

  opts.forEach(o => {
    const b = document.createElement('button');
    b.className = 'answer';
    b.style.fontSize = '28px';
    b.style.textAlign = 'center';
    b.style.minHeight = '58px';
    b.style.display = 'flex';
    b.style.alignItems = 'center';
    b.style.justifyContent = 'center';
    b.textContent = o.hanzi;
    b.dataset.hanzi = o.hanzi;
    b.onclick = () => {
      if (done) {
        speak(o.hanzi, { rate: audioCtrl.getRate(), instant: true });
        const previewEl = reveal.querySelector('#optPreview');
        if (previewEl) {
          previewEl.textContent = `Прослушано: ${o.hanzi}${o.pinyin ? ` (${o.pinyin})` : ''}${o.ru ? ` — ${o.ru}` : ''}`;
        }
        return;
      }
      const ok = o.id === word.id;
      b.classList.add(ok ? 'ok' : 'bad');
      Array.from(answerEl.children).forEach(btnItem => {
        if (!ok && btnItem.dataset.hanzi === word.hanzi) btnItem.classList.add('ok');
        const txt = btnItem.dataset.hanzi || btnItem.textContent;
        btnItem.innerHTML = `<span class="ans-audio-row"><span>${txt}</span><span style="font-size:16px;opacity:0.78;display:inline-flex;align-items:center;">🔊</span></span>`;
      });
      openReveal(ok, o, false);
    };
    answerEl.appendChild(b);
  });
}
