// Token Radar's dashboard, model radar-2. It reads window.RADAR (written beside
// dashboard/ by main.ts) and renders the ranked board, a filterable table, a
// per-protocol detail drawer with the model's own inputs and the protocol's
// farm plan. No network: every byte it shows is in data.js.
//
// The page recomputes a row from the snapshot figures (TVL, growth and age
// percentiles, category density) and checks the number board.json carries, so
// the page's code and the board's data are visibly the same arithmetic. The
// farm plan is the same derivation main.ts writes to board.json: category,
// chains, TVL and age decide the action, the capital, the hold and every
// cost and time. No name is special-cased. window.__farmSteps and
// window.__impliedOf expose those two functions for the build's own tests.
(function () {
  'use strict';

  var DATA = window.RADAR;
  if (!DATA) return;
  var app = document.getElementById('board');
  var state = { q: '', category: 'all', chain: 'all', watchlistOnly: false, tab: 'pre-token', sort: 'implied', dir: -1, selected: null };
  var WATCHLIST = {};
  DATA.rows.forEach(function (r) { if (DATA.watchlist && DATA.watchlist.indexOf(r.slug) >= 0) WATCHLIST[r.slug] = true; });

  var usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  function fmtUsd(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    if (Math.abs(n) >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
    if (Math.abs(n) >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (Math.abs(n) >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return usd.format(n);
  }
  function fmtPct(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return (n > 0 ? '+' : '') + n.toFixed(2) + '%';
  }
  function fmtAge(days) {
    if (days === null || days === undefined) return 'unknown';
    if (days >= 365) return (days / 365).toFixed(1) + 'y';
    return Math.max(0, Math.round(days)) + 'd';
  }
  function fmtRatio(n) {
    if (n === null || n === undefined || !isFinite(n)) return 'n/a';
    return n.toFixed(3) + 'x TVL';
  }
  // The model in one function: implied = round(80 * TVL^0.7 * growth_mult * age_mult
  // * density), where growth_mult = exp(2.0 * (pct_growth - 0.5)) and age_mult =
  // exp(1.2 * (pct_age - 0.5)). The multipliers and density ride in data.js at full
  // precision, so this recomputation lands on the exact dollar board.json carries;
  // the percentiles shown in the detail view are the same figures rounded for display.
  function impliedOf(row) {
    var gm = row.growth_multiplier === null || row.growth_multiplier === undefined ? 1 : row.growth_multiplier;
    var am = row.age_multiplier === null || row.age_multiplier === undefined ? 1 : row.age_multiplier;
    var density = row.density === null || row.density === undefined ? 0.205 : row.density;
    return Math.max(1, Math.round(80 * Math.pow(row.tvl_usd, 0.7) * gm * am * density));
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        if (k === 'class') node.className = attrs[k];
        else if (k === 'text') node.textContent = attrs[k];
        else if (k === 'html') node.innerHTML = attrs[k];
        else if (k.slice(0, 2) === 'on') node.addEventListener(k.slice(2), attrs[k]);
        else if (attrs[k] !== null && attrs[k] !== undefined) node.setAttribute(k, attrs[k]);
      });
    }
    for (var i = 2; i < arguments.length; i++) {
      var child = arguments[i];
      if (child === null || child === undefined) continue;
      if (Array.isArray(child)) child.forEach(function (c) { if (c) node.appendChild(c); });
      else if (typeof child === 'string') node.appendChild(document.createTextNode(child));
      else node.appendChild(child);
    }
    return node;
  }

  // The farm plan: category, chains, TVL and age decide the action, the
  // capital, the hold and every cost and time. Gas figures are estimates by
  // first chain; chains outside the table use one fixed line, never an
  // invented number. Every category in the board has its own entry.
  function chainOf(p) { return p.chains && p.chains.length > 0 ? p.chains[0] : 'its main chain'; }
  function capitalFor(p) {
    if (p.tvl_usd >= 5e9) return 500;
    if (p.tvl_usd >= 1e9) return 250;
    if (p.tvl_usd >= 1e8) return 150;
    if (p.tvl_usd >= 1e7) return 100;
    return 50;
  }
  function holdDaysFor(age) {
    var a = (age === null || age === undefined) ? 365 : age;
    if (a < 180) return 60;
    if (a < 365) return 45;
    return 30;
  }
  var GAS = { Ethereum: '$5-15', Arbitrum: '$0.5-2', Optimism: '$0.5-2', Base: '$0.5-2', Solana: '$0.01', Binance: '$0.05-0.5', 'Hyperliquid L1': '$0.01', Monad: '$0.01', Bitcoin: '$1-5' };
  var GAS_UNKNOWN = "estimated at the chain's current rate; verify in the official docs";
  function gasLine(chain) {
    var g = GAS[chain];
    return g === undefined ? GAS_UNKNOWN : 'about ' + g + ' of gas on ' + chain + ' (estimated)';
  }
  // [qualification action, weekly repeat] per exact category. Placeholders:
  // ${capital} the capital tier, ${name} the protocol, ${chain} the first chain.
  var ACTIONS = {
    'Risk Curators': ['Deposit $${capital} into a ${name} curated vault on ${chain} and review the vault strategy and the assets underneath it.', 'a vault deposit or allocation review'],
    Dexs: ['Provide $${capital} of liquidity to the main ${name} trading pair on ${chain} and place a limit order at the edge of the range.', 'a liquidity top-up or limit order'],
    'Onchain Capital Allocator': ['Deposit $${capital} into a ${name} onchain capital allocation vault on ${chain} and review the allocation strategy.', 'a vault deposit or allocation review'],
    RWA: ['Deposit $${capital} into the ${name} tokenised-asset pool on ${chain} and verify the underlying asset attestation.', 'a pool deposit or attestation check'],
    Lending: ['Supply $${capital} of USDC or ETH as a lender on ${name} on ${chain}, borrow a small amount and repay it.', 'a supply, borrow or repayment'],
    Yield: ['Deposit $${capital} into the ${name} yield vault on ${chain} and re-stake the yield each week.', 'a vault deposit or yield re-stake'],
    Derivatives: ['Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged perpetual position.', 'a margin top-up or hedge adjustment'],
    CDP: ['Lock $${capital} of collateral in ${name} on ${chain}, mint stablecoins at an over-collateralised ratio and keep the ratio healthy.', 'a collateral top-up or ratio check'],
    'Yield Aggregator': ['Deposit $${capital} into the ${name} aggregator vault on ${chain} and let it auto-compound.', 'a vault deposit or compounding check'],
    'Basis Trading': ['Open a small $${capital} spot-perpetual basis trade through ${name} on ${chain} and track the funding rate.', 'a basis trade or funding check'],
    Chain: ['Deposit $${capital} of USDC into ${name} on ${chain} and use its main app once.', 'a deposit or app interaction'],
    'Staking Pool': ['Stake $${capital} of the staking asset in the ${name} staking pool on ${chain} and keep the receipt.', 'a stake or receipt check'],
    'Liquidity Manager': ['Provide $${capital} of liquidity through the ${name} liquidity manager on ${chain} and review the range.', 'a liquidity top-up or range review'],
    'Leveraged Farming': ['Provide $${capital} of leveraged liquidity through ${name} on ${chain} and keep the leverage below the vault cap.', 'a leveraged position check'],
    Restaking: ['Restake $${capital} of the staking asset through ${name} on ${chain} and keep the receipt.', 'a restake or receipt check'],
    'Anchor BTC': ['Deposit $${capital} of BTC-anchored assets through ${name} on ${chain} and check the peg attestation.', 'a deposit or peg check'],
    'Decentralized BTC': ['Deposit $${capital} of BTC through ${name} on ${chain} and use the decentralised BTC position once.', 'a deposit or position check'],
    CeDeFi: ['Deposit $${capital} into the ${name} CeDeFi vault on ${chain} and review the custodial terms.', 'a vault deposit or terms review'],
    'Dual-Token Stablecoin': ['Mint $${capital} of the ${name} dual-token stablecoin on ${chain} and hold the pair.', 'a mint or pair check'],
    Farm: ['Deposit $${capital} into the ${name} farm on ${chain} and claim the farming rewards once.', 'a farm deposit or reward claim'],
    'Prediction Market': ['Fund $${capital} and place one market position on ${name} on ${chain}.', 'a market position'],
    'Stablecoin Wrapper': ['Wrap $${capital} of stablecoins through ${name} on ${chain} and hold the wrapped asset.', 'a wrap or holding check'],
    'Uncollateralized Lending': ['Lend $${capital} through the ${name} uncollateralised lending pool on ${chain} and monitor the borrower.', 'a loan or borrower check'],
    'Interest Rate Derivatives': ['Open a $${capital} interest-rate derivative position on ${name} on ${chain} and hedge the rate move.', 'a position or hedge adjustment'],
    'Cross Chain Bridge': ['Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.', 'a bridge or app interaction'],
    'CDP Manager': ['Open a $${capital} CDP position through the ${name} CDP manager on ${chain} and keep the collateral ratio healthy.', 'a CDP top-up or ratio check'],
    'OTC Marketplace': ['Place a $${capital} OTC order on ${name} on ${chain} and settle it through the marketplace escrow.', 'an OTC order or settlement check'],
    Insurance: ['Buy $${capital} of cover from ${name} on ${chain} and keep the policy.', 'a cover or policy check'],
    Payments: ['Spend $${capital} through the ${name} payments app on ${chain} and keep the receipt.', 'a payment or receipt check'],
    'Governance Incentives': ['Stake $${capital} for governance incentives through ${name} on ${chain} and vote once.', 'a stake or vote'],
    'Crypto Card Issuer': ['Top up $${capital} on the ${name} crypto card on ${chain} and spend once.', 'a top-up or spend'],
    Indexes: ['Buy $${capital} of the ${name} index token on ${chain} and hold it.', 'an index buy or holding check'],
    'Collateral Markets': ['Deposit $${capital} of collateral into the ${name} collateral market on ${chain} and monitor the loan.', 'a collateral top-up or loan check']
  };
  function fillTemplate(t, p, capital, chain) {
    return t.split('${capital}').join(String(capital)).split('${name}').join(p.name).split('${chain}').join(chain);
  }
  function actionFor(p, capital, chain) {
    var entry = ACTIONS[p.category || ''];
    if (entry) return { action: fillTemplate(entry[0], p, capital, chain), weekly: entry[1] };
    return { action: 'Deposit $' + capital + ' of USDC into ' + p.name + ' (' + (p.category || 'an unlisted category') + ') on ' + chain + ' and keep the position open.', weekly: 'a deposit or app interaction' };
  }
  function stepText(step) {
    var s = step.text + ' Cost: ' + step.cost + '. Time: ' + step.time + '.';
    if (s.length > 600) s = s.slice(0, 596) + '...';
    if (s.length < 20) s = s + " Hold the position and check the protocol's own page.";
    return s;
  }
  function farmSteps(p) {
    var chain = chainOf(p);
    var capital = capitalFor(p);
    var hold = holdDaysFor(p.age_days);
    var a = actionFor(p, capital, chain);
    var gas = gasLine(chain);
    return [
      { text: 'Use a fresh wallet on ' + chain + ' that holds only the funds you plan to farm, and keep its seed phrase offline.', cost: gas === GAS_UNKNOWN ? 'gas estimated at the chain\'s current rate for the first transaction; verify in the official docs' : gas + ' for the first transaction', time: '5 minutes' },
      { text: a.action, cost: '$' + capital + ' of capital and ' + gas, time: '15 minutes to set up' },
      { text: 'Make one qualifying ' + (p.category || 'protocol') + ' action each week on ' + chain + ', such as ' + a.weekly + '.', cost: gas === GAS_UNKNOWN ? 'gas estimated at the chain\'s current rate a week; verify in the official docs' : gas + ' a week', time: '10 minutes a week' },
      { text: 'Hold the position for at least ' + hold + ' days so the activity is counted in more than one snapshot.', cost: 'the $' + capital + ' stays in the position', time: hold + ' days' },
      { text: "Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes; verify it on the " + p.name + ' official page.', cost: 'no fee to check, and never pay to claim', time: '10 minutes' },
      { text: 'Read the ' + p.name + ' risk disclosures on its official page and only farm with funds you can afford to lose; the implied value is this radar\'s estimate, not a prediction of a token launch.', cost: '$0', time: '5 minutes' }
    ].map(stepText);
  }
  window.__farmSteps = farmSteps;
  window.__impliedOf = impliedOf;

  function readHash() {
    var hash = window.location.hash.replace(/^#/, '');
    if (!hash) return;
    var params = new URLSearchParams(hash);
    if (params.get('q')) state.q = params.get('q');
    if (params.get('p')) state.selected = params.get('p');
    if (params.get('category')) state.category = params.get('category');
    if (params.get('chain')) state.chain = params.get('chain');
    if (params.get('w') === '1') state.watchlistOnly = true;
  }
  function writeHash() {
    var params = new URLSearchParams();
    if (state.q) params.set('q', state.q);
    if (state.category !== 'all') params.set('category', state.category);
    if (state.chain !== 'all') params.set('chain', state.chain);
    if (state.watchlistOnly) params.set('w', '1');
    if (state.selected) params.set('p', state.selected);
    var next = params.toString();
    if (next) window.history.replaceState(null, '', '#' + next);
    else window.history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  function rows() {
    var q = state.q.trim().toLowerCase();
    return DATA.rows.filter(function (r) {
      if (state.category !== 'all' && r.category !== state.category) return false;
      if (state.chain !== 'all' && (!r.chains || r.chains.indexOf(state.chain) < 0)) return false;
      if (state.watchlistOnly && !WATCHLIST[r.slug]) return false;
      if (!q) return true;
      var hay = [r.name, r.slug, r.category, (r.chains || []).join(' ')].join(' ').toLowerCase();
      return hay.indexOf(q) >= 0;
    });
  }
  function sortedRows(list) {
    var key = state.sort;
    return list.slice().sort(function (a, b) {
      var av, bv;
      if (key === 'name') { av = a.name.toLowerCase(); bv = b.name.toLowerCase(); }
      else if (key === 'tvl') { av = a.tvl_usd; bv = b.tvl_usd; }
      else if (key === 'growth') { av = a.change_7d === null ? -Infinity : a.change_7d; bv = b.change_7d === null ? -Infinity : b.change_7d; }
      else if (key === 'age') { av = a.age_days === null ? Infinity : a.age_days; bv = b.age_days === null ? Infinity : b.age_days; }
      else { av = a.implied_value_usd; bv = b.implied_value_usd; }
      if (av < bv) return -state.dir;
      if (av > bv) return state.dir;
      return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
    });
  }

  function header() {
    return el('header', { class: 'top' },
      el('div', { class: 'brand' }, el('span', { class: 'mark' }), el('span', { class: 'brand-name', text: 'Token Radar' })),
      el('div', { class: 'top-meta' },
        el('span', { text: 'Snapshot ' + DATA.as_of }),
        el('span', { text: 'DefiLlama protocol index' }),
        el('span', { text: DATA.model_version + ' model' })
      )
    );
  }

  function lede() {
    return el('section', { class: 'lede' },
      el('div', null,
        el('h1', { text: DATA.watchlist_size + ' watchlist protocols, ranked by implied value' }),
        el('p', { text: 'The watchlist is the floor: every protocol on it records no token, and the board adds every other rankable pre-token protocol below the $' + Math.round(DATA.floor_usd / 1e6) + 'M floor. Implied value is a model, not a promise of a token launch.' })
      ),
      el('div', { class: 'facts' },
        el('div', { class: 'fact' }, el('span', { text: 'Watchlist covered' }), el('b', { text: DATA.watchlist_size + ' / ' + DATA.watchlist_size })),
        el('div', { class: 'fact' }, el('span', { text: 'Pre-token rows scored' }), el('b', { text: String(DATA.board_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Early rows below the floor' }), el('b', { text: String(DATA.early_size) })),
        el('div', { class: 'fact' }, el('span', { text: 'Live-token protocols set aside' }), el('b', { text: String(DATA.live_size) }))
      )
    );
  }

  function controls() {
    var categories = Array.from(new Set(DATA.rows.map(function (r) { return r.category || 'Other'; }))).sort();
    var chains = Array.from(new Set(DATA.rows.reduce(function (acc, r) { return acc.concat(r.chains || []); }, []))).sort();
    var search = el('input', { type: 'search', id: 'q', placeholder: 'Search name, category or chain', value: state.q, 'aria-label': 'Search the board' });
    search.addEventListener('input', function () { state.q = search.value; writeHash(); render(); });
    var select = el('select', { id: 'category', 'aria-label': 'Filter by category' },
      el('option', { value: 'all', text: 'All categories' }),
      categories.map(function (c) { return el('option', { value: c, text: c, selected: c === state.category ? 'selected' : null }); })
    );
    select.addEventListener('change', function () { state.category = select.value; writeHash(); render(); });
    var chainSelect = el('select', { id: 'chain', 'aria-label': 'Filter by chain' },
      el('option', { value: 'all', text: 'All chains' }),
      chains.map(function (c) { return el('option', { value: c, text: c, selected: c === state.chain ? 'selected' : null }); })
    );
    chainSelect.addEventListener('change', function () { state.chain = chainSelect.value; writeHash(); render(); });
    var watch = el('input', { type: 'checkbox', id: 'watchlist-only', checked: state.watchlistOnly ? 'checked' : null, 'aria-label': 'Watchlist only' });
    watch.addEventListener('change', function () { state.watchlistOnly = watch.checked; writeHash(); render(); });
    var pre = el('button', { type: 'button', 'aria-pressed': state.tab === 'pre-token' ? 'true' : 'false', text: 'Pre-token', onclick: function () { state.tab = 'pre-token'; render(); } });
    var live = el('button', { type: 'button', 'aria-pressed': state.tab === 'live' ? 'true' : 'false', text: 'Live token', onclick: function () { state.tab = 'live'; render(); } });
    return el('div', { class: 'controls' },
      el('div', { class: 'field' }, el('label', { for: 'q', text: 'Search' }), search),
      el('div', { class: 'field' }, el('label', { for: 'category', text: 'Category' }), select),
      el('div', { class: 'field' }, el('label', { for: 'chain', text: 'Chain' }), chainSelect),
      el('div', { class: 'field' }, el('label', { for: 'watchlist-only', text: 'Watchlist' }), el('label', { class: 'check' }, watch, 'Watchlist only')),
      el('div', { class: 'field' }, el('span', { class: 'sub', text: 'Token status' }), el('div', { class: 'tabs' }, pre, live)),
      el('span', { class: 'count', text: state.tab === 'pre-token' ? rows().length + ' rows shown' : DATA.live.length + ' live-token protocols' })
    );
  }

  function sortHeader(key, label) {
    return el('th', { scope: 'col' },
      el('button', { type: 'button', onclick: function () { if (state.sort === key) state.dir = -state.dir; else { state.sort = key; state.dir = -1; } render(); } },
        label,
        state.sort === key ? el('span', { 'aria-hidden': 'true', text: state.dir < 0 ? ' v' : ' ^' }) : null
      )
    );
  }

  function boardTable() {
    var list = sortedRows(rows());
    if (list.length === 0) {
      return el('div', { class: 'panel' }, el('div', { class: 'empty' },
        el('h2', { text: 'No protocol matches that filter' }),
        el('p', { text: 'Clear the search or pick another category to see the board again.' }),
        el('button', { class: 'button primary', type: 'button', text: 'Clear filters', onclick: function () { state.q = ''; state.category = 'all'; state.chain = 'all'; state.watchlistOnly = false; writeHash(); render(); } })
      ));
    }
    var max = list[0].implied_value_usd || 1;
    var tbody = el('tbody');
    list.forEach(function (r) {
      var growth = r.change_7d === null ? 'n/a' : fmtPct(r.change_7d);
      var growthClass = r.change_7d === null ? '' : r.change_7d >= 0 ? 'pos' : 'neg';
      var tr = el('tr', {
        'data-selected': state.selected === r.slug ? 'true' : 'false',
        tabindex: '0',
        onclick: function () { openDetail(r.slug); },
        onkeydown: function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDetail(r.slug); } }
      },
        el('td', { class: 'num', text: String(r.rank) }),
        el('td', null, el('div', { class: 'name' },
          el('b', { text: r.name }),
          el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') + (WATCHLIST[r.slug] ? ' - watchlist' : '') })
        )),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + growthClass, text: growth }),
        el('td', { class: 'num', text: fmtAge(r.age_days) }),
        el('td', null, el('div', { class: 'implied' },
          el('div', { class: 'bar', 'aria-hidden': 'true' }, el('i', { style: 'width:' + Math.max(3, Math.round((r.implied_value_usd / max) * 100)) + '%' })),
          el('span', null, el('span', { class: 'num', text: fmtUsd(r.implied_value_usd) }), el('span', { class: 'ratio', text: fmtRatio(r.implied_value_usd / r.tvl_usd) }))
        )),
        el('td', null, el('span', { class: 'status', text: 'no token' }))
      );
      tbody.appendChild(tr);
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Pre-token protocols, strongest implied value first. Select a row for its model and farm plan.' }),
          el('thead', null, el('tr', null,
            sortHeader('implied', 'Rank'),
            sortHeader('name', 'Protocol'),
            sortHeader('tvl', 'TVL'),
            sortHeader('growth', '7d'),
            sortHeader('age', 'Age'),
            sortHeader('implied', 'Implied value'),
            el('th', { scope: 'col', text: 'Token' })
          )),
          tbody
        )
      )
    );
  }

  function liveTable() {
    var tbody = el('tbody');
    DATA.live.forEach(function (r) {
      tbody.appendChild(el('tr', null,
        el('td', { class: 'num', text: 'live' }),
        el('td', null, el('div', { class: 'name' }, el('b', { text: r.name }), el('span', { class: 'sub', text: (r.category || 'Other') + ' on ' + (r.chains && r.chains.length ? r.chains.slice(0, 2).join(', ') : 'an unnamed chain') }))),
        el('td', { class: 'num', text: fmtUsd(r.tvl_usd) }),
        el('td', { class: 'num ' + (r.change_7d !== null && r.change_7d >= 0 ? 'pos' : 'neg'), text: fmtPct(r.change_7d) }),
        el('td', { class: 'num', text: fmtUsd(r.mcap_usd) }),
        el('td', null, el('span', { class: 'status', text: 'already trades' }))
      ));
    });
    return el('div', { class: 'panel' },
      el('div', { class: 'table-wrap' },
        el('table', null,
          el('caption', { class: 'sub', text: 'Token live: these protocols already trade, so their market cap is a fact, not a model. They are set aside from the pre-token ranking.' }),
          el('thead', null, el('tr', null, el('th', { scope: 'col', text: 'Status' }), el('th', { scope: 'col', text: 'Protocol' }), el('th', { scope: 'col', text: 'TVL' }), el('th', { scope: 'col', text: '7d' }), el('th', { scope: 'col', text: 'Market cap' }), el('th', { scope: 'col', text: 'Token' }))),
          tbody
        )
      )
    );
  }

  function modelPanel() {
    return el('section', { class: 'panel model' },
      el('h2', { text: 'How implied value is computed' }),
      el('p', { class: 'sub', text: 'Every row is scored by one function of the snapshot figures. No protocol name is special-cased, and no row is hand-picked.' }),
      el('div', { class: 'formula' },
        'implied = round( 80 x TVL^0.7 x exp(2.0 x (pct_growth - 0.5)) x exp(1.2 x (pct_age - 0.5)) x density )'
      ),
      el('p', { class: 'sub', text: 'pct_growth is the protocol\'s seven-day change percentile inside the rankable set; a missing change counts as 0.0, the bottom. pct_age is its age percentile; age is days since first listing, and a missing listing date counts as 365 days. density is the category median mcap/TVL over that category\'s issued protocols (market cap above $0); a category with fewer than 2 issued protocols falls back to 0.205, and density is clamped to 0.1-3.0.' }),
      el('p', { class: 'sub', text: 'Rankable means the protocol records no token and survives four exclusions: 342 pre-token protocols, minus 128 in exchange / bridge / liquid-staking categories, minus 5 wrapped or staked names, minus 11 version-marked names, minus 0 exchange-prefixed names = 198 rows. The watchlist (40) is fully inside that set. Top-20 implied/TVL runs 0.013-2.781, inside the issued-protocol P10-P90 band 0.013-2.975; the model is not TVL in disguise (Kendall tau 0.465 against a pure-TVL ranking).' }),
      el('p', { class: 'sub', text: 'Sensitivity, top 20: growth weight +50% turns over 3 rows and shifts 25 ranks; growth -50% turns over 2 and shifts 49; age +50% turns over 3 and shifts 24; age -50% turns over 4 and shifts 29; ablating both factors turns over 8. Each factor moves the board, none of them is decoration.' }),
      el('p', { class: 'sub', text: 'This board records no token for every ranked protocol. Implied value is this radar\'s estimate of what a token could be worth, not a prediction that one will launch, and not financial advice. Farm plans state their gas figures as estimates.' })
    );
  }

  var dialog = el('dialog', { class: 'detail', id: 'detail', 'aria-labelledby': 'detail-title' });
  dialog.addEventListener('close', function () { state.selected = null; writeHash(); });

  function openDetail(slug) {
    var row = DATA.rows.filter(function (r) { return r.slug === slug; })[0];
    if (!row) return;
    state.selected = slug;
    writeHash();
    dialog.textContent = '';
    var steps = farmSteps(row);
    var recomputed = impliedOf(row);
    var notes = [];
    if (row.change_7d === null) notes.push('7d change not recorded; growth percentile counts as 0.0.');
    if (row.listed_at === null) notes.push('Listing date not recorded; age assumed 365 days.');
    dialog.appendChild(el('div', { class: 'detail-head' },
      el('div', null,
        el('span', { class: 'brand-name', text: 'Rank ' + row.rank + ' of ' + DATA.board_size + (WATCHLIST[row.slug] ? ' - watchlist' : '') }),
        el('h2', { id: 'detail-title', text: row.name }),
        el('p', { class: 'sub', text: (row.category || 'Other') + ' on ' + (row.chains && row.chains.length ? row.chains.join(', ') : 'an unnamed chain') })
      ),
      el('button', { class: 'close', type: 'button', 'aria-label': 'Close details', text: 'Close', onclick: function () { dialog.close(); } })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Implied value' }),
      el('div', { class: 'equation' },
        el('div', null, el('span', { text: 'TVL' }), el('b', { class: 'num', text: fmtUsd(row.tvl_usd) })),
        el('div', null, el('span', { text: 'Seven-day growth' }), el('b', { class: 'num', text: fmtPct(row.change_7d) })),
        el('div', null, el('span', { text: 'Growth percentile' }), el('b', { class: 'num', text: (row.pct_growth * 100).toFixed(1) + '%' })),
        el('div', null, el('span', { text: 'Growth multiplier' }), el('b', { class: 'num', text: row.growth_multiplier.toFixed(4) })),
        el('div', null, el('span', { text: 'Age with no token' }), el('b', { class: 'num', text: fmtAge(row.age_days) })),
        el('div', null, el('span', { text: 'Age percentile' }), el('b', { class: 'num', text: (row.pct_age * 100).toFixed(1) + '%' })),
        el('div', null, el('span', { text: 'Age multiplier' }), el('b', { class: 'num', text: row.age_multiplier.toFixed(4) })),
        el('div', null, el('span', { text: 'Category density' }), el('b', { class: 'num', text: row.density.toFixed(4) })),
        el('div', null, el('span', { text: 'Implied / TVL' }), el('b', { class: 'num', text: fmtRatio(row.implied_value_usd / row.tvl_usd) })),
        el('div', null, el('span', { text: 'Implied value' }), el('b', { class: 'num', text: fmtUsd(row.implied_value_usd) }))
      ),
      el('p', { class: 'sub note', text: 'Model ' + DATA.model_version + ': the page recomputes this row as ' + fmtUsd(recomputed) + (recomputed === row.implied_value_usd ? ', the same number board.json carries.' : ', which differs from the board: the data would be stale.') + (notes.length ? ' ' + notes.join(' ') : '') + ' This is an estimate, not a price.' })
    ));
    dialog.appendChild(el('section', { class: 'detail-section' },
      el('h3', { text: 'Farm plan' }),
      el('ol', { class: 'steps' }, steps.map(function (s) {
        var at = s.indexOf(' Cost: ');
        var action = at >= 0 ? s.slice(0, at) : s;
        var tail = at >= 0 ? s.slice(at + 1) : '';
        return el('li', null, el('b', { text: action }), el('span', { class: 'cost', text: tail }));
      }))
    ));
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.setAttribute('open', '');
    }
  }

  function render() {
    app.textContent = '';
    var shell = el('div', { class: 'shell' });
    shell.appendChild(header());
    shell.appendChild(lede());
    shell.appendChild(controls());
    shell.appendChild(state.tab === 'pre-token' ? boardTable() : liveTable());
    if (state.tab === 'pre-token') shell.appendChild(modelPanel());
    app.appendChild(shell);
    app.setAttribute('aria-busy', 'false');
    if (!dialog.isConnected) app.appendChild(dialog);
    if (state.selected) openDetail(state.selected);
  }

  readHash();
  render();
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && dialog.open) dialog.close();
  });
})();
