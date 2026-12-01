import { Archive, Award, CircleUser, ClipboardList, Code, Ellipsis, FlaskConical, GraduationCap, House, LayoutDashboard, ListChecks, Settings, ShieldCheck, Trophy, Users, UsersRound } from 'lucide-react';

// `phone` is the label in the bottom bar (max five); items without one live under More.
export const NAV = {
  faculty: {
    sidebar: [
      { to: '/faculty', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/faculty/quizzes', label: 'Quizzes', icon: ListChecks },
      { to: '/faculty/students', label: 'Students', icon: Users },
      { to: '/faculty/classes', label: 'Classes', icon: GraduationCap },
      { to: '/faculty/teams', label: 'Teams', icon: UsersRound },
      { to: '/faculty/coding', label: 'Coding', icon: Code },
      { to: '/faculty/labs', label: 'Labs', icon: FlaskConical },
      { to: '/faculty/leaderboard', label: 'Leaderboard', icon: Trophy },
      { to: '/faculty/proctoring', label: 'Proctoring review', icon: ShieldCheck },
      { to: '/faculty/reports', label: 'Reports', icon: ClipboardList },
      { to: '/faculty/settings', label: 'Settings', icon: Settings },
      { to: '/faculty/backup', label: 'Backup', icon: Archive },
      { to: '/faculty/profile', label: 'My profile', icon: CircleUser },
    ],
    phone: [
      { to: '/faculty', label: 'Home', icon: House, end: true },
      { to: '/faculty/quizzes', label: 'Quizzes', icon: ListChecks },
      { to: '/faculty/students', label: 'Students', icon: Users },
      { to: '/faculty/leaderboard', label: 'Leaderboard', icon: Trophy },
      { to: '/faculty/more', label: 'More', icon: Ellipsis, also: ['/faculty/classes', '/faculty/teams', '/faculty/coding', '/faculty/labs', '/faculty/proctoring','/faculty/reports', '/faculty/settings', '/faculty/backup', '/faculty/profile'] },
    ],
  },
  student: {
    sidebar: [
      { to: '/student', label: 'Home', icon: House, end: true },
      { to: '/student/quizzes', label: 'Quizzes', icon: ListChecks, live: true },
      { to: '/student/team', label: 'My team', icon: UsersRound },
      { to: '/student/coding', label: 'Coding', icon: Code },
      { to: '/student/lab', label: 'Lab', icon: FlaskConical },
      { to: '/student/leaderboard', label: 'Leaderboard', icon: Trophy },
      { to: '/student/achievements', label: 'Achievements', icon: Award },
      { to: '/student/profile', label: 'My profile', icon: CircleUser },
    ],
    phone: [
      { to: '/student', label: 'Home', icon: House, end: true },
      { to: '/student/quizzes', label: 'Quizzes', icon: ListChecks },
      { to: '/student/team', label: 'Team', icon: UsersRound },
      { to: '/student/coding', label: 'Coding', icon: Code },
      { to: '/student/more', label: 'More', icon: Ellipsis, also: ['/student/lab', '/student/leaderboard', '/student/achievements', '/student/profile'] },
    ],
  },
};
