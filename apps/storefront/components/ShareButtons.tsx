/** The snippet's replace chain: % first, so nothing is encoded twice; : and / stay readable. */
function encodeParam(value: string | null | undefined): string {
  return String(value ?? '')
    .replace(/%/g, '%25')
    .replace(/ /g, '%20')
    .replace(/&/g, '%26')
    .replace(/\?/g, '%3F')
    .replace(/=/g, '%3D')
    .replace(/#/g, '%23')
    .replace(/\+/g, '%2B');
}

/**
 * snippets/share-buttons.liquid — Facebook / Pinterest / Zalo / copy link.
 * url and image are absolute; Pinterest is offered only with an image. The
 * copy button is handled by theme.js ([data-copy-link]).
 */
export default async function ShareButtons({ url, title, image }: { url: string; title: string; image?: string | null }) {
  if (!url || !url.trim()) return null;
  const sbUrl = encodeParam(url);
  const sbImage = encodeParam(image);
  const sbTitle = encodeParam(title);

  return (
    <div className="share">
      <span className="share__label">Chia sẻ</span>
      <a className="share__btn" href={`https://www.facebook.com/sharer/sharer.php?u=${sbUrl}`} target="_blank" rel="noopener nofollow" aria-label="Chia sẻ lên Facebook">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M22 12.06C22 6.5 17.52 2 12 2S2 6.5 2 12.06c0 5.02 3.66 9.18 8.44 9.94v-7.03H7.9v-2.91h2.54V9.85c0-2.52 1.5-3.91 3.77-3.91 1.09 0 2.24.2 2.24.2v2.46h-1.26c-1.24 0-1.63.78-1.63 1.57v1.89h2.78l-.45 2.91h-2.33V22c4.78-.76 8.44-4.92 8.44-9.94z" />
        </svg>
      </a>
      {image && image.trim() ? (
        <a
          className="share__btn"
          href={`https://www.pinterest.com/pin/create/button/?url=${sbUrl}&media=${sbImage}&description=${sbTitle}`}
          target="_blank"
          rel="noopener nofollow"
          aria-label="Lưu lên Pinterest"
        >
          <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12.02 2C6.53 2 4 5.72 4 8.83c0 1.88.71 3.56 2.24 4.18.25.1.47 0 .55-.28l.22-.87c.07-.28.04-.38-.16-.62-.44-.52-.72-1.2-.72-2.16 0-2.78 2.08-5.27 5.42-5.27 2.96 0 4.58 1.81 4.58 4.22 0 3.18-1.4 5.86-3.49 5.86-1.15 0-2.01-.95-1.73-2.12.33-1.39.98-2.89.98-3.89 0-.9-.48-1.65-1.48-1.65-1.17 0-2.11 1.21-2.11 2.84 0 1.03.35 1.73.35 1.73l-1.42 6c-.42 1.78-.06 3.96-.03 4.18.02.13.19.16.27.06.11-.15 1.56-1.93 2.05-3.71.14-.5.79-3.08.79-3.08.39.74 1.53 1.4 2.74 1.4 3.6 0 6.05-3.28 6.05-7.68C20.1 4.96 17.28 2 12.02 2z" />
          </svg>
        </a>
      ) : null}
      <a className="share__btn" href={`https://sp.zalo.me/plugins/share?u=${sbUrl}`} target="_blank" rel="noopener nofollow" aria-label="Chia sẻ qua Zalo">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="2.5" y="3.5" width="19" height="17" rx="5" fill="currentColor" />
          <path d="M8.4 9.1h5.1l-3.4 4.6h3.6" fill="none" stroke="var(--color-bg, #fff)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="16.6" cy="13.5" r="1.15" fill="var(--color-bg, #fff)" />
        </svg>
      </a>
      <button type="button" className="share__btn" data-copy-link={url} aria-label="Sao chép liên kết">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7" />
          <path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7" />
        </svg>
      </button>
    </div>
  );
}
