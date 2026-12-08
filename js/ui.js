// 화면 공통 도구
import { TYPES, COMPANY_MAP } from './data/companies.js';
import { GRADES, CATEGORIES, arrow } from './engine.js';

export const $ = (sel, root = document) => root.querySelector(sel);

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const fmt = (n) => Math.round(n).toLocaleString('ko-KR');
export const fmtG = (n) => `${fmt(n)} G`;
export const cls = (v) => (v > 0 ? 'up' : v < 0 ? 'down' : 'flat');
export const pctText = (p) => `${p > 0 ? '+' : ''}${Number(p).toFixed(1)}%`;
export const signG = (n) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmt(Math.abs(n))} G`;

export function chgHtml(pct) {
  if (pct === undefined || pct === null) return '<span class="chg flat">–</span>';
  return `<span class="chg ${cls(pct)}">${arrow(pct)} ${pctText(pct)}</span>`;
}

export function typeBadge(type) {
  const t = TYPES[type];
  return `<span class="badge t-${type}" title="${esc(t.desc)}">${t.icon} ${t.label}</span>`;
}

export function newsHtml(s, big = false) {
  const g = GRADES[s.grade];
  return `<div class="news ${s.grade} ${big ? 'big' : ''}">
    <div class="grade">${g.icon} ${g.label} · ${CATEGORIES[s.category] || ''} ${esc(s.category)}</div>
    <h3>${esc(s.title)}</h3>
    <p>${esc(s.body)}</p>
  </div>`;
}

// 작은 가격 그래프 (SVG)
export function sparkline(values, w = 120, h = 36) {
  if (!values || values.length < 2) {
    return `<svg class="spark" width="${w}" height="${h}"><line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="#ced4da" stroke-dasharray="3 3"/></svg>`;
  }
  const min = Math.min(...values), max = Math.max(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * (w - 4) + 2, h - 3 - ((v - min) / span) * (h - 6)]);
  const color = values[values.length - 1] >= values[0] ? 'var(--up)' : 'var(--down)';
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  const last = pts[pts.length - 1];
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>
    <circle cx="${last[0]}" cy="${last[1]}" r="3" fill="${color}"/></svg>`;
}

// 모달
export function openModal(html, { narrow = false } = {}) {
  closeModal();
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.id = 'modal';
  bg.innerHTML = `<div class="modal ${narrow ? 'narrow' : ''}"><button class="close" data-close aria-label="닫기">✕</button>${html}</div>`;
  bg.addEventListener('click', (e) => { if (e.target === bg || e.target.closest('[data-close]')) closeModal(); });
  document.body.appendChild(bg);
  return bg.querySelector('.modal');
}
export function closeModal() { document.getElementById('modal')?.remove(); }

let toastTimer;
export function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

export function timeLeft(deadline) {
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}
export const mmss = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

// 기업 상세 페이지
export function companyDetailHtml(c, { price, history, dividend, change } = {}) {
  const t = TYPES[c.type];
  const p = price ?? c.price;
  const d = dividend ?? c.dividend;
  const list = (arr) => `<ul>${arr.map(([h, b]) => `<li><b>${esc(h)}</b>${esc(b)}</li>`).join('')}</ul>`;
  return `
    <div class="row" style="gap:8px">${typeBadge(c.type)}<span class="muted small">${esc(t.desc)}</span></div>
    <h2>${esc(c.name)} <small>(${esc(c.country)})</small></h2>
    <div class="muted">${esc(c.sector)}</div>
    <p style="margin:10px 0">${esc(c.summary)}</p>
    <div class="kv">
      <div><span>현재가</span><b class="num">${fmtG(p)}</b></div>
      <div><span>지난 라운드</span><b>${chgHtml(change)}</b></div>
      <div><span>1주당 배당 (매 라운드)</span><b class="num">${d ? fmtG(d) : '없음'}</b></div>
      <div><span>배당률</span><b class="num">${d ? ((d / p) * 100).toFixed(1) + '%' : '0%'}</b></div>
    </div>
    <h3>📈 가격 흐름 <small class="muted">(시작부터 지금까지)</small></h3>
    ${history && history.length > 1 ? priceChartHtml(history) : `<p class="muted">시작 가격은 ${fmtG(history?.[0] ?? c.price)}예요. 첫 라운드 결과가 나오면 가격 흐름이 그려져요.</p>`}
    <h3>🔍 구체적으로 하는 일</h3>${list(c.works)}
    <h3>🚀 앞으로의 비전</h3>${list(c.vision)}`;
}

// 기업 정보 창의 자세한 가격 그래프 + 라운드별 표
export function priceChartHtml(values) {
  const W = 640, H = 240, L = 56, R = 16, T = 22, B = 30;
  let min = Math.min(...values), max = Math.max(...values);
  const pad = Math.max((max - min) * 0.15, max * 0.03, 2);
  min = Math.max(0, min - pad); max += pad;
  const x = (i) => L + (i / (values.length - 1)) * (W - L - R);
  const y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const label = (i) => (i === 0 ? '시작' : `${i}R`);
  // 가로 눈금 4줄
  const grid = [0, 1, 2, 3].map((k) => {
    const v = min + ((max - min) * k) / 3;
    return `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="rgba(90,56,32,.15)"/>
      <text x="${L - 8}" y="${y(v) + 4}" text-anchor="end" font-size="12" fill="#8a6d4c">${fmt(Math.round(v))}</text>`;
  }).join('');
  const base = `<line x1="${L}" x2="${W - R}" y1="${y(values[0])}" y2="${y(values[0])}" stroke="#8a6d4c" stroke-dasharray="4 4"/>`;
  // 구간마다 오르면 빨강, 내리면 파랑
  const segs = values.slice(1).map((v, i) => {
    const color = v > values[i] ? 'var(--up)' : v < values[i] ? 'var(--down)' : '#8a6d4c';
    return `<line x1="${x(i)}" y1="${y(values[i])}" x2="${x(i + 1)}" y2="${y(v)}" stroke="${color}" stroke-width="3.5" stroke-linecap="round"/>`;
  }).join('');
  const dots = values.map((v, i) => {
    const color = i === 0 ? '#8a6d4c' : v > values[i - 1] ? 'var(--up)' : v < values[i - 1] ? 'var(--down)' : '#8a6d4c';
    const above = i === 0 || v >= values[i - 1];
    return `<circle cx="${x(i)}" cy="${y(v)}" r="5" fill="#fff" stroke="${color}" stroke-width="3"/>
      <text x="${x(i)}" y="${y(v) + (above ? -11 : 20)}" text-anchor="middle" font-size="12" font-weight="700" fill="#3a2614">${fmt(v)}</text>
      <text x="${x(i)}" y="${H - 8}" text-anchor="middle" font-size="12" fill="#8a6d4c">${label(i)}</text>`;
  }).join('');
  const first = values[0], last = values[values.length - 1];
  const totalPct = ((last - first) / first) * 100;
  const rows = values.map((v, i) => {
    const pct = i ? ((v - values[i - 1]) / values[i - 1]) * 100 : null;
    return `<tr><td>${i === 0 ? '시작' : `${i}라운드`}</td><td class="r num">${fmtG(v)}</td>
      <td class="r">${pct === null ? '<span class="muted">-</span>' : `<span class="${cls(pct)}">${pctText(pct)}</span>`}</td></tr>`;
  }).join('');
  return `<p style="margin:0 0 6px">시작 ${fmtG(first)} → 지금 ${fmtG(last)}
      <b class="${cls(totalPct)}">(${pctText(totalPct)})</b></p>
    <svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="라운드별 가격 그래프">${grid}${base}${segs}${dots}</svg>
    <details class="chart-table"><summary>라운드별 가격 표 보기</summary>
      <table><thead><tr><th>라운드</th><th class="r">가격</th><th class="r">변동</th></tr></thead><tbody>${rows}</tbody></table>
    </details>`;
}

export const companyName = (id) => COMPANY_MAP[id]?.name ?? id;


// 브라우저 기본 팝업(alert/confirm) 대신 쓰는 화면 안 대화상자
export function ask(message, { ok = '확인', cancel = '취소' } = {}) {
  return new Promise((resolve) => {
    const m = openModal(`<p style="font-size:18px;margin:8px 0 18px">${esc(message)}</p>
      <div class="row" style="justify-content:flex-end">
        ${cancel ? `<button class="btn line" data-a="0">${esc(cancel)}</button>` : ''}
        <button class="btn" data-a="1">${esc(ok)}</button></div>`, { narrow: true });
    const bg = document.getElementById('modal');
    let done = false;
    const finish = (v) => { if (done) return; done = true; closeModal(); resolve(v); };
    m.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => finish(b.dataset.a === '1')));
    new MutationObserver((_, obs) => { if (!bg.isConnected) { obs.disconnect(); finish(false); } }).observe(document.body, { childList: true });
  });
}
