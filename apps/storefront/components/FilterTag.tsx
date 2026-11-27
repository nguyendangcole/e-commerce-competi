import { handleize } from '@/lib/liquid';
import { swatchColor } from '@/lib/swatch-color';

/**
 * snippets/filter-tag.liquid — one filter row: a checkbox inside a label.
 *
 * The row never links anywhere; the filter engine in MainCollection's script
 * reads data-filter / data-filter-group and turns the ticked boxes into tag-URL
 * requests (every group multi-selects, groups AND).
 */
export default function FilterTag({
  tag,
  label,
  display = 'check',
  group,
}: {
  tag: string;
  label?: string | null;
  display?: 'check' | 'swatch';
  group?: 'size' | 'color' | 'brand' | 'other';
}) {
  const fLabel = label || tag;
  return (
    <label className="cfilter cfilter--multi">
      <input className="cfilter__input" type="checkbox" data-filter={handleize(tag)} data-filter-group={group || 'other'} data-filter-label={fLabel} />
      {display === 'swatch' ? (
        <span className="cfilter__dot" style={{ backgroundColor: swatchColor(fLabel) }} />
      ) : (
        <span className="cfilter__box" aria-hidden="true">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="m4.5 12.75 6 6 9-13.5" />
          </svg>
        </span>
      )}
      <span className="cfilter__label">{fLabel}</span>
    </label>
  );
}
