import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { Page } from '@/lib/types';
import { getPage } from '@/lib/data/queries';
import { stripHtml, truncate } from '@/lib/liquid';
import { pageMetadata } from '@/lib/seo';
import Breadcrumbs from '@/components/Breadcrumbs';
import FbOpenGraphTags from '@/components/FbOpenGraphTags';
import StructuredData from '@/components/StructuredData';
import PageDefault from '@/components/pages/PageDefault';
import PageAbout from '@/components/pages/PageAbout';
import PageContact from '@/components/pages/PageContact';
import PagePolicy from '@/components/pages/PagePolicy';
import PageWishlist from '@/components/pages/PageWishlist';

type Props = { params: Promise<{ handle: string }> };

/** templates/page.<suffix>.liquid, chosen by the page's template suffix. */
const TEMPLATES: Record<string, (props: { page: Page }) => Promise<React.ReactNode>> = {
  about: PageAbout,
  contact: PageContact,
  policy: PagePolicy,
  wishlist: PageWishlist,
};

async function load(params: Props['params']) {
  const { handle } = await params;
  return getPage(decodeURIComponent(handle));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await load(params);
  if (!page) return {};
  return pageMetadata(page.title, { description: truncate(stripHtml(page.content), 200) });
}

/** /pages/<handle> */
export default async function PageRoute({ params }: Props) {
  const page = await load(params);
  if (!page) notFound();
  const Template = TEMPLATES[page.template_suffix ?? ''] ?? PageDefault;
  return (
    <>
      <FbOpenGraphTags page={page} />
      <StructuredData page={page} />
      <Breadcrumbs page={page} />
      <Template page={page} />
    </>
  );
}
