import { ListChecks } from 'lucide-react';

export function Brand({ showName = true }) {
  return (
    <span className="brand">
      <span className="brand-mark clay" aria-hidden="true"><ListChecks /></span>
      {showName && <span className="brand-name">Quiz</span>}
    </span>
  );
}
