// GitHub Gist senkronizasyonu. Veriler gizli (secret) bir gist içinde myboy.json olarak durur.
import { state, saveCfg, merge, serialize, replaceData, normalize } from './store.js';
import { buildIcs } from './ics.js';

const API = 'https://api.github.com';
const FILE = 'myboy.json';
const ICS_FILE = 'myboy.ics';

export const syncState = { status: 'off', message: 'Senkronizasyon kapalı', busy: false };
const listeners = new Set();
export const onSync = (fn) => listeners.add(fn);
function setStatus(status, message) {
  Object.assign(syncState, { status, message });
  listeners.forEach((fn) => fn(syncState));
}

async function gh(path, opts = {}) {
  const r = await fetch(API + path, {
    ...opts,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${state.cfg.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!r.ok) {
    let msg = `GitHub ${r.status}`;
    if (r.status === 401) msg = 'Token geçersiz veya süresi dolmuş';
    else if (r.status === 403) msg = 'Yetki yok veya istek limiti aşıldı';
    else if (r.status === 404) msg = 'Gist bulunamadı (ID veya token yetkisini kontrol edin)';
    const e = new Error(msg);
    e.status = r.status;
    throw e;
  }
  return r.status === 204 ? null : r.json();
}

export const isConfigured = () => !!(state.cfg.token && state.cfg.gistId);

// Token ile bağlan: varsa mevcut MyBoy gist'ini bul, yoksa yeni gizli gist oluştur.
export async function connect(token, gistId = '') {
  state.cfg.token = token.trim();
  gistId = gistId.trim().replace(/^.*\//, '');
  if (!gistId) {
    setStatus('busy', 'Gist aranıyor…');
    for (let page = 1; page <= 5 && !gistId; page++) {
      const list = await gh(`/gists?per_page=100&page=${page}`);
      const found = list.find((g) => g.files && g.files[FILE]);
      if (found) gistId = found.id;
      if (list.length < 100) break;
    }
  }
  if (!gistId) {
    setStatus('busy', 'Yeni gizli gist oluşturuluyor…');
    const g = await gh('/gists', {
      method: 'POST',
      body: JSON.stringify({
        description: 'MyBoy – kişisel asistan verileri',
        public: false,
        files: { [FILE]: { content: serialize(state.data) } },
      }),
    });
    gistId = g.id;
  }
  state.cfg.gistId = gistId;
  saveCfg();
  await sync();
}

export function disconnect() {
  Object.assign(state.cfg, { token: '', gistId: '', owner: '', lastSync: null });
  saveCfg();
  setStatus('off', 'Senkronizasyon kapalı');
}

export function icsUrl() {
  if (!state.cfg.owner || !state.cfg.gistId) return '';
  return `https://gist.githubusercontent.com/${state.cfg.owner}/${state.cfg.gistId}/raw/${ICS_FILE}`;
}

async function readRemote() {
  const g = await gh(`/gists/${state.cfg.gistId}`);
  if (g.owner && g.owner.login && state.cfg.owner !== g.owner.login) {
    state.cfg.owner = g.owner.login;
    saveCfg();
  }
  const f = g.files && g.files[FILE];
  let content = null;
  if (f) {
    content = f.content;
    if (f.truncated) content = await (await fetch(f.raw_url, { cache: 'no-store' })).text();
  }
  let data = null;
  if (content) {
    try {
      data = JSON.parse(content);
    } catch {
      throw new Error('Gist içindeki myboy.json okunamadı');
    }
  }
  return { data, content, hasIcs: !!(g.files && g.files[ICS_FILE]), icsContent: g.files?.[ICS_FILE]?.content };
}

let pending = false;
export async function sync() {
  if (!isConfigured()) {
    setStatus('off', 'Senkronizasyon kapalı');
    return;
  }
  if (!navigator.onLine) {
    setStatus('offline', 'Çevrimdışı – değişiklikler cihazda saklanıyor');
    return;
  }
  if (syncState.busy) {
    pending = true;
    return;
  }
  syncState.busy = true;
  setStatus('busy', 'Senkronize ediliyor…');
  try {
    const remote = await readRemote();
    const merged = merge(state.data, remote.data || {});
    const mergedStr = serialize(merged);
    const files = {};
    if (!remote.content || mergedStr !== serialize(remote.data)) files[FILE] = { content: mergedStr };
    if (merged.settings.icsEnabled) {
      const ics = buildIcs(merged);
      // DTSTAMP her seferinde değiştiği için karşılaştırmada onu yok sayıyoruz
      const strip = (s) => (s || '').replace(/\r/g, '').replace(/^DTSTAMP:.*$/gm, '').trim();
      if (strip(ics) !== strip(remote.icsContent)) files[ICS_FILE] = { content: ics };
    } else if (remote.hasIcs) {
      files[ICS_FILE] = null; // takvim kapatıldıysa dosyayı sil
    }
    if (Object.keys(files).length) {
      await gh(`/gists/${state.cfg.gistId}`, { method: 'PATCH', body: JSON.stringify({ files }) });
    }
    // Senkron sırasında yapılmış yerel değişiklikleri kaybetmemek için yeniden birleştir
    const finalData = merge(state.data, merged);
    if (serialize(state.data) !== serialize(finalData)) replaceData(finalData, false);
    state.cfg.lastSync = new Date().toISOString();
    saveCfg();
    setStatus('ok', 'Senkronize');
  } catch (e) {
    console.error(e);
    setStatus('error', e.message || 'Senkronizasyon hatası');
  } finally {
    syncState.busy = false;
    if (pending) {
      pending = false;
      sync();
    }
  }
}

// İçe aktarılan veriyi doğrula
export function parseImport(text) {
  const d = JSON.parse(text);
  return normalize(d);
}
