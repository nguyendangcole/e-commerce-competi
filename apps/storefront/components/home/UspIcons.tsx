import { getSettings } from '@/lib/data/queries';
import UspItem from './UspItem';

/** snippets/usp-icons.liquid — the four USP slots (usp1_* … usp4_*). */
export default async function UspIcons() {
  const settings = await getSettings();
  return (
    <section className="usp">
      <div className="page-container">
        <div className="usp__grid" data-reveal-list="">
          {[1, 2, 3, 4].map((n) => (
            <UspItem key={n} icon={settings[`usp${n}_icon`]} title={settings[`usp${n}_title`]} text={settings[`usp${n}_text`]} />
          ))}
        </div>
      </div>
    </section>
  );
}
