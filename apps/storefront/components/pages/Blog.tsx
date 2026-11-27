import type { Blog as BlogType } from '@/lib/types';
import { getArticles, paginate, withPage } from '@/lib/data/queries';
import { date, stripHtml, truncate } from '@/lib/liquid';
import PlaceholderMark from '@/components/PlaceholderMark';
import DefaultPagination from '@/components/DefaultPagination';

export const ARTICLES_PER_PAGE = 12;

/** Tag route segment exactly as `| url_param_escape` writes it (HANDOVER 3.9h). */
export const tagUrl = (tag: string) => encodeURIComponent(tag);

/**
 * templates/blog.liquid — article listing, paginated by 12, optionally
 * filtered to one tag. Tag links carry the raw stored tag (a leading space
 * included), and the active pill is the one whose raw tag is the route's.
 */
export default async function Blog({ blog, tag, page }: { blog: BlogType; tag: string | null; page: number }) {
  const [all, filtered] = await Promise.all([getArticles(blog.handle), getArticles(blog.handle, tag)]);
  const base = tag != null ? `${blog.url}/tagged/${tagUrl(tag)}` : blog.url;
  const pg = paginate(filtered.length, page, ARTICLES_PER_PAGE, (n) => withPage(base, n));
  const articles = filtered.slice(pg.current_offset, pg.current_offset + ARTICLES_PER_PAGE);

  // all_tags is trimmed; recover each tag's stored form from the articles themselves.
  const rawTags = new Set(all.flatMap((a) => a.tags));
  const rawTag = (t: string) => (rawTags.has(t) ? t : ` ${t}`);

  return (
    <section className="page-container section-pad">
      <h1 className="section-title" style={{ marginBottom: '1.25rem' }}>{blog.title}</h1>

      {blog.all_tags.length > 0 ? (
        <ul className="blog-tags" aria-label="Topics">
          <li>
            <a className={`blog-tags__tag${tag == null ? ' is-active' : ''}`} href={blog.url}>All</a>
          </li>
          {blog.all_tags.map((t) => {
            const raw = rawTag(t);
            return (
              <li key={t}>
                <a className={`blog-tags__tag${tag === raw ? ' is-active' : ''}`} href={`${blog.url}/tagged/${tagUrl(raw)}`}>{t}</a>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="blog-grid">
        {articles.length ? (
          articles.map((article) => (
            <article key={article.id} className="blog-card">
              <a className="blog-card__media" href={article.url}>
                {article.image ? (
                  <img src={article.image.src} width={600} height={375} alt={article.title} loading="lazy" decoding="async" />
                ) : (
                  <span className="blog-card__placeholder"><PlaceholderMark /></span>
                )}
              </a>
              <p className="blog-card__date">
                <time dateTime={date(article.published_at, '%Y-%m-%d')}>{date(article.published_at, '%b %e, %Y')}</time>
                {article.author ? ` · ${article.author}` : null}
                {blog.comments_enabled ? ` · ${article.comments_count} ${article.comments_count === 1 ? 'comment' : 'comments'}` : null}
              </p>
              <h2 className="blog-card__title"><a href={article.url}>{article.title}</a></h2>
              <p className="blog-card__excerpt">{truncate(stripHtml(article.excerpt || article.content), 140)}</p>
              {article.tags.length > 0 ? (
                <ul className="blog-card__tags">
                  {article.tags.slice(0, 3).map((t) => (
                    <li key={t}><a href={`${blog.url}/tagged/${tagUrl(t)}`}>{t.trim()}</a></li>
                  ))}
                </ul>
              ) : null}
            </article>
          ))
        ) : (
          <p className="blog-empty">No articles here yet.</p>
        )}
      </div>
      {pg.pages > 1 ? (
        <div className="pagination">
          <DefaultPagination paginate={pg} />
        </div>
      ) : null}
    </section>
  );
}

