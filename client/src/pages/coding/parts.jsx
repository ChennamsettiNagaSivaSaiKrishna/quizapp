// Pieces shared by the faculty's and the students' Coding screens.
import { Check, ExternalLink } from 'lucide-react';
import { Tag } from '../teams/parts.jsx';

/** A written problem has no link. */
export const OpenLink = ({ item, main = false }) => item.url && (
  <a className="btn btn-soft btn-sm" data-main={main || undefined} href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`Open ${item.title}`}><ExternalLink aria-hidden="true" />Open</a>
);

export const siteLine = (item) => `${item.platform} · ${item.xp} XP`;

/** Where one student stands on one problem. */
/** `stage` says who a waiting one is with, where that is known. */
export function StatusTag({ status, stage }) {
  if (status === 'solved') return <Tag kind="good" icon={Check}>Solved</Tag>;
  if (status === 'waiting') return <Tag kind="warn">{stage === 'lead' ? 'With your team lead' : stage === 'faculty' ? 'With your faculty' : 'Waiting for a check'}</Tag>;
  if (status === 'rejected') return <Tag kind="bad">Sent back</Tag>;
  return <Tag>Not solved yet</Tag>;
}
