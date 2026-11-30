import type { Page } from '@/lib/types';

/** templates/page.policy.liquid — long-form policy; theme.js builds the contents list from the body's headings. */
export default async function PagePolicy({ page }: { page: Page }) {
  return (
    <article className="policy page-container section-pad">
      <header className="policy__head">
        <h1 className="section-title">{page.title}</h1>
      </header>
      <div className="policy__layout">
        <nav className="policy__toc" data-policy-toc="" aria-label="Trên trang này" hidden>
          <p className="policy__toc-title">Mục lục</p>
          <ul data-policy-toc-list=""></ul>
        </nav>
        <div className="policy__body rte" data-policy-body="" dangerouslySetInnerHTML={{ __html: page.content }} />
      </div>
    </article>
  );
}
