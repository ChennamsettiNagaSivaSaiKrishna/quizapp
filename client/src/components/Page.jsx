const dateFormat = new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

export function PageHeader({ eyebrow, title, action }) {
  return (
    <div className="page-head">
      <div>
        <div className="eyebrow">{eyebrow ?? dateFormat.format(new Date())}</div>
        <h1 className="page-title">{title}</h1>
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <section className="empty clay">
      <span className="empty-icon clay" aria-hidden="true"><Icon /></span>
      <h2>{title}</h2>
      <p>{children}</p>
      {action}
    </section>
  );
}
