import { safeStorage } from './storage.js?v=13';
import { words as fallbackWords, sentences as fallbackSentences, stories as fallbackStories } from './data.js?v=2';
import { applyCachedWordFixes } from './feedback.js?v=2';

export const LEVELS_CACHE_NAME = 'hsk_levels_cache_v2';
const HARD_KEY = 'hsk_hard_words_v1';
const HARD_STREAK_KEY = 'hsk_hard_streak_v1';
const levelStore = new Map();

function shuffle(arr) {
  return arr.map(v => ({ r: Math.random(), v })).sort((a, b) => a.r - b.r).map(x => x.v);
}

async function loadSingleLessonFile(lvl, lessonNum) {
  const url = `./data/hsk${lvl}/lesson${lessonNum}.json`;
  try {
    if ('caches' in window) {
      const cache = await caches.open(LEVELS_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) return await cached.json();
    }
  } catch {}
  if (navigator.onLine) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const clone = res.clone();
        const data = await res.json();
        if ('caches' in window) {
          caches.open(LEVELS_CACHE_NAME).then(c => c.put(url, clone)).catch(() => {});
        }
        return data;
      }
    } catch {}
  }
  return null;
}

export async function loadLevelData(lvl) {
  const num = Number(lvl) || 1;
  if (levelStore.has(num)) return levelStore.get(num);

  const url = `./data/hsk${num}/hsk${num}.json`;
  let raw = null;

  try {
    if ('caches' in window) {
      const cache = await caches.open(LEVELS_CACHE_NAME);
      const cached = await cache.match(url);
      if (cached) raw = await cached.json();
    }
  } catch {}

  if (!raw && navigator.onLine) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        const clone = res.clone();
        raw = await res.json();
        if ('caches' in window) {
          caches.open(LEVELS_CACHE_NAME).then(c => c.put(url, clone)).catch(() => {});
        }
      }
    } catch {}
  }

  if (!raw) raw = await buildFallbackFromLegacyJson(num);

  const declaredCount = Array.isArray(raw.lessons) ? raw.lessons.length : 0;
  const maxProbe = Math.max(declaredCount, 15);
  const lessonFiles = [];

  for (let i = 1; i <= maxProbe; i++) {
    const lf = await loadSingleLessonFile(num, i);
    if (lf && Array.isArray(lf.words) && lf.words.length) {
      lessonFiles.push({ num: i, data: lf });
    } else if (i > Math.max(declaredCount, 4)) {
      break;
    }
  }

  const normalized = normalizeLevelPackage(num, raw, lessonFiles);
  applyCachedWordFixes(normalized.words);
  levelStore.set(num, normalized);

  const merged = [];
  const seen = new Set();
  for (const pkg of levelStore.values()) {
    for (const w of pkg.words) {
      if (!seen.has(w.id)) {
        seen.add(w.id);
        merged.push(w);
      }
    }
  }
  if (merged.length) window.__ALL_WORDS = merged;
  return normalized;
}
async function buildFallbackFromLegacyJson(lvl) {
  try {
    const res = await fetch('./hsk.json');
    if (res.ok) {
      const list = await res.json();
      const words = list.filter(w => Number(w.level) === lvl);
      if (words.length) return { level: lvl, words, sentences: [], stories: [] };
    }
  } catch {}
  return {
    level: lvl,
    words: fallbackWords.map(w => ({ ...w, level: lvl })),
    sentences: fallbackSentences.filter(s => !s.level || Number(s.level) <= lvl),
    stories: fallbackStories
  };
}

function normalizeLevelPackage(lvl, raw, lessonFiles = []) {
  const baseWords = Array.isArray(raw.words) ? raw.words.map(w => ({ ...w, level: lvl })) : [];
  const sentences = Array.isArray(raw.sentences) ? raw.sentences : [];
  const stories = Array.isArray(raw.stories) ? raw.stories : [];
  const authoredLessons = Array.isArray(raw.lessons) ? raw.lessons : [];

  const fileMap = new Map(lessonFiles.map(lf => [lf.num, lf.data]));
  const maxLessonId = Math.max(
    authoredLessons.length,
    lessonFiles.reduce((m, lf) => Math.max(m, lf.num), 0),
    baseWords.reduce((m, w) => Math.max(m, Number(w.lesson) || 0), 0)
  );

  const lessons = [];
  const allLevelWords = [];
  const seenWordIds = new Set();

  if (maxLessonId > 0) {
    const unauthoredWords = baseWords.filter(w => !w.lesson);
    let fallbackCursor = 0;
    const defaultChunk = 16;

    for (let i = 1; i <= maxLessonId; i++) {
      const meta = authoredLessons.find(l => Number(l.id) === i) || null;
      const lf = fileMap.get(i) || null;
      const explicitInBase = baseWords.filter(w => Number(w.lesson) === i);

      let lWords = [];
      if (lf && Array.isArray(lf.words) && lf.words.length) {
        lWords = lf.words.map(w => ({ ...w, level: lvl, lesson: i }));
      } else if (explicitInBase.length) {
        lWords = explicitInBase.map(w => ({ ...w, level: lvl, lesson: i }));
      } else if (unauthoredWords.length > fallbackCursor) {
        lWords = unauthoredWords
          .slice(fallbackCursor, fallbackCursor + defaultChunk)
          .map(w => ({ ...w, level: lvl, lesson: i }));
        fallbackCursor += defaultChunk;
      }

      for (const w of lWords) {
        if (!seenWordIds.has(w.id)) {
          seenWordIds.add(w.id);
          allLevelWords.push(w);
        }
      }

      lessons.push({
        id: i,
        title: (lf && lf.title) || meta?.title || `Урок ${i}`,
        grammar: (lf && lf.grammar) || meta?.grammar || [],
        authored: Boolean(lf || meta?.authored || explicitInBase.length > 0),
        words: lWords
      });
    }
  } else {
    const WORDS_PER_LESSON = 16;
    const totalLessons = Math.max(1, Math.ceil(baseWords.length / WORDS_PER_LESSON));
    for (let i = 1; i <= totalLessons; i++) {
      const sliceWords = baseWords
        .slice((i - 1) * WORDS_PER_LESSON, i * WORDS_PER_LESSON)
        .map(w => ({ ...w, level: lvl, lesson: i }));
      for (const w of sliceWords) {
        if (!seenWordIds.has(w.id)) {
          seenWordIds.add(w.id);
          allLevelWords.push(w);
        }
      }
      lessons.push({
        id: i,
        title: `Урок ${i}`,
        grammar: [],
        authored: false,
        words: sliceWords
      });
    }
  }

  return {
    level: lvl,
    lessons,
    words: allLevelWords.length ? allLevelWords : baseWords,
    sentences,
    stories
  };
}
export async function getLessonBundle(lvl, lessonIndexZeroBased) {
  const pkg = await loadLevelData(lvl);
  const lessonNum = Math.min(pkg.lessons.length, Math.max(1, Number(lessonIndexZeroBased) + 1));
  const lessonMeta = pkg.lessons[lessonNum - 1] || pkg.lessons;

  const singleFile = await loadSingleLessonFile(Number(lvl), lessonNum);
  const lessonWords = (singleFile && Array.isArray(singleFile.words) && singleFile.words.length)
    ? singleFile.words.map(w => ({ ...w, level: Number(lvl), lesson: lessonNum }))
    : lessonMeta.words;

  if (lessonWords.length) {
    applyCachedWordFixes(lessonWords);
    const all = window.__ALL_WORDS || [];
    for (const w of lessonWords) {
      if (!all.some(x => x.id === w.id)) all.push(w);
    }
    window.__ALL_WORDS = all;
  }

  let lessonSentences = (singleFile && Array.isArray(singleFile.sentences) && singleFile.sentences.length)
    ? singleFile.sentences
    : pkg.sentences.filter(s => Number(s.lesson) === lessonNum);

  if (lessonSentences.length < 4) {
    const pool = pkg.sentences.length ? pkg.sentences : fallbackSentences;
    const hanziSet = new Set(lessonWords.map(w => w.hanzi));
    lessonSentences = pool
      .map(s => {
        let hits = 0;
        hanziSet.forEach(h => { if (h && s.hanzi.includes(h)) hits++; });
        return { s, hits };
      })
      .sort((a, b) => b.hits - a.hits)
      .slice(0, 12)
      .map(x => x.s);
  }

  let lessonStories = (singleFile && Array.isArray(singleFile.stories) && singleFile.stories.length)
    ? singleFile.stories
    : pkg.stories.filter(st => Number(st.lesson) === lessonNum);

  if (!lessonStories.length) {
    const pool = pkg.stories.length ? pkg.stories : fallbackStories.filter(st => {
      const first = Number(String(st.level).split('-')) || 1;
      return first <= Number(lvl);
    });
    lessonStories = pool.length ? pool : fallbackStories;
  }

  return {
    level: Number(lvl),
    lessonNum,
    totalLessons: pkg.lessons.length,
    title: (singleFile && singleFile.title) || lessonMeta.title,
    grammar: (singleFile && singleFile.grammar) || lessonMeta.grammar,
    exerciseMix: (singleFile && Array.isArray(singleFile.exerciseMix) && singleFile.exerciseMix.length) ? singleFile.exerciseMix : null,
    authored: Boolean(singleFile || lessonMeta.authored),
    words: lessonWords,
    sentences: lessonSentences,
    stories: lessonStories,
    allLevelStories: pkg.stories.length ? pkg.stories : fallbackStories
  };
}

export function recordHardWordResult(wordId, isCorrect) {
  try {
    const hardList = JSON.parse(safeStorage.getItem(HARD_KEY) || '[]');
    const streaks = JSON.parse(safeStorage.getItem(HARD_STREAK_KEY) || '{}');

    if (!isCorrect) {
      if (!hardList.includes(wordId)) hardList.push(wordId);
      streaks[wordId] = 0;
    } else if (hardList.includes(wordId)) {
      streaks[wordId] = (streaks[wordId] || 0) + 1;
      if (streaks[wordId] >= 2) {
        const nextList = hardList.filter(id => id !== wordId);
        delete streaks[wordId];
        safeStorage.setItem(HARD_KEY, JSON.stringify(nextList));
        safeStorage.setItem(HARD_STREAK_KEY, JSON.stringify(streaks));
        return;
      }
    }
    safeStorage.setItem(HARD_KEY, JSON.stringify(hardList));
    safeStorage.setItem(HARD_STREAK_KEY, JSON.stringify(streaks));
  } catch {}
}
export function buildLessonSteps(mode, bundle, srs, goal, opts = {}) {
  const allWords = window.__ALL_WORDS || [];

  if (mode === 'mistakes') {
    let hardIds = [];
    try { hardIds = JSON.parse(safeStorage.getItem(HARD_KEY) || '[]'); } catch {}
    const mistakeWords = allWords.filter(w => hardIds.includes(w.id));
    return mistakeWords.slice(0, 15).map((w, idx, arr) => ({
      type: 'card',
      word: w,
      meta: { tier: 'hard', clearHardOnOk: true, label: `Ошибка ${idx + 1}/${arr.length}` }
    }));
  }

  if (mode === 'words') {
    let hardIds = [];
    try { hardIds = JSON.parse(safeStorage.getItem(HARD_KEY) || '[]'); } catch {}
    const lessonIds = new Set(bundle.words.map(w => w.id));
    const minAllowedLvl = Math.max(1, bundle.level - 1);
    const allowedPool = allWords.filter(w => {
      const wLvl = Number(w.level) || 1;
      return wLvl >= minAllowedLvl && wLvl <= bundle.level && !lessonIds.has(w.id);
    });

    const d = new Date();
    const todayKey = `hsk_mood_${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const mood = safeStorage.getItem(todayKey) || 'normal';

    const ratios = mood === 'high'
      ? { hard: 0.15, review: 0.15 }
      : mood === 'tired'
        ? { hard: 0.10, review: 0.30 }
        : { hard: 0.10, review: 0.15 };

    const hardCount = Math.round(goal * ratios.hard);
    const reviewCount = Math.round(goal * ratios.review);

    const problemWords = shuffle(
      allowedPool.filter(w => hardIds.includes(w.id))
    ).slice(0, hardCount);

    const problemIds = new Set(problemWords.map(w => w.id));
    const now = Date.now();
    const learnedPool = allowedPool.filter(w => !problemIds.has(w.id) && srs[w.id] && srs[w.id].reps >= 1);
    const dueLearned = shuffle(learnedPool.filter(w => (srs[w.id].due || 0) <= now));
    const reviewWords = dueLearned.slice(0, reviewCount);

    const carryOverWords = [...problemWords, ...reviewWords];

    const sortedLessonWords = [...bundle.words].sort((a, b) => {
      const ra = srs[a.id]?.reps || 0;
      const rb = srs[b.id]?.reps || 0;
      return ra - rb + (Math.random() - 0.5);
    });
    const combined = [...carryOverWords];
    for (const w of sortedLessonWords) {
      if (!combined.some(x => x.id === w.id)) combined.push(w);
      if (combined.length >= goal) break;
    }
    while (combined.length < goal && bundle.words.length > 0) {
      combined.push(bundle.words[combined.length % bundle.words.length]);
    }
    let types = ['tone', 'read', 'card', 'card', 'card'];
    if (Array.isArray(bundle.exerciseMix) && bundle.exerciseMix.length) {
      types = [...bundle.exerciseMix];
    }
    try {
      const wData = JSON.parse(safeStorage.getItem('hsk_weakness_v1') || '{}');
      let tErr = 0, rErr = 0, aErr = 0;
      for (const v of Object.values(wData)) {
        tErr += v.toneErr || 0;
        rErr += v.readErr || 0;
        aErr += v.audioErr || 0;
      }
      const maxErr = Math.max(tErr, rErr, aErr);
      if (maxErr >= 2) {
        if (tErr === maxErr) types = ['tone', 'tone', 'read', 'card'];
        else if (rErr === maxErr) types = ['read', 'read', 'tone', 'card'];
        else types = ['card', 'card', 'tone', 'read'];
      }
    } catch {}

    return combined.slice(0, goal).map((w, idx, arr) => {
      const isCarry = carryOverWords.some(cw => cw.id === w.id);
      return {
        type: types[idx % types.length],
        word: w,
        meta: {
          tier: isCarry ? 'hard' : (idx < 4 ? 'easy' : 'medium'),
          clearHardOnOk: true,
          label: isCarry ? `Повтор ошибки · ${idx + 1}/${arr.length}` : `${idx + 1}/${arr.length}`
        }
      };
    });
  }

  if (mode === 'blitz') {
    const pool = shuffle(bundle.words.filter(w => /[а-яё]/i.test(w.ru)));
    const source = pool.length >= 4 ? pool : bundle.words;
    return Array.from({ length: goal }, (_, idx) => ({
      type: 'blitz',
      word: source[idx % source.length],
      meta: { label: `${idx + 1}/${goal}` }
    }));
  }

  if (mode === 'phrases') {
    const textbook = shuffle(bundle.sentences.filter(s => s.source === 'textbook'));
    const life = shuffle(bundle.sentences.filter(s => s.source === 'life'));
    const other = shuffle(bundle.sentences.filter(s => s.source !== 'textbook' && s.source !== 'life'));
    const balanced = [];
    const maxLen = Math.max(textbook.length, life.length, other.length);
    for (let i = 0; i < maxLen; i++) {
      if (textbook[i]) balanced.push(textbook[i]);
      if (life[i]) balanced.push(life[i]);
      if (other[i]) balanced.push(other[i]);
    }
    const source = balanced.length ? balanced : bundle.sentences;
    return Array.from({ length: goal }, (_, idx) => ({
      type: 'phrase',
      sentence: source[idx % source.length],
      pool: source
    }));
  }

  const sourceStories = opts.freeMode ? bundle.allLevelStories : shuffle(bundle.stories);
  return Array.from({ length: goal }, (_, idx) => ({
    type: 'story',
    story: sourceStories[idx % sourceStories.length],
    pool: sourceStories,
    freeMode: Boolean(opts.freeMode)
  }));
}

const UI_IMMERSION_PAIRS = [
  { hanzi: '复习', re: /повторение/gi },
  { hanzi: '学习', re: /учёба|обучение/gi },
  { hanzi: '听', re: /на слух/gi },
  { hanzi: '说', re: /фразы/gi },
  { hanzi: '读', re: /тексты/gi },
  { hanzi: '安排', re: /план на день/gi },
  { hanzi: '周末', re: /выходные/gi },
  { hanzi: '开始', re: /начать/gi },
  { hanzi: '继续', re: /продолжить/gi },
  { hanzi: '完成', re: /выполнено/gi },
  { hanzi: '准备', re: /подготовка/gi },
  { hanzi: '复习', re: /ошибки/gi },
  { hanzi: '好', re: /хорошо/gi },
  { hanzi: '太棒了', re: /отлично/gi }
];

export function immerseText(text, srs) {
  let out = String(text || '');
  const allWords = window.__ALL_WORDS || [];
  if (!allWords.length || !srs) return out;

  const knownHanzi = new Set(
    allWords
      .filter(w => srs[w.id] && srs[w.id].reps >= 2)
      .map(w => w.hanzi)
  );
  if (!knownHanzi.size) return out;

  for (const item of UI_IMMERSION_PAIRS) {
    if (knownHanzi.has(item.hanzi)) {
      out = out.replace(item.re, item.hanzi);
    }
  }
  return out;
}
