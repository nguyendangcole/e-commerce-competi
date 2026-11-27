'use client';

import type { ReactNode } from 'react';

/**
 * <body> that React never hydrates.
 *
 * Like the Haravan theme, the storefront is server-rendered HTML driven by
 * theme.js and the snippets' inline scripts — no client React at all. Those
 * scripts change the page before React hydrates (wishlist badge, rails, tabs,
 * filter chips …); any such change is a hydration mismatch, on which React
 * throws the server DOM away and re-renders it, detaching every node the
 * scripts had wired up.
 *
 * On the client this renders dangerouslySetInnerHTML, which React treats as
 * "keep the server markup": it hydrates <body> itself and never looks at its
 * children. The value is the body's current HTML rather than '' so that, if
 * hydration ever fails for another reason and React falls back to rendering
 * the body from scratch, the page keeps its content instead of going blank.
 * Pages are full reloads (plain <a> links), so the client never has to render
 * the content itself.
 */
let serverMarkup: string | null = null;

export default function StaticBody({ className, children }: { className?: string; children: ReactNode }) {
  if (typeof window === 'undefined') {
    return (
      <body className={className} suppressHydrationWarning>
        {children}
      </body>
    );
  }
  // Captured once, before React has had a chance to touch the body.
  serverMarkup ??= document.body.innerHTML;
  return <body className={className} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: serverMarkup }} />;
}
