import Breadcrumbs from '@/components/Breadcrumbs';
import FbOpenGraphTags from '@/components/FbOpenGraphTags';
import StructuredData from '@/components/StructuredData';
import PlaceholderMark from '@/components/PlaceholderMark';
import DefaultPagination from '@/components/DefaultPagination';
import { getCollectionProducts, getCollections, paginate, withPage } from '@/lib/data/queries';
import { imgUrl } from '@/lib/liquid';
import { pageParam } from '@/lib/collection-helpers';
import { pageMetadata } from '@/lib/seo';

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

const PER_PAGE = 24;

export async function generateMetadata({ searchParams }: Props) {
  // layout/theme.liquid names this route 'Collections' whatever Haravan's page_title says.
  return pageMetadata('Collections', { page: pageParam((await searchParams).page) });
}

/**
 * templates/list-collections.liquid — every collection at /collections. A
 * collection with no cover image borrows its first product's image.
 */
export default async function ListCollectionsPage({ searchParams }: Props) {
  const page = pageParam((await searchParams).page);
  const collections = await getCollections();
  const pg = paginate(collections.length, page, PER_PAGE, (n) => withPage('/collections', n));
  const shown = collections.slice(pg.current_offset, pg.current_offset + PER_PAGE);
  const covers = await Promise.all(
    shown.map(async (c) => c.image ?? (await getCollectionProducts(c.handle, 1))[0]?.featured_image ?? null)
  );

  return (
    <>
      <FbOpenGraphTags />
      <StructuredData />
      <Breadcrumbs />
      <section className="page-container section-pad">
        <h1 className="section-title" style={{ marginBottom: '2rem' }}>Collections</h1>

        <div className="collection-list">
          {shown.length ? (
            shown.map((collection, i) => (
              <a key={collection.id} className="collection-list__item" href={collection.url}>
                <span className="collection-list__media">
                  {covers[i] ? (
                    <img src={imgUrl(covers[i], 'grande')} width={600} height={750} alt={collection.title} loading="lazy" decoding="async" />
                  ) : (
                    <span className="collection-list__placeholder">
                      <PlaceholderMark />
                    </span>
                  )}
                </span>
                <span className="collection-list__info">
                  <span className="collection-list__title">{collection.title}</span>
                  <span className="collection-list__count">{`${collection.products_count} ${collection.products_count === 1 ? 'product' : 'products'}`}</span>
                </span>
              </a>
            ))
          ) : (
            <p className="blog-empty">No collections yet.</p>
          )}
        </div>

        {pg.pages > 1 ? (
          <div className="pagination">
            <DefaultPagination paginate={pg} />
          </div>
        ) : null}
      </section>
    </>
  );
}
