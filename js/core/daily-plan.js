import { safeStorage, getSavedEmail, pushCloudState } from '../storage.js?v=13';
import { getEffectiveDateStr } from './pwa-install.js?v=1';

export function getTodayKey() {
  return `hsk_daily_${getEffectiveDateStr()}`;
}

export function getDaily() {
  try {
    const raw = JSON.parse(safeStorage.getItem(getTodayKey())) || {};
    return {
      words: raw.words || 0,
      blitz: raw.blitz || 0,
      phrases: raw.phrases || 0,
      stories: raw.stories || 0
    };
  } catch {
    return { words: 0, blitz: 0, phrases: 0, stories: 0 };
  }
}

export function addDaily(mode, count) {
  const d = getDaily();
  d[mode] = (d[mode] || 0) + count;
  safeStorage.setItem(getTodayKey(), JSON.stringify(d));
  if (getSavedEmail()) pushCloudState().catch(() => {});
}

export function getTodayMoodKey() {
  return `hsk_mood_${getEffectiveDateStr()}`;
}

export function getTodayMood() {
  if (safeStorage.getItem('hsk_force_mood') === '1') return '';
  return safeStorage.getItem(getTodayMoodKey()) || '';
}

export function setTodayMood(mood) {
  safeStorage.removeItem('hsk_force_mood');
  safeStorage.setItem(getTodayMoodKey(), mood);
  const prev = Number(safeStorage.getItem('hsk_tired_streak') || '0');
  const next = mood === 'tired' ? prev + 1 : 0;
  safeStorage.setItem('hsk_tired_streak', String(next));
}

export function getMainWeakness() {
  try {
    const data = JSON.parse(safeStorage.getItem('hsk_weakness_v1') || '{}');
    let audio = 0, tone = 0, read = 0;
    for (const v of Object.values(data)) {
      audio += v.audioErr || 0;
      tone += v.toneErr || 0;
      read += v.readErr || 0;
    }
    const max = Math.max(audio, tone, read);
    if (max === 0) return 'balance';
    if (tone === max) return 'tone';
    if (read === max) return 'read';
    return 'audio';
  } catch {
    return 'balance';
  }
}

export function getDynamicPlan(lessonPct = 0) {
  const mood = getTodayMood() || 'normal';
  const weak = getMainWeakness();

  const weakLabels = {
    tone: 'Фокус дня: закрепляем тоны и пиньинь',
    read: 'Фокус дня: узнавание иероглифов глазами',
    audio: 'Фокус дня: тренируем слух и темп речи',
    balance: 'Фокус дня: сбалансированная тренировка'
  };

  if (mood === 'high') {
    return {
      focusText: weakLabels[weak],
      tasks: [
        { id: 'words', title: '1. Слова на слух (усиленный)', goal: 20 },
        { id: 'blitz', title: '2. Молния на скорость', goal: 15 },
        { id: 'phrases', title: '3. Фразы в потоке', goal: 6 },
        { id: 'stories', title: '4. Диалоги и тексты', goal: 3 }
      ]
    };
  }
  if (mood === 'tired') {
    const tiredDays = Number(safeStorage.getItem('hsk_tired_streak') || '1');
    const stepUp = tiredDays >= 3;
    const secondTask = lessonPct >= 50
      ? { id: 'stories', title: '2. Лёгкий диалог', goal: stepUp ? 2 : 1 }
      : { id: 'phrases', title: '2. Короткие фразы', goal: stepUp ? 5 : 3 };
    return {
      focusText: stepUp
        ? 'Антистресс-режим (3+ дн. подряд — мягко держим темп)'
        : 'Антистресс-режим: без таймера и перегруза',
      tasks: [
        { id: 'words', title: '1. Слова на слух (повторение)', goal: stepUp ? 12 : 10 },
        secondTask
      ]
    };
  }

  const thirdTask = lessonPct >= 50
    ? { id: 'stories', title: '3. Диалоги и тексты', goal: 2 }
    : { id: 'phrases', title: '3. Фразы 50/50', goal: 5 };

  return {
    focusText: weakLabels[weak],
    tasks: [
      { id: 'words', title: '1. Слова на слух', goal: 15 },
      { id: 'blitz', title: '2. Молния', goal: 12 },
      thirdTask
    ]
  };
}
