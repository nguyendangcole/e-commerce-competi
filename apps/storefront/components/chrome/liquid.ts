import 'server-only';
import { getPage } from '@/lib/data/queries';
import { currentPath, currentTemplate } from '@/lib/request';
import { isBlank } from '@/lib/liquid';

/**
 * Liquid's `template` including an alternate page suffix: /pages/lien-he is
 * 'page.contact' on Haravan, which the chrome's one-signup-form-per-page rule
 * tests with `template contains 'contact'`. The middleware only reports 'page'.
 */
export async function liquidTemplate(): Promise<string> {
  const template = await currentTemplate();
  if (template !== 'page') return template;
  const m = (await currentPath()).match(/^\/pages\/([^/?#]+)/);
  const page = m ? await getPage(decodeURIComponent(m[1])) : null;
  return page?.template_suffix ? `page.${page.template_suffix}` : template;
}

/** `| default: d` — nil, false and '' fall back. */
export function dflt<T>(value: unknown, fallback: T): T | string {
  return isBlank(value) ? fallback : (value as string);
}

/** `| remove: ' ' | remove: '.'` for tel: links. */
export const telDigits = (s: string) => String(s).replace(/[ .]/g, '');
