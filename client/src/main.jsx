import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/base.css';
import './styles/materials.css';
import './styles/auth.css';
import './styles/shell.css';
import './styles/pages.css';
import './styles/people.css';
import './styles/quizzes.css';
import './styles/student.css';
import './styles/results.css';
import './styles/proctor.css';
import './styles/rewards.css';
import './styles/teams.css';
import './styles/coding.css';
import './styles/settings.css';
import './styles/classes.css';
import './styles/labs.css';
import { App } from './App.jsx';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
