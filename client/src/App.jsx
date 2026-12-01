import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext.jsx';
import { HomeRedirect, PublicOnly, RequireAuth, RequireRole } from './auth/guards.jsx';
import { AppShell } from './layout/AppShell.jsx';
import { Backup } from './pages/Backup.jsx';
import { ChangePassword } from './pages/ChangePassword.jsx';
import { ToastProvider } from './components/ui.jsx';
import { ClassesPage } from './pages/classes/ClassesPage.jsx';
import { SectionPage } from './pages/classes/SectionPage.jsx';
import { CodingPage } from './pages/coding/CodingPage.jsx';
import { Practice } from './pages/coding/Practice.jsx';
import { Board } from './pages/labs/Board.jsx';
import { Labs } from './pages/labs/Labs.jsx';
import { LabStatus } from './pages/labs/LabStatus.jsx';
import { StudentLab } from './pages/labs/StudentLab.jsx';
import { More } from './pages/common.jsx';
import { PeoplePage } from './pages/people/PeoplePage.jsx';
import { ReviewPage } from './pages/proctoring/ReviewPage.jsx';
import { Profile } from './pages/Profile.jsx';
import { QuestionsPage } from './pages/quizzes/QuestionsPage.jsx';
import { QuizzesPage } from './pages/quizzes/QuizzesPage.jsx';
import { Dashboard } from './pages/results/Dashboard.jsx';
import { ReportsPage } from './pages/results/ReportsPage.jsx';
import { Achievements } from './pages/rewards/Achievements.jsx';
import { Leaderboard } from './pages/rewards/Leaderboard.jsx';
import { Standings } from './pages/rewards/Standings.jsx';
import { Settings } from './pages/Settings.jsx';
import { SignIn } from './pages/SignIn.jsx';
import { ExamPage } from './pages/student/exam/ExamPage.jsx';
import { Home } from './pages/student/Home.jsx';
import { MyQuizzes } from './pages/student/MyQuizzes.jsx';
import { Result } from './pages/student/Result.jsx';
import { StartQuiz } from './pages/student/StartQuiz.jsx';
import { MyTeam } from './pages/teams/MyTeam.jsx';
import { TeamDetail } from './pages/teams/TeamDetail.jsx';
import { TeamsPage } from './pages/teams/TeamsPage.jsx';
import { ThemeProvider } from './theme/ThemeContext.jsx';

const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

export function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <ToastProvider>
        <BrowserRouter basename={basename}>
          <Routes>
            <Route element={<PublicOnly />}>
              <Route path="/sign-in" element={<SignIn />} />
            </Route>
            <Route element={<RequireAuth />}>
              <Route path="/change-password" element={<ChangePassword />} />
              <Route path="/" element={<HomeRedirect />} />
              <Route element={<RequireRole role="faculty" />}>
                {/* The projector board fills the screen: no sidebar or bottom bar. */}
                <Route path="/faculty/labs/:id/board" element={<Board />} />
                <Route path="/faculty" element={<AppShell />}>
                  <Route index element={<Dashboard />} />
                  <Route path="quizzes" element={<QuizzesPage />} />
                  <Route path="quizzes/:id" element={<QuestionsPage />} />
                  <Route path="students" element={<PeoplePage />} />
                  <Route path="classes" element={<ClassesPage />} />
                  <Route path="classes/:id" element={<SectionPage />} />
                  <Route path="teams" element={<TeamsPage />} />
                  <Route path="teams/:id" element={<TeamDetail />} />
                  <Route path="coding" element={<CodingPage />} />
                  <Route path="labs" element={<Labs />} />
                  <Route path="labs/:id" element={<LabStatus />} />
                  <Route path="leaderboard" element={<Standings />} />
                  <Route path="proctoring" element={<ReviewPage />} />
                  <Route path="reports" element={<ReportsPage />} />
                  <Route path="settings" element={<Settings />} />
                  <Route path="backup" element={<Backup />} />
                  <Route path="profile" element={<Profile />} />
                  <Route path="more" element={<More />} />
                  <Route path="*" element={<Navigate to="/faculty" replace />} />
                </Route>
              </Route>
              <Route element={<RequireRole role="student" />}>
                {/* The exam has no sidebar or bottom bar, so nothing leads away from it. */}
                <Route path="/student/exam/:attemptId" element={<ExamPage />} />
                <Route path="/student" element={<AppShell />}>
                  <Route index element={<Home />} />
                  <Route path="quizzes" element={<MyQuizzes />} />
                  <Route path="quizzes/:id" element={<StartQuiz />} />
                  <Route path="results/:attemptId" element={<Result />} />
                  <Route path="leaderboard" element={<Leaderboard />} />
                  <Route path="achievements" element={<Achievements />} />
                  <Route path="team" element={<MyTeam />} />
                  <Route path="coding" element={<Practice />} />
                  <Route path="lab" element={<StudentLab />} />
                  <Route path="profile" element={<Profile />} />
                  <Route path="more" element={<More />} />
                  <Route path="*" element={<Navigate to="/student" replace />} />
                </Route>
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
        </ToastProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}
