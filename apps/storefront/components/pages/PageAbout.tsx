import type { Page } from '@/lib/types';
import UspIcons from '@/components/home/UspIcons';

/** templates/page.about.liquid — brand story, closed by the store's USP row. */
export default async function PageAbout({ page }: { page: Page }) {
  return (
    <>
      <article className="about page-container section-pad">
        <h1 className="section-title about__title">{page.title}</h1>
        <div className="about__body rte" dangerouslySetInnerHTML={{ __html: page.content }} />
      </article>
      <UspIcons />
    </>
  );
}
