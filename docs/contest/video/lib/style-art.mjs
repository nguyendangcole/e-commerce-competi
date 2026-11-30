/**
 * Illustrations for the styled video (lib/style-template.mjs): stroke icons and flat portraits
 * of the fictional people, drawn here as SVG. No stock art, no real person, no brand logos.
 */
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const ICONS = {
  shield: '<path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/><path d="M12 8v5"/><path d="M12 16.5h.01"/>',
  shieldCheck: '<path d="M12 3l7 3v5c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6z"/><path d="M8.8 12.2l2.2 2.2 4.4-4.6"/>',
  box: '<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5l9 4.5 9-4.5"/><path d="M12 12v9"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  swap: '<path d="M4 8h13l-3.5-3.5"/><path d="M20 16H7l3.5 3.5"/>',
  hook: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/>', // a target: the decoy draws the scammer in
  user: '<circle cx="12" cy="8.5" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
  sparkle: '<path d="M12 3l1.9 5.6L19.5 10.5l-5.6 1.9L12 18l-1.9-5.6L4.5 10.5l5.6-1.9z"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  x: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
  mute: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l4 6"/><path d="M21 9l-4 6"/>',
  bank: '<path d="M3 9l9-5 9 5"/><path d="M5 10v8"/><path d="M9.5 10v8"/><path d="M14.5 10v8"/><path d="M19 10v8"/><path d="M3 21h18"/>',
  code: '<path d="M8 7l-5 5 5 5"/><path d="M16 7l5 5-5 5"/>',
  loop: '<path d="M4 12a8 8 0 0 1 14-5.3L20 9"/><path d="M20 4v5h-5"/><path d="M20 12a8 8 0 0 1-14 5.3L4 15"/><path d="M4 20v-5h5"/>',
  alert: '<path d="M12 3l10 18H2z"/><path d="M12 10v5"/><path d="M12 18h.01"/>',
};
export const icon = (name, cls = 'ico') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

const FACE = (mouth = '#9f1239') => `
      <path d="M52 72h16v16c-4 4-12 4-16 0z" fill="#e9ad8c"/>
      <ellipse cx="60" cy="56" rx="19" ry="22" fill="#f6c9a8"/>
      <circle cx="52.5" cy="58" r="2.4" fill="#1f2937"/><circle cx="67.5" cy="58" r="2.4" fill="#1f2937"/>
      <path d="M54 66.5q6 4.5 12 0" stroke="${mouth}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <circle cx="47" cy="65" r="3.6" fill="#fb7185" opacity=".35"/><circle cx="73" cy="65" r="3.6" fill="#fb7185" opacity=".35"/>`;
const BODY = (fill) => `<path d="M18 124c0-26 18-38 42-38s42 12 42 38z" fill="${fill}"/>`;

const PORTRAITS = {
  // Chị Mai: the shopper.
  mai: `
      <rect width="120" height="120" fill="#fecdd3"/>
      <path d="M31 62c-2-26 11-40 29-40 19 0 32 14 30 40l2 38c-12 7-52 7-64 0z" fill="#2b1d1a"/>
      ${BODY('#e11d48')}
      <path d="M48 87l12 9 12-9" stroke="#fff1f2" stroke-width="3" fill="none" stroke-linejoin="round"/>
      ${FACE()}
      <path d="M40 55c0-20 12-27 22-27 14 0 20 12 18 26-6-10-16-14-26-12-6 2-11 7-14 13z" fill="#2b1d1a"/>`,
  // Lan: MODA's customer-care staff, with a headset.
  lan: `
      <rect width="120" height="120" fill="#bfdbfe"/>
      <circle cx="60" cy="21" r="10" fill="#1f2937"/>
      <path d="M36 60c-2-24 10-36 24-36 16 0 26 12 24 36 0 10-4 16-8 18H44c-4-2-8-8-8-18z" fill="#1f2937"/>
      ${BODY('#2563eb')}
      <path d="M50 87l10 12 10-12" stroke="#fff" stroke-width="3.2" fill="none" stroke-linejoin="round"/>
      ${FACE()}
      <path d="M40 56c0-20 12-26 22-26 12 0 20 8 18 22-10-6-22-10-34-2z" fill="#1f2937"/>
      <path d="M36.5 57c0-27 47-27 47 0" stroke="#0f172a" stroke-width="5" fill="none"/>
      <rect x="31" y="51" width="10" height="18" rx="4" fill="#0f172a"/><rect x="79" y="51" width="10" height="18" rx="4" fill="#0f172a"/>
      <path d="M37 67c2 11 9 13 17 11" stroke="#0f172a" stroke-width="3.5" fill="none" stroke-linecap="round"/>
      <circle cx="56" cy="77.5" r="3.6" fill="#0f172a"/>`,
  // Cô Tư: the decoy, an AI playing a fictional older woman (glasses, grey bun, an "AI" badge).
  tu: `
      <rect width="120" height="120" fill="#fde68a"/>
      <circle cx="60" cy="22" r="11" fill="#cbd5e1"/>
      <path d="M35 60c-2-25 10-36 25-36s27 11 25 36c-1 8-4 12-7 14H42c-3-2-6-6-7-14z" fill="#cbd5e1"/>
      ${BODY('#b45309')}
      <path d="M44 92c5 6 27 6 32 0" stroke="#fde68a" stroke-width="3" fill="none" stroke-dasharray="1 5" stroke-linecap="round"/>
      ${FACE('#92400e')}
      <path d="M39 54c1-17 11-24 21-24 12 0 21 7 21 22-8-9-22-11-34-6-3 2-6 5-8 8z" fill="#cbd5e1"/>
      <circle cx="52.5" cy="58" r="7" fill="none" stroke="#374151" stroke-width="2.2"/><circle cx="67.5" cy="58" r="7" fill="none" stroke="#374151" stroke-width="2.2"/>
      <path d="M59.5 58h1" stroke="#374151" stroke-width="2.2"/>
      <circle cx="94" cy="94" r="17" fill="#2563eb" stroke="#fff" stroke-width="3"/>
      <text x="94" y="100" text-anchor="middle" font-family="Be Vietnam Pro, sans-serif" font-weight="800" font-size="16" fill="#fff">AI</text>`,
  // The scammer: a hooded silhouette (played by a team member in the video).
  scam: `
      <rect width="120" height="120" fill="#cbd5e1"/>
      <path d="M14 124c2-30 20-44 46-44s44 14 46 44z" fill="#1f2937"/>
      <path d="M30 70c-4-32 12-50 30-50s34 18 30 50c-2 12-10 20-30 20s-28-8-30-20z" fill="#1f2937"/>
      <ellipse cx="60" cy="62" rx="17" ry="20" fill="#4b5563"/>
      <ellipse cx="60" cy="68" rx="14" ry="12" fill="#374151"/>
      <circle cx="53" cy="58" r="2.6" fill="#f8fafc"/><circle cx="67" cy="58" r="2.6" fill="#f8fafc"/>`,
  // Another shopper who later checks a message (act ④).
  guest: `
      <rect width="120" height="120" fill="#bbf7d0"/>
      ${BODY('#059669')}
      ${FACE('#065f46')}
      <path d="M40 52c-1-17 9-25 20-25 13 0 22 8 20 25-5-8-14-11-22-10-7 1-13 4-18 10z" fill="#3f2a1e"/>`,
};

/** A portrait in a circle; uid keeps clip ids unique in the page. */
export function avatar(kind, uid) {
  const clip = `clip-${kind}-${uid}`;
  return `<svg class="ava" viewBox="0 0 120 120" aria-hidden="true"><defs><clipPath id="${clip}"><circle cx="60" cy="60" r="60"/></clipPath></defs><g clip-path="url(#${clip})">${PORTRAITS[kind]}</g></svg>`;
}

/** The AI assistant as a "person": the product's star mark in a dark circle. */
export const aiBadge = (cls = 'ava ava--ai') => `<span class="${cls}">${icon('sparkle')}</span>`;

export const PEOPLE = {
  mai: { name: 'Chị Mai', role: 'khách mua hàng online', short: 'khách hàng' },
  lan: { name: 'Lan', role: 'nhân viên CSKH của MODA', short: 'nhân viên CSKH' },
  tu: { name: 'Cô Tư', role: 'AI đóng vai nạn nhân hư cấu', short: 'AI đóng vai' },
  scam: { name: 'Kẻ gian', role: 'thành viên đội đóng vai', short: 'đội đóng vai' },
  guest: { name: 'Một khách khác', role: 'kiểm tra tin nhắn mới', short: 'khách hàng' },
};
