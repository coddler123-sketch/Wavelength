/* global localStorage, console */
import { t, getLang } from './i18n.js';

// ── Song History Management ──────────────────────
const HISTORY_LS_KEY = 'wl.songHistory';
const MAX_HISTORY_ENTRIES = 500;

export function recordTrackHistory(title, station, bitrate) {
  if (!title || !title.trim()) return;

  const history = getHistory();
  const entry = {
    title: title.trim(),
    station: station || 'Unknown',
    bitrate: bitrate || 0,
    timestamp: Date.now(),
  };

  history.unshift(entry);
  if (history.length > MAX_HISTORY_ENTRIES) {
    history.pop();
  }

  try {
    localStorage.setItem(HISTORY_LS_KEY, JSON.stringify(history));
  } catch (err) {
    console.warn('[history] Failed to save history:', err);
  }
}

export function getHistory() {
  try {
    const stored = localStorage.getItem(HISTORY_LS_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch (err) {
    console.warn('[history] Failed to load history:', err);
    return [];
  }
}

export function clearHistory() {
  try {
    localStorage.removeItem(HISTORY_LS_KEY);
  } catch (err) {
    console.warn('[history] Failed to clear history:', err);
  }
}

export function searchHistory(query) {
  if (!query || !query.trim()) return getHistory();
  const q = query.toLowerCase();
  return getHistory().filter(
    (entry) => entry.title.toLowerCase().includes(q) || entry.station.toLowerCase().includes(q)
  );
}

export function formatHistoryTime(timestamp) {
  const date = new Date(timestamp);
  const now = new Date();
  const diff = now - date;
  const mins = Math.floor(diff / 60000);
  const hours = Math.floor(mins / 60);
  const days = Math.floor(hours / 24);

  if (mins < 1) return t('history.now');
  if (mins < 60) return t('history.minutes', mins);
  if (hours < 24) return t('history.hours', hours);
  if (days === 1) return t('history.yesterday');
  if (days < 7) return t('history.days', days);

  return date.toLocaleDateString(getLang() === 'en' ? 'en-GB' : 'de-DE');
}
