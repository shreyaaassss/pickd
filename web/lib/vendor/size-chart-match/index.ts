/**
 * size-chart-match: pick a clothing size from body measurements and any
 * store's size chart. Zero dependencies, works in Node and the browser.
 */

export type Unit = 'cm' | 'in';

/** A chart cell: a single number, a [min, max] pair, or text such as "86-91". */
export type Range = number | readonly [number, number] | string;

/** One row of a size chart: the size label plus one cell per measurement. */
export type SizeRow = { size: string } & Record<string, Range>;

/** How the wearer likes clothes to sit. */
export type FitPreference = 'fitted' | 'regular' | 'relaxed';

/** Sets which measurements matter most. */
export type Garment = 'top' | 'bottoms' | 'dress' | 'any';

/** How one measurement compares with one size. */
export type Fit = 'tight' | 'snug' | 'good' | 'roomy' | 'loose';

export interface MatchOptions {
  /** Unit of the body measurements. Default `cm`. */
  bodyUnit?: Unit;
  /** Unit of the size chart. Default `cm`. */
  chartUnit?: Unit;
  /** Default `regular`. `fitted` leans to the smaller size, `relaxed` to the larger. */
  fit?: FitPreference;
  /** Default `any` (every measurement weighs the same). */
  garment?: Garment;
  /** Per-measurement weights; these override the garment preset. */
  weights?: Record<string, number>;
  /** How far outside a size's range still counts as wearable, in cm. Default 2. */
  toleranceCm?: number;
}

export interface MeasurementFit {
  fit: Fit;
  /** Body minus the nearest edge of the size's range, in the body unit. Positive = the garment is smaller than you. */
  diff: number;
}

export interface SizeResult {
  size: string;
  /** Lower is better. 0 means every measurement sits inside the size's range. */
  score: number;
  fits: Record<string, MeasurementFit>;
}

export interface MatchResult {
  /** The best size, or null when the chart has no rows. */
  size: string | null;
  /** Set when the best size and its neighbour score almost the same. */
  between: [string, string] | null;
  confidence: 'high' | 'medium' | 'low';
  /** Every size, best first. */
  results: SizeResult[];
  /** Measurements in the chart that the body did not include. */
  missing: string[];
}

const CM_PER_IN = 2.54;

export function inToCm(value: number): number {
  return value * CM_PER_IN;
}

export function cmToIn(value: number): number {
  return value / CM_PER_IN;
}

const ALIASES: Record<string, string> = {
  bust: 'chest',
  chest: 'chest',
  waist: 'waist',
  hip: 'hips',
  hips: 'hips',
  seat: 'hips',
  inseam: 'inseam',
  'inside leg': 'inseam',
  'inside_leg': 'inseam',
  'inside-leg': 'inseam',
  shoulder: 'shoulder',
  shoulders: 'shoulder',
  'shoulder width': 'shoulder',
  sleeve: 'sleeve',
  'sleeve length': 'sleeve',
  arm: 'sleeve',
  neck: 'neck',
  collar: 'neck',
  thigh: 'thigh',
  height: 'height',
};

/** Lower-cases a measurement name, drops a unit suffix like "(cm)", and maps common aliases (bust → chest, hip → hips). */
export function normalizeMeasure(name: string): string {
  const key = name
    .toLowerCase()
    .replace(/\((cm|in|inch|inches)\)|\b(cm|in|inch|inches)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return ALIASES[key] ?? key;
}

const PRESETS: Record<Garment, Record<string, number>> = {
  top: { chest: 3, shoulder: 1.5, waist: 1, sleeve: 0.5, neck: 1, hips: 0.5 },
  bottoms: { waist: 3, hips: 2, inseam: 1, thigh: 0.5 },
  dress: { chest: 2, waist: 2, hips: 2, shoulder: 1 },
  any: {},
};

/** Parses "86-91", "86 – 91", "86 to 91", "34.5" or "34-36 in" into [min, max]. Returns null for text with no number. */
export function parseRange(cell: Range): [number, number] | null {
  if (typeof cell === 'number') return Number.isFinite(cell) ? [cell, cell] : null;
  if (Array.isArray(cell)) {
    const [a, b] = cell as readonly [number, number];
    return Number.isFinite(a) && Number.isFinite(b) ? [Math.min(a, b), Math.max(a, b)] : null;
  }
  const nums = String(cell).replace(/,/g, '.').match(/\d+(?:\.\d+)?/g);
  if (!nums) return null;
  const values = nums.slice(0, 2).map(Number);
  return [Math.min(...values), Math.max(...values)];
}

type Ranges = Map<string, ([number, number] | null)[]>;

/**
 * Turns every chart column into ranges in cm. A column of single numbers is
 * widened to the midpoints between neighbouring sizes, so "S = 88, M = 94"
 * becomes S up to 91 and M from 91.
 */
function chartRanges(chart: readonly SizeRow[], unit: Unit, toleranceCm: number): Ranges {
  const factor = unit === 'in' ? CM_PER_IN : 1;
  const columns: Ranges = new Map();
  chart.forEach((row, i) => {
    for (const [name, cell] of Object.entries(row)) {
      if (name === 'size') continue;
      const key = normalizeMeasure(name);
      const parsed = parseRange(cell);
      const list = columns.get(key) ?? new Array(chart.length).fill(null);
      list[i] = parsed && [parsed[0] * factor, parsed[1] * factor];
      columns.set(key, list);
    }
  });

  for (const list of columns.values()) {
    const singles = list.every((r) => r === null || r[0] === r[1]);
    if (!singles) continue;
    const points = list.map((r) => (r ? r[0] : null));
    list.forEach((r, i) => {
      if (!r) return;
      const prev = points.slice(0, i).reverse().find((p) => p !== null) ?? null;
      const next = points.slice(i + 1).find((p) => p !== null) ?? null;
      const halfDown = prev !== null ? (r[0] - prev) / 2 : next !== null ? (next - r[0]) / 2 : toleranceCm;
      const halfUp = next !== null ? (next - r[0]) / 2 : halfDown;
      list[i] = [r[0] - Math.abs(halfDown), r[0] + Math.abs(halfUp)];
    });
  }
  return columns;
}

function label(diffCm: number, toleranceCm: number): Fit {
  if (diffCm > toleranceCm) return 'tight';
  if (diffCm > 0) return 'snug';
  if (diffCm === 0) return 'good';
  if (diffCm >= -toleranceCm) return 'roomy';
  return 'loose';
}

/** Too tight is harder to live with than too loose, so it costs more. */
const TIGHT_PENALTY = 1.5;

/**
 * Picks the best size for a body from a size chart.
 *
 * @example
 * matchSize({ chest: 94, waist: 80 }, [
 *   { size: 'S', chest: '86-91', waist: '71-76' },
 *   { size: 'M', chest: '91-97', waist: '76-81' },
 *   { size: 'L', chest: '97-102', waist: '81-86' },
 * ]).size // 'M'
 */
export function matchSize(
  body: Record<string, number>,
  chart: readonly SizeRow[],
  options: MatchOptions = {},
): MatchResult {
  const bodyUnit = options.bodyUnit ?? 'cm';
  const toleranceCm = options.toleranceCm ?? 2;
  const garment = options.garment ?? 'any';
  const weights: Record<string, number> = { ...PRESETS[garment] };
  for (const [k, w] of Object.entries(options.weights ?? {})) weights[normalizeMeasure(k)] = w;

  const shift = options.fit === 'fitted' ? -toleranceCm : options.fit === 'relaxed' ? toleranceCm : 0;
  const bodyFactor = bodyUnit === 'in' ? CM_PER_IN : 1;
  const bodyCm = new Map<string, number>();
  for (const [k, v] of Object.entries(body)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) bodyCm.set(normalizeMeasure(k), v * bodyFactor);
  }

  const columns = chartRanges(chart, options.chartUnit ?? 'cm', toleranceCm);
  const shared = [...columns.keys()].filter((k) => bodyCm.has(k) && (weights[k] ?? 1) > 0);
  const missing = [...columns.keys()].filter((k) => !bodyCm.has(k));
  if (chart.length === 0) return { size: null, between: null, confidence: 'low', results: [], missing };
  if (shared.length === 0) {
    throw new Error(`No shared measurements. The chart has: ${[...columns.keys()].join(', ') || 'none'}.`);
  }

  const results: SizeResult[] = chart.map((row, i) => {
    let score = 0;
    const fits: Record<string, MeasurementFit> = {};
    for (const key of shared) {
      const range = columns.get(key)?.[i];
      if (!range) continue;
      const value = bodyCm.get(key)! + shift;
      const diffCm = value > range[1] ? value - range[1] : value < range[0] ? value - range[0] : 0;
      const w = weights[key] ?? 1;
      score += (w * Math.abs(diffCm) * (diffCm > 0 ? TIGHT_PENALTY : 1)) / toleranceCm;
      fits[key] = { fit: label(diffCm, toleranceCm), diff: round(diffCm / bodyFactor) };
    }
    return { size: row.size, score: round(score), fits };
  });

  const order = results.map((r, i) => ({ r, i })).sort((a, b) => a.r.score - b.r.score || a.i - b.i);
  const best = order[0];
  const second = order[1];
  const between: [string, string] | null =
    second && Math.abs(best.i - second.i) === 1 && second.r.score - best.r.score < 0.5 && best.r.score > 0
      ? (best.i < second.i ? [best.r.size, second.r.size] : [second.r.size, best.r.size])
      : null;
  const fitsOf = Object.values(best.r.fits).map((f) => f.fit);
  const confidence = fitsOf.every((f) => f === 'good')
    ? 'high'
    : fitsOf.some((f) => f === 'tight' || f === 'loose')
      ? 'low'
      : 'medium';

  return { size: best.r.size, between, confidence, results: order.map((o) => o.r), missing };
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Parses a size chart copied from a web page: tab, comma, pipe (Markdown)
 * or wide-space separated, with a header row and the size in the first column.
 *
 * @example
 * parseSizeChart(`Size\tBust\tWaist\nS\t86-91\t71-76\nM\t91-97\t76-81`)
 * // [{ size: 'S', chest: '86-91', waist: '71-76' }, { size: 'M', chest: '91-97', waist: '76-81' }]
 */
export function parseSizeChart(text: string): SizeRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !/^\|?\s*:?-{2,}/.test(l));
  if (lines.length < 2) return [];
  const sep = lines[0].includes('\t') ? /\t/ : lines[0].includes('|') ? /\|/ : lines[0].includes(',') ? /,/ : /\s{2,}/;
  const cells = (line: string) =>
    line
      .replace(/^\||\|$/g, '')
      .split(sep)
      .map((c) => c.trim());
  const header = cells(lines[0]).map((h, i) => (i === 0 ? 'size' : normalizeMeasure(h)));
  return lines.slice(1).map((line) => {
    const row: Record<string, string> = {};
    cells(line).forEach((c, i) => {
      if (header[i] && c !== '') row[header[i]] = c;
    });
    return row as SizeRow;
  }).filter((row) => row.size);
}
