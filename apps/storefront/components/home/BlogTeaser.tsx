import { getArticles, getBlog, getSettings } from '@/lib/data/queries';
import type { Article, Blog } from '@/lib/types';
import { date, imageSrcset, imgUrl, isBlank, stripHtml, truncate } from '@/lib/liquid';
import PlaceholderMark from '../PlaceholderMark';

/**
 * snippets/blog-teaser.liquid — latest articles (blogt_* settings). The blog
 * falls back to 'news' then 'tin-tuc', the handles Haravan creates; hidden
 * when none has articles.
 */
export default async function BlogTeaser() {
  const settings = await getSettings();
  let blog: Blog | null = null;
  let articles: Article[] = [];
  for (const handle of [settings.blogt_blog || 'news', 'news', 'tin-tuc']) {
    blog = await getBlog(handle);
    articles = blog ? await getArticles(blog.handle) : [];
    if (articles.length > 0) break;
  }
  if (!blog || articles.length === 0) return null;
  const limit = Number(settings.blogt_count || 3) || 0;

  return (
    <section className="section-pad section--tint">
      <div className="page-container">
        <div className="section-head" data-reveal="">
          <div>
            {!isBlank(settings.blogt_eyebrow) ? <p className="section-eyebrow">{settings.blogt_eyebrow}</p> : null}
            <h2 className="section-title">{settings.blogt_title || 'Journal'}</h2>
          </div>
          <a className="section-link" href={blog.url}>
            View all
          </a>
        </div>
        <div className="blog-rail" data-reveal-list="">
          {articles.slice(0, limit).map((article) => (
            <article key={article.id} className="blog-card blog-card--teaser">
              <a className="blog-card__media" href={article.url} tabIndex={-1} aria-hidden="true">
                {article.image ? (
                  <img src={imgUrl(article.image, 'grande')} srcSet={imageSrcset(article.image, 1, 1)} sizes="(min-width: 1024px) 30vw, 80vw" width={600} height={375} alt={article.title} loading="lazy" decoding="async" />
                ) : (
                  <span className="blog-card__placeholder">
                    <PlaceholderMark />
                  </span>
                )}
              </a>
              <p className="blog-card__date">{date(article.published_at, '%d/%m/%Y')}</p>
              <h3 className="blog-card__title">
                <a href={article.url}>{article.title}</a>
              </h3>
              <p className="blog-card__excerpt">{truncate(stripHtml(article.excerpt || article.content), 110)}</p>
              <a className="blog-card__more" href={article.url} aria-label={`Read more: ${stripHtml(article.title)}`}>
                Read more
              </a>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
