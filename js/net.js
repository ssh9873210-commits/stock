// 통신 계층: Supabase 설정이 있으면 Supabase, 없으면 로컬 모드(같은 브라우저 탭끼리)
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

let transport = null;
let forced = null;

// 체험판(아티팩트)처럼 한 화면 안에서만 도는 경우 'memory' 로 지정
export function setTransportMode(mode) { forced = mode; }

export async function getTransport() {
  if (transport) return transport;
  if (forced === 'memory') transport = memoryTransport();
  else if (SUPABASE_URL && SUPABASE_ANON_KEY) {
    try { transport = await supabaseTransport(); } catch (e) { showNetError(e); throw e; }
  } else transport = localTransport();
  return transport;
}

// ---------- 메모리 모드 (한 페이지 안에서 진행자·학생·가상 학생이 함께) ----------
function memoryTransport() {
  const games = new Map();
  const players = new Map(); // code -> Map(nickname -> row)
  const listeners = new Set();
  const clone = (v) => JSON.parse(JSON.stringify(v));
  const emit = (msg) => setTimeout(() => listeners.forEach((l) => l(msg)), 0);
  const listen = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  const table = (code) => { if (!players.has(code)) players.set(code, new Map()); return players.get(code); };
  return {
    mode: 'memory',
    async createGame(code, state) { if (games.has(code)) return false; games.set(code, clone(state)); return true; },
    async getGame(code) { return games.has(code) ? clone(games.get(code)) : null; },
    async setGame(code, state) { games.set(code, clone(state)); emit({ type: 'game', code, state: clone(state) }); },
    onGame(code, cb) { return listen((m) => { if (m.type === 'game' && m.code === code) cb(clone(m.state)); }); },
    async getPlayer(code, nickname) { const r = table(code).get(nickname); return r ? clone(r) : null; },
    async savePlayer(code, nickname, token, data) {
      const cur = table(code).get(nickname);
      if (cur && cur.token !== token) return { ok: false, reason: 'taken' };
      const row = { nickname, token, data: clone(data), updatedAt: Date.now() };
      table(code).set(nickname, row);
      emit({ type: 'players', code, row: clone(row) });
      return { ok: true };
    },
    async listPlayers(code) { return [...table(code).values()].map(clone); },
    onPlayers(code, cb) {
      return listen((m) => {
        if (m.type !== 'players' || m.code !== code) return;
        if (m.row) cb([m.row], false); else cb([...table(code).values()].map(clone), true);
      });
    },
    async deletePlayer(code, nickname) { table(code).delete(nickname); emit({ type: 'players', code }); },
  };
}

// ---------- 로컬 모드 ----------
function localTransport() {
  const ch = new BroadcastChannel('stock-game');
  const listeners = new Set();
  const gameKey = (c) => `sg:game:${c}`;
  const playerPrefix = (c) => `sg:player:${c}:`;
  const read = (k, d) => JSON.parse(localStorage.getItem(k) || 'null') ?? d;
  const write = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  const emit = (msg) => { ch.postMessage(msg); listeners.forEach((l) => l(msg)); };
  ch.onmessage = (e) => listeners.forEach((l) => l(e.data));
  const listen = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
  // 학생마다 따로 저장해야 여러 탭이 동시에 써도 서로 덮어쓰지 않음.
  // 다른 탭의 localStorage 변경은 메시지보다 늦게 보일 수 있어서, 메시지에 데이터를 함께 담아 보냄.
  const rows = (code) => Object.keys(localStorage)
    .filter((k) => k.startsWith(playerPrefix(code)))
    .map((k) => read(k)).filter(Boolean);

  return {
    mode: 'local',
    async createGame(code, state) {
      if (read(gameKey(code))) return false;
      write(gameKey(code), state);
      return true;
    },
    async getGame(code) { return read(gameKey(code)); },
    async setGame(code, state) { write(gameKey(code), state); emit({ type: 'game', code, state }); },
    onGame(code, cb) {
      return listen((m) => { if (m.type === 'game' && m.code === code) cb(m.state); });
    },
    async getPlayer(code, nickname) { return read(playerPrefix(code) + nickname); },
    async savePlayer(code, nickname, token, data) {
      const cur = read(playerPrefix(code) + nickname);
      if (cur && cur.token !== token) return { ok: false, reason: 'taken' };
      const row = { nickname, token, data, updatedAt: Date.now() };
      write(playerPrefix(code) + nickname, row);
      emit({ type: 'players', code, row });
      return { ok: true };
    },
    async listPlayers(code) { return rows(code); },
    onPlayers(code, cb) {
      return listen((m) => { if (m.type === 'players' && m.code === code) { if (m.row) cb([m.row], false); else cb(rows(code), true); } });
    },
    async deletePlayer(code, nickname) {
      localStorage.removeItem(playerPrefix(code) + nickname);
      emit({ type: 'players', code });
    },
  };
}

// 연결에 실패하면 화면 맨 위에 이유를 보여 준다 (빈 화면으로 멈추지 않게)
function showNetError(e) {
  const box = document.createElement('div');
  box.style.cssText = 'position:fixed;inset:0 0 auto 0;z-index:999;padding:16px 20px;background:#d7263d;color:#fff;font:600 16px/1.5 system-ui,sans-serif';
  box.textContent = `⚠️ 서버에 연결하지 못했어요. 와이파이를 확인하고 새로고침해 주세요. (${e?.message || e})`;
  document.body.prepend(box);
}

// ---------- Supabase 모드 ----------
// 라이브러리는 저장소 안(js/vendor/supabase.js)에서 불러온다. 학교망이 외부 CDN을 막아도 동작하게.
function loadSupabaseLib() {
  if (window.supabase?.createClient) return Promise.resolve(window.supabase);
  return new Promise((resolve, reject) => {
    const el = document.createElement('script');
    el.src = new URL('./vendor/supabase.js', import.meta.url).href;
    el.onload = () => (window.supabase?.createClient ? resolve(window.supabase) : reject(new Error('Supabase 라이브러리를 불러오지 못했어요.')));
    el.onerror = () => reject(new Error('Supabase 라이브러리를 불러오지 못했어요.'));
    document.head.appendChild(el);
  });
}

// 태블릿이 잠들었다 깨거나 와이파이가 잠깐 끊기면 실시간 알림을 놓칠 수 있다.
// 그래서 (1) 다시 연결될 때, (2) 화면이 다시 보일 때, (3) 20초마다 한 번 최신 값을 직접 읽어 맞춘다.
const RESYNC_MS = 20000;
function keepInSync(resync) {
  const onVis = () => { if (document.visibilityState === 'visible') resync(); };
  document.addEventListener('visibilitychange', onVis);
  window.addEventListener('online', resync);
  const timer = setInterval(resync, RESYNC_MS);
  return () => {
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('online', resync);
    clearInterval(timer);
  };
}

async function supabaseTransport() {
  const { createClient } = await loadSupabaseLib();
  const sb = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const toRow = (r) => ({ nickname: r.nickname, token: r.token, data: r.data, updatedAt: r.updated_at });
  const must = ({ data, error }) => { if (error) throw error; return data; };

  const api = {
    mode: 'supabase',
    async createGame(code, state) {
      const { error } = await sb.from('games').insert({ code, state });
      if (error && error.code === '23505') return false; // 이미 있는 코드
      if (error) throw error;
      return true;
    },
    async getGame(code) {
      const row = must(await sb.from('games').select('state').eq('code', code).maybeSingle());
      return row ? row.state : null;
    },
    async setGame(code, state) {
      must(await sb.from('games').update({ state, updated_at: new Date().toISOString() }).eq('code', code));
    },
    onGame(code, cb) {
      let last = 0; // 같은 상태를 두 번 그리지 않도록 updatedAt 으로 걸러 냄
      const deliver = (state) => {
        if (!state || (state.updatedAt && state.updatedAt <= last)) return;
        last = state.updatedAt || Date.now();
        cb(state);
      };
      const resync = () => api.getGame(code).then(deliver).catch(() => {});
      const channel = sb.channel(`game-${code}`)
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `code=eq.${code}` },
          (p) => deliver(p.new.state))
        .subscribe((status) => { if (status === 'SUBSCRIBED') resync(); });
      const stop = keepInSync(resync);
      return () => { stop(); sb.removeChannel(channel); };
    },
    async getPlayer(code, nickname) {
      const row = must(await sb.from('players').select('*').eq('code', code).eq('nickname', nickname).maybeSingle());
      return row ? toRow(row) : null;
    },
    async savePlayer(code, nickname, token, data) {
      const existing = await api.getPlayer(code, nickname);
      if (existing && existing.token !== token) return { ok: false, reason: 'taken' };
      must(await sb.from('players').upsert({ code, nickname, token, data, updated_at: new Date().toISOString() }));
      return { ok: true };
    },
    async listPlayers(code) {
      return must(await sb.from('players').select('*').eq('code', code)).map(toRow);
    },
    onPlayers(code, cb) {
      const resync = () => api.listPlayers(code).then((rows) => cb(rows, true)).catch(() => {});
      const channel = sb.channel(`players-${code}`)
        .on('postgres_changes', { event: '*', schema: 'public', table: 'players', filter: `code=eq.${code}` },
          (p) => { if (p.new && p.new.nickname) cb([toRow(p.new)], false); else resync(); })
        .subscribe((status) => { if (status === 'SUBSCRIBED') resync(); });
      const stop = keepInSync(resync);
      return () => { stop(); sb.removeChannel(channel); };
    },
    async deletePlayer(code, nickname) {
      must(await sb.from('players').delete().eq('code', code).eq('nickname', nickname));
    },
  };
  // 연결 확인: 테이블이 없거나 키가 틀리면 여기서 바로 알려 줌
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('10초 동안 응답이 없어요. 학교 와이파이가 supabase.co 를 막고 있는지 확인해 주세요.')), 10000));
  const { error } = await Promise.race([sb.from('games').select('code').limit(1), timeout]);
  if (error) throw new Error(`Supabase 연결 실패: ${error.message}`);
  return api;
}
