import type { ReactNode } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { CamoButton } from '@/components/camo/button';

export function AppErrorBoundary({ children }: { children: ReactNode }) {
  return (
    <ErrorBoundary
      fallback={
        <main className="grid min-h-screen place-content-center gap-4 p-6 text-center">
          <h1 className="text-xl font-semibold">화면을 표시하지 못했습니다.</h1>
          <p>페이지를 새로고침한 뒤 다시 이용해 주세요.</p>
          <CamoButton onClick={() => window.location.reload()}>
            페이지 새로고침
          </CamoButton>
        </main>
      }
    >
      {children}
    </ErrorBoundary>
  );
}
