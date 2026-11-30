import { isBlank } from '@/lib/liquid';

/**
 * snippets/lookbook-pin.liquid — one hotspot at (left %, top %). The tooltip
 * opens leftwards past 55% and below above 30%; its body is filled from
 * /products/<handle>.js by the shop-the-look script.
 */
export default function LookbookPin({ product, left, top }: { product?: string | { handle: string } | null; left?: string | number | null; top?: string | number | null }) {
  if (isBlank(product)) return null;
  const px = Number(left || 50) || 0;
  const py = Number(top || 50) || 0;
  const handle = typeof product === 'string' ? product : product!.handle;
  return (
    <div className="stl__pin-wrap" style={{ left: `${px}%`, top: `${py}%` }}>
      <button type="button" className="stl__pin" data-stl-pin="" data-handle={handle} aria-expanded="false" aria-label="Xem chi tiết sản phẩm">
        <span className="stl__pin-dot"></span>
      </button>
      <div className={`stl__tooltip${px > 55 ? ' stl__tooltip--left' : ''}${py < 30 ? ' stl__tooltip--below' : ''}`} data-stl-tooltip="" hidden>
        <div className="stl__tooltip-body" data-stl-body="">
          <span className="stl__loading">Đang tải…</span>
        </div>
      </div>
    </div>
  );
}
