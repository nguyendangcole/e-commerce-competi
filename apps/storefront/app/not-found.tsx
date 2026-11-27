import StoreLayout from './(store)/layout';
import StoreNotFound from './(store)/not-found';

/**
 * Unknown URLs: Next renders this root not-found for any path no route
 * matches, outside the (store) group, so it wraps itself in the store chrome.
 * (A catch-all route calling notFound() would give the same page, but Next
 * then ships an empty HTML shell and renders it client-side only.)
 */
export default function NotFound() {
  return (
    <StoreLayout>
      <StoreNotFound />
    </StoreLayout>
  );
}
