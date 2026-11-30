import { speak, mountAudioControl } from '../../audio.js?v=13';
import { review, saveSRS } from '../../srs.js';
import {
  shuffle,
  markHardWord,
  renderReportFlag,
  markWordsShown,
  isRecentlyShown
} from './card-shared.js?v=1';

export function renderBlitzCard(root, word, srsState, onDone, meta = {}) {
  const all = window.__ALL_WORDS || [];
  const LIMIT_MS = 3500;
  const mainRu = str => String(str || '').split(/[,;/]/).at(0).trim();
  const isRu = str => /[а-яё]/i.test(str) && !String(str).includes('MYMEMORY');
  let validPool = all.filter(
    w => w.id !== word.id && isRu(w.ru) && mainRu(w.ru) && mainRu(w.ru) !== mainRu(word.ru)
  );
  if (validPool.length < 3) {
    validPool = all.filter(
      w => w.id !== word.id && mainRu(w.ru) && mainRu(w.ru) !== mainRu(word.ru)
    );
  }
  const freshPool = [...shuffle(validPool.filter(w => !isRecentlyShown(w))), ...shuffle(validPool.filter(w => isRecentlyShown(w)))];
  const others = freshPool.slice(0, 3);
  const opts = shuffle(Array.of(word, ...others));
  markWordsShown(opts);

  root.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;font-size:13px;">
        <span style="color:#fbbf24;font-weight:600;">⚡ Молния (3.5 сек)</span>
        <span style="color:var(--muted);">${meta.label || ''}</span>
      </div>
      <div style="width:100%;height:6px;background:rgba(0,0,0,0.08);border-radius:4px;overflow:hidden;margin-bottom:14px;">
        <div id="timerBar" style="width:100%;height:100%;background:#fbbf24;transition:width ${LIMIT_MS}ms linear;"></div>
      </div>
      <div id="blitzAudioBox" class="card-audio"></div>
      <p class="task-prompt">Быстро нажми перевод!</p>
      <div class="answers" id="answers" style="grid-template-columns:1fr;"></div>
      <button id="blitzIdkBtn" type="button" class="ghost idk-btn">Я не знаю</button>
      <div id="blitzInfo" style="text-align:center;margin-top:12px;min-height:24px;font-size:16px;"></div>
    </div>`;
  const answerEl = root.querySelector('#answers');
  const infoEl = root.querySelector('#blitzInfo');
  const bar = root.querySelector('#timerBar');
  const idkBtn = root.querySelector('#blitzIdkBtn');
  let done = false;

  function finish(ok, btn, timeout) {
    if (done || !document.body.contains(answerEl)) return;
    done = true;
    clearInterval(tick);
    if (idkBtn) idkBtn.style.display = 'none';
    if (btn) btn.classList.add(ok ? 'ok' : 'bad');
    if (!ok) {
      markHardWord(word.id);
      Array.from(answerEl.children).forEach(b => {
        if (b.textContent === mainRu(word.ru)) b.classList.add('ok');
      });
    }
    infoEl.innerHTML = `${timeout ? '<span style="color:#f87171;">Время вышло! </span>' : ''}<b>${word.hanzi}</b> (${word.pinyin}) — ${word.ru}`;
    review(srsState, word.id, ok ? 2 : 0);
    saveSRS(srsState);
    if (ok) {
      setTimeout(onDone, 650);
    } else {
      const nextWrap = document.createElement('div');
      nextWrap.style.marginTop = '12px';
      nextWrap.innerHTML = `<button id="blitzNext" class="primary" style="width:100%;">Дальше →</button>`;
      infoEl.appendChild(nextWrap);
      nextWrap.querySelector('#blitzNext').onclick = onDone;
      renderReportFlag(infoEl, word);
    }
  }

  opts.forEach(o => {
    const b = document.createElement('button');
    b.className = 'answer';
    b.style.fontSize = '17px';
    b.style.padding = '13px';
    b.textContent = mainRu(o.ru);
    b.onclick = () => finish(o.id === word.id, b, false);
    answerEl.appendChild(b);
  });

  if (idkBtn) idkBtn.onclick = () => finish(false, null, false);

  let blitzPlayCount = 0;
  const blitzAudioBox = root.querySelector('#blitzAudioBox');
    mountAudioControl(
    blitzAudioBox,
    () => {
      const rate = blitzPlayCount % 2 === 1 ? 0.75 : 1.0;
      blitzPlayCount += 1;
      speak(word.hanzi, { rate, audio: word.audio });
    },
    { autoPlay: true, showSpeed: false }
  );
  const startTime = Date.now();
  const tick = setInterval(() => {
    if (done || !document.body.contains(answerEl)) {
      clearInterval(tick);
      return;
    }
    const left = Math.max(0, 1 - (Date.now() - startTime) / LIMIT_MS);
    bar.style.transition = 'none';
    bar.style.width = (left * 100) + '%';
    if (left <= 0) {
      clearInterval(tick);
      finish(false, null, true);
    }
  }, 40);
}
