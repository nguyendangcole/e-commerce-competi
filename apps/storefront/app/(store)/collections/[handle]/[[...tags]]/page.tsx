import { notFound } from 'next/navigation';
import Breadcrumbs from '@/components/Breadcrumbs';
import FbOpenGraphTags from '@/components/FbOpenGraphTags';
import StructuredData from '@/components/StructuredData';
import MainCollection from '@/components/MainCollection';
import { getCollectionView, getSettings } from '@/lib/data/queries';
import { firstParam, pageParam } from '@/lib/collection-helpers';
import { stripHtml } from '@/lib/liquid';
import { pageMetadata } from '@/lib/seo';

type Props = {
  params: Promise<{ handle: string; tags?: string[] }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** /collections/<handle>[/<tag>+<tag>]?sort_by=&page= — the view behind templates/collection.liquid. */
async function load({ params, searchParams }: Props) {
  const [{ handle, tags }, sp, settings] = await Promise.all([params, searchParams, getSettings()]);
  // Haravan's tag path is one segment (size-m+brand-cocoon); anything deeper is not a collection URL.
  if (tags && tags.length > 1) return null;
  const sortBy = firstParam(sp.sort_by) || null;
  const view = await getCollectionView(handle, {
    // Next passes the segment still percent-encoded, '+' included; getCollectionView decodes each tag.
    tagPath: tags?.[0]?.replace(/%2B/gi, '+'),
    sortBy,
    page: pageParam(sp.page),
    perPage: parseInt(String(settings.coll_products_per_page ?? '24'), 10) || 24,
  });
  return view ? { view, sortBy } : null;
}

export async function generateMetadata(props: Props) {
  const data = await load(props);
  if (!data) return {};
  const { collection, current_tags, paginate } = data.view;
  return pageMetadata(collection.title, {
    description: stripHtml(collection.description),
    tags: current_tags,
    page: paginate.current_page,
  });
}

/** templates/collection.liquid */
export default async function CollectionPage(props: Props) {
  const data = await load(props);
  if (!data) notFound();
  const { collection } = data.view;
  return (
    <>
      <FbOpenGraphTags collection={collection} />
      <StructuredData collection={collection} />
      <Breadcrumbs collection={collection} />
      <MainCollection view={data.view} sortBy={data.sortBy} />
    </>
  );
}
