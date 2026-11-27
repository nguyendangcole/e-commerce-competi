import type React from 'react';
import { getSettings } from '@/lib/data/queries';
import { isBlank } from '@/lib/liquid';
import CategoryTile from './CategoryTile';

/**
 * snippets/featured-collections.liquid — category tiles (cat1_* … cat6_*).
 * Hidden when no slot has a collection; --cats-n centres the row on the filled slots.
 */
export default async function FeaturedCollections() {
  const settings = await getSettings();
  const slots = [1, 2, 3, 4, 5, 6];
  const count = slots.filter((n) => !isBlank(settings[`cat${n}_collection`])).length;
  if (count === 0) return null;

  return (
    <section className="section-pad">
      <div className="page-container">
        {!isBlank(settings.cats_title) || !isBlank(settings.cats_eyebrow) ? (
          <div className="section-head section-head--center" data-reveal="">
            {!isBlank(settings.cats_eyebrow) ? <p className="section-eyebrow">{settings.cats_eyebrow}</p> : null}
            {!isBlank(settings.cats_title) ? <h2 className="section-title">{settings.cats_title}</h2> : null}
          </div>
        ) : null}

        <div className={`cat-tiles cat-tiles--${settings.cats_shape || 'circle'}`} style={{ '--cats-n': count } as React.CSSProperties} data-reveal-list="">
          {slots.map((n) => (
            <CategoryTile key={n} handle={settings[`cat${n}_collection`]} image={settings[`cat${n}_image`]} text={settings[`cat${n}_label`]} />
          ))}
        </div>
      </div>
    </section>
  );
}
