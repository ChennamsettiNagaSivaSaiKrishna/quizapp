// One topic of an accordion: only its heading shows until it is opened, and the page keeps one open.
import { ChevronDown, ChevronRight } from 'lucide-react';
import { pressMain } from '../../lib/pressMain.js';

export function TopicFold({ id, title, note, badge = null, actions = null, open, onToggle, children }) {
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <section className="panel clay tm-panel cd-topic" aria-labelledby={`${id}-name`}>
      <div className="cd-topic-head" data-tap onClick={pressMain}>
        <div>
          <h2 id={`${id}-name`}>
            <button type="button" className="cd-fold" data-main aria-expanded={open} onClick={onToggle}><Chevron aria-hidden="true" />{title}</button>
          </h2>
          {note && <small>{note}</small>}
        </div>
        {badge}
        {open && actions}
      </div>
      {open && children}
    </section>
  );
}
