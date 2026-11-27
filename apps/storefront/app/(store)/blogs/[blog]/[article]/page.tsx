import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getArticle, getArticles, getBlog, getShop } from '@/lib/data/queries';
import { store } from '@/lib/data/store';
import { date, imageSrcset, imgUrl, newlineToBr, stripHtml, truncate } from '@/lib/liquid';
import { formState } from '@/lib/request';
import { pageMetadata } from '@/lib/seo';
import Breadcrumbs from '@/components/Breadcrumbs';
import FbOpenGraphTags from '@/components/FbOpenGraphTags';
import StructuredData from '@/components/StructuredData';
import LiquidForm from '@/components/LiquidForm';
import ShareButtons from '@/components/ShareButtons';

type Props = { params: Promise<{ blog: string; article: string }> };


async function load(params: Props['params']) {
  const { blog: blogHandle, article: handle } = await params;
  const [blog, article] = await Promise.all([getBlog(blogHandle), getArticle(blogHandle, decodeURIComponent(handle))]);
  return blog && article ? { blog, article } : null;
}


export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await load(params);
  if (!found) return {};
  return pageMetadata(found.article.title, { description: truncate(stripHtml(found.article.excerpt || found.article.content), 200) });
}

/**
 * templates/article.liquid — single blog post: meta, cover, content, tags,
 * share buttons, previous/next navigation and the comment thread + form.
 * blog.moderated? is taken as true: every new comment is stored as pending.
 */
export default async function ArticlePage({ params }: Props) {
  const found = await load(params);
  if (!found) notFound();
  const { blog, article } = found;
  const [shop, siblings, comments, form] = await Promise.all([
    getShop(),
    getArticles(blog.handle),
    blog.comments_enabled ? (await store()).listComments(article.id) : Promise.resolve([]),
    formState('new_comment'),
  ]);

  // Newest first: the previous (older) article is the next one in the list.
  const index = siblings.findIndex((a) => a.id === article.id);
  const prevUrl = siblings[index + 1]?.url ?? '';
  const nextUrl = index > 0 ? siblings[index - 1].url : '';

  const cover = article.image ? imgUrl(article.image, '1024x1024') : '';
  const shareImage = cover.startsWith('//') ? `https:${cover}` : cover;

  return (
    <>
      <FbOpenGraphTags article={article} blog={blog} />
      <StructuredData article={article} blog={blog} />
      <Breadcrumbs article={article} blog={blog} />
      <article className="page-container section-pad article" style={{ maxWidth: '780px' }}>
        <p className="article__meta">
          <time dateTime={date(article.published_at, '%Y-%m-%d')}>{date(article.published_at, '%b %e, %Y')}</time>
          {article.author ? <> · <span className="article__author">{article.author}</span></> : null}
          {blog.comments_enabled ? <> · <a href="#ArticleComments">{`${article.comments_count} ${article.comments_count === 1 ? 'comment' : 'comments'}`}</a></> : null}
        </p>

        <h1 className="section-title" style={{ marginBottom: '1.5rem' }}>{article.title}</h1>

        {article.image ? (
          <img
            className="article__cover"
            src={cover}
            srcSet={imageSrcset(article.image, 16, 10)}
            sizes="(min-width: 820px) 780px, 100vw"
            width={1024}
            height={640}
            alt={article.title}
            fetchPriority="high"
            decoding="async"
          />
        ) : null}

        <div className="rte" dangerouslySetInnerHTML={{ __html: article.content }} />

        {article.tags.length > 0 ? (
          <ul className="article__tags" aria-label="Article tags">
            {article.tags.map((tag) => (
              <li key={tag}><a className="article__tag" href={`${blog.url}/tagged/${encodeURIComponent(tag)}`}>{tag.trim()}</a></li>
            ))}
          </ul>
        ) : null}

        <ShareButtons url={`${shop.url}${article.url}`} title={article.title} image={shareImage} />

        {prevUrl || nextUrl ? (
          <nav className="article__nav" aria-label="Article navigation">
            {prevUrl ? <a className="article__nav-link" href={prevUrl} rel="prev">← Previous post</a> : <span></span>}
            {nextUrl ? <a className="article__nav-link article__nav-link--next" href={nextUrl} rel="next">Next post →</a> : null}
          </nav>
        ) : null}

        {blog.comments_enabled ? (
          <section className="article__comments" id="ArticleComments">
            <h2 className="section-title article__comments-title">Comments ({article.comments_count})</h2>

            {article.comments_count > 0 ? (
              <ul className="comment-list">
                {comments.map((comment, i) => (
                  <li key={i} className="comment">
                    <p className="comment__head">
                      <span className="comment__author">{comment.author}</span>
                      <time className="comment__date" dateTime={date(comment.created_at, '%Y-%m-%d')}>{date(comment.created_at, '%b %e, %Y')}</time>
                    </p>
                    <div className="comment__body rte" dangerouslySetInnerHTML={{ __html: newlineToBr(comment.body) }} />
                  </li>
                ))}
              </ul>
            ) : null}

            <LiquidForm type="new_comment" action={`${article.url}/comments`} returnTo={article.url}>
              {form.posted_successfully ? (
                <p className="form-success">Thanks! Your comment will appear once it’s approved.</p>
              ) : (
                <>
                  {form.errors.length ? <p className="form-errors">Your comment couldn’t be posted. Please check your name, email and message.</p> : null}
                  <h3 className="comment-form__title">Leave a comment</h3>
                  <div className="comment-form">
                    <div className="comment-form__row">
                      <label className="comment-form__label" htmlFor="CommentAuthor">Full name</label>
                      <input className="input" type="text" id="CommentAuthor" name="comment[author]" defaultValue={form.values.author ?? ''} required autoComplete="name" />
                    </div>
                    <div className="comment-form__row">
                      <label className="comment-form__label" htmlFor="CommentEmail">Email</label>
                      <input className="input" type="email" id="CommentEmail" name="comment[email]" defaultValue={form.values.email ?? ''} required autoComplete="email" />
                    </div>
                    <div className="comment-form__row comment-form__row--full">
                      <label className="comment-form__label" htmlFor="CommentBody">Comment</label>
                      <textarea className="input" id="CommentBody" name="comment[body]" rows={5} required defaultValue={form.values.body ?? ''} />
                    </div>
                    <div className="comment-form__row comment-form__row--full">
                      <button type="submit" className="btn btn--primary">Post comment</button>
                    </div>
                  </div>
                </>
              )}
            </LiquidForm>
          </section>
        ) : null}

        <p style={{ marginTop: '2.5rem' }}><a className="section-link" href={blog.url}>← Back to {blog.title}</a></p>
      </article>
    </>
  );
}
