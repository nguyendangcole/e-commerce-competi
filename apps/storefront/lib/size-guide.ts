import type { Product, Settings } from './types';
import { isBlank } from './liquid';

/**
 * The shop's size guides (theme settings pdp_size_guide_html, _bottoms,
 * _shoes) as data, and the size finder that reads them
 * (docs/ASSISTANT-WORKSPACE.md § 5.2). Change a size guide in the theme
 * settings and the size finder follows.
 */

export type SizeKind = 'tops' | 'bottoms' | 'shoes';
export type Measure = 'chest' | 'waist' | 'hips' | 'height' | 'weight' | 'foot';
export type Fit = 'fitted' | 'regular' | 'relaxed';

export interface SizeRow {
  size: string;
  ranges: Partial<Record<Measure, [number, number]>>;
}

export const DEFAULT_BOTTOMS =
  '<table><tr><th>Size</th><th>Vòng eo (cm)</th><th>Vòng mông (cm)</th></tr><tr><td>S</td><td>64–68</td><td>88–92</td></tr><tr><td>M</td><td>68–72</td><td>92–96</td></tr><tr><td>L</td><td>72–76</td><td>96–100</td></tr><tr><td>XL</td><td>76–82</td><td>100–106</td></tr></table>';
export const DEFAULT_SHOES =
  '<table><tr><th>Size (EU)</th><th>Chiều dài bàn chân (cm)</th></tr><tr><td>35</td><td>22.0–22.4</td></tr><tr><td>36</td><td>22.5–22.9</td></tr><tr><td>37</td><td>23.0–23.4</td></tr><tr><td>38</td><td>23.5–23.9</td></tr><tr><td>39</td><td>24.0–24.4</td></tr><tr><td>40</td><td>24.5–24.9</td></tr><tr><td>41</td><td>25.0–25.4</td></tr><tr><td>42</td><td>25.5–26.0</td></tr></table>';

/**
 * Which size guide a product uses: by tag (size-guide-quan / -giay / -ao),
 * then product type (Vietnamese theme data or English demo data), else tops.
 */
export function sizeGuideKind(product: Pick<Product, 'tags' | 'type'>): SizeKind {
  const tagStr = `,${product.tags.join(',').toLowerCase()},`;
  const type = (product.type || '').toLowerCase();
  const has = (...words: string[]) => words.some((w) => type.includes(w));
  if (tagStr.includes(',size-guide-quan,')) return 'bottoms';
  if (tagStr.includes(',size-guide-giay,')) return 'shoes';
  if (tagStr.includes(',size-guide-ao,')) return 'tops';
  if (has('quần', 'quan', 'jean', 'chân váy', 'pants', 'trousers', 'shorts', 'skirt', 'legging', 'tights')) return 'bottoms';
  if (has('giày', 'giay', 'dép', 'sandal', 'sneaker', 'boot', 'shoe', 'loafer', 'heel')) return 'shoes';
  return 'tops';
}

/** The size guide HTML for a kind, with the built-in fallbacks the size guide modal uses. */
export function sizeGuideHtml(kind: SizeKind, settings: Settings): string {
  let html = settings.pdp_size_guide_html;
  if (kind === 'bottoms') html = settings.pdp_size_guide_html_bottoms;
  if (kind === 'shoes') html = settings.pdp_size_guide_html_shoes;
  if (isBlank(html) && kind === 'bottoms') html = DEFAULT_BOTTOMS;
  if (isBlank(html) && kind === 'shoes') html = DEFAULT_SHOES;
  if (isBlank(html)) html = settings.pdp_size_guide_html;
  return String(html ?? '');
}

const HEADERS: [RegExp, Measure][] = [
  [/chest|bust|ngực|nguc/i, 'chest'],
  [/waist|eo/i, 'waist'],
  [/hip|mông|mong/i, 'hips'],
  [/height|chiều cao|chieu cao|cao/i, 'height'],
  [/weight|cân nặng|can nang|nặng/i, 'weight'],
  [/foot|chân|chan/i, 'foot'],
];

const cellText = (html: string) =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&ndash;|&#8211;/g, '–')
    .replace(/\s+/g, ' ')
    .trim();

/** "84–88", "84-88", "22.0 – 22.4", "100+", "90" → [min, max]. */
function parseRange(text: string): [number, number] | null {
  const t = text.replace(/,/g, '.');
  const pair = t.match(/(\d+(?:\.\d+)?)\s*[–—-]\s*(\d+(?:\.\d+)?)/);
  if (pair) return [Number(pair[1]), Number(pair[2])];
  const open = t.match(/(\d+(?:\.\d+)?)\s*\+|[>≥]\s*(\d+(?:\.\d+)?)/);
  if (open) {
    const n = Number(open[1] ?? open[2]);
    return [n, n * 1.15];
  }
  const one = t.match(/(\d+(?:\.\d+)?)/);
  return one ? [Number(one[1]), Number(one[1])] : null;
}

/** A size guide table → one row per size, with the measurement columns it understands. */
export function parseSizeTable(html: string): SizeRow[] {
  const rows = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => [...m[1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map((c) => cellText(c[1])));
  if (rows.length < 2) return [];
  const columns = rows[0].map((h) => HEADERS.find(([re]) => re.test(h))?.[1] ?? null);
  const out: SizeRow[] = [];
  for (const cells of rows.slice(1)) {
    const size = cells[0]?.trim();
    if (!size) continue;
    const ranges: SizeRow['ranges'] = {};
    cells.forEach((cell, i) => {
      const measure = columns[i];
      if (i === 0 || !measure) return;
      const range = parseRange(cell);
      if (range) ranges[measure] = range;
    });
    out.push({ size, ranges });
  }
  return out;
}

export interface Measurements {
  height?: number | null;
  weight?: number | null;
  chest?: number | null;
  waist?: number | null;
  hips?: number | null;
  foot?: number | null;
}

export interface SizeResult {
  size: string;
  alternative: string | null;
  confidence: 'high' | 'medium' | 'low';
  /** Every measurement falls outside the table. */
  outside: boolean;
  reasons: string[];
  /** Estimated from the tops chart (bottoms asked with height and weight only). */
  estimated: boolean;
}

/** How much each measurement counts: chest and waist say more about fit than weight does. */
const WEIGHT: Record<Measure, number> = { chest: 1.5, waist: 1.2, hips: 1.2, height: 0.8, weight: 1, foot: 2 };
const UNIT: Record<Measure, string> = { chest: 'cm', waist: 'cm', hips: 'cm', height: 'cm', weight: 'kg', foot: 'cm' };
const LABEL: Record<Measure, string> = { chest: 'chest', waist: 'waist', hips: 'hips', height: 'height', weight: 'weight', foot: 'foot length' };
const TIE = 0.25;

const fmt = (n: number) => String(Math.round(n * 10) / 10);
const rangeText = (r: [number, number]) => (r[0] === r[1] ? fmt(r[0]) : `${fmt(r[0])}–${fmt(r[1])}`);

/**
 * Scores every size by how far the measurements fall outside its ranges
 * (divided by the range width, 0 inside), weighted; the lowest wins. Two
 * sizes within TIE of each other are "between sizes": the fit preference
 * picks, and the other is the alternative.
 */
export function recommendSize(table: SizeRow[], m: Measurements, fit: Fit): SizeResult | null {
  const given = (Object.keys(WEIGHT) as Measure[]).filter((k) => typeof m[k] === 'number' && (m[k] as number) > 0);
  const scored = table
    .map((row, index) => {
      let score = 0;
      let centre = 0;
      let used = 0;
      for (const k of given) {
        const r = row.ranges[k];
        if (!r) continue;
        const v = m[k] as number;
        const width = Math.max(r[1] - r[0], 1);
        const out = v < r[0] ? r[0] - v : v > r[1] ? v - r[1] : 0;
        score += (out / width) * WEIGHT[k];
        centre += (Math.abs(v - (r[0] + r[1]) / 2) / width) * WEIGHT[k];
        used++;
      }
      return { row, index, score, centre, used };
    })
    .filter((s) => s.used > 0);
  if (!scored.length) return null;

  const ranked = [...scored].sort((a, b) => a.score - b.score || a.centre - b.centre);
  let best = ranked[0];
  let alternative: (typeof ranked)[number] | null = null;
  const close = ranked.filter((s) => s !== best && s.score - best.score <= TIE && Math.abs(s.index - best.index) === 1);
  if (close.length) {
    const other = close[0];
    const [smaller, larger] = other.index < best.index ? [other, best] : [best, other];
    if (fit === 'relaxed') best = larger;
    else if (fit === 'fitted') best = smaller;
    alternative = best === smaller ? larger : smaller;
  }

  const reasons: string[] = [];
  for (const k of given) {
    const r = best.row.ranges[k];
    if (!r) continue;
    const v = m[k] as number;
    const where = v < r[0] ? 'below' : v > r[1] ? 'above' : 'within';
    reasons.push(`Your ${LABEL[k]} (${fmt(v)} ${UNIT[k]}) is ${where} ${best.row.size} (${rangeText(r)} ${UNIT[k]}).`);
  }

  const outside = best.score > 1;
  const onlyBasics = given.every((k) => k === 'height' || k === 'weight');
  const confidence: SizeResult['confidence'] = outside ? 'low' : best.score === 0 && !onlyBasics ? 'high' : best.score < 0.5 ? 'medium' : 'low';
  return { size: best.row.size, alternative: alternative?.row.size ?? null, confidence, outside, reasons, estimated: false };
}

/** The option index that holds sizes ("Size", "Kích thước", "Cỡ"), or -1. */
export function sizeOptionIndex(product: Pick<Product, 'options'>): number {
  return product.options.findIndex((o) => /size|kích|kich|cỡ|co\b/i.test(o));
}
