const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const CUSTOM_FILE = path.join(app.getPath('userData'), 'custom-stations.json');
let onCorrupt = () => {};

function setCorruptHandler(handler) {
  onCorrupt = handler;
}

// Throws when the file exists but cannot be read, so callers never save over it.
function read() {
  let raw;
  try {
    raw = fs.readFileSync(CUSTOM_FILE, 'utf8');
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  try {
    const data = JSON.parse(raw);
    if (Array.isArray(data)) return data;
  } catch {}
  const backup = `${CUSTOM_FILE}.corrupt-${Date.now()}`;
  fs.renameSync(CUSTOM_FILE, backup);
  onCorrupt(backup);
  return [];
}

function load() {
  try {
    return read();
  } catch (err) {
    console.error('[custom-stations] Failed to load:', err.message);
    return [];
  }
}

function save(stations) {
  const tmp = `${CUSTOM_FILE}.tmp`;
  fs.mkdirSync(path.dirname(CUSTOM_FILE), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(stations, null, 2), { encoding: 'utf8', flush: true });
  fs.renameSync(tmp, CUSTOM_FILE);
}

function add(data) {
  const stations = read();
  const station = {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`,
    name: String(data.name || '').trim(),
    streamUrl: String(data.streamUrl || '').trim(),
    genre: String(data.genre || '').trim() || 'Eigene',
    iconUrl: String(data.iconUrl || '').trim(),
    language: 'Deutsch',
    country: 'DE',
    isCustom: true,
  };
  stations.push(station);
  save(stations);
  return stations;
}

function update(id, data) {
  const stations = read();
  const idx = stations.findIndex((s) => s.id === id);
  if (idx === -1) return stations;
  stations[idx] = {
    ...stations[idx],
    name: String(data.name || '').trim() || stations[idx].name,
    streamUrl: String(data.streamUrl || '').trim() || stations[idx].streamUrl,
    genre: String(data.genre != null ? data.genre : stations[idx].genre).trim() || 'Eigene',
    iconUrl: String(data.iconUrl != null ? data.iconUrl : stations[idx].iconUrl).trim(),
  };
  save(stations);
  return stations;
}

function remove(id) {
  const stations = read().filter((s) => s.id !== id);
  save(stations);
  return stations;
}

module.exports = { setCorruptHandler, load, add, update, remove };
