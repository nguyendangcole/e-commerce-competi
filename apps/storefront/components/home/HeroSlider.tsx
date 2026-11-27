import { getSettings } from '@/lib/data/queries';
import HeroSlide, { heroSlideShown, type HeroSlideProps } from './HeroSlide';

const SCRIPT = `
  (function () {
    'use strict';
    var hero = document.querySelector('[data-hero]');
    if (!hero || hero.dataset.initialized) return;
    hero.dataset.initialized = 'true';

    var track = hero.querySelector('[data-hero-track]');
    var slides = hero.querySelectorAll('[data-hero-slide]');
    var dots = hero.querySelectorAll('[data-hero-dot]');
    if (slides.length < 2) return;

    var index = 0;
    var autoplay = parseInt(hero.getAttribute('data-autoplay'), 10) || 0;
    var timer = null;

    function goTo(i) {
      index = (i + slides.length) % slides.length;
      track.scrollTo({ left: track.clientWidth * index, behavior: 'smooth' });
    }
    function syncFromScroll() {
      var i = Math.round(track.scrollLeft / track.clientWidth);
      if (i !== index) index = i;
      dots.forEach(function (dot, d) { dot.classList.toggle('is-active', d === index); });
    }
    var scrollTicking = false;
    track.addEventListener('scroll', function () {
      if (scrollTicking) return;
      scrollTicking = true;
      window.requestAnimationFrame(function () { syncFromScroll(); scrollTicking = false; });
    }, { passive: true });

    var prev = hero.querySelector('[data-hero-prev]');
    var next = hero.querySelector('[data-hero-next]');
    if (prev) prev.addEventListener('click', function () { goTo(index - 1); });
    if (next) next.addEventListener('click', function () { goTo(index + 1); });
    dots.forEach(function (dot) {
      dot.addEventListener('click', function () { goTo(parseInt(dot.getAttribute('data-hero-dot'), 10)); });
    });

    function startAutoplay() {
      if (!autoplay || timer) return;
      timer = window.setInterval(function () { goTo(index + 1); }, autoplay * 1000);
    }
    function stopAutoplay() {
      if (timer) { window.clearInterval(timer); timer = null; }
    }
    if (autoplay && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      startAutoplay();
      hero.addEventListener('pointerenter', stopAutoplay);
      hero.addEventListener('pointerleave', startAutoplay);
      hero.addEventListener('touchstart', stopAutoplay, { passive: true });
    }
  })();
`;

/**
 * snippets/hero-slider.liquid — three slide slots (hero_slide1_* … 3_*).
 * Only slides that render are counted, so the dots match the DOM; with none,
 * a setup placeholder slide is shown.
 */
export default async function HeroSlider() {
  const settings = await getSettings();
  const slides: HeroSlideProps[] = [1, 2, 3].map((n) => ({
    enable: settings[`hero_slide${n}_enable`],
    image: settings[`hero_slide${n}_image`],
    imageMobile: settings[`hero_slide${n}_image_mobile`],
    sub: settings[`hero_slide${n}_subheading`],
    heading: settings[`hero_slide${n}_heading`],
    btnLabel: settings[`hero_slide${n}_button_label`],
    btnLink: settings[`hero_slide${n}_button_link`],
    pos: settings[`hero_slide${n}_text_position`],
    posMobile: settings[`hero_slide${n}_text_position_mobile`],
    scheme: settings[`hero_slide${n}_text_scheme`],
    eager: n === 1,
  }));
  const count = slides.filter(heroSlideShown).length;

  return (
    <>
      <section className="hero" data-hero="" data-autoplay={settings.hero_autoplay ?? ''}>
        <div className="hero__track" data-hero-track="">
          {slides.map((s, i) => (
            <HeroSlide key={i} {...s} />
          ))}
          {count === 0 ? (
            <div className="hero__slide" data-hero-slide="">
              <div className="hero__img hero__img--placeholder"></div>
              <div className="hero__content hero__content--y-middle hero__content--x-left hero__content--my-bottom hero__content--mx-left hero__content--light">
                <p className="hero__sub">New collection</p>
                <h2 className="hero__title">Add hero slides in Theme settings</h2>
                <a className="btn hero__cta" href="/collections/all">
                  Shop now
                </a>
              </div>
            </div>
          ) : null}
        </div>

        {count > 1 ? (
          <>
            <button type="button" className="hero__arrow hero__arrow--prev" data-hero-prev="" aria-label="Previous slide">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M15.75 19.5 8.25 12l7.5-7.5" />
              </svg>
            </button>
            <button type="button" className="hero__arrow hero__arrow--next" data-hero-next="" aria-label="Next slide">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m8.25 4.5 7.5 7.5-7.5 7.5" />
              </svg>
            </button>
            <div className="hero__dots" data-hero-dots="" role="group" aria-label="Choose slide">
              {Array.from({ length: count }, (_, i) => (
                <button key={i} type="button" className={`hero__dot${i === 0 ? ' is-active' : ''}`} data-hero-dot={i} aria-label={`Go to slide ${i + 1}`}></button>
              ))}
            </div>
          </>
        ) : null}
      </section>
      <script dangerouslySetInnerHTML={{ __html: SCRIPT }} />
    </>
  );
}
