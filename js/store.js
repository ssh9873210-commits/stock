// localStorage를 쓸 수 없는 환경(예: 아티팩트)에서도 멈추지 않도록 감싼 저장소
const mem = new Map();
let ok = false;
try { localStorage.setItem('sg:test', '1'); localStorage.removeItem('sg:test'); ok = true; } catch { ok = false; }

export const store = {
  get(key, fallback = null) {
    try {
      const raw = ok ? localStorage.getItem(key) : mem.get(key);
      return raw == null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  },
  set(key, value) {
    const raw = JSON.stringify(value);
    try { if (ok) localStorage.setItem(key, raw); else mem.set(key, raw); } catch { mem.set(key, raw); }
  },
  remove(key) {
    try { if (ok) localStorage.removeItem(key); } catch { /* 무시 */ }
    mem.delete(key);
  },
};
