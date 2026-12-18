import { createBrowserRouter, Navigate } from 'react-router-dom';
import AuditLogsPage from '@/features/admin/AuditLogsPage';
import AttendanceSessionPage from '@/features/attendance/AttendanceSessionPage';
import TermsPage from '@/features/admin/TermsPage';
import UsersPage from '@/features/admin/UsersPage';
import ChangePasswordPage from '@/features/auth/ChangePasswordPage';
import LoginPage from '@/features/auth/LoginPage';
import CourseHomePage from '@/features/courses/CourseHomePage';
import CourseListPage from '@/features/courses/CourseListPage';
import DashboardPage from '@/features/dashboard/DashboardPage';
import AttemptPage from '@/features/exam/AttemptPage';
import DisclosurePage from '@/features/exam/DisclosurePage';
import CsvImportWizard from '@/features/imports/CsvImportWizard';
import PoolPage from '@/features/questionBank/PoolPage';
import QuizEditorPage from '@/features/quizzes/QuizEditorPage';
import QuizPage from '@/features/quizzes/QuizPage';
import AppLayout from './AppLayout';
import { RequireAuth, RequireRole } from './guards';

export const routes = [
  { path: '/login', element: <LoginPage /> },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'change-password', element: <ChangePasswordPage /> },
          { path: 'courses', element: <CourseListPage /> },
          { path: 'courses/:courseId', element: <CourseHomePage /> },
          { path: 'courses/:courseId/attendance/:sessionId', element: <AttendanceSessionPage /> },
          { path: 'courses/:courseId/quizzes/new', element: <QuizEditorPage /> },
          { path: 'courses/:courseId/quizzes/:quizId', element: <QuizPage /> },
          { path: 'courses/:courseId/quizzes/:quizId/edit', element: <QuizEditorPage /> },
          { path: 'courses/:courseId/quizzes/:quizId/start', element: <DisclosurePage /> },
          { path: 'courses/:courseId/attempts/:attemptId', element: <AttemptPage /> },
          { path: 'courses/:courseId/pools/:poolId', element: <PoolPage /> },
          {
            element: <RequireRole roles={['admin', 'teacher']} />,
            children: [{ path: 'imports/students', element: <CsvImportWizard /> }],
          },
          {
            path: 'admin',
            element: <RequireRole roles={['admin']} />,
            children: [
              { path: 'users', element: <UsersPage /> },
              { path: 'terms', element: <TermsPage /> },
              { path: 'audit-logs', element: <AuditLogsPage /> },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
];

export const router = createBrowserRouter(routes);
