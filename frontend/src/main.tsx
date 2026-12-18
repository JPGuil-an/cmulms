import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { makeQueryClient, Providers } from './app/providers';
import { router } from './app/router';
import { PageLoader } from './components/ui';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Providers client={makeQueryClient()}>
      <RouterProvider router={router} fallbackElement={<PageLoader />} />
    </Providers>
  </StrictMode>,
);
