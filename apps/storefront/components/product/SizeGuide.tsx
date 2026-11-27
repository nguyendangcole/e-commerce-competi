import type { Product, Settings } from '@/lib/types';
import { sizeGuideHtml, sizeGuideKind } from '@/lib/size-guide';

/**
 * main-product.liquid size guide modal. The table is picked by tag
 * (size-guide-quan / -giay / -ao), then product type, then the general table;
 * a blank bottoms/shoes setting falls back to its built-in default. The same
 * rules feed the assistant's size finder (lib/size-guide.ts).
 */
export default function SizeGuide({ product, settings }: { product: Product; settings: Settings }) {
  const html = sizeGuideHtml(sizeGuideKind(product), settings);

  return (
    <div className="pdp-modal" data-size-guide="" hidden>
      <div className="pdp-modal__overlay" data-size-guide-close=""></div>
      <div className="pdp-modal__panel" role="dialog" aria-modal="true" aria-label="Size guide">
        <div className="pdp-modal__head">
          <strong>Size guide</strong>
          <button type="button" className="tap-target" data-size-guide-close="" aria-label="Close size guide">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
              <path d="M6 18 18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        <div className="pdp-modal__body rte" dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </div>
  );
}
