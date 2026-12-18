import {
  QueryClient,
  QueryClientProvider,
  QueryErrorResetBoundary,
} from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ErrorBoundary } from 'react-error-boundary';
import { BrowserRouter } from 'react-router';
import App from '@/App';
import './index.css';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      throwOnError: (_, query) => query.state.data === undefined,
    },
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <QueryErrorResetBoundary>
        {({ reset }) => (
          <ErrorBoundary
            onReset={reset}
            fallbackRender={({ resetErrorBoundary }) => (
              <main
                role="alert"
                className="grid min-h-dvh place-content-center gap-4 text-center"
              >
                <p>화면을 불러오지 못했습니다.</p>
                <button
                  type="button"
                  className="rounded-md bg-primary px-4 py-2 text-primary-foreground"
                  onClick={resetErrorBoundary}
                >
                  다시 시도
                </button>
              </main>
            )}
          >
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </ErrorBoundary>
        )}
      </QueryErrorResetBoundary>
    </QueryClientProvider>
  </StrictMode>,
);
