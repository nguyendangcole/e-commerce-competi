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
    name: 'Xuân',
    undertone: 'warm',
    depth: 'light',
    description: 'Da bạn mang sắc ấm và sáng. Những màu tươi, trong trẻo, ánh vàng như nắng sẽ làm bạn trông rạng rỡ.',
    wear: [sw('Cam san hô', '#FF7F61'), sw('Hồng đào', '#FFB38A'), sw('Trắng ngà ấm', '#FFF4DC'), sw('Nâu lạc đà nhạt', '#D7B377'), sw('Vàng nắng', '#F2C14E'), sw('Xanh ngọc', '#2EC4B6'), sw('Xanh táo', '#7DBA4B'), sw('Đỏ cam', '#E4572E')],
    avoid: [sw('Đen', '#111111'), sw('Xám than', '#36454F'), sw('Đỏ đô', '#6D1A2B'), sw('Xám lạnh', '#8E9AA6')],
  },
  summer: {
    season: 'summer',
    name: 'Hạ',
    undertone: 'cool',
    depth: 'light',
    description: 'Da bạn mang sắc lạnh và dịu. Những màu nhẹ nhàng, hơi ngả xám, pha chút xanh hoặc hồng sẽ tôn bạn nhất.',
    wear: [sw('Xanh phấn', '#A9C6E8'), sw('Tím oải hương', '#B9A7D6'), sw('Hồng phấn', '#E5A3B7'), sw('Trắng dịu', '#F3F3EE'), sw('Xanh khói', '#6D8BAA'), sw('Tím hoa cà', '#A87C9F'), sw('Xám lạnh', '#9AA3AE'), sw('Xanh navy xám', '#4B5D78')],
    avoid: [sw('Cam', '#F28C28'), sw('Vàng mù tạt', '#C9A227'), sw('Nâu lạc đà', '#C19A6B'), sw('Đen', '#111111')],
  },
  autumn: {
    season: 'autumn',
    name: 'Thu',
    undertone: 'warm',
    depth: 'deep',
    description: 'Da bạn mang sắc ấm và đậm. Những màu đất đậm đà như nâu lạc đà, xanh rêu, cam gạch sẽ làm nổi nét ấm áp của bạn.',
    wear: [sw('Nâu lạc đà', '#C19A6B'), sw('Xanh rêu', '#6B6B2F'), sw('Cam gạch', '#B4532A'), sw('Vàng mù tạt', '#C9A227'), sw('Nâu sô-cô-la', '#5C3A21'), sw('Xanh cổ vịt', '#2E6F6E'), sw('Kem', '#F1E6CC'), sw('Đỏ gạch', '#9E3B2F')],
    avoid: [sw('Trắng tinh', '#FFFFFF'), sw('Hồng cánh sen', '#D61F8C'), sw('Xanh băng', '#CFE8F5'), sw('Xám lạnh', '#A7AFB8')],
  },
  winter: {
    season: 'winter',
    name: 'Đông',
    undertone: 'cool',
    depth: 'deep',
    description: 'Da bạn mang sắc lạnh và đậm. Những màu rõ nét, tương phản mạnh như đen, trắng và các màu đá quý hợp với bạn nhất.',
    wear: [sw('Đen', '#111111'), sw('Trắng tinh', '#FFFFFF'), sw('Xanh navy', '#1F2A50'), sw('Đỏ tươi', '#C8102E'), sw('Xanh lục bảo', '#00916E'), sw('Xanh hoàng gia', '#2848B8'), sw('Hồng cánh sen', '#C2185B'), sw('Xám than', '#36454F')],
    avoid: [sw('Nâu lạc đà', '#C19A6B'), sw('Vàng mù tạt', '#C9A227'), sw('Cam', '#F28C28'), sw('Be ấm', '#D8C3A0')],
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
