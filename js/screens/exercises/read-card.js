import { speak } from '../../audio.js?v=13';
import { review, saveSRS } from '../../srs.js';
import {
  shuffle,
  recordWeakness,
  markHardWord,
  unmarkHardWord,
  renderInteractiveHanzi,
  bindInteractiveHanzi,
  renderReportFlag,
  markWordsShown,
  isRecentlyShown
} from './card-shared.js?v=1';

export function renderReadCard(root, word, srsState, onDone, meta = {}) {
  const all = window.__ALL_WORDS || [];
  const mainRu = str => String(str || '').split(/[,;/]/).at(0).trim();
  const isRu = str => /[а-яё]/i.test(str) && !String(str).includes('MYMEMORY');

  const validPool = all.filter(
    w => w.id !== word.id && isRu(w.ru) && mainRu(w.ru) && mainRu(w.ru) !== mainRu(word.ru)
  );
  const freshPool = [...shuffle(validPool.filter(w => !isRecentlyShown(w))), ...shuffle(validPool.filter(w => isRecentlyShown(w)))];
  const others = freshPool.slice(0, 3);
  const opts = shuffle(Array.of(word, ...others));
  markWordsShown(opts);

  root.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;font-size:13px;">
        <span style="color:#1E7E5E;font-weight:700;">👀 Чтение без звука</span>
        <span style="color:var(--muted);">${meta.label || ''}</span>
      </div>
      <div id="readHanziWrap" style="text-align:center;min-height:110px;display:flex;flex-direction:column;align-items:center;justify-content:center;">
        <div style="font-size:52px;font-weight:800;line-height:1.25;letter-spacing:1px;color:var(--hanzi-color);">${word.hanzi}</div>
      </div>
      <p class="task-prompt">Узнай иероглиф глазами и выбери перевод</p>
      <div class="answers" id="answers" style="grid-template-columns:1fr 1fr;gap:10px;"></div>
      <button id="readIdkBtn" type="button" class="ghost idk-btn">Я не знаю этого слова</button>
      <div id="readFooter" style="text-align:center;margin-top:12px;"></div>
    </div>`;

  const answerEl = root.querySelector('#answers');
  const footerEl = root.querySelector('#readFooter');
  const readHanziWrap = root.querySelector('#readHanziWrap');
  const idkBtn = root.querySelector('#readIdkBtn');
  let done = false;

  function finishRead(ok, clickedBtn = null, chosenOpt = null) {
    if (done) return;
    done = true;
    if (idkBtn) idkBtn.style.display = 'none';
    if (clickedBtn) clickedBtn.classList.add(ok ? 'ok' : 'bad');
    if (!ok) {
      recordWeakness(word.id, 'readErr');
      markHardWord(word.id);
      Array.from(answerEl.children).forEach(x => {
        if (x.textContent === mainRu(word.ru)) x.classList.add('ok');
      });
    } else {
      unmarkHardWord(word.id);
    }
    if (readHanziWrap) {
      readHanziWrap.innerHTML = `
        <div style="font-size:52px;font-weight:800;line-height:1.25;color:var(--hanzi-color);">${renderInteractiveHanzi(word.hanzi)}</div>
        ${word.pinyin ? `<div style="margin-top:6px;font-size:18px;font-weight:700;color:var(--pinyin-color);">${word.pinyin}</div>` : ''}
      `;
      bindInteractiveHanzi(readHanziWrap, all, 0.95);
    }
    speak(word.hanzi, { rate: 0.95, audio: word.audio });
    review(srsState, word.id, ok ? 2 : 0);
    saveSRS(srsState);

    const wrongDetailHtml = !ok ? `
      <div style="margin-bottom:12px;display:flex;flex-direction:column;gap:6px;text-align:center;">
        ${chosenOpt ? `<div style="padding:8px 12px;border-radius:10px;background:#FCEEEA;border:1px solid #F5C2C0;color:var(--bad);font-size:15px;font-weight:600;">✗ ${mainRu(chosenOpt.ru)}</div>` : ''}
        <div style="padding:8px 12px;border-radius:10px;background:#EAF6F1;border:1px solid #BCE0CF;color:var(--ok);font-size:15px;font-weight:700;">✓ ${word.ru}</div>
      </div>
    ` : '';

    footerEl.innerHTML = `
      ${wrongDetailHtml}
      <button id="readNext" class="primary" style="width:100%;padding:13px;font-size:16px;">Дальше →</button>
    `;
    footerEl.querySelector('#readNext').onclick = onDone;
    renderReportFlag(footerEl, word);
  }

  if (idkBtn) idkBtn.onclick = () => finishRead(false, null, null);
  opts.forEach(o => {
    const b = document.createElement('button');
    b.className = 'answer';
    b.style.fontSize = '17px';
    b.style.padding = '13px';
    b.style.minHeight = '58px';
    b.style.display = 'flex';
    b.style.alignItems = 'center';
    b.style.justifyContent = 'center';
    b.style.textAlign = 'center';
    b.textContent = mainRu(o.ru);
    b.onclick = () => finishRead(o.id === word.id, b, o);
    answerEl.appendChild(b);
  });
}
