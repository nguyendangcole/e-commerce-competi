import type { Product } from './types';

/**
 * Personal colour seasons and the products that suit them
 * (docs/ASSISTANT-WORKSPACE.md § 5.1). This is the only copy of the palettes:
 * the browser measures the shopper and names a season, and the palette it
 * shows comes from the API.
 *
 * A product colour name ("Dark Turquoise", "Off White", "Xanh rêu") is turned
 * into a hex value, then compared with the season's swatches in CIELAB (ΔE*76).
 */

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];

export interface Swatch {
  name: string;
  hex: string;
}

export interface Palette {
  season: Season;
  name: string;
  undertone: 'warm' | 'cool';
  depth: 'light' | 'deep';
  description: string;
  wear: Swatch[];
  avoid: Swatch[];
}

const sw = (name: string, hex: string): Swatch => ({ name, hex });

export const PALETTES: Record<Season, Palette> = {
  spring: {
    season: 'spring',
    name: 'Spring',
    undertone: 'warm',
    depth: 'light',
    description: 'Warm and light: clear, sunny colours with a golden base look fresh on you.',
    wear: [sw('Coral', '#FF7F61'), sw('Peach', '#FFB38A'), sw('Warm ivory', '#FFF4DC'), sw('Light camel', '#D7B377'), sw('Golden yellow', '#F2C14E'), sw('Turquoise', '#2EC4B6'), sw('Apple green', '#7DBA4B'), sw('Poppy red', '#E4572E')],
    avoid: [sw('Black', '#111111'), sw('Charcoal', '#36454F'), sw('Burgundy', '#6D1A2B'), sw('Cool grey', '#8E9AA6')],
  },
  summer: {
    season: 'summer',
    name: 'Summer',
    undertone: 'cool',
    depth: 'light',
    description: 'Cool and soft: gentle, slightly greyed colours with a blue-pink base flatter you.',
    wear: [sw('Powder blue', '#A9C6E8'), sw('Lavender', '#B9A7D6'), sw('Rose pink', '#E5A3B7'), sw('Soft white', '#F3F3EE'), sw('Dusty blue', '#6D8BAA'), sw('Mauve', '#A87C9F'), sw('Cool grey', '#9AA3AE'), sw('Slate navy', '#4B5D78')],
    avoid: [sw('Orange', '#F28C28'), sw('Mustard', '#C9A227'), sw('Camel', '#C19A6B'), sw('Black', '#111111')],
  },
  autumn: {
    season: 'autumn',
    name: 'Autumn',
    undertone: 'warm',
    depth: 'deep',
    description: 'Warm and deep: rich, earthy colours like camel, olive and rust bring out your warmth.',
    wear: [sw('Camel', '#C19A6B'), sw('Olive', '#6B6B2F'), sw('Rust', '#B4532A'), sw('Mustard', '#C9A227'), sw('Chocolate', '#5C3A21'), sw('Teal', '#2E6F6E'), sw('Cream', '#F1E6CC'), sw('Brick red', '#9E3B2F')],
    avoid: [sw('Pure white', '#FFFFFF'), sw('Fuchsia', '#D61F8C'), sw('Icy blue', '#CFE8F5'), sw('Cool grey', '#A7AFB8')],
  },
  winter: {
    season: 'winter',
    name: 'Winter',
    undertone: 'cool',
    depth: 'deep',
    description: 'Cool and deep: crisp, high-contrast colours — black, white and jewel tones — suit you best.',
    wear: [sw('Black', '#111111'), sw('Pure white', '#FFFFFF'), sw('Navy', '#1F2A50'), sw('True red', '#C8102E'), sw('Emerald', '#00916E'), sw('Royal blue', '#2848B8'), sw('Fuchsia', '#C2185B'), sw('Charcoal', '#36454F')],
    avoid: [sw('Camel', '#C19A6B'), sw('Mustard', '#C9A227'), sw('Orange', '#F28C28'), sw('Warm beige', '#D8C3A0')],
  },
};

export function isSeason(v: unknown): v is Season {
  return typeof v === 'string' && (SEASONS as string[]).includes(v);
}

// ---------------------------------------------------------------------------
// Colour names → hex
// ---------------------------------------------------------------------------

/** Base colour words (English and Vietnamese), most specific first. */
const NAMES: [string[], string][] = [
  [['off white', 'off-white', 'trắng ngà', 'ngà'], '#F4F1E8'],
  [['wine', 'burgundy', 'bordeaux', 'maroon', 'đỏ đô', 'đỏ rượu', 'rượu vang', 'đỏ mận'], '#6D1A2B'],
  [['charcoal', 'xám đậm', 'xám than'], '#36454F'],
  [['navy', 'xanh navy', 'xanh than'], '#1F2A50'],
  [['turquoise', 'teal', 'xanh ngọc', 'xanh cổ vịt'], '#30B5B0'],
  [['mint', 'xanh mint'], '#98E2C6'],
  [['olive', 'rêu', 'xanh rêu', 'khaki green'], '#6B6B2F'],
  [['denim', 'jean'], '#3B5B7E'],
  [['camel', 'tan', 'khaki', 'kaki', 'da bò'], '#C19A6B'],
  [['beige', 'be', 'nude'], '#E1D0B3'],
  [['cream', 'ivory', 'kem'], '#F1E6CC'],
  [['mustard', 'vàng nghệ', 'vàng mù tạt'], '#C9A227'],
  [['coral', 'san hô'], '#FF7F61'],
  [['peach', 'đào'], '#FFB38A'],
  [['lavender', 'lilac', 'tím nhạt', 'tím lavender'], '#B9A7D6'],
  [['blush', 'hồng nhạt', 'hồng phấn', 'hồng pastel'], '#F2B8C6'],
  [['fuchsia', 'magenta', 'hồng sen', 'hồng cánh sen'], '#C2185B'],
  [['pink', 'rose', 'hồng'], '#E58FA8'],
  [['purple', 'violet', 'tím'], '#7B4FA0'],
  [['orange', 'rust', 'cam', 'gạch'], '#E07A2E'],
  [['yellow', 'vàng'], '#EFCB4B'],
  [['gold'], '#D4AF37'],
  [['silver', 'bạc'], '#C9CED6'],
  [['brown', 'chocolate', 'coffee', 'nâu', 'cà phê'], '#6F4A2F'],
  [['red', 'đỏ'], '#C8282E'],
  [['green', 'emerald', 'xanh lá'], '#2E8B57'],
  [['blue', 'xanh dương', 'xanh'], '#2F5DA8'],
  [['grey', 'gray', 'xám', 'ghi'], '#9AA0A6'],
  [['black', 'đen'], '#111111'],
  [['white', 'trắng'], '#FFFFFF'],
];

const LIGHTER = /\b(light|pale|soft|baby|pastel|nhạt|sáng)\b/;
const DARKER = /\b(dark|deep|đậm|tối)\b/;

/** A colour option value → hex, or null when it names no colour (sizes, "multi", "printed" …). */
export function colourHex(name: string): string | null {
  const n = ` ${name.toLowerCase().normalize('NFC').replace(/[-_/]/g, ' ').trim()} `;
  const found = NAMES.find(([words]) => words.some((w) => n.includes(` ${w} `) || n.trim() === w));
  if (!found) return null;
  let hex = found[1];
  if (LIGHTER.test(n)) hex = mix(hex, '#FFFFFF', 0.4);
  else if (DARKER.test(n)) hex = mix(hex, '#000000', 0.35);
  return hex;
}

function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  const c = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, '0');
  return `#${c(r1, r2)}${c(g1, g2)}${c(b1, b2)}`.toUpperCase();
}

// ---------------------------------------------------------------------------
// CIELAB and ΔE
// ---------------------------------------------------------------------------

function rgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

/** sRGB hex → CIELAB (D65). */
export function lab(hex: string): [number, number, number] {
  const lin = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const x = (lin[0] * 0.4124 + lin[1] * 0.3576 + lin[2] * 0.1805) / 0.95047;
  const y = lin[0] * 0.2126 + lin[1] * 0.7152 + lin[2] * 0.0722;
  const z = (lin[0] * 0.0193 + lin[1] * 0.1192 + lin[2] * 0.9505) / 1.08883;
  const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

export function deltaE(a: string, b: string): number {
  const [l1, a1, b1] = lab(a);
  const [l2, a2, b2] = lab(b);
  return Math.hypot(l1 - l2, a1 - a2, b1 - b2);
}

/** A colour fits within this distance of a *wear* swatch … */
const FIT = 22;
/** … unless it is this close to an *avoid* swatch. */
const AVOID = 12;

/** How well a colour suits a season: the distance to its nearest *wear* swatch, or null when it doesn't fit. */
export function colourFit(hex: string, season: Season): number | null {
  const p = PALETTES[season];
  if (p.avoid.some((s) => deltaE(hex, s.hex) < AVOID)) return null;
  const best = Math.min(...p.wear.map((s) => deltaE(hex, s.hex)));
  return best <= FIT ? best : null;
}

const COLOUR_OPTION = /colou?r|màu|mau/i;

/** In-stock colour option values of a product. */
export function productColours(p: Product): string[] {
  const index = p.options.findIndex((o) => COLOUR_OPTION.test(o));
  if (index < 0) return [];
  return [...new Set(p.variants.filter((v) => v.available).map((v) => v.options[index]).filter(Boolean))];
}

/** The product's best colour for a season, or null when none of its in-stock colours fits. */
export function productFit(p: Product, season: Season): { colour: string; distance: number } | null {
  let best: { colour: string; distance: number } | null = null;
  for (const colour of productColours(p)) {
    const hex = colourHex(colour);
    if (!hex) continue;
    const d = colourFit(hex, season);
    if (d != null && (!best || d < best.distance)) best = { colour, distance: d };
  }
  return best;
}
