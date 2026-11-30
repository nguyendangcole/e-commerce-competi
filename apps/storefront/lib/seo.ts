import 'server-only';
import type { Metadata } from 'next';
import { getShop } from './data/queries';

/**
 * <title> exactly as layout/theme.liquid built it:
 *   index → shop name; otherwise "<title>[ – tags][ – Trang n] — <shop>"
 * (the shop suffix is skipped when the title already contains it).
 */
export async function pageMetadata(
  title: string | null,
  opts: { description?: string | null; tags?: string[]; page?: number; canonical?: string } = {}
): Promise<Metadata> {
  const shop = await getShop();
  let full = shop.name;
  if (title) {
    full = title;
    if (opts.tags?.length) full += ` – ${opts.tags.join(', ')}`;
    if (opts.page && opts.page > 1) full += ` – Trang ${opts.page}`;
    if (!title.includes(shop.name)) full += ` — ${shop.name}`;
  }
  return {
    title: { absolute: full },
    description: opts.description || shop.description || undefined,
    alternates: opts.canonical ? { canonical: opts.canonical } : undefined,
  };
}
