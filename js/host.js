// 진행자 화면
import { COMPANIES, TYPES } from './data/companies.js';
import { SCENARIOS } from './data/scenarios.js';
import {
  START_TOTAL, GRADES, CATEGORIES, scenarioById, computeRound, settle, totalAsset, makeRanking, initialState,
} from './engine.js';
import { getTransport } from './net.js';
import { store } from './store.js';
import { addBots } from './bots.js';
import {
  $, esc, fmt, fmtG, cls, pctText, chgHtml, newsHtml, toast, timeLeft, mmss, companyName, ask,
} from './ui.js';

const t = await getTransport();
const HOST_KEY = 'sg:host';
let state = null;
let players = new Map(); // nickname -> { nickname, data, ... }
let unsubPlayers = null;
let selected = [];
let filter = { cat: 'all', grade: 'all', effects: false };
let closing = false;

// ---------- 시작: 이어서 하거나 새로 만들기 ----------
const saved = store.get(HOST_KEY);
if (saved?.code) {
  const s = await t.getGame(saved.code);
  if (s) { state = s; await attach(); }
}
render();

async function createGame(opts) {
  let code, ok = false;
  for (let i = 0; i < 20 && !ok; i++) {
    code = String(Math.floor(100000 + Math.random() * 900000));
    ok = await t.createGame(code, initialState(code, opts));
  }
  if (!ok) { toast('게임을 만들지 못했어요. 다시 시도해 주세요.'); return; }
  state = await t.getGame(code);
  store.set(HOST_KEY, { code });
  selected = [];
  await attach();
  render();
}

async function attach() {
  unsubPlayers?.();
  players = new Map((await t.listPlayers(state.code)).map((r) => [r.nickname, r]));
  unsubPlayers = t.onPlayers(state.code, (rows, full) => {
    if (full) players = new Map(rows.filter((r) => !state.kicked.includes(r.nickname)).map((r) => [r.nickname, r]));
    else rows.forEach((r) => { if (!state.kicked.includes(r.nickname)) players.set(r.nickname, r); });
    renderSide();
    if (state.phase === 'closed') renderMain();
  });
}

async function update(patch) {
  state = { ...state, ...patch, updatedAt: Date.now() };
  render();
  try {
    await t.setGame(state.code, state);
  } catch (e) {
    console.error(e);
    toast('저장에 실패했어요. 인터넷 연결을 확인해 주세요.');
  }
}

// ---------- 진행 동작 ----------
async function publish() {
  if (!selected.length) { toast('뉴스를 1개 이상 골라 주세요.'); return; }
  closing = false;
  const ids = [...selected];
  selected = [];
  await update({
    round: state.round + 1, phase: 'trading', scenarioIds: ids,
    usedScenarioIds: [...new Set([...state.usedScenarioIds, ...ids])],
    deadline: Date.now() + state.tradeSeconds * 1000, special: {}, divNews: [],
  });
}

async function closeTrading() {
  if (state.phase !== 'trading' || closing) return;
  closing = true;
  await update({ phase: 'closed', deadline: Date.now() });
}

async function reveal() {
  const rows = await t.listPlayers(state.code);
  rows.forEach((r) => players.set(r.nickname, r));
  const res = computeRound(state, state.scenarioIds);
  const ranking = makeRanking(rows.filter((r) => !state.kicked.includes(r.nickname)).map((r) => {
    const s = settle(r.data, res.dividends, res.special);
    return { nickname: r.nickname, total: Math.round(totalAsset({ ...r.data, gold: s.gold }, res.prices)) };
  }));
  const history = {};
  for (const c of COMPANIES) history[c.id] = [...state.history[c.id], res.prices[c.id]];
  await update({
    phase: 'result', prices: res.prices, history, dividends: res.dividends, special: res.special,
    changes: res.changes, mood: res.mood, divNews: res.divNews, ranking,
  });
}

function recommend() {
  const r = state.round + 1;
  const plan = r <= 2 ? ['yellow', 'white'] : r <= 4 ? ['red', 'yellow', 'white'] : ['red', 'yellow', 'yellow', 'white'];
  const pick = [];
  for (const g of plan) {
    const pool = SCENARIOS.filter((s) => s.grade === g && !pick.includes(s.id));
    const fresh = pool.filter((s) => !state.usedScenarioIds.includes(s.id));
    const from = fresh.length ? fresh : pool;
    if (from.length) pick.push(from[Math.floor(Math.random() * from.length)].id);
  }
  selected = pick;
  renderMain();
}

async function kick(nickname) {
  if (!(await ask(`'${nickname}' 학생을 내보낼까요? 이 닉네임으로는 다시 들어올 수 없어요.`, { ok: '내보내기' }))) return;
  players.delete(nickname);
  t.deletePlayer(state.code, nickname).catch(console.error);
  update({ kicked: [...state.kicked, nickname] });
}

async function newGame() {
  if (state && state.phase !== 'ended' && !(await ask('진행 중인 게임을 그만두고 새 게임을 만들까요?', { ok: '새 게임' }))) return;
  unsubPlayers?.();
  store.remove(HOST_KEY);
  state = null; players = new Map(); selected = [];
  render();
}

// ---------- 타이머 ----------
setInterval(() => {
  if (!state || state.phase !== 'trading') return;
  const s = timeLeft(state.deadline);
  const el = $('#bigtimer');
  if (el) { el.textContent = mmss(s); el.classList.toggle('up', s <= 10); }
  if (s <= 0) closeTrading();
}, 250);

// ---------- 그리기 ----------
function render() {
  renderTop();
  if (!state) { renderSetup(); return; }
  $('#app').innerHTML = '<div class="host-layout"><div id="mainCol"></div><div id="side"></div></div>';
  renderMain();
  renderSide();
}

function renderTop() {
  const mode = { local: '<span class="badge gray" title="같은 브라우저의 탭끼리만 연결돼요">로컬 모드</span>', memory: '<span class="badge gray">체험판</span>', supabase: '<span class="badge green">온라인</span>' }[t.mode];
  if (!state) { $('#htop').innerHTML = `<div class="title">🧑‍🏫 진행자</div>${mode}`; return; }
  const phase = { lobby: '대기 중', trading: '매매 중', closed: '마감', result: '결과 발표', ended: '게임 끝' }[state.phase];
  $('#htop').innerHTML = `
    <div class="title">🧑‍🏫 진행자</div>
    <div class="stat"><b class="num gold" style="letter-spacing:3px">${state.code}</b><span>입장 코드</span></div>
    <div class="stat"><b>${state.round} / ${state.totalRounds}</b><span>라운드</span></div>
    <span class="badge">${phase}</span>
    <div class="stat"><b>${players.size}명</b><span>참여</span></div>
    ${mode}
    <div class="spacer"></div>
    <button class="btn sm ${state.loanEnabled ? '' : 'line'}" id="loanToggle">🏦 대출 ${state.loanEnabled ? '켜짐' : '꺼짐'}</button>
    <button class="btn sm line" id="newGame">새 게임</button>`;
  $('#loanToggle').onclick = () => update({ loanEnabled: !state.loanEnabled });
  $('#newGame').onclick = newGame;
}

function renderSetup() {
  $('#app').innerHTML = `
    <div class="landing" style="padding-top:10px">
      <div class="panel">
        <h2>🎮 새 게임 만들기</h2>
        <div class="field"><label>라운드 수</label>
          <select id="rounds">${[5, 6, 7, 8, 9, 10].map((n) => `<option ${n === 7 ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
        <div class="field"><label>매매 시간</label>
          <select id="secs"><option value="120">2분</option><option value="150" selected>2분 30초</option><option value="180">3분</option></select></div>
        <button class="btn big" id="create" style="width:100%">게임 만들기</button>
        ${t.mode === 'local' ? '<p class="small muted" style="margin-top:12px">⚠ 로컬 모드예요. 같은 브라우저에서 새 탭으로 학생 화면(index.html)을 열어 시험해 볼 수 있어요.</p>' : ''}
        ${t.mode === 'memory' ? '<p class="small muted" style="margin-top:12px">체험판이에요. 게임을 만든 뒤 위쪽의 [학생 화면]으로 바꿔 직접 참여해 보세요. 가상 학생도 넣을 수 있어요.</p>' : ''}
      </div>
    </div>`;
  $('#create').onclick = () => createGame({ totalRounds: Number($('#rounds').value), tradeSeconds: Number($('#secs').value) });
}

function renderMain() {
  const el = $('#mainCol');
  if (!el) return;
  const news = () => state.scenarioIds.map((id) => newsHtml(scenarioById(id), true)).join('');
  if (state.phase === 'lobby') {
    const url = `${location.href.replace(/host\.html.*$/, '')}index.html?code=${state.code}`;
    el.innerHTML = `
      <div class="panel" style="text-align:center">
        <div class="muted">${t.mode === 'memory' ? '위쪽 [🎒 학생 화면]을 눌러 학생으로 참여해 보세요' : '학생들은 아래 주소로 들어와 입장 코드와 닉네임을 입력해요'}</div>
        <div class="bigcode"><span>${state.code}</span></div>
        ${t.mode === 'memory' ? '' : `<div class="small muted" style="word-break:break-all">${esc(url)}</div>`}
        <div class="row" style="justify-content:center;margin-top:12px">
          <label>라운드 <select id="rounds">${[5, 6, 7, 8, 9, 10].map((n) => `<option ${n === state.totalRounds ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <label>매매 시간 <select id="secs">${[[120, '2분'], [150, '2분 30초'], [180, '3분']].map(([v, l]) => `<option value="${v}" ${v === state.tradeSeconds ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        </div>
      </div>
      ${t.mode !== 'supabase' ? `<div class="panel row" style="justify-content:space-between"><span class="muted">🤖 시험용 가상 학생을 넣으면 순위 경쟁을 미리 볼 수 있어요.</span><button class="btn sm ghost" id="bots">가상 학생 5명 넣기</button></div>` : ''}
      ${pickerHtml('1라운드')}`;
    if ($('#bots')) $('#bots').onclick = async () => { const n = await addBots(t, state.code, 5); toast(`가상 학생 ${n}명이 들어왔어요.`); };
    $('#rounds').onchange = (e) => update({ totalRounds: Number(e.target.value) });
    $('#secs').onchange = (e) => update({ tradeSeconds: Number(e.target.value) });
    bindPicker();
  } else if (state.phase === 'trading') {
    el.innerHTML = `
      <div class="panel">
        <div class="bigtimer" id="bigtimer">${mmss(timeLeft(state.deadline))}</div>
        <div class="row" style="justify-content:center">
          <button class="btn line" id="ext">⏱ 30초 연장</button>
          <button class="btn danger" id="closeNow">🔒 지금 마감</button>
        </div>
      </div>
      <div class="panel"><h2>📰 라운드 ${state.round} 뉴스</h2><div class="news-list">${news()}</div></div>`;
    $('#ext').onclick = () => update({ deadline: Math.max(state.deadline, Date.now()) + 30000 });
    $('#closeNow').onclick = async () => { if (await ask('지금 매매를 마감할까요?', { ok: '마감' })) closeTrading(); };
  } else if (state.phase === 'closed') {
    const done = [...players.values()].filter((p) => p.data?.closedRound === state.round).length;
    el.innerHTML = `
      <div class="panel" style="text-align:center">
        <h2>🔒 마감! 학생들의 결과를 모으는 중</h2>
        <div class="bigtimer">${done} / ${players.size}</div>
        <p class="muted">대부분 제출되면 결과를 공개하세요. 접속이 끊긴 학생은 마지막으로 보낸 정보로 계산돼요.</p>
        <button class="btn big" id="reveal">📊 결과 공개</button>
      </div>
      <div class="panel"><h2>📰 라운드 ${state.round} 뉴스</h2><div class="news-list">${news()}</div></div>`;
    $('#reveal').onclick = reveal;
  } else if (state.phase === 'result') {
    const last = state.round >= state.totalRounds;
    el.innerHTML = `
      ${resultTableHtml()}
      ${last
        ? `<div class="panel" style="text-align:center"><h2>마지막 라운드가 끝났어요</h2><button class="btn big" id="end">🏁 최종 순위 발표</button></div>`
        : `${pickerHtml(`${state.round + 1}라운드`)}
           <div class="panel row" style="justify-content:space-between"><span class="muted">수업 시간이 부족하면 여기서 끝낼 수 있어요.</span><button class="btn line" id="end">🏁 여기서 게임 끝내기</button></div>`}`;
    $('#end').onclick = async () => { if (last || (await ask('지금 순위로 게임을 끝낼까요?', { ok: '끝내기' }))) { await update({ phase: 'ended' }); window.scrollTo(0, 0); } };
    if (!last) bindPicker();
  } else if (state.phase === 'ended') {
    const r = state.ranking;
    const pod = (i, medal, c) => r[i] ? `<div class="${c}"><div class="medal">${medal}</div><div class="nick">${esc(r[i].nickname)}</div><div class="num">${fmtG(r[i].total)}</div></div>` : '';
    el.innerHTML = `
      <div class="panel" style="text-align:center">
        <h2 style="font-size:28px">🏁 최종 순위</h2>
        <div class="podium">${pod(1, '🥈', 'p2')}${pod(0, '🥇', 'p1')}${pod(2, '🥉', 'p3')}</div>
        <button class="btn line" id="again">새 게임 만들기</button>
      </div>
      ${resultTableHtml()}`;
    $('#again').onclick = newGame;
  }
}

function resultTableHtml() {
  if (!state.round || !Object.keys(state.changes).length) return '';
  const rows = COMPANIES.map((c) => ({ c, ch: state.changes[c.id] || {} }))
    .sort((a, b) => (b.ch.pct ?? 0) - (a.ch.pct ?? 0))
    .map(({ c, ch }) => `<tr>
      <td><b>${esc(c.name)}</b> <span class="small muted">${TYPES[c.type].icon}</span></td>
      <td class="r">${chgHtml(ch.pct)}</td>
      <td class="r num">${fmtG(state.prices[c.id])}</td>
      <td>${esc(ch.reason || '')}${ch.note ? `<div class="small muted">↔ ${esc(ch.note)}</div>` : ''}</td></tr>`).join('');
  return `<div class="panel">
    <h2>📊 라운드 ${state.round} 결과 <span class="small muted">시장 분위기 <b class="${cls(state.mood)}">${pctText(state.mood)}</b></span></h2>
    ${state.divNews?.length ? `<div style="margin-bottom:8px">${state.divNews.map((d) => `<div>📢 ${esc(d)}</div>`).join('')}</div>` : ''}
    <table><thead><tr><th>기업</th><th class="r">변동</th><th class="r">새 가격</th><th>해설</th></tr></thead><tbody>${rows}</tbody></table>
  </div>`;
}

function pickerHtml(label) {
  const cats = ['all', ...Object.keys(CATEGORIES)];
  const grades = ['all', ...Object.keys(GRADES)];
  const list = SCENARIOS.filter((s) => (filter.cat === 'all' || s.category === filter.cat) && (filter.grade === 'all' || s.grade === filter.grade));
  const effText = (s) => `분위기 ${pctText(s.mood)} · ` + s.effects.map((e) => `${companyName(e.c)} ${e.v > 0 ? '+' : ''}${e.v}`).join(', ')
    + (s.divChange ? ` · 💰 ${companyName(s.divChange.c)} 배당 ${s.divChange.to} G` : '')
    + (s.special ? ` · 💰 ${companyName(s.special.c)} 특별 배당 +${s.special.extra} G` : '');
  return `<div class="panel">
    <div class="row" style="justify-content:space-between">
      <h2 style="margin:0">📰 ${label} 뉴스 고르기 <span class="small muted">(1~4개, 선택 ${selected.length}개)</span></h2>
      <div class="row">
        <label class="small"><input type="checkbox" id="effToggle" ${filter.effects ? 'checked' : ''}> 효과 미리보기 (학생에게 보이지 않게 주의)</label>
        <button class="btn sm ghost" id="rec">🎲 무작위 추천</button>
      </div>
    </div>
    <div class="tabs" style="margin-top:10px">${cats.map((c) => `<button class="tab ${filter.cat === c ? 'on' : ''}" data-cat="${c}">${c === 'all' ? '전체 분류' : `${CATEGORIES[c]} ${c}`}</button>`).join('')}</div>
    <div class="tabs">${grades.map((g) => `<button class="tab ${filter.grade === g ? 'on' : ''}" data-grade="${g}">${g === 'all' ? '전체 등급' : `${GRADES[g].icon} ${GRADES[g].label}`}</button>`).join('')}</div>
    ${selected.length ? `<div style="margin-bottom:10px"><b>선택한 뉴스:</b> ${selected.map((id) => `${GRADES[scenarioById(id).grade].icon} ${esc(scenarioById(id).title)}`).join(' / ')}</div>` : ''}
    <div class="sc-list">${list.map((s) => `
      <label class="sc ${s.grade} ${state.usedScenarioIds.includes(s.id) ? 'used' : ''} ${selected.includes(s.id) ? 'sel' : ''}">
        <input type="checkbox" data-sc="${s.id}" ${selected.includes(s.id) ? 'checked' : ''}>
        <div>
          <div class="t">${String(s.id).padStart(2, '0')}. ${esc(s.title)} ${state.usedScenarioIds.includes(s.id) ? '<span class="badge gray">사용함</span>' : ''}</div>
          <div class="small muted">${GRADES[s.grade].icon} ${GRADES[s.grade].label} · ${CATEGORIES[s.category]} ${esc(s.category)}</div>
          ${filter.effects ? `<div class="eff">${esc(effText(s))}</div>` : ''}
        </div>
      </label>`).join('')}</div>
    <div class="row" style="justify-content:flex-end;margin-top:12px">
      <button class="btn big" id="publish" ${selected.length ? '' : 'disabled'}>📢 뉴스 공개 · 매매 시작</button>
    </div>
  </div>`;
}

function bindPicker() {
  const el = $('#mainCol');
  el.querySelectorAll('[data-cat]').forEach((b) => b.onclick = () => { filter.cat = b.dataset.cat; renderMain(); });
  el.querySelectorAll('[data-grade]').forEach((b) => b.onclick = () => { filter.grade = b.dataset.grade; renderMain(); });
  el.querySelectorAll('[data-sc]').forEach((cb) => cb.onchange = () => {
    const id = Number(cb.dataset.sc);
    if (cb.checked) {
      if (selected.length >= 4) { cb.checked = false; toast('한 라운드에 뉴스는 4개까지 고를 수 있어요.'); return; }
      selected.push(id);
    } else selected = selected.filter((x) => x !== id);
    const top = $('.sc-list').scrollTop;
    renderMain();
    $('.sc-list').scrollTop = top;
  });
  $('#effToggle').onchange = (e) => { filter.effects = e.target.checked; renderMain(); };
  $('#rec').onclick = recommend;
  $('#publish').onclick = publish;
}

function renderSide() {
  const el = $('#side');
  if (!el || !state) return;
  renderTop();
  const list = [...players.values()].sort((a, b) => a.nickname.localeCompare(b.nickname, 'ko'));
  const chips = list.map((p) => {
    const done = state.phase === 'closed' && p.data?.closedRound === state.round;
    return `<span class="chip ${done ? 'done' : ''}">${done ? '✓ ' : ''}${esc(p.nickname)}${p.data?.loan ? ' 🏦' : ''}<button data-kick="${esc(p.nickname)}" title="내보내기">✕</button></span>`;
  }).join('');
  const ranking = (state.ranking || []).map((r) => `
    <tr><td>${r.rank <= 3 ? ['🥇', '🥈', '🥉'][r.rank - 1] : r.rank}</td><td class="nick" title="${esc(r.nickname)}">${esc(r.nickname)}</td>
    <td class="r num">${fmt(r.total)}</td><td class="r ${cls(r.total - START_TOTAL)}">${pctText(((r.total - START_TOTAL) / START_TOTAL) * 100)}</td></tr>`).join('');
  el.innerHTML = `
    ${state.ranking?.length ? `<div class="panel"><h2>🏆 순위</h2><div style="max-height:420px;overflow:auto">
      <table><thead><tr><th>#</th><th>닉네임</th><th class="r">총자산</th><th class="r">수익률</th></tr></thead><tbody>${ranking}</tbody></table></div></div>` : ''}
    <div class="panel"><h2>👥 참여 학생 ${list.length}명</h2>
      <div class="player-chips">${chips || '<span class="muted">아직 들어온 학생이 없어요.</span>'}</div>
      <p class="small muted" style="margin-top:10px">🏦 = 대출 중 (마지막 제출 기준)</p>
    </div>`;
  el.querySelectorAll('[data-kick]').forEach((b) => b.onclick = () => kick(b.dataset.kick));
}
