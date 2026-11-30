import type { Product, Variant } from '@/lib/types';
import { formState } from '@/lib/request';
import LiquidForm from '../LiquidForm';

/**
 * main-product.liquid "Notify me when available" — a contact form, rendered on
 * every product page and hidden while the variant is in stock. The page's one
 * Liquid form (HANDOVER 3.9d). Both result messages are gated on the variant
 * being sold out, because the contact result may come from another page.
 */
export default async function BackInStock({ product, variant }: { product: Product; variant: Variant }) {
  const form = await formState('contact');
  const bisResult = !variant.available;
  return (
    <div className="pdp__bis" data-bis="" hidden={variant.available}>
      <LiquidForm type="contact">
        {form.posted_successfully && bisResult ? (
          <p className="form-success">Đăng ký thành công! Chúng tôi sẽ gửi email cho bạn ngay khi sản phẩm có hàng trở lại.</p>
        ) : (
          <>
            {form.errors.length > 0 && bisResult ? <p className="form-errors">Vui lòng nhập email hợp lệ.</p> : null}
            <p className="pdp__bis-title">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.7 21a2 2 0 0 1-3.4 0" />
              </svg>
              {' '}Tạm hết hàng — để lại email, chúng tôi sẽ báo bạn khi có hàng trở lại.
            </p>
            <input type="hidden" name="contact[name]" value="Báo khi có hàng" />
            <input type="hidden" name="contact[body]" value={`Yêu cầu báo khi có hàng: ${product.title}`} data-bis-body="" />
            <div className="pdp__bis-row">
              <input className="input" type="email" name="contact[email]" placeholder="Email của bạn" required aria-label="Email nhận thông báo có hàng" autoComplete="email" />
              <button type="submit" className="btn btn--primary">
                Báo cho tôi
              </button>
            </div>
          </>
        )}
      </LiquidForm>
    </div>
  );
}
