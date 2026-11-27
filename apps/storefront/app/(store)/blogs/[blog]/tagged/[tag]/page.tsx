import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getBlog } from '@/lib/data/queries';
import { pageMetadata } from '@/lib/seo';
import Blog from '@/components/pages/Blog';
import Breadcrumbs from '@/components/Breadcrumbs';
import FbOpenGraphTags from '@/components/FbOpenGraphTags';
import StructuredData from '@/components/StructuredData';

type Props = { params: Promise<{ blog: string; tag: string }>; searchParams: Promise<{ page?: string }> };

/** The route segment may arrive still percent-encoded. */
function decodeTag(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ blog: handle, tag }, sp] = await Promise.all([params, searchParams]);
  const blog = await getBlog(handle);
  if (!blog) return {};
  return pageMetadata(blog.title, { tags: [decodeTag(tag).trim()], page: Number(sp.page) || 1 });
}

/** /blogs/<blog>/tagged/<tag> — templates/blog.liquid filtered to one tag. */
export default async function BlogTaggedPage({ params, searchParams }: Props) {
  const [{ blog: handle, tag }, sp] = await Promise.all([params, searchParams]);
  const blog = await getBlog(handle);
  if (!blog) notFound();
  return (
    <>
      <FbOpenGraphTags blog={blog} />
      <StructuredData blog={blog} />
      <Breadcrumbs blog={blog} />
      <Blog blog={blog} tag={decodeTag(tag)} page={Number(sp.page) || 1} />
    </>
  );
}
