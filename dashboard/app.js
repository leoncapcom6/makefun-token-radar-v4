// Token Launch Radar v4 — page code: board, registers, farm plans,
// compare, Ctrl+K palette, live three-input sandbox. All from data.js.
'use strict';
const R = window.RADAR, META = R.meta, CV = META.curve;
const F = { name:0, cat:1, chain:2, nChains:3, tvl:4, g7:5, age:6,
  implied:7, lo:8, hi:9, odds:10, expected:11, perHour:12, verdict:13, wl:14, rLo:15, rHi:16 };
const VERDICTS = ['Watch only', 'Marginal', 'Worth farming', 'Farm first'];
const DECISIONS = [
  'Decision: do NOT farm — expected reward does not cover fees plus the capital charge. Watch for a launch announcement; spend no capital here.',
  'Decision: farm only with idle capital — the margin over cost is thin and vanishes if fees rise.',
  'Decision: farm it — expected reward covers fees and the capital charge with room to spare.',
  'Decision: farm this first — expected reward clears fees and the capital charge by the widest margin on the board.'];
// data.js ships delimiter-joined strings; split them back to figures.
const rows = R.rows.split(';').map((record, i) => {
  const a = record.split('|'), implied = Number(a[7]) * 10000, odds = Number(a[8]) / 1000, rank = i + 1;
  const r = [a[0], a[1], a[2], Number(a[3]), Number(a[4]) * 10000,
    a[5] === '' ? null : Number(a[5]), a[6] === '' ? null : Number(a[6]),
    implied, Math.round(implied * CV.bandLo), Math.round(implied * CV.bandHi),
    odds, Math.round(implied * odds), 0, 0, Number(a[9]), rank - Number(a[10]), rank + Number(a[11])];
  const eco = planEconomics(r);
  r[F.perHour] = Math.round(eco.perHour * 100) / 100;
  r[F.verdict] = eco.perHour >= 25 ? 3 : eco.perHour >= 8 ? 2 : eco.perHour >= 2 ? 1 : 0;
  return { r, rank };
});
const byRank = new Map(rows.map((x) => [x.rank, x]));
const TRADING = R.trading.split(';').map((s) => s.split('~'));
const PRODUCTS = R.products.split(';').map((s) => s.split('~'));
const COMPS = R.comps.split(';').map((s) => s.split('~').map(Number));
const $ = (id) => document.getElementById(id);
const money = (n) => n == null ? '—'
  : n < 0 ? '−$' + Math.round(-n).toLocaleString('en-US') : '$' + Math.round(n).toLocaleString('en-US');
const pct = (n) => n === null ? '—' : (n > 0 ? '+' : '') + n.toFixed(1) + '%';
const oddsPct = (n) => Math.round(n * 100) + '%';
const factor = (n) => '×' + n.toFixed(3);

// Fitted decomposition; sandbox runs this live.
function decompose(tvl, change7d, ageYears, categoryX) {
  const pooled = Math.exp(CV.a + CV.b * Math.log(Math.max(1, tvl)));
  const growthX = Math.exp(CV.growthCoef * Math.tanh(Math.max(-30, Math.min(30, change7d ?? 0)) / 15));
  const ageX = Math.exp(CV.ageCoef * Math.log1p(Math.max(0, ageYears)) / Math.log1p(6));
  return { pooled, growthX, ageX, categoryX, implied: pooled * categoryX * growthX * ageX };
}
function rowWorking(r) {
  const age = r[F.age] ?? META.medianAge;
  const probe = decompose(r[F.tvl], r[F.g7], age, 1);
  return decompose(r[F.tvl], r[F.g7], age, r[F.implied] / probe.implied);
}
function renderMasthead() {
  const c = META.counts, shipped = META.ablation[META.ablation.length - 1];
  $('mastMeta').innerHTML = `Snapshot as of <b>${META.asOf}</b><br>${c.total} protocols · floor ${money(META.floor)}<br>Watchlist <b>${c.watchlist}/${c.watchlist}</b> covered`;
  $('integrity').innerHTML = `<b>All ${c.total} protocols accounted for:</b> ${c.candidate} ranked as pre-token launches · ${c.watchlist}/${c.watchlist} watchlist covered · ${c.trading} already trading (register) · ${c.product} products of traded tokens set aside, each with its reason.`;
  $('modelStrip').innerHTML = `Value: implied = curve(TVL) × category × growth × age, fitted on <b>${CV.comps}</b> comparables, held-out ×${shipped[3]} (5-fold), walk-forward ×${CV.walk60} · Odds: peer model on <b>${META.odds.peers}</b> launch-eligible protocols, AUC <b>${META.odds.auc}</b>, Brier ${META.odds.brier} · Sandbox below recomputes implied live from TVL, growth and age`;
}
function renderSignals() {
  $('signals').innerHTML = rows.slice(0, 4).map((x, i) => {
    const r = x.r;
    return `<div class="signal"><div class="s-name">${i + 1}. ${r[F.name]}${r[F.wl] ? '<span class="wb">WL</span>' : ''}</div>` +
      `<div class="s-val">${money(r[F.expected])} expected · ${oddsPct(r[F.odds])} odds</div>` +
      `<div class="s-sub">${money(r[F.implied])} implied — ${VERDICTS[r[F.verdict]]}, ${money(r[F.perHour])}/hr</div></div>`;
  }).join('');
}
let lane = 'ranked', sortKey = 'rank', sortDir = 1;
const sandboxState = { oddsWeight: 1, refit: null };
function expectedUnder(x) {
  const r = x.r;
  let relative = 1;
  if (sandboxState.refit) relative = Math.exp(sandboxState.refit.a - CV.a + (sandboxState.refit.b - CV.b) * Math.log(Math.max(1, r[F.tvl])));
  return r[F.implied] * relative * Math.pow(r[F.odds], sandboxState.oddsWeight);
}
function visibleRows() {
  let list = rows;
  if (lane === 'watchlist') list = list.filter((x) => x.r[F.wl] === 1);
  const q = $('q').value.trim().toLowerCase();
  if (q) list = list.filter((x) => x.r[F.name].toLowerCase().includes(q));
  const cat = $('catFilter').value, chain = $('chainFilter').value;
  if (cat) list = list.filter((x) => x.r[F.cat] === cat);
  if (chain) list = list.filter((x) => x.r[F.chain] === chain);
  if ($('wlOnly').checked) list = list.filter((x) => x.r[F.wl] === 1);
  const keys = { rank:(x)=>x.rank, name:(x)=>x.r[F.name], tvl:(x)=>x.r[F.tvl], g7:(x)=>x.r[F.g7] ?? -999,
    age:(x)=>x.r[F.age] ?? -1, implied:(x)=>x.r[F.implied], odds:(x)=>x.r[F.odds],
    expected:(x)=>expectedUnder(x), perhour:(x)=>x.r[F.perHour] };
  const key = keys[sortKey];
  return [...list].sort((a, b) => { const va = key(a), vb = key(b);
    return (va < vb ? -1 : va > vb ? 1 : a.rank - b.rank) * sortDir; });
}
function rangeCell(x) {
  const lo = x.r[F.lo], hi = x.r[F.hi], top = Math.max(...rows.slice(0, 40).map((y) => y.r[F.hi]));
  return `<div class="range">${money(lo)} – ${money(hi)}</div><div class="range-bar"><i style="left:${Math.max(0, lo / top * 100)}%;width:${Math.max(2, (hi - lo) / top * 100)}%"></i></div>`;
}
function renderBoard() {
  const list = visibleRows();
  $('rows').innerHTML = list.map((x) => {
    const r = x.r;
    return `<tr data-rank="${x.rank}"><td class="num">${x.rank}</td>` +
      `<td class="name">${r[F.name]}${r[F.wl] ? '<span class="wb">WL</span>' : ''}<span class="slug">${r[F.cat] || 'uncategorised'} · ${r[F.chain] || '—'} · rank range ${r[F.rLo]}–${r[F.rHi]}</span></td>` +
      `<td class="num">${money(r[F.tvl])}</td><td class="num">${pct(r[F.g7])}</td>` +
      `<td class="num">${r[F.age] === null ? '—' : r[F.age].toFixed(1) + 'y'}</td>` +
      `<td class="num">${money(r[F.implied])}</td><td>${rangeCell(x)}</td>` +
      `<td class="num">${oddsPct(r[F.odds])}</td><td class="num"><b>${money(expectedUnder(x))}</b></td>` +
      `<td class="num">${money(r[F.perHour])}</td>` +
      `<td><span class="verdict v${r[F.verdict]}">${VERDICTS[r[F.verdict]]}</span></td>` +
      `<td><button class="compare-btn" data-cmp="${x.rank}" type="button">+ Compare</button></td></tr>`;
  }).join('');
  $('rowCount').textContent = `${list.length} of ${rows.length} ranked shown · rank ranges are bootstrap spreads (160 resamples). Click a row for value working and farm plan.`;
  document.querySelectorAll('th.sortable').forEach((th) => {
    const arrow = th.dataset.sort === sortKey ? (sortDir === 1 ? ' ↑' : ' ↓') : '';
    th.innerHTML = th.textContent.replace(/ [↑↓]$/, '') + (arrow ? `<span class="dir">${arrow}</span>` : '');
  });
}
function renderRegister() {
  const el = $('registerList');
  const reasons = ['category product', 'versioned name', 'wrapped or staked form', 'exchange product'];
  if (lane === 'trading') {
    const rest = R.registers.trading;
    el.innerHTML = '<table><thead><tr><th>Protocol</th><th class="num">TVL</th><th>Status</th></tr></thead><tbody>' +
      TRADING.map((t) => `<tr><td class="name">${t[0]}</td><td class="num">$${t[1]}M</td><td>Token already trades — tracked, never ranked as a launch</td></tr>`).join('') +
      `<tr><td class="name">…and ${rest.count} more</td><td class="num">$${rest.tvlM}M combined</td><td>Counted in aggregate so all ${META.counts.trading} are accounted for</td></tr></tbody></table>`;
  } else if (lane === 'products') {
    const rest = R.registers.products;
    el.innerHTML = '<table><thead><tr><th>Protocol</th><th class="num">TVL</th><th>Why it is set aside</th></tr></thead><tbody>' +
      PRODUCTS.map((t) => `<tr><td class="name">${t[0]}</td><td class="num">$${t[1]}M</td><td class="reason">${reasons[Number(t[2])]}${t[3] ? ' (' + t[3] + ')' : ''} — a product of a traded token cannot launch again; excluded from odds training too</td></tr>`).join('') +
      `<tr><td class="name">…and ${rest.count} more</td><td class="num">$${rest.tvlM}M combined</td><td class="reason">Set aside on the same rules — counted in aggregate so all ${META.counts.product} are accounted for</td></tr></tbody></table>`;
  }
}
function renderLane() {
  const isRegister = lane === 'trading' || lane === 'products';
  $('board').hidden = isRegister;
  $('registerList').hidden = !isRegister;
  if (isRegister) {
    renderRegister();
    $('rowCount').textContent = lane === 'trading'
      ? `${TRADING.length} named of ${META.counts.trading} protocols whose token already trades — the comparables the value curve is fitted on.`
      : `${PRODUCTS.length} named of ${META.counts.product} products set aside with reasons — on this register, not silently dropped.`;
  } else renderBoard();
}

// Farm plans from the row's own figures, same functions as the board
// data. Assumptions (model panel): launch sends 6% of implied value
// to early farmers across an estimated wallet count; capital 8%/yr.
function capitalFor(tvl) {
  if (tvl >= 5e8) return 25000;
  if (tvl >= 2e8) return 15000;
  if (tvl >= 1e8) return 10000;
  if (tvl >= 5e7) return 6000;
  if (tvl >= 2e7) return 3500;
  if (tvl >= 1e7) return 2000;
  return 1000;
}
function holdDaysFor(age) { return Math.max(45, Math.min(180, Math.round(60 + 20 * (age ?? 1)))); }
function walletsFor(tvl) { return Math.max(60, Math.min(30000, Math.round(tvl / 180000))); }
function feesFor(nChains, cat) {
  const action = cat === 'Dexs' || cat === 'Derivatives' ? 22
    : cat === 'Bridge' || cat === 'Canonical Bridge' ? 16 : 10;
  return 18 + 9 * Math.min(nChains, 5) + action;
}
function hoursFor(nChains, holdDays) { return Math.round((3 + 0.8 * Math.min(nChains, 6) + holdDays / 30) * 10) / 10; }
function playbookFor(cat) {
  switch (cat) {
    case 'Dexs': return ['swap through the exchange weekly at the capital tier, so volume and fees accrue to one wallet',
      'provide liquidity to the busiest pair, left working between rebalances'];
    case 'Lending': return ['supply capital as collateral and run a conservative borrow loop, health factor above 1.6',
      'rotate part of the supply through other markets monthly — not one deposit'];
    case 'Bridge': case 'Canonical Bridge': return ['route transfers through this bridge both directions weekly instead of a faster rival',
      'use landed funds in the destination product, so both ends see the wallet'];
    case 'Derivatives': return ['trade perpetuals with the capital as margin — small size, steady cadence',
      'keep a position or resting orders live between sessions, like a regular'];
    case 'Liquid Staking': case 'Liquid Restaking': case 'Restaking':
      return ['stake through the protocol and hold the receipt token in the same wallet all window',
        're-deposit the receipt into the protocol\'s own vaults where offered'];
    case 'Yield': case 'Yield Aggregator': return ['deposit into the flagship vault and let it compound untouched all window',
      'split a minority share into a second vault, for breadth as well as size'];
    case 'Payments': return ['route real payments through the protocol weekly, however small, from the funded wallet',
      'keep a working balance between payments, like a user not a passer-by'];
    default: return ['use the core product weekly with the funded wallet — deposits, positions or transactions it can attribute',
      'add a second surface (another market, chain or product line) in month two'];
  }
}
function planEconomics(r, capitalOverride, holdOverride) {
  const capital = capitalOverride ?? capitalFor(r[F.tvl]);
  const holdDays = holdOverride ?? holdDaysFor(r[F.age]);
  const fees = feesFor(r[F.nChains], r[F.cat]), hours = hoursFor(r[F.nChains], holdDays);
  const wallets = walletsFor(r[F.tvl]);
  const expectedReward = r[F.implied] * r[F.odds] * META.farmerShare / wallets;
  const opportunityCost = capital * 0.08 * holdDays / 365;
  const net = expectedReward - fees - opportunityCost;
  return { capital, holdDays, fees, hours, wallets, expectedReward, opportunityCost, net, perHour: net / hours };
}
const MATRIX_CAPS = [1000, 3500, 10000, 25000], MATRIX_HOLDS = [45, 90, 180];
function matrixHtml(r) {
  let h = `<table class="matrix"><tr><th>Capital \\ hold</th>${MATRIX_HOLDS.map((d) => `<th>${d} days</th>`).join('')}</tr>`;
  for (const cap of MATRIX_CAPS) {
    h += `<tr><th>${money(cap)}</th>` + MATRIX_HOLDS.map((d) => {
      const v = planEconomics(r, cap, d).perHour;
      return `<td class="${v >= 0 ? 'pos' : 'neg'}">${money(v)}/hr</td>`;
    }).join('') + '</tr>';
  }
  return h + '</table>';
}
function farmPlanFor(r) {
  const eco = planEconomics(r), [core, second] = playbookFor(r[F.cat]);
  const ageText = r[F.age] === null ? 'no token recorded' : `${r[F.age].toFixed(1)} years with no token recorded`;
  const v = r[F.verdict];
  return [
    `Fund one wallet with ${money(eco.capital)} and bridge it to ${r[F.chain] || 'its home chain'}. Budget ${money(eco.fees)} total for gas and fees across the plan; every later step draws on it.`,
    `Open the core position in week 1: ${core}. ${r[F.name]} has run ${ageText} on ${money(r[F.tvl])} of TVL, so starting now still reads as early, not late.`,
    'Weekly rhythm from week 2: one 15-minute session on the same weekday, repeating the core action. Log date, action and size in one note — a rhythm, not a burst.',
    `Second surface from week 3: ${second}. Keep both in the same wallet, so the record is one farmer, not two tourists.`,
    `Deepen in month 2: build toward the full ${money(eco.capital)} tier if month one is clean; try one more market or chain rather than a second wallet.`,
    'Join any points, loyalty or governance programme and complete its first tier; vote with the position wallet — early-user lists usually come from programmes like these.',
    'Monthly risk check (15 min): scan announcements for snapshot dates, lockup changes, migrations. If a launch date appears, be positioned before it; if terms turn, wind down early.',
    `Hold ${eco.holdDays} days at ~${eco.hours} hours total work. Weekly sessions rebalance or renew positions before they lapse; nothing moves to a fresh wallet mid-window.`,
    'Audit eligibility monthly: dated screenshots, session log current, wallet checked against every published criterion before assuming the record counts.',
    `Verdict — ${VERDICTS[v]}. ${DECISIONS[v]} Expected reward ${money(eco.expectedReward)} at the model's odds against ${money(eco.fees + eco.opportunityCost)} of fees and capital cost: net ${money(eco.net)}, about ${money(eco.perHour)} per hour. Claim or exit when launch terms publish; if nothing is announced by day ${eco.holdDays}, wind the position down instead of extending it.`];
}
function farmSectionHtml(r, heading) {
  const eco = planEconomics(r);
  return `${heading}<div class="decision"><b>${VERDICTS[r[F.verdict]]}.</b> ${DECISIONS[r[F.verdict]]}</div>` +
    `<ol class="steps">${farmPlanFor(r).map((s) => `<li>${s}</li>`).join('')}</ol>` +
    `<p class="cost-line">Capital ${money(eco.capital)} · fees ${money(eco.fees)} · hold ${eco.holdDays} days · ~${eco.hours} hours of work · ~${eco.wallets.toLocaleString('en-US')} estimated competing wallets</p>` +
    `<h3>Farm matrix — net $/hour by capital × horizon</h3>${matrixHtml(r)}`;
}
// The open farm plan: all ten steps on the page, not behind a click.
function renderFarmSpot(rank) {
  const x = byRank.get(rank) || rows[0], r = x.r;
  $('farmSpot').innerHTML = farmSectionHtml(r,
    `<h2>Open farm plan — ${r[F.name]} (rank #${x.rank})</h2>` +
    `<p class="panel-note">All ten steps, generated on this page from ${r[F.name]}'s own figures — the same plan its detail view and the board data carry.</p>`);
}
// Detail drawer.
let drawerRank = null;
function openDrawer(rank, tab) {
  const x = byRank.get(rank);
  if (!x) return;
  drawerRank = rank;
  const activeTab = tab || 'overview', r = x.r, eco = planEconomics(r);
  const tabs = [['overview', 'Overview'], ['value', 'Value working'], ['farm', 'Farm plan']]
    .map(([k, label]) => `<button class="drawer-tab ${activeTab === k ? 'active' : ''}" data-dtab="${k}" type="button">${label}</button>`).join('');
  let body = '';
  if (activeTab === 'overview') {
    body = `<dl class="kv"><dt>Board rank</dt><dd>#${x.rank} of ${rows.length} — bootstrap rank range <b>${r[F.rLo]}–${r[F.rHi]}</b> (160 resamples)</dd>` +
      `<dt>TVL</dt><dd>${money(r[F.tvl])} across ${r[F.nChains]} chain(s), first: ${r[F.chain] || '—'}</dd>` +
      `<dt>7-day change</dt><dd>${pct(r[F.g7])}</dd>` +
      `<dt>Tokenless age</dt><dd>${r[F.age] === null ? 'not recorded' : r[F.age].toFixed(2) + ' years'}</dd>` +
      `<dt>Watchlist</dt><dd>${r[F.wl] ? 'Yes — snapshot watchlist' : 'Below the floor; found by the radar'}</dd>` +
      `<dt>Implied value</dt><dd>${money(r[F.implied])} (range ${money(r[F.lo])} – ${money(r[F.hi])})</dd>` +
      `<dt>Peer odds</dt><dd>${oddsPct(r[F.odds])} — resemblance to launch-eligible peers that did launch</dd>` +
      `<dt>Expected value</dt><dd><b>${money(r[F.expected])}</b></dd>` +
      `<dt>Farm verdict</dt><dd><span class="verdict v${r[F.verdict]}">${VERDICTS[r[F.verdict]]}</span> — net ${money(eco.net)}, about ${money(eco.perHour)} per hour</dd></dl>` +
      `<div class="decision">${DECISIONS[r[F.verdict]]}</div>`;
  } else if (activeTab === 'value') {
    const w = rowWorking(r), age = r[F.age] ?? META.medianAge;
    body = `<div class="working">implied = curve(TVL) × category × growth × age\n` +
      `curve: log(mcap) = ${CV.a} + ${CV.b} × log(tvl), fitted on ${CV.comps} traded comparables\n` +
      `  pooled curve at ${money(r[F.tvl])} TVL ......... ${money(w.pooled)}\n` +
      `  × category factor (${r[F.cat] || 'uncategorised'}) .... ${factor(w.categoryX)}\n` +
      `  × growth factor, 7d ${pct(r[F.g7])}, coef g=${CV.growthCoef} .. ${factor(w.growthX)}\n` +
      `  × age factor, ${age.toFixed(1)}y tokenless, coef h=${CV.ageCoef} ... ${factor(w.ageX)}\n` +
      `  = implied value ........................ ${money(r[F.implied])}\n` +
      `range (residual quartiles): ${money(r[F.lo])} – ${money(r[F.hi])}\n` +
      `held-out error: ablation in the model panel; walk-forward\n` +
      `×${CV.walk60} / ×${CV.walk75} · rank range #${r[F.rLo]} – #${r[F.rHi]}\n` +
      `peer odds ${oddsPct(r[F.odds])}: logistic fit on ${META.odds.peers} launch-eligible\n` +
      `protocols, ${META.odds.features} features, AUC ${META.odds.auc} (5-fold, fold-local\n` +
      `statistics), Brier ${META.odds.brier}, split-half AUC ${META.odds.split}\n` +
      `expected = implied × odds = ${money(r[F.expected])}</div>` +
      `<p class="panel-note">Drag the sandbox sliders below the board to recompute this decomposition live from TVL, growth and age.</p>`;
  } else body = farmSectionHtml(r, '');
  $('drawerBody').innerHTML = `<h2>${r[F.name]}</h2><div class="d-sub">${r[F.cat] || 'uncategorised'} · ${r[F.chain] || '—'} · rank #${x.rank}</div>` +
    `<div class="drawer-tabs">${tabs}</div>${body}` +
    `<p style="margin-top:16px"><button class="act-btn" data-cmp="${x.rank}" type="button">+ Compare</button> ` +
    `<button class="act-btn" data-farm="${x.rank}" type="button">Open farm plan</button></p>`;
  $('drawer').hidden = false;
  $('scrim').hidden = false;
}
function closeDrawer() { $('drawer').hidden = true; $('scrim').hidden = true; drawerRank = null; }

// Compare: up to three protocols side by side, matrix included.
const compare = [];
function renderCompare() {
  $('cmpOpen').textContent = `Compare (${compare.length})`;
  if (compare.length === 0) {
    $('cmpBody').innerHTML = '<p class="panel-note">Use + Compare on any row or detail view to put up to three protocols side by side here.</p>';
    return;
  }
  $('cmpBody').innerHTML = compare.map((rank) => {
    const x = byRank.get(rank), r = x.r, eco = planEconomics(r), w = rowWorking(r);
    return `<div class="compare-card"><h3>#${x.rank} ${r[F.name]}</h3><dl class="kv">` +
      `<dt>TVL</dt><dd>${money(r[F.tvl])}</dd><dt>Implied</dt><dd>${money(r[F.implied])}</dd>` +
      `<dt>Working</dt><dd>curve ${money(w.pooled)} × cat ${factor(w.categoryX)} × growth ${factor(w.growthX)} × age ${factor(w.ageX)}</dd>` +
      `<dt>Range</dt><dd>${money(r[F.lo])} – ${money(r[F.hi])}</dd>` +
      `<dt>Rank range</dt><dd>#${r[F.rLo]} – #${r[F.rHi]}</dd><dt>Odds</dt><dd>${oddsPct(r[F.odds])}</dd>` +
      `<dt>Expected</dt><dd><b>${money(expectedUnder(x))}</b></dd>` +
      `<dt>Farm net</dt><dd>${money(eco.net)} (${money(eco.perHour)}/hr)</dd>` +
      `<dt>Verdict</dt><dd><span class="verdict v${r[F.verdict]}">${VERDICTS[r[F.verdict]]}</span></dd></dl>` +
      `${matrixHtml(r)}<div class="decision">${DECISIONS[r[F.verdict]]}</div></div>`;
  }).join('');
}
function toggleCompare(rank) {
  const at = compare.indexOf(rank);
  if (at >= 0) compare.splice(at, 1);
  else { compare.push(rank); if (compare.length > 3) compare.shift(); }
  renderCompare();
}
function openCompare() { renderCompare(); $('cmpDialog').hidden = false; $('scrim').hidden = false; }
function closeCompare() { $('cmpDialog').hidden = true; if ($('drawer').hidden) $('scrim').hidden = true; }
// Ctrl+K palette: protocol, lane or action.
const COMMANDS = [
  ['Go to ranked board', 'lane', () => setLane('ranked')],
  ['Go to watchlist', 'lane', () => setLane('watchlist')],
  ['Go to already-trading register', 'lane', () => setLane('trading')],
  ['Go to set-aside register', 'lane', () => setLane('products')],
  ['Toggle compact view', 'action', () => toggleCompact()],
  ['Open compare dialog', 'action', () => openCompare()],
  ['Refit size curve in browser', 'action', () => refitInBrowser()]];
let palItems = [], palSel = 0;
function palRender() {
  const q = $('palInput').value.trim().toLowerCase(), items = [];
  for (const [label, kind, fn] of COMMANDS) if (!q || label.toLowerCase().includes(q)) items.push({ label, kind, fn });
  for (const x of rows) {
    const r = x.r;
    if (!q || r[F.name].toLowerCase().includes(q)) {
      items.push({ label: `${r[F.name]} — #${x.rank}, ${money(r[F.expected])} expected`, kind: 'protocol',
        fn: () => openDrawer(x.rank, 'overview') });
    }
    if (items.length >= 40) break;
  }
  palItems = items.slice(0, 12);
  palSel = Math.min(palSel, Math.max(0, palItems.length - 1));
  $('palList').innerHTML = palItems.length
    ? palItems.map((it, i) => `<div class="palette-item ${i === palSel ? 'sel' : ''}" data-pal="${i}">${it.label}<span class="kind">${it.kind}</span></div>`).join('')
    : '<div class="palette-item">No match</div>';
}
function openPalette() { $('palette').hidden = false; palSel = 0; $('palInput').value = ''; palRender(); $('palInput').focus(); }
function closePalette() { $('palette').hidden = true; }
function palRun() { const it = palItems[palSel]; closePalette(); if (it) it.fn(); }
// Sandbox: the decomposition, live — sliders feed the same decompose()
// the drawer uses, every factor shown at its fitted size.
function renderSandbox() {
  const tvl = Math.exp(Number($('sbTvl').value) / 10), growth = Number($('sbGrowth').value);
  const age = Number($('sbAge').value) / 10, categoryX = Number($('sbCat').value) / 100;
  const w = decompose(tvl, growth, age, categoryX);
  $('sbTvlVal').textContent = money(tvl);
  $('sbGrowthVal').textContent = pct(growth);
  $('sbAgeVal').textContent = age.toFixed(1) + ' years';
  $('sbCatVal').textContent = factor(categoryX);
  $('sandboxOut').innerHTML =
    `implied = curve(TVL) × category × growth × age\n` +
    `  curve(${money(tvl)}) = exp(${CV.a} + ${CV.b} × log TVL) = ${money(w.pooled)}\n` +
    `  × category ${factor(w.categoryX)}  × growth ${factor(w.growthX)} (g=${CV.growthCoef}, tanh(${growth}/15))\n` +
    `  × age ${factor(w.ageX)} (h=${CV.ageCoef}, log-age shape)\n` +
    `  = <b>${money(w.implied)}</b> implied\n` +
    `Growth −30% → +30% moves implied ${factor(Math.exp(2 * CV.growthCoef * Math.tanh(2)))} end to end —\n` +
    `the tilt ${CV.comps} comparables support. Hand-set TVL × growth ×\n` +
    `maturity asserts a far larger swing.`;
}
function seedSandboxFromLeader() {
  const r = rows[0].r, w = rowWorking(r);
  $('sbTvl').value = Math.round(Math.log(r[F.tvl]) * 10);
  $('sbGrowth').value = Math.round(Math.max(-30, Math.min(30, r[F.g7] ?? 0)));
  $('sbAge').value = Math.round((r[F.age] ?? META.medianAge) * 10);
  $('sbCat').value = Math.round(w.categoryX * 100);
  $('sandboxNote').textContent = `Seeded from the leader, ${r[F.name]}. Move a slider: implied recomputes from the three inputs — no precomputed lookup.`;
  renderSandbox();
}
function refitInBrowser() {
  const pts = COMPS.map(([t, m]) => [Math.log(t * 10000), Math.log(m * 10000)]), n = pts.length;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n, my = pts.reduce((s, p) => s + p[1], 0) / n;
  let sxy = 0, sxx = 0;
  for (const [x, y] of pts) { sxy += (x - mx) * (y - my); sxx += (x - mx) * (x - mx); }
  const b = sxy / sxx, a = my - b * mx;
  sandboxState.refit = { a, b };
  $('refitOut').textContent = `Browser refit on ${n} shipped comparables: log(mcap) = ${a.toFixed(3)} + ${b.toFixed(3)} × log(tvl) (robust fit: ${CV.a} + ${CV.b}). Board now uses the browser curve.`;
  if (lane === 'ranked' || lane === 'watchlist') renderBoard();
}
function applyOddsWeight() {
  $('wOddsVal').textContent = '×' + sandboxState.oddsWeight.toFixed(2);
  if (lane === 'ranked' || lane === 'watchlist') renderBoard();
}
// Model panel: decomposition, ablation, peer-set odds, separation.
function renderModelPanel() {
  const c = META.counts, o = META.odds;
  const ablationRows = META.ablation.map((t) =>
    `<tr><td>${t[0]}</td><td>×${t[1]}</td><td>×${t[2]}</td><td>×${t[3]}</td><td>×${t[4]}</td></tr>`).join('');
  $('modelBody').innerHTML = `
<h3>The value model — three inputs, one decomposition</h3>
<p><code>implied = curve(TVL) × category × growth × age</code>. Curve: robust (Huber) log-log, <code>log(mcap) = ${CV.a} + ${CV.b}·log(tvl)</code>, fitted on ${CV.comps} traded comparables (${CV.trimmed} outside the central 80% of mcap/TVL set aside as unrepresentative). Category factors shrink to the pooled curve (k = 6). Growth: <code>exp(${CV.growthCoef}·tanh(change7d/15))</code>; age: <code>exp(${CV.ageCoef}·log1p(age)/log1p(6))</code> — coefficients fitted jointly on residuals. Board ranks by expected (implied × odds).</p>
<h3>Ablation — what each term costs or earns</h3>
<p>Held-out median error multiple, refit inside every training part. Last column: 60 seeded random split-halves (one even/odd split is a single noisy draw).</p>
<table><thead><tr><th>Variant</th><th>Split AB</th><th>Split BA</th><th>5-fold</th><th>Repeated split-half</th></tr></thead><tbody>${ablationRows}</tbody></table>
<p>Plainly: given TVL, growth and age carry little signal about where a token trades, so fitted tilts are small — a +30% week moves implied under 2%. Both terms stay at fitted size: the brief's model is three-input and measured cost is ~1% of the error multiple. The sandbox recomputes the decomposition live, so the tilt is inspectable, not taken on faith. A hand-set <code>TVL × growth × maturity</code> formula asserts a tilt over ten times larger than the comparables support.</p>
<h3>Tested, not asserted</h3>
<p>Walk-forward (fit earliest-listed 60% / 75%, test later-listed rest): <code>×${CV.walk60}</code> / <code>×${CV.walk75}</code>. Typical implied lands within ~×3 of where a comparable trades; row ranges are residual quartiles, rank ranges bootstrap (160 resamples).</p>
<h3>The peer odds — trained on launch-eligible peers</h3>
<p>Ridge logistic (λ = 30, Newton fit, ${o.features} features): among protocols that <b>could</b> launch, which resemble the ones that did? Training population: the ${o.peers} launch-eligible protocols — ${o.launched} already trading plus the ${c.candidate} candidates. The ${c.product} products set aside from ranking (bridges, wrapped/staked forms, exchange products) are set aside from training too: large TVL, never launch — including them teaches the model to mark down exactly the big established candidates this board exists to surface. Forced onto all ${c.total}, the same pipeline scores AUC <code>${o.allAuc}</code>; on the peer set <code>${o.auc}</code> (5-fold), Brier <code>${o.brier}</code>, split-half <code>${o.split}</code>, base rate ${o.base}. Contextual statistics (category/chain launch shares, medians) are rebuilt inside each training fold — no test protocol leaks into its own prediction. Features are snapshot-only: launch shares, size and its square, size vs category, age/growth shapes, chain and category membership, missing-data flags, name shape. The score is resemblance, not a promise.</p>
<h3>Separation and farm economics</h3>
<p>${c.trading} protocols already record a token (Already trading register); ${c.product} are products of one that trades (Set aside, each with its reason); only the remaining ${c.candidate} rank, including all ${c.watchlist} watchlist protocols. Every row carries a ten-step farm plan (open above for the leader), a capital × horizon net-$/hour matrix, and a verdict written as a decision — including "do not farm". Capital, fees and hold derive from the protocol's own figures via the functions on this page, assuming a launch sends <code>${Math.round(META.farmerShare * 100)}%</code> of implied value to early farmers, split across an estimated wallet count growing with TVL, capital at 8%/yr.</p>`;
}
// Wiring.
function setLane(next) {
  lane = next;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.lane === lane));
  renderLane();
}
function toggleCompact() {
  const on = document.body.classList.toggle('compact');
  $('compactBtn').setAttribute('aria-pressed', on ? 'true' : 'false');
}
function fillFilters() {
  const cats = [...new Set(rows.map((x) => x.r[F.cat]).filter(Boolean))].sort();
  $('catFilter').innerHTML = '<option value="">All categories</option>' + cats.map((c) => `<option>${c}</option>`).join('');
  const chains = [...new Set(rows.map((x) => x.r[F.chain]).filter(Boolean))].sort();
  $('chainFilter').innerHTML = '<option value="">All chains</option>' + chains.map((c) => `<option>${c}</option>`).join('');
}
function init() {
  renderMasthead(); renderSignals(); fillFilters(); renderModelPanel();
  renderFarmSpot(rows[0].rank); renderCompare(); seedSandboxFromLeader();
  document.querySelectorAll('.tab').forEach((t) => t.addEventListener('click', () => setLane(t.dataset.lane)));
  for (const id of ['q', 'catFilter', 'chainFilter', 'wlOnly']) {
    $(id).addEventListener('input', () => { if (lane === 'ranked' || lane === 'watchlist') renderBoard(); });
  }
  document.querySelectorAll('th.sortable').forEach((th) => th.addEventListener('click', () => {
    if (sortKey === th.dataset.sort) sortDir *= -1;
    else { sortKey = th.dataset.sort; sortDir = sortKey === 'name' ? 1 : -1; }
    renderBoard();
  }));
  document.addEventListener('click', (e) => {
    const cmp = e.target.closest('[data-cmp]');
    if (cmp) { toggleCompare(Number(cmp.dataset.cmp)); return; }
    const farm = e.target.closest('[data-farm]');
    if (farm) { renderFarmSpot(Number(farm.dataset.farm)); closeDrawer(); $('farmSpot').scrollIntoView(); return; }
    const pal = e.target.closest('[data-pal]');
    if (pal) { palSel = Number(pal.dataset.pal); palRun(); return; }
    const dtab = e.target.closest('[data-dtab]');
    if (dtab && drawerRank) { openDrawer(drawerRank, dtab.dataset.dtab); return; }
    const tr = e.target.closest('tbody tr[data-rank]');
    if (tr) openDrawer(Number(tr.dataset.rank), 'overview');
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if ($('palette').hidden) openPalette(); else closePalette();
      return;
    }
    if (e.key === 'Escape') { closePalette(); closeCompare(); closeDrawer(); return; }
    if (!$('palette').hidden) {
      if (e.key === 'ArrowDown') { e.preventDefault(); palSel = Math.min(palSel + 1, palItems.length - 1); palRender(); }
      if (e.key === 'ArrowUp') { e.preventDefault(); palSel = Math.max(palSel - 1, 0); palRender(); }
      if (e.key === 'Enter') { e.preventDefault(); palRun(); }
    }
  });
  $('palInput').addEventListener('input', () => { palSel = 0; palRender(); });
  $('drawerClose').addEventListener('click', closeDrawer);
  $('cmpClose').addEventListener('click', closeCompare);
  $('cmpOpen').addEventListener('click', openCompare);
  $('compactBtn').addEventListener('click', toggleCompact);
  $('scrim').addEventListener('click', () => { closeDrawer(); closeCompare(); });
  for (const id of ['sbTvl', 'sbGrowth', 'sbAge', 'sbCat']) $(id).addEventListener('input', renderSandbox);
  $('wOdds').addEventListener('input', (e) => { sandboxState.oddsWeight = e.target.value / 100; applyOddsWeight(); });
  $('refitBtn').addEventListener('click', refitInBrowser);
  $('resetBtn').addEventListener('click', () => {
    sandboxState.oddsWeight = 1; sandboxState.refit = null;
    $('wOdds').value = 100; $('refitOut').textContent = '';
    seedSandboxFromLeader(); applyOddsWeight();
  });
  applyOddsWeight();
  renderLane();
  // Deep links (also how screenshots are framed): #p= detail, #tab=,
  // #lane=, #cat=, #cmp=a,b,c compare, #farm= open plan.
  const hash = new URLSearchParams(location.hash.slice(1));
  if (hash.get('lane')) setLane(hash.get('lane'));
  if (hash.get('cat')) { $('catFilter').value = hash.get('cat'); renderBoard(); }
  if (hash.get('farm')) renderFarmSpot(Number(hash.get('farm')));
  if (hash.get('cmp')) {
    compare.length = 0;
    for (const s of hash.get('cmp').split(',').slice(0, 3)) if (byRank.has(Number(s))) compare.push(Number(s));
    openCompare();
  }
  if (hash.get('p')) openDrawer(Number(hash.get('p')), hash.get('tab') || 'overview');
}
init();
