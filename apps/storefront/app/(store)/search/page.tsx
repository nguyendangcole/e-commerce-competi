import Breadcrumbs from '@/components/Breadcrumbs';
import FbOpenGraphTags from '@/components/FbOpenGraphTags';
import StructuredData from '@/components/StructuredData';
import ProductCard from '@/components/ProductCard';
import DefaultPagination from '@/components/DefaultPagination';
import { paginate, search, withPage } from '@/lib/data/queries';
import { stripHtml, truncate } from '@/lib/liquid';
import { firstParam, pageParam } from '@/lib/collection-helpers';
import { pageMetadata } from '@/lib/seo';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PER_PAGE = 24;

async function load(searchParams: Props['searchParams']) {
  const sp = await searchParams;
  const q = firstParam(sp.q);
  const type = firstParam(sp.type) || null;
  const result = await search(q, type);
  const params = new URLSearchParams();
  if (type) params.set('type', type);
  params.set('q', q);
  const pg = paginate(result.results.length, pageParam(sp.page), PER_PAGE, (n) => withPage(`/search?${params}`, n));
  return { q, result, pg, title: q.trim() ? `Search results for “${q}”` : 'Search' };
}

export async function generateMetadata({ searchParams }: Props) {
  const { title, pg } = await load(searchParams);
  return pageMetadata(title, { page: pg.current_page });
}

/**
 * templates/search.liquid — search results as a card grid. Predictive search
 * in theme.js fetches this page (?type=product&q=) and reads the cards and
 * [data-search-count] out of it.
 */
export default async function SearchPage({ searchParams }: Props) {
  const { q, result, pg, title } = await load(searchParams);
  const count = result.results.length;
  const items = result.results.slice(pg.current_offset, pg.current_offset + PER_PAGE);
  const hasTerms = q.trim() !== '';

  return (
    <>
      <FbOpenGraphTags title={title} />
      <StructuredData />
      <Breadcrumbs />
      <section className="page-container section-pad">
        <div className="search-head">
          <h1 className="section-title">{result.performed ? `Search results${hasTerms ? ` for “${q}”` : ''}` : 'Search'}</h1>
          <form action="/search" method="get" role="search" className="search-form">
            <input type="hidden" name="type" value="product" />
            <input className="input" type="search" name="q" defaultValue={q} placeholder="Search products…" aria-label="Search products" />
            <button type="submit" className="btn btn--primary">Search</button>
          </form>
        </div>

        {result.performed ? (
          count === 0 ? (
            <div className="search-empty">
              <p>{`No results found${hasTerms ? ` for “${q}”` : ''}. Try a different search term.`}</p>
              <a className="btn btn--secondary" href="/collections/all">View all products</a>
            </div>
          ) : (
            <>
              <p className="search-count" data-search-count={count}>{`${count} ${count === 1 ? 'result' : 'results'}`}</p>
              <h2 className="visually-hidden">Products</h2>
              <div className="product-grid">
                {items.map((item) =>
                  item.object_type === 'product' ? (
                    <ProductCard key={`p${item.id}`} product={item} />
                  ) : (
                    <article key={`${item.object_type}${item.id}`} className="search-result">
                      <a href={item.url}>{item.title}</a>
                      {item.content ? <p>{truncate(stripHtml(item.content), 120)}</p> : null}
                    </article>
                  )
                )}
              </div>
              {pg.pages > 1 ? (
                <div className="pagination">
                  <DefaultPagination paginate={pg} />
                </div>
              ) : null}
            </>
          )
        ) : null}
      </section>
    </>
  );
}
