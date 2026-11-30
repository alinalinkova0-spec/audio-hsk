import { safeStorage } from '../../storage.js?v=13';
import { speak } from '../../audio.js?v=13';
import { openWordReportModal } from '../../feedback.js?v=2';
import { recordHardWordResult } from '../../lesson-engine.js?v=2';

export function shuffle(a) {
  return a.map(v => ({ r: Math.random(), v })).sort((x, y) => x.r - y.r).map(x => x.v);
}

export function getHardWordIds() {
  try {
    const arr = JSON.parse(safeStorage.getItem('hsk_hard_words_v1') || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function markHardWord(wordId) {
  recordHardWordResult(wordId, false);
}

export function unmarkHardWord(wordId) {
  recordHardWordResult(wordId, true);
}

export function knowsWord(srsState, allWords, hanzi) {
  const found = allWords.find(w => w.hanzi === hanzi);
  return Boolean(found && srsState[found.id] && srsState[found.id].reps >= 1);
}

export function stripTones(p) {
  return String(p || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function recordWeakness(wordId, type) {
  try {
    const key = 'hsk_weakness_v1';
    const data = JSON.parse(safeStorage.getItem(key) || '{}');
    if (!data[wordId]) data[wordId] = { audioErr: 0, toneErr: 0, readErr: 0 };
    data[wordId][type] = (data[wordId][type] || 0) + 1;
    safeStorage.setItem(key, JSON.stringify(data));
  } catch {}
}

const CLEAN_CHAR_GLOSS = {
  '北': 'север',
  '南': 'юг',
  '东': 'восток',
  '西': 'запад',
  '方': 'сторона, направление',
  '爱': 'любить, любовь',
  '情': 'чувство, настроение',
  '游': 'плавать, гулять',
  '戏': 'игра, пьеса',
  '家': 'дом, семья',
  '国': 'страна, государство',
  '人': 'человек',
  '学': 'учиться',
  '生': 'рождаться, ученик'
};

export function cleanCharRu(ch, rawRu) {
  if (CLEAN_CHAR_GLOSS[ch]) return CLEAN_CHAR_GLOSS[ch];
  const parts = String(rawRu || '')
    .split(/[,;/]/)
    .map(s => s.trim())
    .filter(s => s && !/потерпеть поражение|фамилия|имя собств|уст\.|книжн\./i.test(s));
  return parts.slice(0, 2).join(', ') || String(rawRu || '').split(/[,;/]/).at(0).trim();
}

export function renderInteractiveHanzi(hanzi) {
  const chars = [...String(hanzi || '')];
  if (chars.length < 2) return `<div style="line-height:1.25;color:var(--hanzi-color);">${hanzi}</div>`;
  return `
    <div style="position:relative;display:inline-flex;flex-direction:column;align-items:center;">
      <div id="charFloatTip" style="display:none;margin-bottom:6px;padding:5px 11px;border-radius:10px;background:#FFFDF9;border:1.5px solid var(--jade);font-family:'Inter',system-ui,sans-serif;font-size:14px;font-weight:600;letter-spacing:normal;color:var(--ru-color);box-shadow:0 3px 10px rgba(0,0,0,0.08);white-space:nowrap;"></div>
      <div class="hanzi-char-group">
        ${chars.map(ch => `<span class="char-part hanzi-char-item" data-char="${ch}" style="cursor:pointer;">${ch}</span>`).join('')}
      </div>
    </div>
  `;
}
export function bindInteractiveHanzi(container, allWords, rate = 0.95) {
  const tip = container.querySelector('#charFloatTip');
  container.querySelectorAll('.char-part').forEach(el => {
    el.onclick = () => {
      const ch = el.dataset.char;
      speak(ch, { rate, instant: true });
      const info = allWords.find(w => w.hanzi === ch);
      if (tip) {
        tip.style.display = 'inline-block';
        const ruClean = info ? cleanCharRu(ch, info.ru) : (CLEAN_CHAR_GLOSS[ch] || '');
        const pyTxt = info && info.pinyin ? info.pinyin : '';
        tip.innerHTML = ruClean
          ? `<div style="color:var(--pinyin-color);font-weight:700;font-size:12px;line-height:1.2;">${pyTxt}</div><div style="font-weight:700;font-size:14px;line-height:1.25;">${ruClean}</div>`
          : `<b>${ch}</b> — озвучено`;
      }
    };
  });
}

export function renderReportFlag(container, word) {
  const wrap = document.createElement('div');
  wrap.style.cssText = 'margin-top:14px;padding-top:10px;border-top:1px solid var(--border);text-align:center;';
  wrap.innerHTML = `<button type="button" id="flagWordBtn" class="ghost" style="min-height:36px;font-size:13px;padding:6px 12px;color:var(--muted);border-color:transparent;"><span style="color:#DC2626;font-size:15px;margin-right:5px;">⚑</span>Ошибка в переводе или пиньине?</button>`;
  container.appendChild(wrap);
  wrap.querySelector('#flagWordBtn').onclick = () => openWordReportModal(word);
}

const RECENT_SHOWN = [];

export function markWordsShown(wordsList) {
  for (const w of wordsList) {
    if (!w) continue;
    const key = w.hanzi || String(w.id);
    const idx = RECENT_SHOWN.indexOf(key);
    if (idx !== -1) RECENT_SHOWN.splice(idx, 1);
    RECENT_SHOWN.push(key);
  }
  while (RECENT_SHOWN.length > 12) {
    RECENT_SHOWN.shift();
  }
}

export function isRecentlyShown(word) {
  if (!word) return false;
  return RECENT_SHOWN.includes(word.hanzi || String(word.id));
}

export function pickNextNonRecentIndex(queue, startIdx = 0) {
  if (!Array.isArray(queue) || startIdx >= queue.length) return startIdx;
  const getWord = item => (item && item.word ? item.word : item);
  if (!isRecentlyShown(getWord(queue[startIdx]))) return startIdx;
  for (let i = startIdx + 1; i < queue.length; i++) {
    if (!isRecentlyShown(getWord(queue[i]))) {
      const [picked] = queue.splice(i, 1);
      queue.splice(startIdx, 0, picked);
      return startIdx;
    }
  }
  return startIdx;
}

let sentenceDictPromise = null;
const sentenceDictMap = new Map();

async function ensureSentenceDict(allWords) {
  for (const w of (allWords || window.__ALL_WORDS || [])) {
    if (w && w.hanzi && !sentenceDictMap.has(w.hanzi)) {
      sentenceDictMap.set(w.hanzi, w);
    }
  }
  if (!sentenceDictPromise) {
    sentenceDictPromise = fetch('./hsk.json')
      .then(r => (r.ok ? r.json() : []))
      .then(list => {
        if (Array.isArray(list)) {
          for (const w of list) {
            if (w && w.hanzi && !sentenceDictMap.has(w.hanzi)) {
              sentenceDictMap.set(w.hanzi, w);
            }
          }
        }
      })
      .catch(() => {});
  }
  await sentenceDictPromise;
}

function segmentByDict(text) {
  const chars = [...String(text || '')];
  if (!sentenceDictMap.size) {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) {
      const seg = new Intl.Segmenter('zh-CN', { granularity: 'word' });
      return Array.from(seg.segment(text)).map(s => s.segment);
    }
    return chars;
  }
  const keys = Array.from(sentenceDictMap.keys()).sort((a, b) => [...b].length - [...a].length);
  const tokens = [];
  let idx = 0;
  while (idx < chars.length) {
    let matched = null;
    for (const k of keys) {
      const kLen = [...k].length;
      if (kLen > 1 && chars.slice(idx, idx + kLen).join('') === k) {
        matched = k;
        idx += kLen;
        break;
      }
    }
    if (matched) {
      tokens.push(matched);
    } else {
      tokens.push(chars[idx]);
      idx += 1;
    }
  }
  return tokens;
}

function buildSentenceUnitsHtml(text) {
  const rawTokens = segmentByDict(text);
  const units = [];
  for (const tok of rawTokens) {
    const isPunct = /^[，。！？、；：,.!?;:」』）》】]+$/.test(tok.trim());
    if (isPunct && units.length > 0) {
      units[units.length - 1].punct += tok;
    } else if (tok.trim()) {
      units.push({ word: tok, punct: '' });
    }
  }
  return units.map(u => {
    const isZh = /[\u4e00-\u9fa5]/.test(u.word);
    const wordHtml = isZh
      ? `<span class="sentence-word-part" data-word="${u.word}" style="cursor:pointer;padding:1px 3px;border-radius:6px;border-bottom:1.5px dashed #B5C4BC;transition:background 0.15s;">${u.word}</span>`
      : `<span>${u.word}</span>`;
    const punctHtml = u.punct ? `<span style="color:var(--hanzi-color);">${u.punct}</span>` : '';
    return `<span style="display:inline-flex;align-items:baseline;white-space:nowrap;">${wordHtml}${punctHtml}</span>`;
  }).join('');
}

export function renderInteractiveSentence(sentence) {
  const text = String(sentence || '').trim();
  if (!text) return '';
  return `
    <div style="position:relative;display:flex;flex-direction:column;align-items:center;width:100%;">
      <div id="sentenceWordTip" style="display:none;margin-bottom:8px;padding:6px 12px;border-radius:10px;background:#FFFFFF;border:1.5px solid var(--jade);font-family:'Inter',system-ui,sans-serif;font-size:13px;color:var(--ru-color);box-shadow:0 3px 10px rgba(0,0,0,0.08);max-width:100%;word-break:break-word;"></div>
      <div id="sentenceUnitsRow" data-raw-text="${text.replace(/"/g, '&quot;')}" style="display:flex;flex-wrap:wrap;justify-content:center;align-items:baseline;gap:3px 2px;width:100%;">
        ${buildSentenceUnitsHtml(text)}
      </div>
    </div>
  `;
}

export function bindInteractiveSentence(container, allWords = [], rate = 0.9) {
  const attachClicks = () => {
    const tip = container.querySelector('#sentenceWordTip');
    container.querySelectorAll('.sentence-word-part').forEach(el => {
      el.onclick = () => {
        container.querySelectorAll('.sentence-word-part').forEach(x => { x.style.background = ''; });
        el.style.background = '#EAF4EE';
        const w = el.dataset.word;
        speak(w, { rate, instant: true });
        const info = sentenceDictMap.get(w) || (allWords || window.__ALL_WORDS || []).find(item => item.hanzi === w);
        if (tip) {
          tip.style.display = 'inline-block';
          if (info) {
            const ruClean = cleanCharRu(w, info.ru);
            tip.innerHTML = `
              <div style="color:var(--pinyin-color);font-weight:700;font-size:12px;line-height:1.2;">${info.pinyin || ''}</div>
              <div style="font-weight:700;font-size:14px;line-height:1.25;">${ruClean}</div>
            `;
          } else {
            tip.innerHTML = `<b>${w}</b> — озвучено`;
          }
        }
      };
    });
  };

  attachClicks();
  ensureSentenceDict(allWords).then(() => {
    const row = container.querySelector('#sentenceUnitsRow');
    if (row && row.dataset.rawText) {
      row.innerHTML = buildSentenceUnitsHtml(row.dataset.rawText);
      attachClicks();
    }
  });
}
