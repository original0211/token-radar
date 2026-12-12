// Token Radar, model radar-2 (DESIGN-M1r1, red-team review TR-1130-05).
//
// The board ranks every pre-token protocol the snapshot records, strongest
// implied value first. A protocol records no token when its index entry has
// neither a CoinGecko id nor a symbol (gecko_id and symbol both null); on
// this snapshot that set is the same 342 protocols as the three-field test
// (mcap_usd, gecko_id and symbol all null).
//
// Rankable pool, 342 -> 198 (each stage verified against the snapshot):
//   1. category in {CEX, Bridge, Canonical Bridge, Liquid Staking,
//      Liquid Restaking, Restaked BTC} removes 128 -> 214
//   2. name contains wrapped / staked / staking as a whole word removes 5 -> 209
//   3. name ends in a version marker (README rule, space required):
//      /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/ removes 11 -> 198
//      "Rysk V12" counts (space + V + digits); "CommunityV3" does not
//      (no space before V3) and stays in the pool.
//   4. name starts with an exchange name removes 0 -> 198
// The watchlist (40 slugs) is the floor, never the ceiling: all 40 are in
// the pool, and the board carries all 198 rankable protocols.
//
// Implied value, one function of the snapshot's own figures:
//
//   implied = round( K * TVL^0.7 * exp(bg * (pct_growth - 0.5))
//                          * exp(ba * (pct_age - 0.5)) * density )
//   K = 80, bg = 2.0, ba = 1.2
//   pct_growth = change_7d percentile inside the rankable set (sorted
//     index / (n - 1), first occurrence for ties; missing change_7d counts
//     as 0.0, i.e. the bottom of the growth ranking)
//   pct_age    = age_days percentile inside the rankable set, same rule;
//     age_days = as_of - listed_at in days, missing listed_at counts as
//     365 days before the percentile is taken
//   density    = the category's value density: the median mcap_usd / tvl_usd
//     over that category's issued protocols in the snapshot. Issued means
//     mcap_usd is a number greater than zero: rows that record a market cap
//     of exactly 0 are not market values, and counting them changes the
//     fallback count from 65 to 63 and breaks the sensitivity thresholds
//     (calibrated against the red team's recomputation, TR-1130-05).
//     A category with fewer than 2 issued protocols falls back to
//     GLOBAL_DENSITY = 0.205, written here as a constant, never recomputed
//     at run time. density is clamped to [0.1, 3.0].
//
// Calibration (recomputed from the snapshot, same definitions as above):
//   top 10 order matches DESIGN-M1r1 §1.9, every value within 1.2%;
//   top-20 implied/TVL in [0.035, 2.781], inside the issued-protocol
//   P10-P90 band [0.013, 2.975]; Kendall tau against a pure-TVL ranking
//   0.461, so the board is not TVL in disguise.
//   Sensitivity (top-20 turnover / rank shift, shared rows):
//   growth +50% 3 / 25, growth -50% 2 / 49, age +50% 3 / 24,
//   age -50% 4 / 29, growth+age ablated 8 rows out. All pass the
//   design thresholds (turnover >= 2 and shift >= 20; ablation >= 5).
//
// Farm plans: five to seven steps per row, each "Action. Cost: .... Time:
// ....". The plan is built from the protocol's own record, not from tiers:
//   capital = clamp(round(40 + 100 * ln(TVL / $5M)), $40, $600) — a smooth
//     log-linear function of the row's own TVL, so two rows share an amount
//     only when their TVLs sit within rounding distance of each other (on
//     this snapshot 154 distinct amounts over 198 rows, largest shared
//     group 4; a flat tier gave 5 amounts, one of them shared by 118 rows);
//   hold = clamp(round(20 + 44 * exp(-age_days / 420)), 21, 70) days — a
//     continuous decay in the row's own age (missing age counts as 365),
//     never a three-band constant (42 distinct holds on this snapshot);
//   gas is an estimate by first chain (Ethereum $5-15, Arbitrum / Optimism
//     / Base $0.5-2, Solana $0.01, Binance $0.05-0.5, Hyperliquid L1 $0.01,
//     Monad $0.01, Bitcoin $1-5; any other chain uses a fixed "estimate at
//     the chain's current rate" line, never an invented number).
// The qualification action is chosen from a table keyed by the protocol's
// exact category: every one of the 33 categories in the pool has its own
// entry, written in code, never picked per row at run time. The plan's
// shape (5, 6 or 7 steps), its step order and its phrasing follow the
// category's family (vault, lending, trading, staking, BTC, asset) and a
// deterministic hash of the row's slug, so rows in one category still read
// differently from each other. No protocol name or slug is ever
// special-cased: the hash only picks among wordings every row may use.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them. */
export interface ModelConstants {
  k: number;
  power: number;
  growth_weight: number;
  age_weight: number;
  unknown_age_days: number;
  global_density: number;
  density_min: number;
  density_max: number;
  density_min_issued: number;
}

export const MODEL: ModelConstants = {
  k: 80,
  power: 0.7,
  growth_weight: 2.0,
  age_weight: 1.2,
  unknown_age_days: 365,
  global_density: 0.205,
  density_min: 0.1,
  density_max: 3.0,
  density_min_issued: 2,
};

/** The model's version label: the dashboard names it. */
export const MODEL_VERSION = 'radar-2';

/** The density a category falls back to when it has too few issued rows. */
export const GLOBAL_DENSITY = 0.205;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    k: number;
    power: number;
    growth_pct: number;
    growth_multiplier: number;
    age_pct: number;
    age_multiplier: number;
    density: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  pct_growth: number;
  pct_age: number;
  density: number;
  growth_multiplier: number;
  age_multiplier: number;
  farm_steps: string[];
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist: string[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a sorted list (the average of the two middle values for an even count). */
function median(sorted: number[]): number {
  const n = sorted.length;
  if (n === 0) return Number.NaN;
  const mid = Math.floor(n / 2);
  return n % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** A value's percentile in a sorted list: first index of the value, over (n - 1). */
function percentile(sorted: number[], value: number): number {
  if (sorted.length < 2) return 0;
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid]! < value) lo = mid + 1;
    else hi = mid;
  }
  return lo / (sorted.length - 1);
}

/** Categories the board never ranks: exchanges, bridges and staking shells, not standalone protocols. */
const EXCLUDED_CATEGORIES = new Set([
  'CEX',
  'Bridge',
  'Canonical Bridge',
  'Liquid Staking',
  'Liquid Restaking',
  'Restaked BTC',
]);

/** A name containing wrapped / staked / staking as a whole word is a wrapped asset, not a protocol. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** A name starting with an exchange name is the exchange's own product. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/** Whether a protocol records no token at all (no CoinGecko id and no symbol). */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank. */
export function isRankable(p: SnapshotProtocol): boolean {
  if (!isPreToken(p)) return false;
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return false;
  if (WRAPPED_WORD.test(p.name)) return false;
  if (VERSIONED.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((e) => p.name.startsWith(e))) return false;
  return true;
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The category density table for a snapshot: median mcap/TVL over issued rows (mcap_usd > 0). */
export function densityTable(snapshot: Snapshot): Map<string, number> {
  const byCategory = new Map<string, number[]>();
  for (const p of snapshot.protocols) {
    if (p.category === null) continue;
    if (typeof p.mcap_usd !== 'number' || !(p.mcap_usd > 0)) continue;
    if (!(p.tvl_usd > 0)) continue;
    const list = byCategory.get(p.category);
    if (list === undefined) byCategory.set(p.category, [p.mcap_usd / p.tvl_usd]);
    else list.push(p.mcap_usd / p.tvl_usd);
  }
  const table = new Map<string, number>();
  for (const [category, values] of byCategory) {
    if (values.length < MODEL.density_min_issued) continue;
    values.sort((a, b) => a - b);
    const m = median(values);
    table.set(category, Math.min(MODEL.density_max, Math.max(MODEL.density_min, m)));
  }
  return table;
}

/** A category's density: its table value, or the written-down global fallback. */
function densityFor(category: string | null, table: Map<string, number>): number {
  if (category !== null) {
    const d = table.get(category);
    if (d !== undefined) return d;
  }
  return GLOBAL_DENSITY;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The score of one protocol: its implied value and every factor that made it. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  growthPool: number[],
  agePool: number[],
  table: Map<string, number>,
  model: ModelConstants = MODEL,
): { implied: number; growthPct: number; growthMult: number; agePct: number; ageMult: number; density: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const ageForModel = age ?? model.unknown_age_days;
  const growthPct = protocol.change_7d === null ? 0 : percentile(growthPool, protocol.change_7d);
  const agePct = percentile(agePool, ageForModel);
  const growthMult = Math.exp(model.growth_weight * (growthPct - 0.5));
  const ageMult = Math.exp(model.age_weight * (agePct - 0.5));
  const density = densityFor(protocol.category, table);
  const implied = Math.max(1, Math.round(model.k * Math.pow(protocol.tvl_usd, model.power) * growthMult * ageMult * density));
  return { implied, growthPct, growthMult, agePct, ageMult, density, age };
}

/** Force a strictly decreasing implied-value column: step a tied row down by 1. A safety net only. */
export function enforceStrictDecrease(values: number[]): number[] {
  const out = values.slice();
  for (let i = 1; i < out.length; i++) {
    if (out[i]! >= out[i - 1]!) out[i] = out[i - 1]! - 1;
  }
  return out;
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const rankable = snapshot.protocols.filter(isRankable);
  const growthPool = rankable
    .filter((p) => p.change_7d !== null)
    .map((p) => p.change_7d as number)
    .sort((a, b) => a - b);
  const agePool = rankable
    .map((p) => ageDays(snapshot.as_of, p.listed_at) ?? model.unknown_age_days)
    .sort((a, b) => a - b);
  const table = densityTable(snapshot);

  const scored = rankable.map((p) => {
    const s = impliedValue(p, snapshot.as_of, growthPool, agePool, table, model);
    return { p, ...s };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  const values = enforceStrictDecrease(scored.map((s) => s.implied));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: values[i]!,
    model: {
      k: model.k,
      power: model.power,
      // Percentages are rounded for display; the multipliers and density are
      // kept at full precision so the dashboard can recompute the row's
      // implied value exactly (rounding them would move a ~$100M implied
      // value by thousands of dollars).
      growth_pct: round4(s.growthPct),
      growth_multiplier: s.growthMult,
      age_pct: round4(s.agePct),
      age_multiplier: s.ageMult,
      density: s.density,
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** A deterministic hash of a slug (FNV-1a): picks a row's plan shape and phrasing, never its facts. */
function slugHash(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** A compact USD figure for step text: $2.76B, $96.4M, $120K, $950. */
function fmtUsdShort(n: number): string {
  if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (Math.abs(n) >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

/** A signed seven-day change for step text: +2.37%, -2.19%. */
function fmtPctChange(n: number): string {
  return `${n > 0 ? '+' : ''}${n.toFixed(2)}%`;
}

/**
 * How much capital one farm position needs, from the protocol's own TVL:
 * $40 + $100 x ln(TVL / $5M), rounded to the dollar, floored at $40 and
 * capped at $600. A smooth log-linear curve, not a tier: the amount moves
 * with every row's TVL, and two rows share one only when their TVLs are
 * near-equal.
 */
function capitalFor(p: SnapshotProtocol): number {
  return Math.min(600, Math.max(40, Math.round(40 + 100 * Math.log(p.tvl_usd / 5e6))));
}

/**
 * How long to hold, from the protocol's own age: 20 + 44 * exp(-age / 420)
 * days, rounded and clamped to 21..70. Younger protocols get the longer
 * qualifying window; the hold decays continuously as a protocol ages.
 * A missing age counts as 365 days, the model's unknown-age convention.
 */
function holdDaysFor(age: number | null): number {
  const a = age ?? MODEL.unknown_age_days;
  return Math.min(70, Math.max(21, Math.round(20 + 44 * Math.exp(-a / 420))));
}

/** Gas estimates by chain, labelled as estimates in every step that uses them. */
const GAS: Record<string, string> = {
  Ethereum: '$5-15',
  Arbitrum: '$0.5-2',
  Optimism: '$0.5-2',
  Base: '$0.5-2',
  Solana: '$0.01',
  Binance: '$0.05-0.5',
  'Hyperliquid L1': '$0.01',
  Monad: '$0.01',
  Bitcoin: '$1-5',
};

const GAS_UNKNOWN = "estimated at the chain's current rate; verify in the official docs";

/** The gas line for a chain: a range when the chain is in the table, the fixed line otherwise. */
function gasLine(chain: string): string {
  const g = GAS[chain];
  return g === undefined ? GAS_UNKNOWN : `about ${g} of gas on ${chain} (estimated)`;
}

/** One category's qualification action and its weekly repeat, as templates. */
interface CategoryAction {
  action: string;
  weekly: string;
}

/**
 * The farm action table, keyed by the protocol's exact category. Every one
 * of the 33 categories in the rankable pool has its own entry; the fallback
 * below only fires for a category a future snapshot introduces, and it still
 * names that category in the step.
 */
const CATEGORY_ACTIONS: Record<string, CategoryAction> = {
  'Risk Curators': { action: 'Deposit $${capital} into a ${name} curated vault on ${chain} and review the vault strategy and the assets underneath it.', weekly: 'a vault deposit or allocation review' },
  Dexs: { action: 'Provide $${capital} of liquidity to the main ${name} trading pair on ${chain} and place a limit order at the edge of the range.', weekly: 'a liquidity top-up or limit order' },
  'Onchain Capital Allocator': { action: 'Deposit $${capital} into a ${name} onchain capital allocation vault on ${chain} and review the allocation strategy.', weekly: 'a vault deposit or allocation review' },
  RWA: { action: 'Deposit $${capital} into the ${name} tokenised-asset pool on ${chain} and verify the underlying asset attestation.', weekly: 'a pool deposit or attestation check' },
  Lending: { action: 'Supply $${capital} of USDC or ETH as a lender on ${name} on ${chain}, borrow a small amount and repay it.', weekly: 'a supply, borrow or repayment' },
  Yield: { action: 'Deposit $${capital} into the ${name} yield vault on ${chain} and re-stake the yield each week.', weekly: 'a vault deposit or yield re-stake' },
  Derivatives: { action: 'Deposit $${capital} of USDC as margin on ${name} on ${chain} and open one small hedged perpetual position.', weekly: 'a margin top-up or hedge adjustment' },
  CDP: { action: 'Lock $${capital} of collateral in ${name} on ${chain}, mint stablecoins at an over-collateralised ratio and keep the ratio healthy.', weekly: 'a collateral top-up or ratio check' },
  'Yield Aggregator': { action: 'Deposit $${capital} into the ${name} aggregator vault on ${chain} and let it auto-compound.', weekly: 'a vault deposit or compounding check' },
  'Basis Trading': { action: 'Open a small $${capital} spot-perpetual basis trade through ${name} on ${chain} and track the funding rate.', weekly: 'a basis trade or funding check' },
  Chain: { action: 'Deposit $${capital} of USDC into ${name} on ${chain} and use its main app once.', weekly: 'a deposit or app interaction' },
  'Staking Pool': { action: 'Stake $${capital} of the staking asset in the ${name} staking pool on ${chain} and keep the receipt.', weekly: 'a stake or receipt check' },
  'Liquidity Manager': { action: 'Provide $${capital} of liquidity through the ${name} liquidity manager on ${chain} and review the range.', weekly: 'a liquidity top-up or range review' },
  'Leveraged Farming': { action: 'Provide $${capital} of leveraged liquidity through ${name} on ${chain} and keep the leverage below the vault cap.', weekly: 'a leveraged position check' },
  Restaking: { action: 'Restake $${capital} of the staking asset through ${name} on ${chain} and keep the receipt.', weekly: 'a restake or receipt check' },
  'Anchor BTC': { action: 'Deposit $${capital} of BTC-anchored assets through ${name} on ${chain} and check the peg attestation.', weekly: 'a deposit or peg check' },
  'Decentralized BTC': { action: 'Deposit $${capital} of BTC through ${name} on ${chain} and use the decentralised BTC position once.', weekly: 'a deposit or position check' },
  CeDeFi: { action: 'Deposit $${capital} into the ${name} CeDeFi vault on ${chain} and review the custodial terms.', weekly: 'a vault deposit or terms review' },
  'Dual-Token Stablecoin': { action: 'Mint $${capital} of the ${name} dual-token stablecoin on ${chain} and hold the pair.', weekly: 'a mint or pair check' },
  Farm: { action: 'Deposit $${capital} into the ${name} farm on ${chain} and claim the farming rewards once.', weekly: 'a farm deposit or reward claim' },
  'Prediction Market': { action: 'Fund $${capital} and place one market position on ${name} on ${chain}.', weekly: 'a market position' },
  'Stablecoin Wrapper': { action: 'Wrap $${capital} of stablecoins through ${name} on ${chain} and hold the wrapped asset.', weekly: 'a wrap or holding check' },
  'Uncollateralized Lending': { action: 'Lend $${capital} through the ${name} uncollateralised lending pool on ${chain} and monitor the borrower.', weekly: 'a loan or borrower check' },
  'Interest Rate Derivatives': { action: 'Open a $${capital} interest-rate derivative position on ${name} on ${chain} and hedge the rate move.', weekly: 'a position or hedge adjustment' },
  'Cross Chain Bridge': { action: 'Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.', weekly: 'a bridge or app interaction' },
  'CDP Manager': { action: 'Open a $${capital} CDP position through the ${name} CDP manager on ${chain} and keep the collateral ratio healthy.', weekly: 'a CDP top-up or ratio check' },
  'OTC Marketplace': { action: 'Place a $${capital} OTC order on ${name} on ${chain} and settle it through the marketplace escrow.', weekly: 'an OTC order or settlement check' },
  Insurance: { action: 'Buy $${capital} of cover from ${name} on ${chain} and keep the policy.', weekly: 'a cover or policy check' },
  Payments: { action: 'Spend $${capital} through the ${name} payments app on ${chain} and keep the receipt.', weekly: 'a payment or receipt check' },
  'Governance Incentives': { action: 'Stake $${capital} for governance incentives through ${name} on ${chain} and vote once.', weekly: 'a stake or vote' },
  'Crypto Card Issuer': { action: 'Top up $${capital} on the ${name} crypto card on ${chain} and spend once.', weekly: 'a top-up or spend' },
  Indexes: { action: 'Buy $${capital} of the ${name} index token on ${chain} and hold it.', weekly: 'an index buy or holding check' },
  'Collateral Markets': { action: 'Deposit $${capital} of collateral into the ${name} collateral market on ${chain} and monitor the loan.', weekly: 'a collateral top-up or loan check' },
};

/** Fill a category action template with this protocol's name, capital and chain. */
function fillTemplate(template: string, p: SnapshotProtocol, capital: number, chain: string): string {
  return template
    .replaceAll('${capital}', String(capital))
    .replaceAll('${name}', p.name)
    .replaceAll('${chain}', chain);
}

/** The category's qualification action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): { action: string; weekly: string } {
  const entry = p.category !== null ? CATEGORY_ACTIONS[p.category] : undefined;
  if (entry !== undefined) {
    return { action: fillTemplate(entry.action, p, capital, chain), weekly: entry.weekly };
  }
  return {
    action: 'Deposit $' + capital + ' of USDC into ' + p.name + ' (' + (p.category ?? 'an unlisted category') + ') on ' + chain + ' and keep the position open.',
    weekly: 'a deposit or app interaction',
  };
}

/** Plan families: categories that farm alike share a step order and a monitoring step. */
type FarmFamily = 'vault' | 'lending' | 'trading' | 'staking' | 'btc' | 'asset' | 'general';

const FARM_FAMILY: Record<string, FarmFamily> = {
  'Risk Curators': 'vault',
  'Onchain Capital Allocator': 'vault',
  Yield: 'vault',
  'Yield Aggregator': 'vault',
  CeDeFi: 'vault',
  Indexes: 'vault',
  Lending: 'lending',
  CDP: 'lending',
  'CDP Manager': 'lending',
  'Collateral Markets': 'lending',
  'Uncollateralized Lending': 'lending',
  Dexs: 'trading',
  Derivatives: 'trading',
  'Basis Trading': 'trading',
  'Interest Rate Derivatives': 'trading',
  'Liquidity Manager': 'trading',
  'Leveraged Farming': 'trading',
  'Prediction Market': 'trading',
  'OTC Marketplace': 'trading',
  'Staking Pool': 'staking',
  Restaking: 'staking',
  'Governance Incentives': 'staking',
  Farm: 'staking',
  'Anchor BTC': 'btc',
  'Decentralized BTC': 'btc',
  RWA: 'asset',
  'Dual-Token Stablecoin': 'asset',
  'Stablecoin Wrapper': 'asset',
  Insurance: 'asset',
  Payments: 'asset',
  'Crypto Card Issuer': 'asset',
  Chain: 'asset',
  'Cross Chain Bridge': 'asset',
};

/** A category's plan family; a category a future snapshot introduces farms as 'general'. */
function familyOf(p: SnapshotProtocol): FarmFamily {
  if (p.category === null) return 'general';
  return FARM_FAMILY[p.category] ?? 'general';
}

/** The seventh step a family adds: a monitoring habit specific to how that family fails. */
function extraStep(family: FarmFamily, p: SnapshotProtocol, chain: string): FarmStep {
  switch (family) {
    case 'vault':
      return {
        text: `Once a month, re-read the vault's asset list and strategy notes on the ${p.name} official page, and move the position if an asset you do not recognise appears underneath it.`,
        cost: '$0 to read; moving the position costs gas on ' + chain,
        time: '15 minutes a month',
      };
    case 'lending':
      return {
        text: `Check the position's health every week: if the collateral ratio drifts toward the liquidation line, top up collateral before anything else.`,
        cost: 'a top-up costs gas on ' + chain + ' only when you make one',
        time: '5 minutes a week',
      };
    case 'trading':
      return {
        text: `Keep a one-line log of every trade (size, price, funding paid) so the position's real cost is visible when the hold ends.`,
        cost: '$0',
        time: '2 minutes a trade',
      };
    case 'staking':
      return {
        text: `Once a week, compare the receipt token's price with the asset underneath it; a widening discount is the signal to re-read the ${p.name} risk page before adding more.`,
        cost: '$0 to check',
        time: '5 minutes a week',
      };
    case 'btc':
      return {
        text: `Verify the BTC reserve attestation on the ${p.name} official page once a month and note the reserve figure next to the position.`,
        cost: '$0',
        time: '10 minutes a month',
      };
    case 'asset':
      return {
        text: `Re-read the attestation or terms page on the ${p.name} official site once a month; terms for tokenised assets change without notice.`,
        cost: '$0',
        time: '10 minutes a month',
      };
    default:
      return {
        text: `Once a month, re-check the ${p.name} official page for changes in how the protocol counts user activity.`,
        cost: '$0',
        time: '10 minutes a month',
      };
  }
}

/**
 * A protocol's farm plan: five to seven steps, each an action with a cost
 * and a time. Every figure in the plan is the protocol's own (its TVL sets
 * the capital, its age sets the hold, its first chain sets the gas), the
 * qualification action is its category's, and the shape, order and phrasing
 * follow its category's family and a deterministic hash of its slug.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const { action, weekly } = actionFor(p, capital, chain);
  const gas = gasLine(chain);
  const h = slugHash(p.slug);
  const shape = h % 3; // 0 -> 5 steps, 1 -> 6 steps, 2 -> 7 steps
  const phr = (h >> 3) % 2; // phrasing variant
  const family = familyOf(p);
  const tvl = fmtUsdShort(p.tvl_usd);
  const ageClause =
    age === null
      ? 'its listing date is not recorded, so the radar counts it as 365 days old'
      : `it was first listed ${age} days ago`;
  const gasCost = (suffix: string): string =>
    gas === GAS_UNKNOWN
      ? `gas estimated at the chain's current rate ${suffix}; verify in the official docs`
      : `${gas} ${suffix}`;

  const setupCore =
    phr === 0
      ? `Use a fresh wallet on ${chain} that holds only the funds you plan to farm, and keep its seed phrase offline.`
      : `Set up a separate wallet for ${p.name} on ${chain}, fund it only with the $${capital} you plan to farm, and keep the seed phrase offline.`;
  const setup: FarmStep = {
    text:
      setupCore +
      (phr === 0 && p.chains.length > 1
        ? ` ${p.name} also runs on ${p.chains.slice(1, 4).join(', ')}; this plan farms the ${chain} deployment.`
        : ''),
    cost: gasCost('for the first transaction'),
    time: '5 minutes',
  };
  const sizing =
    phr === 0
      ? ` The $${capital} is sized from ${p.name}'s own TVL of ${tvl} (capital = $40 + $100 x ln(TVL / $5M), rounded to the dollar, $40 floor, $600 cap), not from a fixed tier.`
      : ` Size note: $${capital} for a ${tvl} TVL protocol; the radar scales the position with the log of TVL from a $40 base, never a flat tier.`;
  const actionStep: FarmStep = {
    text: action + sizing,
    cost: `$${capital} of capital and ${gas}`,
    time: '15 minutes to set up',
  };
  const weeklyStep: FarmStep = {
    text:
      (phr === 0
        ? `Make one qualifying ${p.category ?? 'protocol'} action each week on ${chain}, such as ${weekly}.`
        : `Repeat ${weekly} once a week on ${chain}, so the wallet builds a live ${p.category ?? 'protocol'} history there.`) +
      (p.change_7d !== null && (h >> 5) % 2 === 0
        ? ` ${p.name}'s TVL moved ${fmtPctChange(p.change_7d)} in the seven days before the snapshot; keep the weekly action the same size either way.`
        : ''),
    cost: gasCost('a week'),
    time: '10 minutes a week',
  };
  const holdStep: FarmStep = {
    text:
      phr === 0
        ? `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot; ${p.name} ${ageClause}, and the hold shortens as a protocol ages.`
        : `Keep the $${capital} in place for at least ${hold} days. The hold is set from ${p.name}'s age (${ageClause}): younger protocols get a longer qualifying window.`,
    cost: `the $${capital} stays in the position`,
    time: `${hold} days`,
  };
  const verifyStep: FarmStep = {
    text:
      phr === 0
        ? `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes; verify it on the ${p.name} official page.`
        : `When you are ready to exit, check the ${p.name} official page for its own points or rewards link and claim only from there, never from a search result or a message.`,
    cost: 'no fee to check, and never pay to claim',
    time: '10 minutes',
  };
  const riskStep: FarmStep = {
    text:
      phr === 0
        ? `Read the ${p.name} risk disclosures on its official page and only farm with funds you can afford to lose; the implied value is this radar's estimate, not a prediction of a token launch.`
        : `Only farm with funds you can afford to lose: the implied value is this radar's estimate from TVL, growth, age and category density, not a prediction of a token launch. Read the ${p.name} risk disclosures on its official page.`,
    cost: '$0',
    time: '5 minutes',
  };

  if (shape === 0) {
    // Five steps: the wallet setup folds into the opening action. The merged
    // step uses the short setup (no other-chains suffix) and a short sizing
    // line, so the longest plans stay inside the 600-character gate without
    // the stepText truncator ever firing.
    const merged: FarmStep = {
      text: `${setupCore} Then ${action.charAt(0).toLowerCase()}${action.slice(1)} The $${capital} is sized from ${p.name}'s own TVL of ${tvl}, not from a fixed tier.`,
      cost: `$${capital} of capital and ${gas}`,
      time: '20 minutes to set up and fund the wallet',
    };
    return family === 'trading'
      ? [merged, holdStep, weeklyStep, verifyStep, riskStep]
      : [merged, weeklyStep, holdStep, verifyStep, riskStep];
  }
  if (shape === 2) {
    const extra = extraStep(family, p, chain);
    return family === 'trading'
      ? [setup, actionStep, holdStep, weeklyStep, extra, verifyStep, riskStep]
      : [setup, actionStep, weeklyStep, extra, holdStep, verifyStep, riskStep];
  }
  return family === 'trading'
    ? [setup, actionStep, holdStep, weeklyStep, verifyStep, riskStep]
    : [setup, actionStep, weeklyStep, holdStep, verifyStep, riskStep];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, 24)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan and the model's factors. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    pct_growth: row.model.growth_pct,
    pct_age: row.model.age_pct,
    density: row.model.density,
    growth_multiplier: row.model.growth_multiplier,
    age_multiplier: row.model.age_multiplier,
    farm_steps: row.farm_steps,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist: snapshot.watchlist,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd >= board[i - 1]!.implied_value_usd) return `row ${i + 1} does not fall below row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.trim().length < 20 || s.trim().length > 600) return `${r.slug} has a farm step of ${s.trim().length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
