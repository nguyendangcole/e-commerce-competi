import 'server-only';
import { headers } from 'next/headers';
import { readFormState, type FormState } from './forms';

/** Per-request values the middleware attached (see middleware.ts). */

/** Haravan template name: index, product, collection, customers[login] … */
export async function currentTemplate(): Promise<string> {
  return (await headers()).get('x-template') ?? 'index';
}

export async function currentPath(): Promise<string> {
  return (await headers()).get('x-pathname') ?? '/';
}

export async function currentSearch(): Promise<URLSearchParams> {
  return new URLSearchParams((await headers()).get('x-search') ?? '');
}

/**
 * Liquid's `form` object for a form rendered anywhere on this page (footer
 * newsletter, popup, contact page …), rebuilt from the post-redirect query.
 */
export async function formState(formType: string): Promise<FormState> {
  const sp = Object.fromEntries((await currentSearch()).entries());
  return readFormState(sp, formType);
}

/** Absolute URL for canonical / og:url. */
export async function canonicalUrl(path?: string): Promise<string> {
  const base = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/$/, '');
  return base + (path ?? (await currentPath()));
}
