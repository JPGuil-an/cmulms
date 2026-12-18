import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom';
import LoginPage from '@/features/auth/LoginPage';
import DashboardPage from '@/features/dashboard/DashboardPage';
import AppLayout from './AppLayout';
import { RequireAuth, RequireRole } from './guards';

/**
 * Login, the layout and the dashboard ship in the main bundle; every other page is its own chunk,
 * loaded on first visit (React Router's `lazy`), so students do not download the teacher and admin tools.
 */
const page = (load: () => Promise<{ default: React.ComponentType }>): Pick<RouteObject, 'lazy'> => ({
  lazy: async () => ({ Component: (await load()).default }),
});

export const routes: RouteObject[] = [
  { path: '/login', element: <LoginPage /> },
  { path: '/privacy', ...page(() => import('@/features/privacy/PrivacyPage')) },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: 'change-password', ...page(() => import('@/features/auth/ChangePasswordPage')) },
          { path: 'courses', ...page(() => import('@/features/courses/CourseListPage')) },
          { path: 'courses/:courseId', ...page(() => import('@/features/courses/CourseHomePage')) },
          { path: 'courses/:courseId/attendance/:sessionId', ...page(() => import('@/features/attendance/AttendanceSessionPage')) },
          { path: 'courses/:courseId/assignments/:assignmentId', ...page(() => import('@/features/assignments/AssignmentPage')) },
          { path: 'courses/:courseId/quizzes/new', ...page(() => import('@/features/quizzes/QuizEditorPage')) },
          { path: 'courses/:courseId/quizzes/:quizId', ...page(() => import('@/features/quizzes/QuizPage')) },
          { path: 'courses/:courseId/quizzes/:quizId/edit', ...page(() => import('@/features/quizzes/QuizEditorPage')) },
          { path: 'courses/:courseId/quizzes/:quizId/start', ...page(() => import('@/features/exam/DisclosurePage')) },
          { path: 'courses/:courseId/attempts/:attemptId', ...page(() => import('@/features/exam/AttemptPage')) },
          { path: 'courses/:courseId/pools/:poolId', ...page(() => import('@/features/questionBank/PoolPage')) },
          {
            element: <RequireRole roles={['student']} />,
            children: [{ path: 'grades', ...page(() => import('@/features/grades/MyGradesPage')) }],
          },
          {
            element: <RequireRole roles={['admin', 'teacher']} />,
            children: [{ path: 'imports/students', ...page(() => import('@/features/imports/CsvImportWizard')) }],
          },
          {
            path: 'admin',
            element: <RequireRole roles={['admin']} />,
            children: [
              { path: 'users', ...page(() => import('@/features/admin/UsersPage')) },
              { path: 'terms', ...page(() => import('@/features/admin/TermsPage')) },
              { path: 'audit-logs', ...page(() => import('@/features/admin/AuditLogsPage')) },
              { path: 'system', ...page(() => import('@/features/admin/SystemPage')) },
            ],
          },
        ],
      },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
];

export const router = createBrowserRouter(routes);
