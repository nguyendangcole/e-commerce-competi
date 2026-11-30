/**
 * snippets/swatch-color.liquid — a CSS colour for a colour-option value
 * (English + Vietnamese). Exact names first, then a 'contains' sweep where the
 * most specific name is tested before the family word it contains. Falls back
 * to the raw value (valid for English CSS colour names), else gray.
 */
const EXACT: [string[], string][] = [
  [['black', 'đen', 'den'], '#111111'],
  [['white', 'trắng', 'trang'], '#FFFFFF'],
  [['gray', 'grey', 'xám', 'xam', 'ghi'], '#9CA3AF'],
  [['charcoal', 'xám đậm', 'xám than'], '#374151'],
  [['beige', 'be', 'kem', 'cream', 'ivory'], '#E8DCC8'],
  [['brown', 'nâu', 'nau', 'chocolate'], '#8B5A2B'],
  [['tan', 'camel', 'nâu camel', 'khaki', 'kaki'], '#C8A165'],
  [['red', 'đỏ', 'do'], '#DC2626'],
  [['burgundy', 'wine', 'wine red', 'đỏ đô', 'đỏ rượu', 'do ruou', 'đỏ rượu vang', 'rượu vang', 'bordeaux', 'đỏ mận', 'maroon'], '#7F1D1D'],
  [['pink', 'hồng', 'hong'], '#EC4899'],
  [['blush', 'hồng nhạt'], '#F9A8D4'],
  [['orange', 'cam'], '#F97316'],
  [['yellow', 'vàng', 'vang'], '#EAB308'],
  [['mustard', 'vàng nghệ'], '#CA8A04'],
  [['green', 'xanh lá', 'xanh la'], '#16A34A'],
  [['olive', 'rêu', 'reu', 'xanh rêu'], '#556B2F'],
  [['mint', 'xanh mint'], '#6EE7B7'],
  [['blue', 'xanh', 'xanh dương', 'xanh duong'], '#2563EB'],
  [['navy', 'xanh navy', 'xanh than'], '#1E3A5F'],
  [['sky', 'light blue', 'xanh nhạt'], '#7DD3FC'],
  [['denim', 'jean', 'xanh denim'], '#3B5B7E'],
  [['purple', 'tím', 'tim'], '#8B5CF6'],
  [['lavender', 'tím nhạt'], '#C4B5FD'],
  [['silver', 'bạc', 'bac'], '#D1D5DB'],
  [['gold', 'vàng gold'], '#D4AF37'],
  [['multi', 'multicolor', 'nhiều màu', 'họa tiết'], '#D1D5DB'],
];

const SWEEP: [string[], string][] = [
  [['đỏ đô', 'đỏ rượu', 'do ruou', 'rượu vang', 'đỏ mận', 'burgundy', 'bordeaux', 'wine', 'maroon'], '#7F1D1D'],
  [['hồng nhạt', 'hồng phấn', 'hồng pastel', 'blush'], '#F9A8D4'],
  [['hồng', 'pink'], '#EC4899'],
  [['xanh rêu', 'rêu', 'olive'], '#556B2F'],
  [['xanh than', 'navy'], '#1E3A5F'],
  [['mint'], '#6EE7B7'],
  [['xanh lá', 'xanh la', 'green'], '#16A34A'],
  [['xanh nhạt', 'light blue', 'sky'], '#7DD3FC'],
  [['denim', 'jean'], '#3B5B7E'],
  [['xanh', 'blue'], '#2563EB'],
  [['xám đậm', 'charcoal'], '#374151'],
  [['xám', 'xam', 'gray', 'grey'], '#9CA3AF'],
  [['đen', 'black'], '#111111'],
  [['trắng', 'white'], '#FFFFFF'],
  [['kem', 'beige', 'cream', 'ivory'], '#E8DCC8'],
  [['camel', 'khaki', 'kaki', 'da bò'], '#C8A165'],
  [['nâu', 'nau', 'brown', 'chocolate'], '#8B5A2B'],
  [['đỏ', 'red'], '#DC2626'],
  [['orange', 'cam'], '#F97316'],
  [['vàng nghệ', 'mustard'], '#CA8A04'],
  [['gold'], '#D4AF37'],
  [['vàng', 'yellow'], '#EAB308'],
  [['tím nhạt', 'lavender'], '#C4B5FD'],
  [['tím', 'tim', 'purple'], '#8B5CF6'],
  [['bạc', 'bac', 'silver'], '#D1D5DB'],
  [['nhiều màu', 'họa tiết', 'multi'], '#D1D5DB'],
];

export function swatchColor(name: string | null | undefined): string {
  const cn = String(name ?? '').trim().toLowerCase();
  for (const [names, color] of EXACT) if (names.includes(cn)) return color;
  for (const [words, color] of SWEEP) if (words.some((w) => cn.includes(w))) return color;
  if (cn.includes(' ') || cn === '') return '#D1D5DB';
  return cn;
}
