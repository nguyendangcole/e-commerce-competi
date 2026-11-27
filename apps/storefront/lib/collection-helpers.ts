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
