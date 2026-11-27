import type { Paginate } from '@/lib/data/queries';

/**
 * `{{ paginate | default_pagination }}` — Haravan's built-in pagination
 * markup (prev / page / page current / deco / next spans joined by a space),
 * which the .pagination rules in theme.css style.
 */
export default function DefaultPagination({ paginate }: { paginate: Paginate }) {
  const parts: React.ReactNode[] = [];
  if (paginate.previous) {
    parts.push(
      <span key="prev" className="prev">
        <a href={paginate.previous.url} title="">« Previous</a>
      </span>
    );
  }
  paginate.parts.forEach((part, i) => {
    if (part.is_link) {
      parts.push(
        <span key={i} className="page">
          <a href={part.url ?? undefined} title="">{part.title}</a>
        </span>
      );
    } else if (Number(part.title) === paginate.current_page) {
      parts.push(<span key={i} className="page current">{part.title}</span>);
    } else {
      parts.push(<span key={i} className="deco">{part.title}</span>);
    }
  });
  if (paginate.next) {
    parts.push(
      <span key="next" className="next">
        <a href={paginate.next.url} title="">Next »</a>
      </span>
    );
  }
  return <>{parts.flatMap((p, i) => (i ? [' ', p] : [p]))}</>;
}
