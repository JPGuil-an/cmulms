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
import CsvImportWizard from '@/features/imports/CsvImportWizard';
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
