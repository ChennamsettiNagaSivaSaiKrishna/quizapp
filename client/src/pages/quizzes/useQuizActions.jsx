// What a quiz card can do, and the dialog it opens. Shared by the Quizzes page and the Dashboard.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api/client.js';
import { useToast } from '../../components/ui.jsx';
import { AttemptsSheet } from '../results/AttemptsSheet.jsx';
import { PeoplePanel } from '../results/PeoplePanel.jsx';
import { QuizAction } from './QuizActions.jsx';
import { QuizWizard } from './QuizWizard.jsx';

export function useQuizActions({ reload, setError }) {
  const toast = useToast();
  const navigate = useNavigate();
  const [dialog, setDialog] = useState(null); // { type, quiz, group }

  const close = () => {
    setDialog(null);
    reload();
  };
  const finished = (text) => {
    toast(text);
    close();
  };

  const actions = {
    setError,
    create: () => setDialog({ type: 'wizard' }),
    open: (type, quiz, group) => setDialog({ type, quiz, group }),
    async edit(quiz) {
      try {
        setDialog({ type: 'wizard', quiz: await api(`/quizzes/${quiz.id}`) });
      } catch (err) {
        setError(err.message);
      }
    },
    async publish(quiz) {
      try {
        await api(`/quizzes/${quiz.id}/publish`, { method: 'POST' });
        toast(`Published ${quiz.title}`);
        reload();
      } catch (err) {
        setError(`${quiz.title}: ${err.message}`);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
  };

  let element = null;
  if (dialog?.type === 'wizard') {
    element = <QuizWizard quiz={dialog.quiz} onClose={close} onDone={finished} onQuestions={(id, how) => navigate(`/faculty/quizzes/${id}?${how}=1`)} />;
  } else if (dialog?.type === 'people') {
    element = <PeoplePanel quiz={dialog.quiz} start={dialog.group} onClose={close} />;
  } else if (dialog?.type === 'attempts') {
    element = <AttemptsSheet quiz={dialog.quiz} onClose={close} />;
  } else if (dialog) {
    element = <QuizAction type={dialog.type} quiz={dialog.quiz} onClose={() => setDialog(null)} onDone={finished} />;
  }

  return { actions, element, dialog };
}
