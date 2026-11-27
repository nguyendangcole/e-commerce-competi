import type { Page } from '@/lib/types';

/** templates/page.liquid — plain content page. */
export default async function PageDefault({ page }: { page: Page }) {
  return (
    <article className="page-container section-pad" style={{ maxWidth: '840px' }}>
      <h1 className="section-title" style={{ marginBottom: '1.5rem' }}>{page.title}</h1>
      <div className="rte" dangerouslySetInnerHTML={{ __html: page.content }} />
    </article>
  );
}
