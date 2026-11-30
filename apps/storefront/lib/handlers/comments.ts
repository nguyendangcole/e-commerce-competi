import { NextResponse, type NextRequest } from 'next/server';
import { getArticle, getBlog } from '../data/queries';
import { store } from '../data/store';
import { formRedirectUrl, isEmail } from '../forms';
import type { FormBody } from './types';
import { siteUrl } from '../origin';

/** POST /blogs/<blog>/<article>/comments — `{% form 'new_comment', article %}`. */
export async function handleCommentForm(req: NextRequest, path: string[], body: FormBody): Promise<NextResponse | null> {
  if (path.length !== 4 || path[0] !== 'blogs' || path[3] !== 'comments') return null;
  const [blogHandle, articleHandle] = [decodeURIComponent(path[1]), decodeURIComponent(path[2])];
  const [blog, article] = await Promise.all([getBlog(blogHandle), getArticle(blogHandle, articleHandle)]);
  if (!blog || !article) return NextResponse.redirect(siteUrl(req, blog?.url ?? '/'), 303);

  const c = body.group('comment');
  const values = { author: (c.author ?? '').trim(), email: (c.email ?? '').trim(), body: (c.body ?? '').trim() };
  const done = (outcome: { ok: true } | { error: string; values?: Record<string, string> }) =>
    NextResponse.redirect(formRedirectUrl(req, article.url, 'new_comment', outcome, 'ArticleComments'), 303);

  if (!blog.comments_enabled) return done({ error: 'server' });
  if (!values.author || !values.body) return done({ error: 'required', values });
  if (!isEmail(values.email)) return done({ error: 'email_invalid', values });

  try {
    await (await store()).createComment(article.id, values);
  } catch (err) {
    console.error('[comments]', err);
    return done({ error: 'server', values });
  }
  return done({ ok: true });
}
