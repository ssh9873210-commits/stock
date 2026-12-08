// 게임 규칙과 주가 계산 (진행자·학생 화면이 함께 사용)
import { COMPANIES, COMPANY_MAP, TYPES } from './data/companies.js';
import { SCENARIOS } from './data/scenarios.js';
import { QUIET } from './data/quiet.js';

export const START_GOLD = 10000;
// 모든 기업 주식 1주씩 들고 시작 → 시작 총자산 = 10,000 G + 주식 1주씩의 값
export const START_SHARES = 1;
export const START_TOTAL = START_GOLD + COMPANIES.reduce((a, c) => a + c.price * START_SHARES, 0);
export const LOAN_AMOUNT = 3000;
export const LOAN_RATE = 0.05;   // 매 라운드 5%
export const MOOD_CAP = 6;       // 시장 분위기 최대 ±6%
export const MOVE_CAP = 30;      // 한 라운드 최대 ±30%

export const GRADES = {
  red:    { rank: 3, icon: '🔴', label: '긴급속보' },
  yellow: { rank: 2, icon: '🟡', label: '주요뉴스' },
  white:  { rank: 1, icon: '⚪', label: '단신' },
};
export const CATEGORIES = {
  '국제 정세': '🌍', '경제': '💰', '기술·산업': '💡',
  '사회·문화': '🎭', '재난·건강': '🌪', '기업 소식': '🏢', '민심·감정': '💗', '숨은 연결': '🔍',
};

const SCENARIO_MAP = Object.fromEntries(SCENARIOS.map((s) => [s.id, s]));
export const scenarioById = (id) => SCENARIO_MAP[id];

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const sum = (arr) => arr.reduce((a, b) => a + b.value, 0);
const round1 = (v) => Math.round(v * 10) / 10;

// 충돌 규칙: 호재와 악재가 부딪치면 더 큰 뉴스 쪽은 그대로, 반대쪽은 절반만 반영.
// 더 큰 뉴스 = 등급이 높은 쪽, 등급이 같으면 효과 합이 큰 쪽. 완전히 같으면 둘 다 그대로.
export function resolveConflict(items) {
  const pos = items.filter((i) => i.value > 0);
  const neg = items.filter((i) => i.value < 0);
  if (!pos.length || !neg.length) {
    return { total: sum(items), winners: items, losers: [], conflict: false };
  }
  const strength = (arr) => [Math.max(...arr.map((i) => GRADES[i.grade].rank)), Math.abs(sum(arr))];
  const [pg, pv] = strength(pos);
  const [ng, nv] = strength(neg);
  let posWins;
  if (pg !== ng) posWins = pg > ng;
  else if (pv !== nv) posWins = pv > nv;
  else return { total: sum(items), winners: items, losers: [], conflict: true, tie: true };
  const [w, l] = posWins ? [pos, neg] : [neg, pos];
  return { total: sum(w) + sum(l) * 0.5, winners: w, losers: l, conflict: true };
}

const biggest = (arr) => arr.reduce((a, b) => (Math.abs(b.value) > Math.abs(a.value) ? b : a));

// 한 라운드 결과 계산. state.prices(뉴스 반영 전 가격) 기준.
export function computeRound(state, scenarioIds, rand = Math.random) {
  const scs = scenarioIds.map(scenarioById).filter(Boolean);
  const moodRes = resolveConflict(scs.filter((s) => s.mood).map((s) => ({ value: s.mood, grade: s.grade })));
  const mood = clamp(moodRes.total, -MOOD_CAP, MOOD_CAP);

  const prices = {};
  const changes = {};
  for (const c of COMPANIES) {
    const items = [];
    for (const s of scs) {
      for (const e of s.effects) {
        if (e.c === c.id) items.push({ value: e.v, grade: s.grade, reason: e.r, title: s.title });
      }
    }
    const res = resolveConflict(items);
    const t = TYPES[c.type];
    const noise = (rand() * 2 - 1) * t.noise;
    const pct = clamp((res.total + mood) * t.mult + noise, -MOVE_CAP, MOVE_CAP);
    const old = state.prices[c.id];
    const next = Math.max(1, Math.round(old * (1 + pct / 100)));
    prices[c.id] = next;

    let reason, note = '';
    if (!items.length) {
      // 뉴스와 관련 없는 기업: 실제 움직인 방향에 맞는 작은 소식으로 설명
      const real = ((next - old) / old) * 100;
      const q = QUIET[c.id];
      reason = real >= 0.5 ? q.up[Math.floor(rand() * q.up.length)]
        : real <= -0.5 ? q.down[Math.floor(rand() * q.down.length)] : q.flat;
      if (mood >= 2 && real > 0) note = '시장 전체 분위기도 좋았어요.';
      else if (mood <= -2 && real < 0) note = '시장 전체 분위기도 가라앉았어요.';
    } else if (res.tie) {
      reason = biggest(items).reason;
      note = '좋은 소식과 나쁜 소식이 비슷하게 맞섰어요.';
    } else {
      reason = biggest(res.winners).reason;
      if (res.losers.length) {
        note = `'${biggest(res.losers).title}' 소식이 반대로 작용했지만, 영향이 더 작았어요.`;
      }
    }
    changes[c.id] = { pct: round1(((next - old) / old) * 100), reason, note, hasNews: items.length > 0 };
  }

  const dividends = { ...state.dividends };
  const special = {};
  const divNews = [];
  for (const s of scs) {
    if (s.divChange) {
      dividends[s.divChange.c] = s.divChange.to;
      divNews.push(`${COMPANY_MAP[s.divChange.c].name} 1주당 배당이 ${s.divChange.to} G로 바뀌었어요.`);
    }
    if (s.special) {
      special[s.special.c] = (special[s.special.c] || 0) + s.special.extra;
      divNews.push(`${COMPANY_MAP[s.special.c].name} 특별 배당 1주당 +${s.special.extra} G!`);
    }
  }
  return { prices, changes, mood: round1(mood), dividends, special, divNews };
}

// 마감 후 정산: 배당 지급, 대출 이자 차감. pf = { gold, holdings, loan, ... }
export function settle(pf, dividends, special = {}) {
  let div = 0;
  const detail = [];
  for (const [id, qty] of Object.entries(pf.holdings || {})) {
    if (!qty) continue;
    const per = (dividends[id] || 0) + (special[id] || 0);
    if (per > 0) {
      div += per * qty;
      detail.push({ id, qty, per, amount: per * qty });
    }
  }
  const interest = pf.loan > 0 ? Math.round(pf.loan * LOAN_RATE) : 0;
  return { gold: pf.gold + div - interest, div, interest, detail };
}

export function stockValue(holdings, prices) {
  return Object.entries(holdings || {}).reduce((a, [id, q]) => a + q * (prices[id] || 0), 0);
}

export function totalAsset(pf, prices) {
  return pf.gold + stockValue(pf.holdings, prices) - (pf.loan || 0);
}

// 순위: 총자산 내림차순, 같은 금액은 같은 순위
export function makeRanking(entries) {
  const sorted = [...entries].sort((a, b) => b.total - a.total);
  let prevTotal = null, prevRank = 0;
  return sorted.map((e, i) => {
    const rank = e.total === prevTotal ? prevRank : i + 1;
    prevTotal = e.total; prevRank = rank;
    return { ...e, rank };
  });
}

export function initialState(code, { totalRounds = 7, tradeSeconds = 150 } = {}) {
  const prices = {}, history = {}, dividends = {};
  for (const c of COMPANIES) {
    prices[c.id] = c.price;
    history[c.id] = [c.price];
    dividends[c.id] = c.dividend;
  }
  return {
    code, totalRounds, tradeSeconds,
    round: 0, phase: 'lobby',
    scenarioIds: [], usedScenarioIds: [], deadline: null,
    prices, history, dividends, special: {},
    changes: {}, mood: 0, divNews: [],
    loanEnabled: false, ranking: [], kicked: [],
    updatedAt: Date.now(),
  };
}

export function newPortfolio() {
  const holdings = {}, cost = {};
  for (const c of COMPANIES) { holdings[c.id] = START_SHARES; cost[c.id] = c.price * START_SHARES; }
  return { gold: START_GOLD, holdings, cost, loan: 0, loanUsed: false, submittedRound: 0, settledRound: 0 };
}

// 변동 표시: ⬆⬆ / ⬆ / ➖ / ⬇ / ⬇⬇
export function arrow(pct) {
  if (pct >= 10) return '⬆⬆';
  if (pct >= 3) return '⬆';
  if (pct <= -10) return '⬇⬇';
  if (pct <= -3) return '⬇';
  return '➖';
}
