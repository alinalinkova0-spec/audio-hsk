import { safeStorage } from '../storage.js?v=13';
import { speak, stopAudio } from '../audio.js?v=13';

const MY_ANALYSES_KEY = 'hsk_my_analyses_v1';
const liveDictCache = new Map();
let liveDictPromise = null;

function getMyAnalyses() {
  try {
    const raw = JSON.parse(safeStorage.getItem(MY_ANALYSES_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch (_) {
    return [];
  }
}

function saveMyAnalyses(list) {
  safeStorage.setItem(MY_ANALYSES_KEY, JSON.stringify(list.slice(0, 50)));
}

async function loadWordsOnlyForText(rawText, baseWords) {
  const clean = String(rawText || '');
  for (const w of baseWords) {
    if (w.hanzi && clean.includes(w.hanzi)) liveDictCache.set(w.hanzi, w);
  }
  const hasMissing = [...clean].some(ch => /[\u4e00-\u9fa5]/.test(ch) && !liveDictCache.has(ch));
  if (!hasMissing) return;
  try {
    if (!liveDictPromise) {
      liveDictPromise = fetch('./hsk.json').then(r => (r.ok ? r.json() : []));
    }
    const full = await liveDictPromise;
    if (Array.isArray(full)) {
      for (const w of full) {
        if (w.hanzi && clean.includes(w.hanzi)) {
          liveDictCache.set(w.hanzi, { hanzi: w.hanzi, pinyin: w.pinyin, ru: w.ru, level: w.level || 1 });
        }
      }
    }
  } catch (_) {}
}

function analyzeChineseText(rawText, allWords) {
  const clean = rawText.replace(/[^\u4e00-\u9fff]/g, '');
  const totalChars = clean.length;
  if (!totalChars) return { ratio: 0, level: 1, matched: [] };

  const poolMap = new Map();
  for (const w of allWords) if (w.hanzi) poolMap.set(w.hanzi, w);
  for (const [k, v] of liveDictCache.entries()) if (!poolMap.has(k)) poolMap.set(k, v);

  const sortedVocab = Array.from(poolMap.values()).sort((a, b) => b.hanzi.length - a.hanzi.length);
  const matchedMap = new Map();
  const levelCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };
  let coveredChars = 0;

  let i = 0;
  while (i < clean.length) {
    let found = null;
    for (const w of sortedVocab) {
      if (w.hanzi.length > 1 && clean.startsWith(w.hanzi, i)) {
        found = w;
        break;
      }
    }
    if (!found) {
      const ch = clean[i];
      found = sortedVocab.find(w => w.hanzi === ch) || null;
    }
    if (found) {
      coveredChars += found.hanzi.length;
      matchedMap.set(found.hanzi, found);
      const lvl = Number(found.level) || 1;
      if (levelCounts[lvl] !== undefined) levelCounts[lvl] += found.hanzi.length;
      i += found.hanzi.length;
    } else {
      i += 1;
    }
  }
  const ratio = Math.round((coveredChars / totalChars) * 100);
  let bestLvl = 1;
  let maxScore = -1;
  for (const lvl of Array.of(1, 2, 3, 4, 5, 6)) {
    if (levelCounts[lvl] > maxScore) {
      maxScore = levelCounts[lvl];
      bestLvl = lvl;
    }
  }
  return { ratio, level: bestLvl, matched: Array.from(matchedMap.values()) };
}
function formatClickableLine(lineText) {
  const keys = Array.from(liveDictCache.keys()).sort((a, b) => [...b].length - [...a].length);
  const chars = [...String(lineText || '')];
  let out = '';
  let idx = 0;
  while (idx < chars.length) {
    let matched = null;
    for (const k of keys) {
      const kLen = [...k].length;
      if (chars.slice(idx, idx + kLen).join('') === k) {
        matched = liveDictCache.get(k);
        idx += kLen;
        break;
      }
    }
    if (matched) {
      const py = String(matched.pinyin || '').replace(/"/g, '&quot;');
      const ru = String(matched.ru || '').replace(/"/g, '&quot;');
      out += `<span class="live-hz-tap" data-hz="${matched.hanzi}" data-py="${py}" data-ru="${ru}" style="color:var(--hanzi-color);border-bottom:1.5px dashed var(--pinyin-color);cursor:pointer;padding:0 1px;">${matched.hanzi}</span>`;
    } else {
      out += chars[idx];
      idx += 1;
    }
  }
  return out;
}

export async function renderLiveChinese(app, ctx) {
  const { getAllWords, SB_URL, SB_KEY } = ctx;
  const allWords = getAllWords();
  stopAudio();

  let activeTab = 'mine';
  let openedItem = null;

  function renderMain() {
    const myItems = getMyAnalyses();
    app.innerHTML = `
      <section class="hero" style="max-width:420px;margin:0 auto;padding:8px 16px 20px;">
        <h1 style="margin:0 0 4px;font-size:28px;">Разборы</h1>
        <p style="font-size:15px;line-height:1.4;color:var(--muted);margin:0 0 12px;">
          Разбирай любимые песни, посты и диалоги, а затем тренируй слова из них
        </p>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:12px;">
          <button id="tabMineBtn" type="button" class="ghost" style="padding:10px 8px;font-size:14px;font-weight:700;${activeTab === 'mine' ? 'background:#EDF5F0;border-color:var(--jade);color:var(--jade);' : ''}">📂 Мои разборы (${myItems.length})</button>
          <button id="tabCommBtn" type="button" class="ghost" style="padding:10px 8px;font-size:14px;font-weight:700;${activeTab === 'community' ? 'background:#EDF5F0;border-color:var(--jade);color:var(--jade);' : ''}">🌍 Разборы от других</button>
        </div>

        <div id="openedAnalysisSlot"></div>

        ${activeTab === 'mine' ? `
          <div class="box" style="text-align:left;margin:0 0 12px;padding:14px;">
            <div style="font-weight:700;font-size:16px;margin-bottom:6px;text-align:center;color:var(--fg);">Добавить новый текст или песню</div>
            <p style="margin:0 0 10px;font-size:13px;color:var(--muted);text-align:center;line-height:1.4;">Сохранится в твоём списке — сначала познакомишься с текстом, а потом отработаешь слова.</p>
            <input id="liveTitleInput" type="text" placeholder="Название (например: 周杰伦 - 晴天)" style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid var(--border);border-radius:12px;font-size:14px;background:#FFFDF9;color:var(--fg);">
            <textarea id="liveBodyInput" rows="4" placeholder="Вставь сюда китайский текст (минимум 10 символов)..." style="width:100%;box-sizing:border-box;padding:11px 12px;border:1.5px solid var(--border);border-radius:12px;font-size:14px;background:#FFFDF9;color:var(--fg);margin-top:8px;resize:vertical;"></textarea>
            <button id="analyzeLiveBtn" class="cta" style="width:100%;border:none;cursor:pointer;margin-top:10px;padding:13px;font-size:16px;">✨ Добавить в мои разборы</button>
            <div id="liveFormMsg" style="margin-top:8px;font-size:13px;color:var(--jade);font-weight:600;text-align:center;"></div>
          </div>

          <div class="box" style="text-align:left;margin:0;padding:14px;">
            <div style="font-weight:700;font-size:15px;margin-bottom:8px;color:var(--fg);">📑 Список моих разборов</div>
            ${myItems.length ? `
              <div style="display:flex;flex-direction:column;gap:7px;">
                ${myItems.map(it => `
                  <div style="display:flex;gap:6px;align-items:center;">
                    <button type="button" class="ghost open-my-btn" data-id="${it.id}" style="flex:1;text-align:left;padding:10px 12px;font-size:14px;font-weight:700;display:flex;justify-content:space-between;align-items:center;gap:8px;${openedItem && openedItem.id === it.id ? 'background:#EDF5F0;border-color:var(--jade);' : ''}">
                      <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${it.title}</span>
                      <span style="font-size:12px;color:var(--muted);flex-shrink:0;">HSK ~${it.level} · Открыть →</span>
                    </button>
                    <button type="button" class="ghost del-my-btn" data-id="${it.id}" title="Удалить" style="padding:10px;font-size:13px;color:#B42318;">✕</button>
                  </div>
                `).join('')}
              </div>
            ` : `<p style="margin:0;font-size:13px;color:var(--muted);">У тебя пока нет сохранённых разборов — добавь первый текст выше!</p>`}
          </div>
        ` : `
          <div class="box" style="text-align:left;margin:0;padding:14px;">
            <div style="font-weight:700;font-size:16px;margin-bottom:4px;text-align:center;color:var(--fg);">Разборы от других учеников</div>
            <p style="margin:0 0 10px;font-size:12px;color:var(--muted);text-align:center;">Сюда автоматически попадают тексты, где ≥ 70% слов из HSK</p>
            <div id="communityList" style="display:flex;flex-direction:column;gap:10px;">
              <p style="margin:0;font-size:13px;color:var(--muted);text-align:center;">Загружаем разборы...</p>
            </div>
          </div>
        `}
      </section>
    `;
    app.querySelector('#tabMineBtn').onclick = () => { activeTab = 'mine'; renderMain(); };
    app.querySelector('#tabCommBtn').onclick = () => { activeTab = 'community'; renderMain(); loadCommunityList(); };

    if (openedItem) {
      renderOpenedAnalysis(openedItem);
    }

    if (activeTab === 'mine') {
      app.querySelectorAll('.open-my-btn').forEach(btn => {
        btn.onclick = async () => {
          const found = getMyAnalyses().find(x => x.id === btn.dataset.id);
          if (!found) return;
          openedItem = found;
          await loadWordsOnlyForText(found.body, allWords);
          renderMain();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        };
      });
      app.querySelectorAll('.del-my-btn').forEach(btn => {
        btn.onclick = () => {
          const next = getMyAnalyses().filter(x => x.id !== btn.dataset.id);
          saveMyAnalyses(next);
          if (openedItem && openedItem.id === btn.dataset.id) openedItem = null;
          renderMain();
        };
      });
      app.querySelector('#analyzeLiveBtn').onclick = async () => {
        const title = (app.querySelector('#liveTitleInput').value || '').trim() || 'Мой разбор';
        const body = (app.querySelector('#liveBodyInput').value || '').trim();
        const msgEl = app.querySelector('#liveFormMsg');
        if (body.length < 10) {
          msgEl.style.color = '#B42318';
          msgEl.textContent = 'Вставь текст длиной хотя бы 10 символов.';
          return;
        }
        msgEl.style.color = 'var(--jade)';
        msgEl.textContent = 'Подбираем слова для разбора...';
        await loadWordsOnlyForText(body, allWords);
        const stats = analyzeChineseText(body, allWords);
        const newItem = {
          id: 'my_' + Date.now(),
          title,
          body: body.slice(0, 2000),
          level: stats.level,
          ratio: stats.ratio
        };
        const updated = [newItem, ...getMyAnalyses()];
        saveMyAnalyses(updated);
        openedItem = newItem;

        if (stats.ratio >= 70 && body.length <= 1500) {
          fetch(`${SB_URL}/rest/v1/community_texts`, {
            method: 'POST',
            headers: {
              'apikey': SB_KEY,
              'Content-Type': 'application/json',
              'Prefer': 'return=minimal'
            },
            body: JSON.stringify({ title, body: body.slice(0, 1500), level: stats.level, hsk_ratio: stats.ratio })
          }).catch(() => {});
        }
        renderMain();
      };
    }
  }

  function renderOpenedAnalysis(item) {
    const slot = app.querySelector('#openedAnalysisSlot');
    if (!slot) return;
    const lines = item.body.split(/\n+/).map(s => s.trim()).filter(Boolean);
    const stats = analyzeChineseText(item.body, allWords);

    slot.innerHTML = `
      <div class="box" style="text-align:left;margin:0 0 12px;padding:14px;border-color:var(--jade);background:#FFFDF9;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <b style="font-size:16px;color:var(--fg);">📖 ${item.title}</b>
          <button id="closeOpenedBtn" type="button" class="ghost" style="padding:4px 10px;font-size:12px;">Свернуть ✕</button>
        </div>
        <div style="font-size:12px;color:var(--muted);margin-bottom:8px;">
          Сначала познакомься с текстом: нажимай на подчёркнутые слова для перевода или на 🔊 для озвучки строчки.
        </div>
        <div id="liveWordTip" style="display:none;margin-bottom:8px;padding:8px 10px;border-radius:10px;background:#EDF5F0;border:1px solid #CFE2D7;font-size:14px;"></div>
        <div style="display:flex;flex-direction:column;gap:6px;margin-bottom:12px;">
          ${lines.map((ln, idx) => `
            <div style="padding:9px 11px;border-radius:10px;border:1px solid var(--border);background:#fff;display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <div style="font-size:17px;line-height:1.5;color:var(--hanzi-color);">${formatClickableLine(ln)}</div>
              <button type="button" class="ghost live-say-line" data-idx="${idx}" style="padding:5px 9px;font-size:14px;flex-shrink:0;">🔊</button>
            </div>
          `).join('')}
        </div>
        <button id="startPracticeAnalysisBtn" type="button" class="cta" style="width:100%;border:none;cursor:pointer;padding:12px;font-size:15px;">
          🎯 Отработать слова (${stats.matched.length})
        </button>
        <div id="analysisPracticeBox" style="margin-top:10px;"></div>
      </div>
    `;
    slot.querySelector('#closeOpenedBtn').onclick = () => {
      openedItem = null;
      renderMain();
    };
    slot.querySelectorAll('.live-say-line').forEach(btn => {
      btn.onclick = () => {
        const ln = lines[Number(btn.dataset.idx)];
        if (ln) speak(ln, { rate: 0.9, instant: true });
      };
    });
    const tipBox = slot.querySelector('#liveWordTip');
    slot.querySelectorAll('.live-hz-tap').forEach(el => {
      el.onclick = () => {
        speak(el.dataset.hz, { rate: 0.9, instant: true });
        tipBox.style.display = 'block';
        tipBox.innerHTML = `🔊 <b style="font-size:17px;color:var(--hanzi-color);">${el.dataset.hz}</b> <span style="color:var(--pinyin-color);font-weight:700;">${el.dataset.py}</span> — <b style="color:var(--ru-color);">${el.dataset.ru}</b>`;
      };
    });

    slot.querySelector('#startPracticeAnalysisBtn').onclick = () => {
      const pBox = slot.querySelector('#analysisPracticeBox');
      const pool = stats.matched.slice().sort(() => Math.random() - 0.5);
      if (pool.length < 2) {
        pBox.innerHTML = `<p style="margin:0;font-size:13px;color:var(--muted);">В этом коротком отрывке нашлось мало слов для викторины — нажимай на строчки выше, чтобы слушать и повторять!</p>`;
        return;
      }
      let qIdx = 0;
      let score = 0;
      const renderQuizStep = () => {
        if (qIdx >= pool.length) {
          pBox.innerHTML = `
            <div style="padding:12px;border-radius:12px;background:#EDF5F0;border:1px solid var(--jade);text-align:center;">
              <div style="font-size:16px;font-weight:800;color:var(--jade);margin-bottom:4px;">🎉 Тренировка по разбору завершена!</div>
              <div style="font-size:14px;color:var(--fg);margin-bottom:8px;">Правильно: <b>${score} из ${pool.length}</b></div>
              <button id="retryAnalysisQuizBtn" type="button" class="ghost" style="font-size:13px;font-weight:700;">↻ Повторить ещё раз</button>
            </div>
          `;
          pBox.querySelector('#retryAnalysisQuizBtn').onclick = () => { qIdx = 0; score = 0; renderQuizStep(); };
          return;
        }
        const cur = pool[qIdx];
        const distractors = allWords
          .filter(w => w.hanzi !== cur.hanzi && w.ru && w.ru !== cur.ru)
          .sort(() => Math.random() - 0.5)
          .slice(0, 3);
        const opts = [cur, ...distractors].sort(() => Math.random() - 0.5);
        speak(cur.hanzi, { rate: 0.9, instant: true });

        pBox.innerHTML = `
          <div style="padding:12px;border-radius:12px;background:#fff;border:1.5px solid var(--jade);">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
              <span style="font-size:12px;font-weight:700;color:var(--muted);">Слово ${qIdx + 1} из ${pool.length}</span>
              <button id="quizSayAgainBtn" type="button" class="ghost" style="padding:4px 10px;font-size:13px;">🔊 Послушать</button>
            </div>
            <div style="text-align:center;font-size:32px;font-weight:800;color:var(--hanzi-color);margin:6px 0 10px;">${cur.hanzi}</div>
            <div style="display:flex;flex-direction:column;gap:6px;">
              ${opts.map((o, i) => `<button type="button" class="answer quiz-opt-btn" data-ok="${o.hanzi === cur.hanzi ? '1' : '0'}" style="padding:10px 12px;font-size:14px;text-align:left;">${o.ru}</button>`).join('')}
            </div>
          </div>
        `;
        pBox.querySelector('#quizSayAgainBtn').onclick = () => speak(cur.hanzi, { rate: 0.85, instant: true });
        pBox.querySelectorAll('.quiz-opt-btn').forEach(b => {
          b.onclick = () => {
            const isOk = b.dataset.ok === '1';
            if (isOk) { score += 1; b.classList.add('ok'); }
            else {
              b.classList.add('bad');
              pBox.querySelectorAll('.quiz-opt-btn').forEach(x => { if (x.dataset.ok === '1') x.classList.add('ok'); });
            }
            setTimeout(() => { qIdx += 1; renderQuizStep(); }, 750);
          };
        });
      };
      renderQuizStep();
    };
  }

  async function loadCommunityList() {
    const listEl = app.querySelector('#communityList');
    if (!listEl) return;
    try {
      const r = await fetch(`${SB_URL}/rest/v1/community_texts?select=id,title,body,level,hsk_ratio&title=not.like.__HSK_PROFILE__*&order=created_at.desc&limit=30`, {
        headers: { 'apikey': SB_KEY }
      });
      const items = await r.json();
      if (!Array.isArray(items) || !items.length) {
        listEl.innerHTML = `<p style="margin:0;font-size:13px;color:var(--muted);">Пока здесь пусто — стань первым, кто добавит классный текст (≥ 70% HSK)!</p>`;
        return;
      }
      const hidden = JSON.parse(safeStorage.getItem('hsk_reported_texts') || '[]');
      const visible = items.filter(it => !hidden.includes(it.id) && !String(it.title || '').startsWith('__HSK_PROFILE__:'));
      if (!visible.length) {
        listEl.innerHTML = `<p style="margin:0;font-size:13px;color:var(--muted);">Новых текстов пока нет.</p>`;
        return;
      }
      listEl.innerHTML = visible.map(it => `
        <div style="padding:10px 12px;border-radius:10px;border:1px solid var(--border);background:#FAFAFA;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;flex-wrap:wrap;">
            <b style="font-size:14px;color:var(--fg);">${it.title}</b>
            <span style="font-size:11px;font-weight:700;padding:2px 7px;border-radius:8px;background:#EDF5F0;color:var(--jade);">HSK ${it.level} · ${it.hsk_ratio}%</span>
          </div>
          <p style="margin:0 0 8px;font-size:13px;color:var(--muted);line-height:1.4;max-height:40px;overflow:hidden;">${it.body}</p>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <button class="ghost open-comm-btn" data-id="${it.id}" style="padding:6px 10px;font-size:13px;font-weight:700;border-color:var(--jade);color:var(--jade);">📖 Открыть разбор</button>
            <button class="ghost report-comm-btn" data-id="${it.id}" style="padding:5px 8px;font-size:11px;color:var(--muted);">🚩 Пожаловаться</button>
          </div>
        </div>
      `).join('');
      listEl.querySelectorAll('.open-comm-btn').forEach(btn => {
        btn.onclick = async () => {
          const item = visible.find(x => x.id === btn.dataset.id);
          if (!item) return;
          openedItem = { id: item.id, title: item.title, body: item.body, level: item.level, ratio: item.hsk_ratio };
          await loadWordsOnlyForText(item.body, allWords);
          renderMain();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        };
      });
      listEl.querySelectorAll('.report-comm-btn').forEach(btn => {
        btn.onclick = async () => {
          const id = btn.dataset.id;
          const arr = JSON.parse(safeStorage.getItem('hsk_reported_texts') || '[]');
          if (!arr.includes(id)) {
            arr.push(id);
            safeStorage.setItem('hsk_reported_texts', JSON.stringify(arr));
          }
          try {
            await fetch(`${SB_URL}/rest/v1/rpc/report_community_text`, {
              method: 'POST',
              headers: { 'apikey': SB_KEY, 'Content-Type': 'application/json' },
              body: JSON.stringify({ text_id: id })
            });
          } catch (e) {}
          loadCommunityList();
        };
      });
    } catch (e) {
      listEl.innerHTML = `<p style="margin:0;font-size:13px;color:var(--muted);">Не удалось загрузить подборку — проверь интернет.</p>`;
    }
  }

  renderMain();
}
