import { safeStorage } from '../../storage.js?v=13';
import { speak, mountAudioControl } from '../../audio.js?v=13';
import { review, saveSRS } from '../../srs.js';
import {
  shuffle,
  stripTones,
  recordWeakness,
  markHardWord,
  unmarkHardWord,
  renderReportFlag
} from './card-shared.js?v=1';
import { renderCard } from './audio-card.js?v=1';

const ALL_FIVE_TONES = Array.of(1, 2, 3, 4, 5);

const TONE_VOICE_GUIDE = {
  1: '1-й тон — высоко и ровно, как натянутая струна',
  2: '2-й тон — плавный взлёт снизу вверх, как удивлённый вопрос «А?»',
  3: '3-й тон — низкий хрипловатый бас в самом низу голоса',
  4: '4-й тон — резкий удар с самой верхней ноты вниз, как приказ «Стой!»',
  5: 'лёгкий тон — короткий, тихий и безударный'
};

let fullDictCache = null;
let fullDictLoading = false;

function ensureToneDictLoaded() {
  if (fullDictCache || fullDictLoading) return;
  fullDictLoading = true;
  fetch('./hsk.json')
    .then(r => (r.ok ? r.json() : null))
    .then(list => {
      if (Array.isArray(list) && list.length) fullDictCache = list;
    })
    .catch(() => {})
    .finally(() => { fullDictLoading = false; });
}

function getToneSvg(toneNum) {
  const common = 'width="28" height="18" viewBox="0 0 28 18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;"';
  if (toneNum === 1) {
    return `<svg ${common}><line x1="4" y1="9" x2="24" y2="9"/><polyline points="19,4 24,9 19,14"/></svg>`;
  }
  if (toneNum === 2) {
    return `<svg ${common}><line x1="5" y1="15" x2="23" y2="3"/><polyline points="17,3 23,3 23,9"/></svg>`;
  }
  if (toneNum === 3) {
    return `<svg ${common}><polyline points="4,6 14,15 24,4"/><polyline points="18,4 24,4 24,10"/></svg>`;
  }
  if (toneNum === 4) {
    return `<svg ${common}><line x1="5" y1="3" x2="23" y2="15"/><polyline points="17,15 23,15 23,9"/></svg>`;
  }
  return `<svg width="28" height="18" viewBox="0 0 28 18" fill="currentColor" style="display:inline-block;vertical-align:middle;"><circle cx="14" cy="9" r="3.2"/></svg>`;
}

function getToneNumbers(py, hanzi = '') {
  const toneChars = {
    1: 'āēīōūǖĀĒĪŌŪǕ',
    2: 'áéíóúǘÁÉÍÓÚǗ',
    3: 'ǎěǐǒǔǚǍĚǏǑǓǙ',
    4: 'àèìòùǜÀÈÌÒÙǛ'
  };
  const charCount = [...String(hanzi || '').replace(/[^\u4e00-\u9fa5]/g, '')].length;
  const raw = String(py || '').trim();
  const vowelGroups = raw.match(/[a-züvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+/gi) || [];
  const extracted = [];

  for (const part of vowelGroups) {
    const marks = [...part].filter(ch =>
      Object.values(toneChars).some(str => str.includes(ch))
    );
    if (marks.length > 0) {
      for (const m of marks) {
        for (const [t, chars] of Object.entries(toneChars)) {
          if (chars.includes(m)) {
            extracted.push(Number(t));
            break;
          }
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
function getCombinedDictPool() {
  const map = new Map();
  const addList = list => {
    if (!Array.isArray(list)) return;
    for (const w of list) {
      if (w && w.hanzi && w.pinyin && !map.has(w.hanzi)) {
        map.set(w.hanzi, w);
      }
    }
  };
  addList(window.__ALL_WORDS);
  addList(fullDictCache);
  return Array.from(map.values());
}

function findMelodyAnchorWord(word, targetTones, srsState) {
  try {
    const pool = getCombinedDictPool();
    const targetKey = targetTones.join('-');
    const cands = pool.filter(w => {
      if (!w || w.hanzi === word.hanzi || !w.pinyin) return false;
      const wChars = [...String(w.hanzi).replace(/[^\u4e00-\u9fa5]/g, '')];
      if (wChars.length !== targetTones.length) return false;
      const wTones = getToneNumbers(w.pinyin, w.hanzi);
      return wTones.join('-') === targetKey;
    });
    if (!cands.length) return null;
    const learned = cands.filter(w => srsState && srsState[w.id] && srsState[w.id].reps >= 1);
    const base = learned.filter(w => Number(w.level) <= 2);
    const pickFrom = base.length ? base : (learned.length ? learned : cands.filter(w => Number(w.level) <= 2));
    const finalArr = pickFrom.length ? pickFrom : cands;
    return finalArr[Math.floor(Math.random() * finalArr.length)];
  } catch {
    return null;
  }
}

function findMinimalPairForMistake(word, chosenTones) {
  try {
    if (!Array.isArray(chosenTones) || !chosenTones.length) return null;
    const basePy = stripTones(word.pinyin);
    if (!basePy) return null;
    const targetKey = chosenTones.join('-');
    const pool = getCombinedDictPool();
    return pool.find(w => {
      if (!w || w.hanzi === word.hanzi || !w.pinyin) return false;
      if (stripTones(w.pinyin) !== basePy) return false;
      const wTones = getToneNumbers(w.pinyin, w.hanzi);
      return wTones.join('-') === targetKey;
    }) || null;
  } catch {
    return null;
  }
}

function buildToneContrastHint(targetTones, chosenTones) {
  if (!Array.isArray(chosenTones) || chosenTones.length !== targetTones.length) return '';
  for (let i = 0; i < targetTones.length; i++) {
    const rightT = targetTones[i];
    const wrongT = chosenTones[i];
    if (rightT !== wrongT && rightT >= 1 && rightT <= 5 && wrongT >= 1 && wrongT <= 5) {
      const posLabel = targetTones.length > 1 ? `В ${i + 1}-м слоге: ` : '';
      const wrongDesc = TONE_VOICE_GUIDE[wrongT].split('—')[1].trim();
      const rightDesc = TONE_VOICE_GUIDE[rightT].split('—')[1].trim();
      return `${posLabel}ты выбрал(а) <b>${wrongT}-й тон</b> (${wrongDesc}), а здесь звучит <b>${rightT}-й тон</b> (${rightDesc}).`;
    }
  }
  return '';
}

function getToneSandhiTip(word) {
  const hanzi = String(word.hanzi || '');
  const tones = getToneNumbers(word.pinyin, hanzi);
  const tips = [];

  let run3 = 0;
  let maxRun3 = 0;
  for (const t of tones) {
    if (t === 3) {
      run3++;
      if (run3 > maxRun3) maxRun3 = run3;
    } else {
      run3 = 0;
    }
  }
  if (maxRun3 >= 2) {
    tips.push('<b>3 + 3 тон:</b> Первый слог → 2-й тон, второй → 3-й тон (акцент на втором слоге).');
  }

  const chars = [...hanzi];
  if (chars.includes('不') && tones.length >= 2) {
    const idx = chars.indexOf('不');
    if (idx < tones.length - 1 && tones[idx + 1] === 4) {
      tips.push('<b>«不» (bù):</b> Перед 4-м тоном → 2-й тон, перед остальными → 4-й тон.');
    }
  }
  if (chars.includes('一') && tones.length >= 2) {
    const idx = chars.indexOf('一');
    if (idx < tones.length - 1) {
      const nextT = tones[idx + 1];
      if (nextT >= 1 && nextT <= 4) {
        tips.push('<b>«一» (yī):</b> Перед 4-м тоном → 2-й тон, перед 1-м, 2-м, 3-м → 4-й тон.');
      }
    }
  }

  if (tones.length >= 2 && tones.includes(5)) {
    tips.push('<b>Лёгкий тон:</b> Акцент на первом слоге, слог без знака тона — короткий и безударный.');
  }

  return tips.join('<br>');
}
export function renderToneCard(root, word, srsState, onDone, meta = {}) {
  ensureToneDictLoaded();
  const chars = [...String(word.hanzi || '').replace(/[^\u4e00-\u9fa5]/g, '')];
  const targetTones = getToneNumbers(word.pinyin, word.hanzi);
  if (!chars.length || targetTones.length !== chars.length) {
    renderCard(root, word, srsState, onDone, meta);
    return;
  }

  const userLvl = Number(safeStorage.getItem('hsk_lvl') || safeStorage.getItem('hsk_start_lvl') || 1);
  const isWordLearned = Boolean(srsState[word.id] && srsState[word.id].reps >= 1);
  const useSyllableBuilder = chars.length >= 2 && (userLvl >= 3 || isWordLearned);

  root.innerHTML = `
    <div class="card">
      <div style="display:flex;justify-content:flex-end;align-items:center;margin-bottom:6px;font-size:13px;">
        <span style="color:var(--muted);font-weight:600;">${meta.label || ''}</span>
      </div>
      <div style="display:flex;align-items:center;justify-content:center;min-height:92px;margin-bottom:8px;">
        <div id="toneAudioBox" class="card-audio" style="margin:0;justify-content:center;"></div>
      </div>
      <div style="text-align:center;margin:6px 0 4px;">
        <div id="toneHanziDisplay" style="font-size:44px;font-weight:800;line-height:1.15;color:var(--hanzi-color);">${word.hanzi}</div>
      </div>
      <div style="text-align:center;min-height:18px;margin-bottom:10px;">
        <div id="tonePyVal" style="display:none;font-size:17px;font-weight:700;color:var(--pinyin-color);"></div>
        <div id="toneRuVal" style="display:none;font-size:15px;font-weight:600;color:var(--ru-color);margin-top:2px;"></div>
      </div>
      <div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;margin-bottom:10px;">
        ${!meta.hideHints && word.pinyin ? '<button id="toggleTonePyBtn" type="button" class="ghost" style="padding:5px 14px;font-size:13px;font-weight:700;">Пиньинь</button>' : ''}
        ${!meta.hideHints && word.ru ? '<button id="toggleToneRuBtn" type="button" class="ghost" style="padding:5px 14px;font-size:13px;font-weight:700;">Перевод</button>' : ''}
      </div>
      <p class="task-prompt">${useSyllableBuilder ? 'Подбери тон для каждого иероглифа' : 'Выбери правильные тона'}</p>
      <div id="toneWorkArea"></div>
      <button id="toneIdkBtn" type="button" class="ghost idk-btn">Я не знаю тон</button>
      <div id="toneFooter" style="text-align:center;margin-top:12px;"></div>
    </div>`;

  const workArea = root.querySelector('#toneWorkArea');
  const footerEl = root.querySelector('#toneFooter');
  const pyBtn = root.querySelector('#toggleTonePyBtn');
  const ruBtn = root.querySelector('#toggleToneRuBtn');
  const pyVal = root.querySelector('#tonePyVal');
  const ruVal = root.querySelector('#toneRuVal');
  const idkBtn = root.querySelector('#toneIdkBtn');
  const audioBox = root.querySelector('#toneAudioBox');

  let done = false;
  let tonePlayCount = 0;
  mountAudioControl(
    audioBox,
    () => {
      const rate = tonePlayCount % 2 === 1 ? 0.75 : 1.0;
      tonePlayCount += 1;
      speak(word.hanzi, { rate, audio: word.audio });
    },
    { autoPlay: true, showSpeed: false }
  );

  const stripToneMarks = s => String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ü/g, 'v')
    .replace(/Ü/g, 'V');

  if (pyBtn && pyVal) {
    pyVal.textContent = stripToneMarks(word.pinyin || '');
    pyBtn.onclick = () => {
      const opened = pyVal.style.display === 'block';
      pyVal.style.display = opened ? 'none' : 'block';
      pyBtn.style.background = !opened ? '#EDF5F0' : '';
      pyBtn.style.borderColor = !opened ? 'var(--jade)' : '';
      pyBtn.style.color = !opened ? 'var(--jade)' : '';
    };
  }
  if (ruBtn && ruVal) {
    ruVal.textContent = word.ru || '';
    ruBtn.onclick = () => {
      const opened = ruVal.style.display === 'block';
      ruVal.style.display = opened ? 'none' : 'block';
      ruBtn.style.background = !opened ? '#EDF5F0' : '';
      ruBtn.style.borderColor = !opened ? 'var(--jade)' : '';
      ruBtn.style.color = !opened ? 'var(--jade)' : '';
    };
  }
  function completeToneStep(ok, chosenTones = null) {
    if (done) return;
    done = true;
    if (idkBtn) idkBtn.style.display = 'none';
    if (pyVal && word.pinyin) {
      pyVal.textContent = word.pinyin;
      pyVal.style.display = 'block';
    }
    if (ruVal && word.ru) {
      ruVal.textContent = word.ru;
      ruVal.style.display = 'block';
    }
    if (!ok) {
      recordWeakness(word.id, 'toneErr');
      markHardWord(word.id);
    } else {
      unmarkHardWord(word.id);
    }
    speak(word.hanzi, { rate: 0.95, audio: word.audio });
    review(srsState, word.id, ok ? 2 : 0);
    saveSRS(srsState);

    const sandhiTip = getToneSandhiTip(word);
    const anchorWord = findMelodyAnchorWord(word, targetTones, srsState);
    const pairWord = !ok ? findMinimalPairForMistake(word, chosenTones) : null;
    const contrastHint = !ok ? buildToneContrastHint(targetTones, chosenTones) : '';

    const pairHtml = pairWord ? `
      <div style="margin-top:10px;padding:10px 12px;border-radius:12px;background:#FFF4E6;border:1.5px solid #F3D19E;text-align:left;">
        <div style="font-size:12px;font-weight:800;color:#8A4B08;margin-bottom:6px;">🎧 Сравни на слух (те же буквы, другие тоны):</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <button type="button" id="sayWrongPairBtn" class="ghost" style="padding:8px 6px;font-size:13px;border-color:#F5C2C0;background:#FCEEEA;color:#B42318;font-weight:700;">
            🔊 Твой выбор:<br>${pairWord.hanzi} (${pairWord.pinyin})
          </button>
          <button type="button" id="sayRightPairBtn" class="ghost" style="padding:8px 6px;font-size:13px;border-color:#BCE0CF;background:#EAF6F1;color:var(--jade);font-weight:700;">
            🔊 Правильно:<br>${word.hanzi} (${word.pinyin})
          </button>
        </div>
      </div>` : '';

    const contrastHtml = contrastHint ? `
      <div style="margin-top:8px;padding:8px 11px;border-radius:10px;background:#FCEEEA;border:1px solid #F5C2C0;font-size:13px;color:#7A271A;text-align:left;line-height:1.4;">
        🎯 ${contrastHint}
      </div>` : '';

    const anchorHtml = anchorWord ? `
      <div style="margin-top:8px;padding:8px 11px;border-radius:10px;background:#EDF5F0;border:1px solid #CFE2D7;font-size:13px;color:var(--fg);display:flex;align-items:center;justify-content:space-between;gap:8px;text-align:left;">
        <span>🎵 Мелодия <b>${targetTones.join('+')}</b> как в слове <b>${anchorWord.hanzi}</b> (${anchorWord.pinyin})</span>
        <button type="button" id="sayAnchorBtn" class="ghost" style="padding:4px 9px;font-size:13px;flex-shrink:0;">🔊</button>
      </div>` : '';

    footerEl.innerHTML = `
      ${pairHtml}
      ${contrastHtml}
      ${anchorHtml}
      ${sandhiTip ? `<div class="task-note-bulb" style="margin-top:8px;">💡 ${sandhiTip}</div>` : ''}
      <button id="toneNext" class="primary" style="width:100%;padding:13px;font-size:16px;margin-top:12px;">Дальше →</button>
    `;

    const wrongPairBtn = footerEl.querySelector('#sayWrongPairBtn');
    if (wrongPairBtn && pairWord) {
      wrongPairBtn.onclick = () => speak(pairWord.hanzi, { rate: 0.85, instant: true });
    }
    const rightPairBtn = footerEl.querySelector('#sayRightPairBtn');
    if (rightPairBtn) {
      rightPairBtn.onclick = () => speak(word.hanzi, { rate: 0.85, audio: word.audio, instant: true });
    }
    const anchorBtn = footerEl.querySelector('#sayAnchorBtn');
    if (anchorBtn && anchorWord) {
      anchorBtn.onclick = () => speak(anchorWord.hanzi, { rate: 0.9, instant: true });
    }

    footerEl.querySelector('#toneNext').onclick = onDone;
    renderReportFlag(footerEl, word);
  }
  if (useSyllableBuilder) {
    const picked = new Array(chars.length).fill(0);
    workArea.innerHTML = `
      <div style="display:grid;grid-template-columns:repeat(${chars.length}, 1fr);gap:10px;margin-top:6px;">
        ${chars.map((ch, cIdx) => `
          <div style="background:#FAFBF9;border:1.5px solid var(--border);border-radius:14px;padding:8px 6px;text-align:center;">
            <div style="font-size:26px;font-weight:800;color:var(--hanzi-color);margin-bottom:6px;">${ch}</div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${ALL_FIVE_TONES.map(t => `
                <button type="button" class="answer syl-tone-btn" data-cidx="${cIdx}" data-tone="${t}" style="min-height:40px;padding:6px;display:flex;align-items:center;justify-content:center;">
                  ${getToneSvg(t)}
                </button>
              `).join('')}
            </div>
          </div>
        `).join('')}
      </div>
    `;

    workArea.querySelectorAll('.syl-tone-btn').forEach(btn => {
      btn.onclick = () => {
        if (done) return;
        const cIdx = Number(btn.dataset.cidx);
        const toneVal = Number(btn.dataset.tone);
        picked[cIdx] = toneVal;

        workArea.querySelectorAll(`.syl-tone-btn[data-cidx="${cIdx}"]`).forEach(b => {
          const active = Number(b.dataset.tone) === toneVal;
          b.style.borderColor = active ? 'var(--jade)' : 'var(--border)';
          b.style.background = active ? '#EDF5F0' : 'var(--card)';
          b.style.color = active ? 'var(--jade)' : 'var(--fg)';
        });

        if (picked.every(v => v > 0)) {
          const isAllOk = picked.every((v, idx) => v === targetTones[idx]);
          chars.forEach((_, idx) => {
            workArea.querySelectorAll(`.syl-tone-btn[data-cidx="${idx}"]`).forEach(b => {
              const t = Number(b.dataset.tone);
              b.style.borderColor = '';
              b.style.background = '';
              b.style.color = '';
              if (t === targetTones[idx]) b.classList.add('ok');
              else if (t === picked[idx] && t !== targetTones[idx]) b.classList.add('bad');
            });
          });
          completeToneStep(isAllOk, [...picked]);
        }
      };
    });

    if (idkBtn) {
      idkBtn.onclick = () => {
        if (done) return;
        chars.forEach((_, idx) => {
          workArea.querySelectorAll(`.syl-tone-btn[data-cidx="${idx}"]`).forEach(b => {
            if (Number(b.dataset.tone) === targetTones[idx]) b.classList.add('ok');
          });
        });
        completeToneStep(false, null);
      };
    }
  } else {
    const seqKey = seq => seq.join('-');
    const correctKey = seqKey(targetTones);
    const seqPool = new Map([[correctKey, targetTones]]);
    let guard = 0;
    while (seqPool.size < 4 && guard < 120) {
      guard += 1;
      const cand = targetTones.map(() => ALL_FIVE_TONES.at(Math.floor(Math.random() * 5)));
      const k = seqKey(cand);
      if (!seqPool.has(k)) seqPool.set(k, cand);
    }
    const seqOptions = shuffle(Array.from(seqPool.entries()));

    workArea.innerHTML = `<div class="answers" id="answers" style="grid-template-columns:1fr 1fr;gap:10px;"></div>`;
    const answerEl = workArea.querySelector('#answers');

    seqOptions.forEach(([k, seq]) => {
      const b = document.createElement('button');
      b.className = 'answer';
      b.dataset.seq = k;
      b.style.minHeight = '54px';
      b.style.display = 'flex';
      b.style.alignItems = 'center';
      b.style.justifyContent = 'center';
      b.innerHTML = `<span style="display:inline-flex;align-items:center;gap:10px;">${seq.map(t => getToneSvg(t)).join('')}</span>`;
      b.onclick = () => {
        if (done) return;
        const ok = k === correctKey;
        b.classList.add(ok ? 'ok' : 'bad');
        if (!ok) {
          Array.from(answerEl.children).forEach(x => {
            if (x.dataset.seq === correctKey) x.classList.add('ok');
          });
        }
        completeToneStep(ok, seq);
      };
      answerEl.appendChild(b);
    });

    if (idkBtn) {
      idkBtn.onclick = () => {
        if (done) return;
        Array.from(answerEl.children).forEach(x => {
          if (x.dataset.seq === correctKey) x.classList.add('ok');
        });
        completeToneStep(false, null);
      };
    }
  }
}
