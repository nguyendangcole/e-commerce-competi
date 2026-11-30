/*
 * Injected into every recorded page (addInitScript): a visible mouse pointer
 * that follows the real mouse events Playwright sends, and a ripple on each
 * click. Headless Chrome draws no pointer of its own. pointer-events: none, so
 * the page never sees it.
 */
(() => {
  if (window.__videoCursor) return;
  window.__videoCursor = true;
  let x = -100;
  let y = -100;
  let node = null;
  const STYLE = `
    #__video_cursor { position: fixed; left: 0; top: 0; width: 26px; height: 26px; z-index: 2147483647; pointer-events: none;
      transform: translate(-100px, -100px); filter: drop-shadow(0 1px 1.5px rgba(0,0,0,.45)); }
    .__video_ripple { position: fixed; z-index: 2147483646; pointer-events: none; width: 44px; height: 44px; margin: -22px 0 0 -22px;
      border-radius: 50%; border: 3px solid rgba(37, 99, 235, .9); background: rgba(37, 99, 235, .18);
      animation: __video_ripple .55s ease-out forwards; }
    @keyframes __video_ripple { from { transform: scale(.3); opacity: 1; } to { transform: scale(1.35); opacity: 0; } }`;
  function install() {
    if (node && node.isConnected) return;
    if (!document.documentElement) return;
    const style = document.createElement('style');
    style.textContent = STYLE;
    (document.head || document.documentElement).appendChild(style);
    node = document.createElement('div');
    node.id = '__video_cursor';
    node.setAttribute('aria-hidden', 'true');
    node.innerHTML =
      '<svg width="26" height="26" viewBox="0 0 24 24"><path d="M5 2.5v16.2l4.1-3.9 2.7 6.1 2.9-1.3-2.7-6h5.7z" fill="#111827" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(node);
    place();
  }
  function place() {
    if (node) node.style.transform = `translate(${x - 5.4}px, ${y - 2.7}px)`;
  }
  document.addEventListener(
    'mousemove',
    (e) => {
      x = e.clientX;
      y = e.clientY;
      install();
      place();
    },
    true,
  );
  document.addEventListener(
    'mousedown',
    (e) => {
      install();
      const r = document.createElement('div');
      r.className = '__video_ripple';
      r.style.left = `${e.clientX}px`;
      r.style.top = `${e.clientY}px`;
      document.documentElement.appendChild(r);
      setTimeout(() => r.remove(), 700);
    },
    true,
  );
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
