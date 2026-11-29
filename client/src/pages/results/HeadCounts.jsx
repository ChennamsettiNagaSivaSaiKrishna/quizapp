// Taking now, Submitted, Not started (Missed once the quiz has closed). Same colours as question states.
export function HeadCounts({ quiz, onOpen }) {
  const { counts } = quiz;
  const tiles = [
    ['taking', 't-taking', 'Taking now'],
    ['submitted', 't-done', 'Submitted'],
    ['notStarted', 't-none', counts.closed ? 'Missed' : 'Not started'],
  ];
  return (
    <div className="fc-tiles">
      {tiles.map(([group, tone, label]) => (
        <button key={group} type="button" className={`fc-tile clay ${tone}`} aria-label={`${label}: ${counts[group]}, ${quiz.title}`} onClick={() => onOpen(group)}>
          <b>{counts[group]}</b>
          <span><i aria-hidden="true" />{label}</span>
        </button>
      ))}
    </div>
  );
}
