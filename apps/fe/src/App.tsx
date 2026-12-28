import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { BrowserRouter } from 'react-router';
import { SessionProvider } from '@/components/auth/SessionProvider';
import { AppRoutes } from '@/router/AppRoutes';
import { AppErrorBoundary } from '@/components/error/AppErrorBoundary';

export default function App() {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <SessionProvider>
            <AppRoutes />
          </SessionProvider>
        </BrowserRouter>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}
