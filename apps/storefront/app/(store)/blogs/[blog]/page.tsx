import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getBlog } from '@/lib/data/queries';
import { pageMetadata } from '@/lib/seo';
import Blog from '@/components/pages/Blog';
import Breadcrumbs from '@/components/Breadcrumbs';
import FbOpenGraphTags from '@/components/FbOpenGraphTags';
import StructuredData from '@/components/StructuredData';

type Props = { params: Promise<{ blog: string }>; searchParams: Promise<{ page?: string }> };

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ blog: handle }, sp] = await Promise.all([params, searchParams]);
  const blog = await getBlog(handle);
  if (!blog) return {};
  return pageMetadata(blog.title, { page: Number(sp.page) || 1 });
}

/** /blogs/<blog> — templates/blog.liquid. */
export default async function BlogPage({ params, searchParams }: Props) {
  const [{ blog: handle }, sp] = await Promise.all([params, searchParams]);
  const blog = await getBlog(handle);
  if (!blog) notFound();
  return (
    <>
      <FbOpenGraphTags blog={blog} />
      <StructuredData blog={blog} />
      <Breadcrumbs blog={blog} />
      <Blog blog={blog} tag={null} page={Number(sp.page) || 1} />
    </>
  );
}
