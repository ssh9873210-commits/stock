// 시험용 가상 학생 (로컬 모드·체험판에서만 사용)
import { COMPANIES } from './data/companies.js';
import { scenarioById, settle, newPortfolio } from './engine.js';

const BOTS = [
  ['뉴스분석가', 'news'], ['배당러버', 'safe'], ['테마헌터', 'risky'],
  ['존버왕', 'hold'], ['아무거나', 'random'], ['차트요정', 'news'], ['분산투자', 'safe'], ['불나방', 'risky'],
];
const pickN = (arr, n) => [...arr].sort(() => Math.random() - 0.5).slice(0, n);

function buy(pf, prices, ids, share) {
  const budget = Math.max(0, pf.gold) * share;
  for (const id of ids) {
    const qty = Math.floor(budget / ids.length / prices[id]);
    if (qty <= 0) continue;
    pf.gold -= qty * prices[id];
    pf.holdings[id] = (pf.holdings[id] || 0) + qty;
    pf.cost[id] = (pf.cost[id] || 0) + qty * prices[id];
  }
}
function sellAll(pf, prices, ids) {
  for (const id of ids) {
    const q = pf.holdings[id];
    if (!q) continue;
    pf.gold += q * prices[id];
    delete pf.holdings[id]; delete pf.cost[id];
  }
}

function trade(bot, st) {
  const { pf } = bot;
  const p = st.prices;
  const owned = Object.keys(pf.holdings);
  if (bot.style === 'news') {
    // 뉴스 효과를 더해 보고 좋은 기업은 사고, 나쁜 기업은 판다
    const score = {};
    for (const id of st.scenarioIds) for (const e of scenarioById(id).effects) score[e.c] = (score[e.c] || 0) + e.v;
    sellAll(pf, p, owned.filter((id) => (score[id] || 0) <= 0));
    const good = Object.entries(score).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([id]) => id);
    if (good.length) buy(pf, p, good, 0.9);
  } else if (bot.style === 'hold') {
    if (!owned.length) buy(pf, p, pickN(COMPANIES.filter((c) => c.type === 'blue').map((c) => c.id), 3), 0.9);
  } else {
    if (Math.random() < 0.6) sellAll(pf, p, owned);
    const pool = COMPANIES.filter((c) => bot.style === 'safe' ? ['blue', 'div'].includes(c.type)
      : bot.style === 'risky' ? ['growth', 'theme'].includes(c.type) : true).map((c) => c.id);
    buy(pf, p, pickN(pool, bot.style === 'safe' ? 3 : 2), bot.style === 'risky' ? 0.95 : 0.7);
  }
}

// 반환값: 새로 들어간 가상 학생 수
export async function addBots(t, code, n = 5) {
  const taken = new Set((await t.listPlayers(code)).map((r) => r.nickname));
  const list = BOTS.filter(([name]) => !taken.has(`🤖${name}`)).slice(0, n);
  for (const [name, style] of list) {
    const bot = { nickname: `🤖${name}`, token: `bot-${code}-${name}`, style, pf: newPortfolio(), tradedRound: 0 };
    const send = () => t.savePlayer(code, bot.nickname, bot.token, bot.pf);
    await send();
    const unsub = t.onGame(code, (st) => {
      if (!st) return;
      if (st.kicked?.includes(bot.nickname) || st.phase === 'ended') { if (st.kicked?.includes(bot.nickname)) unsub(); return; }
      if (st.phase === 'trading' && bot.tradedRound !== st.round) {
        bot.tradedRound = st.round;
        setTimeout(() => trade(bot, st), 300 + Math.random() * 1500);
      }
      if (st.phase === 'closed' && bot.pf.closedRound !== st.round) {
        bot.pf.closedRound = st.round;
        send();
      }
      if (st.phase === 'result' && bot.pf.settledRound < st.round) {
        bot.pf.gold = settle(bot.pf, st.dividends, st.special).gold;
        bot.pf.settledRound = st.round;
      }
    });
  }
  return list.length;
}
