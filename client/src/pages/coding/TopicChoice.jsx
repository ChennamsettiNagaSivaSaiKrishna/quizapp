// Which topic new problems go under, and whether those who have the topic get them too.
import { Field, plural } from '../../components/ui.jsx';

export function TopicChoice({ topics, topicId, onTopic, give, onGive, many = false }) {
  if (!topics.length) return null;
  const students = topics.find((topic) => String(topic.id) === String(topicId))?.students ?? 0;
  return (
    <>
      <Field label="Topic">
        <select value={topicId} onChange={(e) => onTopic(e.target.value)}>
          <option value="">No topic</option>
          {topics.map((topic) => <option key={topic.id} value={topic.id}>{topic.name}</option>)}
        </select>
      </Field>
      {students > 0 && (
        <label className="check">
          <input type="checkbox" checked={give} onChange={(e) => onGive(e.target.checked)} />
          Also give {many ? 'them' : 'it'} to the {plural(students, 'student')} who {students === 1 ? 'has' : 'have'} this topic
        </label>
      )}
    </>
  );
}

/** What the server is told about it. */
export const topicBody = (topicId, give) => (topicId ? { topicId: Number(topicId), giveToTopic: give } : {});
