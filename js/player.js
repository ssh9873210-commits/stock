// 학생 화면
import { COMPANIES, COMPANY_MAP, TYPES, GLOSSARY } from './data/companies.js';
import {
  START_TOTAL, LOAN_AMOUNT, LOAN_RATE, scenarioById, settle, stockValue, totalAsset, newPortfolio,
} from './engine.js';
import { getTransport } from './net.js';
import { store } from './store.js';
import {
  $, esc, fmt, fmtG, cls, pctText, signG, chgHtml, typeBadge, newsHtml,
  openModal, closeModal, toast, timeLeft, mmss, companyDetailHtml, companyName,
} from './ui.js';

// me = { code, nickname, token }. onLeave(메시지): 게임에서 나가야 할 때 호출
export async function startPlayer(me, { onLeave } = {}) {
const t = await getTransport();
let state = await t.getGame(me.code);
if (!state) { onLeave?.('게임을 찾을 수 없어요.'); return; }
let alive = true;
const unsubs = [];
const leave = (msg) => {
  if (!alive) return;
  alive = false;
  unsubs.forEach((u) => u());
  clearInterval(tickTimer);
  closeModal();
  onLeave?.(msg);
};

const pfKey = `sg:pf:${me.code}:${me.nickname}`;
let pf = store.get(pfKey);
if (!pf) {
  const row = await t.getPlayer(me.code, me.nickname);
  pf = row && row.token === me.token ? row.data : newPortfolio();
  if (!row) pf.settledRound = state.round; // 중간에 들어온 학생은 지난 라운드 정산 없음
}
const save = () => store.set(pfKey, pf);
let tab = 'all';
let sending = false;

async function send() {
  save();
  try {
    const r = await t.savePlayer(me.code, me.nickname, me.token, pf);
    if (!r.ok) leave('이 닉네임은 다른 기기에서 사용 중이에요. 다른 닉네임으로 들어와 주세요.');
  } catch (e) {
    console.error(e);
    toast('전송에 실패했어요. 다시 시도할게요.');
    setTimeout(send, 3000);
  }
}

const canTrade = () => state.phase === 'trading' && timeLeft(state.deadline) > 0;
const prices = () => state.prices;

// ---------- 상태 변화 처리 ----------
async function onState(next) {
  if (!next || !alive) return;
  state = next;
  if (state.kicked?.includes(me.nickname)) {
    leave('진행자가 게임에서 내보냈어요. 다른 닉네임으로 다시 들어와 주세요.');
    return;
  }
  if (state.phase === 'closed' && pf.closedRound !== state.round && !sending) {
    sending = true;
    closeModal();
    pf.closedRound = state.round;
    await send();
    sending = false;
  }
  if ((state.phase === 'result' || state.phase === 'ended') && pf.settledRound < state.round) {
    const s = settle(pf, state.dividends, state.special);
    pf.gold = s.gold;
    pf.settledRound = state.round;
    pf.lastSettle = { round: state.round, div: s.div, interest: s.interest, detail: s.detail };
    save();
  }
  render();
}

// ---------- 게임 끝: 최종 순위 팝업 ----------
let endShown = false;
function showFinal() {
  // 체험판에서 학생 화면이 숨겨져 있으면 보일 때까지 기다렸다가 띄움
  if ($('#market')?.offsetParent === null) { setTimeout(showFinal, 500); return; }
  const r = state.ranking;
  const mine = r.find((x) => x.nickname === me.nickname);
  const pod = (i, medal, c) => r[i] ? `<div class="${c}"><div class="medal">${medal}</div><div class="nick">${esc(r[i].nickname)}</div><div class="num">${fmtG(r[i].total)}</div></div>` : '';
  openModal(`<div style="text-align:center">
      <h2 style="padding:0">🏁 게임 끝! 최종 순위</h2>
      ${mine ? `<p class="final-me">나는 <b>${mine.rank}등</b> / ${r.length}명 · 총자산 <b class="${cls(mine.total - START_TOTAL)}">${fmtG(mine.total)}</b>
        (<span class="${cls(mine.total - START_TOTAL)}">${pctText(((mine.total - START_TOTAL) / START_TOTAL) * 100)}</span>)</p>` : ''}
      <div class="podium">${pod(1, '🥈', 'p2')}${pod(0, '🥇', 'p1')}${pod(2, '🥉', 'p3')}</div>
    </div>
    <table><thead><tr><th>순위</th><th>닉네임</th><th class="r">총자산</th><th class="r">수익률</th></tr></thead><tbody>${rankRowsHtml(999)}</tbody></table>
    <p class="muted small" style="text-align:center;margin:12px 0 0">모두 수고했어요! 👏</p>`);
}

// ---------- 그리기 ----------
function render() {
  renderTop();
  renderNotice();
  renderNews();
  renderMine();
  renderRank();
  if (state.phase === 'ended' && state.ranking?.length && !endShown) { endShown = true; showFinal(); }
  renderResult();
  renderMarket();
}

function renderTop() {
  const p = prices();
  const sv = stockValue(pf.holdings, p);
  const total = totalAsset(pf, p);
  const myRank = (state.ranking || []).find((r) => r.nickname === me.nickname);
  const phaseBadge = {
    lobby: '<span class="badge gray">시작 전</span>',
    trading: '<span class="badge red">매매 중</span>',
    closed: '<span class="badge gray">마감</span>',
    result: '<span class="badge green">결과 발표</span>',
    ended: '<span class="badge">게임 끝</span>',
  }[state.phase];
  const loanBtn = state.loanEnabled || pf.loan > 0
    ? `<button class="btn sm ${pf.loan ? 'danger' : 'ghost'}" id="loanBtn">🏦 ${pf.loan ? `대출 중 ${fmtG(pf.loan)}` : '대출'}</button>` : '';
  $('#top').innerHTML = `
    <div class="title">📈 ${esc(me.nickname)}</div>
    <div class="stat"><b>${state.round ? `${state.round} / ${state.totalRounds}` : '-'}</b><span>라운드</span></div>
    ${phaseBadge}
    <div class="timer" id="timer"></div>
    <div class="spacer"></div>
    <div class="stat"><b class="num ${pf.gold < 0 ? 'down' : ''}">${fmtG(pf.gold)}</b><span>💰 골드</span></div>
    <div class="stat"><b class="num">${fmtG(sv)}</b><span>📦 주식 평가액</span></div>
    <div class="stat"><b class="num ${cls(total - START_TOTAL)}">${fmtG(total)}</b><span>🏆 총자산 (${pctText(((total - START_TOTAL) / START_TOTAL) * 100)})</span></div>
    ${myRank ? `<div class="stat"><b class="gold">${myRank.rank}등</b><span>🏅 내 순위 / ${state.ranking.length}명</span></div>` : ''}
    ${loanBtn}
    <button class="btn sm line" id="helpBtn">❓ 용어</button>`;
  $('#helpBtn').onclick = showGlossary;
  if ($('#loanBtn')) $('#loanBtn').onclick = showLoan;
  tick();
}

function tick() {
  const el = $('#timer');
  if (!el) return;
  if (state.phase === 'trading') {
    const s = timeLeft(state.deadline);
    el.textContent = `⏱ ${mmss(s)}`;
    el.classList.toggle('warn', s <= 10);
    if (s === 0 && !el.dataset.locked) { el.dataset.locked = '1'; renderMarket(); renderNotice(); }
  } else {
    el.textContent = '';
    el.classList.remove('warn');
  }
}
const tickTimer = setInterval(tick, 500);

function renderNotice() {
  const n = $('#notice');
  const msg = {
    lobby: ['⏳ 게임 시작을 기다리고 있어요', '기업 카드의 [자세히]를 눌러 어떤 회사인지 미리 살펴보세요. 시작하면 뉴스가 나와요.'],
    trading: canTrade()
      ? ['📰 뉴스를 읽고 사고팔아 보세요!', '지금 가격은 <b>뉴스가 반영되기 전</b> 가격이에요. 마감되면 뉴스에 따라 가격이 바뀌어요.']
      : ['⏰ 시간이 끝났어요', '곧 마감돼요. 잠시만 기다려 주세요.'],
    closed: ['🔒 마감! 결과를 계산하고 있어요', '가격이 어떻게 바뀔지 예상해 보세요.'],
    result: ['📊 이번 라운드 결과', state.round >= state.totalRounds ? '곧 최종 순위가 발표돼요.' : '다음 뉴스를 기다려 주세요. 아래에서 결과와 해설을 확인해 보세요.'],
    ended: ['🏁 게임이 끝났어요!', '모두 수고했어요. 최종 순위를 확인해 보세요.'],
  }[state.phase];
  n.innerHTML = `<h2 style="margin:0 0 4px">${msg[0]}</h2><div class="muted">${msg[1]}</div>`;
}

// 순위는 라운드 결과 때만 계산되므로, 매매 중에는 지난 라운드 기준 순위를 보여 줌
function rankRowsHtml(limit) {
  const ranking = state.ranking || [];
  const mine = ranking.find((r) => r.nickname === me.nickname);
  const top = ranking.slice(0, limit);
  const list = mine && !top.includes(mine) ? [...top, mine] : top;
  return list.map((r) => `
    <tr class="${r.nickname === me.nickname ? 'me' : ''}">
      <td>${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</td>
      <td class="nick" title="${esc(r.nickname)}">${esc(r.nickname)}</td>
      <td class="r num">${fmtG(r.total)}</td>
      <td class="r ${cls(r.total - START_TOTAL)}">${pctText(((r.total - START_TOTAL) / START_TOTAL) * 100)}</td>
    </tr>`).join('');
}

function renderRank() {
  const el = $('#rank');
  if (!el) return;
  const hide = state.phase === 'result' || state.phase === 'ended'; // 결과 화면에 이미 순위가 있음
  el.classList.toggle('hidden', hide);
  if (hide) return;
  const has = state.ranking?.length;
  const lastRound = state.phase === 'trading' || state.phase === 'closed' ? state.round - 1 : state.round;
  el.innerHTML = `<h2>🏆 순위 ${has ? `<small class="muted">${lastRound}라운드 결과 기준</small>` : ''}</h2>
    ${has ? `<table><tbody>${rankRowsHtml(5)}</tbody></table>
      ${state.ranking.length > 5 ? '<button class="btn sm line" id="allRank" style="width:100%;margin-top:8px">전체 순위 보기</button>' : ''}`
    : '<div class="muted">첫 라운드 결과가 나오면 순위가 보여요.</div>'}`;
  const b = el.querySelector('#allRank');
  if (b) b.onclick = () => openModal(`<h2>🏆 전체 순위</h2><p class="muted small">${lastRound}라운드 결과 기준</p>
    <table><thead><tr><th>순위</th><th>닉네임</th><th class="r">총자산</th><th class="r">수익률</th></tr></thead><tbody>${rankRowsHtml(999)}</tbody></table>`, { narrow: true });
}

function renderMine() {
  const el = $('#mine');
  if (!el) return;
  const p = prices();
  const ids = Object.keys(pf.holdings).filter((id) => pf.holdings[id] > 0);
  const rows = ids.map((id) => {
    const q = pf.holdings[id];
    const value = q * p[id];
    const profit = value - (pf.cost[id] || 0);
    return `<div class="mine-row">
      <b>${esc(COMPANY_MAP[id].name)}</b><span class="num">${fmtG(value)}</span>
      <span class="sub">${fmt(q)}주 × ${fmtG(p[id])}</span><span class="sub ${cls(profit)} nowrap">${signG(profit)}</span>
    </div>`;
  }).join('');
  el.innerHTML = `<h2>⭐ 내 주식</h2>${rows || '<div class="muted">아직 산 주식이 없어요. 오른쪽 기업 목록에서 골라 보세요.</div>'}
    ${pf.loan ? `<div class="mine-row"><b>🏦 대출</b><span class="num down">−${fmtG(pf.loan)}</span><span class="sub">매 라운드 이자 ${fmtG(Math.round(pf.loan * LOAN_RATE))}</span></div>` : ''}`;
}

function renderNews() {
  const el = $('#news');
  if (!state.scenarioIds?.length || state.phase === 'lobby') { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  el.innerHTML = `<h2>📰 라운드 ${state.round} 뉴스</h2>
    <div class="news-list">${state.scenarioIds.map((id) => newsHtml(scenarioById(id))).join('')}</div>`;
}

function renderResult() {
  const el = $('#result');
  if (state.phase !== 'result' && state.phase !== 'ended') { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const p = prices();
  const total = totalAsset(pf, p);
  const ranking = state.ranking || [];
  const mine = ranking.find((r) => r.nickname === me.nickname);
  const ls = pf.lastSettle?.round === state.round ? pf.lastSettle : null;

  const divLines = ls?.detail?.length
    ? `<div class="div-list">${ls.detail.map((d) => `<span>${esc(companyName(d.id))} <small>${d.qty}주 × ${d.per} G</small> <b class="up">+${fmt(d.amount)}</b></span>`).join('')}</div>`
    : '<div class="muted">받은 배당이 없어요. 배당을 주는 주식을 가지고 있으면 매 라운드 받을 수 있어요.</div>';

  const rows = COMPANIES.map((c) => ({ c, ch: state.changes[c.id] || {} }))
    .sort((a, b) => (b.ch.pct ?? 0) - (a.ch.pct ?? 0))
    .map(({ c, ch }) => `<tr>
      <td><b>${esc(c.name)}</b> ${pf.holdings[c.id] ? '⭐' : ''}<div class="small muted">${TYPES[c.type].icon} ${TYPES[c.type].label}</div></td>
      <td class="r">${chgHtml(ch.pct)}</td>
      <td class="r num">${fmtG(p[c.id])}</td>
      <td>${esc(ch.reason || '')}${ch.note ? `<div class="small muted">↔ ${esc(ch.note)}</div>` : ''}</td>
    </tr>`).join('');

  const top = ranking.slice(0, 10);
  const showMe = mine && !top.includes(mine);
  const rankRows = [...top, ...(showMe ? [mine] : [])].map((r) => `
    <tr class="${r.nickname === me.nickname ? 'me' : ''}">
      <td>${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</td>
      <td class="nick" title="${esc(r.nickname)}">${esc(r.nickname)}</td>
      <td class="r num">${fmtG(r.total)}</td>
      <td class="r ${cls(r.total - START_TOTAL)}">${pctText(((r.total - START_TOTAL) / START_TOTAL) * 100)}</td>
    </tr>`).join('');

  const ended = state.phase === 'ended';
  el.innerHTML = `
    <div class="panel">
      <h2 class="row" style="justify-content:space-between">${ended ? '🏁 최종 결과' : `📊 라운드 ${state.round} 결과`}
        ${ended ? '<button class="btn sm" id="finalBtn">🏆 최종 순위 보기</button>' : ''}</h2>
      <div class="kv">
        <div><span>내 순위</span><b>${mine ? `${mine.rank}등 / ${ranking.length}명` : '-'}</b></div>
        <div><span>총자산</span><b class="num ${cls(total - START_TOTAL)}">${fmtG(total)}</b></div>
        <div><span>수익률</span><b class="${cls(total - START_TOTAL)}">${pctText(((total - START_TOTAL) / START_TOTAL) * 100)}</b></div>
        <div><span>💰 받은 배당</span><b class="up">${ls ? signG(ls.div) : '0 G'}</b></div>
        ${ls?.interest ? `<div><span>🏦 대출 이자</span><b class="down">${signG(-ls.interest)}</b></div>` : ''}
        <div><span>🌫 시장 분위기</span><b class="${cls(state.mood)}">${pctText(state.mood || 0)}</b></div>
      </div>
      <h3 style="margin:14px 0 6px">💰 배당 내역</h3>${divLines}
      ${state.divNews?.length ? `<div style="margin-top:8px">${state.divNews.map((d) => `<div>📢 ${esc(d)}</div>`).join('')}</div>` : ''}
    </div>
    <div class="host-layout">
      <div class="panel"><h2>📈 기업별 결과와 해설</h2>
        <table><thead><tr><th>기업</th><th class="r">변동</th><th class="r">새 가격</th><th>왜 그럴까?</th></tr></thead><tbody>${rows}</tbody></table>
      </div>
      <div class="panel"><h2>🏆 순위</h2>
        <table><thead><tr><th>순위</th><th>닉네임</th><th class="r">총자산</th><th class="r">수익률</th></tr></thead><tbody>${rankRows || '<tr><td colspan="4" class="muted">순위 계산 중</td></tr>'}</tbody></table>
      </div>
    </div>`;
  const fb = el.querySelector('#finalBtn');
  if (fb) fb.onclick = showFinal;
}

function renderMarket() {
  const tabs = [['all', '전체'], ['mine', '⭐ 내 주식'], ...Object.entries(TYPES).map(([k, v]) => [k, `${v.icon} ${v.label}`])];
  $('#tabs').innerHTML = tabs.map(([k, l]) => `<button class="tab ${tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('');
  const p = prices();
  const trade = canTrade();
  const list = COMPANIES.filter((c) => tab === 'all' || (tab === 'mine' ? pf.holdings[c.id] > 0 : c.type === tab));
  $('#grid').innerHTML = list.map((c) => {
    const q = pf.holdings[c.id] || 0;
    const value = q * p[c.id];
    const profit = value - (pf.cost[c.id] || 0);
    const div = state.dividends[c.id];
    return `<div class="card r-${c.type} ${q ? 'owned' : ''}">
      <div class="head">
        <div class="name">${esc(c.name)} <small>(${esc(c.country)})</small></div>
        <button class="info-btn" data-act="info" data-id="${c.id}">기업 정보 ›</button>
      </div>
      <div class="sector">${esc(c.sector)}</div>
      <div class="meta">${typeBadge(c.type)}<span class="small muted nowrap">배당 ${div ? `1주당 ${div} G` : '없음'}</span></div>
      <div class="price-row"><span class="price">${fmtG(p[c.id])}</span>${chgHtml(state.changes[c.id]?.pct)}</div>
      ${q ? `<div class="own">보유 ${fmt(q)}주 · 평가 ${fmtG(value)} · <span class="${cls(profit)} nowrap">${signG(profit)}</span></div>` : ''}
      <div class="actions">
        <button class="btn buy" data-act="buy" data-id="${c.id}" ${trade ? '' : 'disabled'}>사기</button>
        <button class="btn sell" data-act="sell" data-id="${c.id}" ${trade && q ? '' : 'disabled'}>팔기</button>
      </div>
    </div>`;
  }).join('') || '<div class="muted">아직 가진 주식이 없어요.</div>';
}

// ---------- 이벤트 ----------
$('#tabs').onclick = (e) => {
  const b = e.target.closest('[data-tab]');
  if (b) { tab = b.dataset.tab; renderMarket(); }
};
$('#grid').onclick = (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const c = COMPANY_MAP[b.dataset.id];
  if (b.dataset.act === 'info') {
    openModal(companyDetailHtml(c, {
      price: state.prices[c.id], history: state.history[c.id],
      dividend: state.dividends[c.id], change: state.changes[c.id]?.pct,
    }));
  } else {
    showTrade(c, b.dataset.act);
  }
};
$('#typesBtn').onclick = () => openModal(`<h2>기업 유형</h2>
  <table>${Object.values(TYPES).map((v) => `<tr><td style="font-size:22px">${v.icon}</td><td><b>${v.label}</b><div class="muted">${esc(v.desc)}</div></td></tr>`).join('')}</table>
  <p class="muted small">같은 뉴스라도 유형에 따라 움직이는 크기가 달라요.</p>`, { narrow: true });

function showGlossary() {
  openModal(`<h2>❓ 용어 풀이</h2><table>${GLOSSARY.map(([k, v]) => `<tr><td><b>${k}</b></td><td>${esc(v)}</td></tr>`).join('')}</table>`, { narrow: true });
}

function showLoan() {
  const interest = Math.round(LOAN_AMOUNT * LOAN_RATE);
  const trade = canTrade();
  const m = openModal(`<h2>🏦 대출</h2>
    <p>은행에서 <b>${fmtG(LOAN_AMOUNT)}</b>을 빌릴 수 있어요. 게임에서 <b>한 번만</b> 빌릴 수 있어요.</p>
    <ul>
      <li>매 라운드 마감 때 이자 <b>${fmtG(interest)}</b> (${LOAN_RATE * 100}%)가 골드에서 빠져요.</li>
      <li>매매 시간에 언제든 원금 ${fmtG(LOAN_AMOUNT)}을 갚을 수 있어요.</li>
      <li>순위를 매길 때는 갚지 않은 빚을 총자산에서 빼요.</li>
    </ul>
    <div class="err" id="loanErr"></div>
    <div class="row">
      ${pf.loan
        ? `<button class="btn" id="repay" ${trade ? '' : 'disabled'}>${fmtG(pf.loan)} 갚기</button>`
        : `<button class="btn" id="borrow" ${trade && !pf.loanUsed && state.loanEnabled ? '' : 'disabled'}>${fmtG(LOAN_AMOUNT)} 빌리기</button>`}
    </div>
    ${!trade ? '<p class="muted small">매매 시간에만 빌리거나 갚을 수 있어요.</p>' : ''}
    ${pf.loanUsed && !pf.loan ? '<p class="muted small">이미 한 번 빌렸다가 갚았어요.</p>' : ''}`, { narrow: true });
  m.querySelector('#borrow')?.addEventListener('click', () => {
    if (!canTrade() || pf.loan || pf.loanUsed || !state.loanEnabled) return;
    pf.gold += LOAN_AMOUNT; pf.loan = LOAN_AMOUNT; pf.loanUsed = true;
    save(); closeModal(); toast(`${fmtG(LOAN_AMOUNT)}을 빌렸어요.`); render();
  });
  m.querySelector('#repay')?.addEventListener('click', () => {
    if (!canTrade()) return;
    if (pf.gold < pf.loan) { m.querySelector('#loanErr').textContent = '골드가 모자라요. 주식을 팔아서 골드를 마련해 보세요.'; return; }
    pf.gold -= pf.loan; pf.loan = 0;
    save(); closeModal(); toast('대출을 모두 갚았어요!'); render();
  });
}

function showTrade(c, mode) {
  const price = state.prices[c.id];
  const own = () => pf.holdings[c.id] || 0;
  const maxQty = () => (mode === 'buy' ? Math.max(0, Math.floor(pf.gold / price)) : own());
  const m = openModal(`
    <h2>${esc(c.name)} <small>(${esc(c.country)})</small></h2>
    <div class="muted">현재가 <b class="num">${fmtG(price)}</b> · 보유 ${fmt(own())}주 · 내 골드 ${fmtG(pf.gold)}</div>
    <div class="seg"><button data-m="buy" class="buy">사기</button><button data-m="sell" class="sell">팔기</button></div>
    <div class="qty">
      <button class="btn line" data-d="-10">−10</button>
      <button class="btn line" data-d="-1">−1</button>
      <input id="q" type="number" min="0" inputmode="numeric" value="1">
      <button class="btn line" data-d="1">+1</button>
      <button class="btn line" data-d="10">+10</button>
      <button class="btn ghost" data-d="max">최대</button>
    </div>
    <div id="sum" style="font-size:18px;margin-bottom:12px"></div>
    <div class="err" id="tErr"></div>
    <button class="btn big" id="go" style="width:100%"></button>`, { narrow: true });
  const q = m.querySelector('#q');
  const update = () => {
    m.querySelectorAll('[data-m]').forEach((b) => b.classList.toggle('on', b.dataset.m === mode));
    let n = Math.max(0, Math.floor(Number(q.value) || 0));
    if (n > maxQty()) n = maxQty();
    if (String(n) !== q.value) q.value = n;
    const amt = n * price;
    m.querySelector('#sum').innerHTML = mode === 'buy'
      ? `${fmt(n)}주 × ${fmtG(price)} = <b class="up">${fmtG(amt)}</b> 사용 <span class="muted small">(남는 골드 ${fmtG(pf.gold - amt)})</span>`
      : `${fmt(n)}주 × ${fmtG(price)} = <b class="down">${fmtG(amt)}</b> 받음`;
    const go = m.querySelector('#go');
    go.textContent = mode === 'buy' ? `${fmt(n)}주 사기` : `${fmt(n)}주 팔기`;
    go.className = `btn big ${mode}`;
    go.disabled = n <= 0;
    m.querySelector('#tErr').textContent = maxQty() === 0
      ? (mode === 'buy' ? '골드가 모자라서 살 수 없어요.' : '가진 주식이 없어요.') : '';
  };
  m.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.m; q.value = 1; update(); }));
  m.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => {
    q.value = b.dataset.d === 'max' ? maxQty() : (Number(q.value) || 0) + Number(b.dataset.d);
    update();
  }));
  q.addEventListener('input', update);
  m.querySelector('#go').addEventListener('click', () => {
    if (!canTrade()) { toast('지금은 사고팔 수 없어요.'); closeModal(); return; }
    const n = Math.floor(Number(q.value) || 0);
    if (n <= 0 || n > maxQty()) return;
    if (mode === 'buy') {
      pf.gold -= n * price;
      pf.holdings[c.id] = own() + n;
      pf.cost[c.id] = (pf.cost[c.id] || 0) + n * price;
      toast(`${c.name} ${fmt(n)}주를 샀어요.`);
    } else {
      const before = own();
      pf.cost[c.id] = Math.round((pf.cost[c.id] || 0) * (1 - n / before));
      pf.holdings[c.id] = before - n;
      if (!pf.holdings[c.id]) { delete pf.holdings[c.id]; delete pf.cost[c.id]; }
      pf.gold += n * price;
      toast(`${c.name} ${fmt(n)}주를 팔았어요.`);
    }
    save(); closeModal(); render();
  });
  update();
}

// ---------- 시작 ----------
await send(); // 입장 등록 (재접속이면 내 정보 갱신)
if (!alive) return;
unsubs.push(t.onGame(me.code, onState));
// 실시간 연결이 끊겼다가 돌아올 때를 대비해, 화면이 다시 보이면 상태를 한 번 확인
const onVisible = async () => { if (document.visibilityState === 'visible') onState(await t.getGame(me.code)); };
document.addEventListener('visibilitychange', onVisible);
unsubs.push(() => document.removeEventListener('visibilitychange', onVisible));
onState(state);
}
