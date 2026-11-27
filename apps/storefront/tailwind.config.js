/** @type {import('tailwindcss').Config} */
// Same config as the Aura Fashion theme. The original Liquid sources are kept in
// theme-source/ and scanned too, so the compiled CSS contains every class the
// theme used — identical output to the theme's assets/theme.css — plus anything
// new the React components add.
module.exports = {
  content: [
    './theme-source/**/*.liquid',
    './public/theme.js',
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        // Mapped to the CSS variables emitted in app/layout.tsx.
        paper: 'var(--color-bg)',
        ink: 'var(--color-text)',
        line: 'var(--color-border)',
        accent: 'var(--color-accent)',
      },
      fontFamily: {
        heading: ['var(--font-heading)'],
        body: ['var(--font-body)'],
      },
      maxWidth: { page: '1440px' },
      minHeight: { tap: '44px' },
      minWidth: { tap: '44px' },
    },
  },
  plugins: [],
};
