import { isBlank } from '@/lib/liquid';
import UspIcon from '../UspIcon';

/** snippets/usp-item.liquid — one USP block; nothing when the title is blank. */
export default function UspItem({ icon, title, text }: { icon?: string | null; title?: string | null; text?: string | null }) {
  if (isBlank(title)) return null;
  return (
    <div className="usp__item">
      <span className="usp__icon">
        <UspIcon icon={icon} />
      </span>
      <div>
        <p className="usp__title">{title}</p>
        {!isBlank(text) ? <p className="usp__text">{text}</p> : null}
      </div>
    </div>
  );
}
