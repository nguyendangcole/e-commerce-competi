/**
 * Small Liquid string filters and the tag grouping used by the collection
 * page (snippets/main-collection.liquid).
 */

/** `| remove_first: s` — the first occurrence anywhere, not only a prefix. */
export function removeFirst(input: string, s: string): string {
  const i = input.indexOf(s);
  return i === -1 ? input : input.slice(0, i) + input.slice(i + s.length);
}

/** `| capitalize` — first character upper-cased, the rest lower-cased (Ruby's String#capitalize). */
export function capitalize(input: string): string {
  return input ? input.charAt(0).toUpperCase() + input.slice(1).toLowerCase() : input;
}

export interface TagGroups {
  size: string[];
  color: string[];
  brand: string[];
  other: string[];
}

/** Split `collection.all_tags` by prefix: size-*, color-* / mau-*, brand-*, everything else. */
export function groupTags(allTags: string[]): TagGroups {
  const groups: TagGroups = { size: [], color: [], brand: [], other: [] };
  for (const tag of allTags) {
    const dt = tag.toLowerCase();
    if (dt.slice(0, 5) === 'size-') groups.size.push(tag);
    else if (dt.slice(0, 6) === 'color-' || dt.slice(0, 4) === 'mau-') groups.color.push(tag);
    else if (dt.slice(0, 6) === 'brand-') groups.brand.push(tag);
    else groups.other.push(tag);
  }
  return groups;
}

/** A positive integer from a query-string value, else 1. */
export function pageParam(value: string | string[] | undefined): number {
  const n = parseInt(Array.isArray(value) ? value[0] : value ?? '', 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/** First value of a query-string param. */
export function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

/**
 * Vietnamese shopper-facing labels for the catalogue's English product-type
 * tags (t-shirt, dress…). Display only: the tags and `product.type` stay as
 * stored, since filters, search and the assistant compare against them.
 */
const PRODUCT_TYPE_VI: Record<string, string> = {
  't-shirt': 'Áo thun',
  shirt: 'Áo sơ mi',
  blazer: 'Áo blazer',
  coat: 'Áo khoác',
  sweater: 'Áo len',
  dress: 'Đầm',
  skirt: 'Chân váy',
  trousers: 'Quần tây',
  jeans: 'Quần jeans',
  bag: 'Túi xách',
  shoes: 'Giày',
};

/** Colour tags (color-black, mau-den…) as Vietnamese names; swatchColor() knows these too. */
const COLOR_VI: Record<string, string> = {
  black: 'Đen',
  white: 'Trắng',
  gray: 'Xám',
  grey: 'Xám',
  charcoal: 'Xám than',
  beige: 'Be',
  cream: 'Kem',
  brown: 'Nâu',
  camel: 'Nâu camel',
  navy: 'Xanh navy',
  denim: 'Xanh denim',
  blue: 'Xanh dương',
  green: 'Xanh lá',
  olive: 'Xanh rêu',
  yellow: 'Vàng',
  red: 'Đỏ',
  pink: 'Hồng',
  purple: 'Tím',
  orange: 'Cam',
};

/** Free-form merchandising tags the filter sidebar's "Other" group shows. */
const TAG_VI: Record<string, string> = {
  new: 'Hàng mới',
  'best-seller': 'Bán chạy',
  'best seller': 'Bán chạy',
  sale: 'Giảm giá',
  outerwear: 'Đồ khoác ngoài',
};

/** A colour tag's label for the filter sidebar, without its color-/mau- prefix. */
export function colorTagLabel(tag: string): string {
  const bare = removeFirst(removeFirst(tag.toLowerCase(), 'color-'), 'mau-');
  return COLOR_VI[bare] ?? capitalize(bare);
}

/** Any other tag's label: known merchandising and product-type tags in Vietnamese, the rest as stored. */
export function tagLabel(tag: string): string {
  const t = tag.toLowerCase();
  return TAG_VI[t] ?? PRODUCT_TYPE_VI[t] ?? tag;
}
