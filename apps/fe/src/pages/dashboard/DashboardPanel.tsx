import { Suspense, useId, type ReactNode } from 'react';
import {
  hashKey,
  QueryErrorResetBoundary,
  useIsFetching,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { ErrorBoundary } from 'react-error-boundary';
import { RefreshCw } from 'lucide-react';
import { CamoButton } from '@/components/camo/button';
import { ApiError } from '@/types/error';

type PanelFrameProps = {
  title: string;
  subtitle: string;
  controls?: ReactNode;
  wide?: boolean;
  children: ReactNode;
  refreshing?: boolean;
  onRefresh: () => void;
};

export function DashboardPanel({
  queryKey,
  children,
  ...frame
}: Omit<PanelFrameProps, 'refreshing' | 'onRefresh'> & { queryKey: QueryKey }) {
  const queryClient = useQueryClient();
  const refreshing = useIsFetching({ queryKey, exact: true }) > 0;

  return (
    <QueryErrorResetBoundary>
      {({ reset }) => (
        <ErrorBoundary
          onReset={() => {
            reset();
            // 렌더링 오류로 남은 데이터도 버려 같은 오류를 바로 반복하지 않습니다.
            void queryClient.resetQueries({ queryKey, exact: true });
          }}
          resetKeys={[hashKey(queryKey)]}
          fallbackRender={({ error, resetErrorBoundary }) => (
            <PanelFrame {...frame} onRefresh={resetErrorBoundary}>
              <div className="space-y-4 py-16 text-center text-sm" role="alert">
                <p>
                  {error instanceof ApiError
                    ? error.status === 401
                      ? '로그인 세션을 다시 확인해 주세요.'
                      : error.message
                    : '이 영역을 표시하지 못했습니다. 다시 시도해 주세요.'}
                </p>
                <CamoButton variant="outline" onClick={resetErrorBoundary}>
                  다시 시도
                </CamoButton>
              </div>
            </PanelFrame>
          )}
        >
          <PanelFrame
            {...frame}
            refreshing={refreshing}
            onRefresh={() => {
              // 이 패널의 데이터만 비워 Suspense 로딩부터 다시 시작합니다.
              void queryClient.resetQueries({ queryKey, exact: true });
            }}
          >
            <Suspense
              fallback={
                <div className="dashboard-loading" role="status">
                  <div />
                  <div />
                  <div />
                  <span>{frame.title} 데이터를 불러오고 있습니다…</span>
                </div>
              }
            >
              {children}
            </Suspense>
          </PanelFrame>
        </ErrorBoundary>
      )}
    </QueryErrorResetBoundary>
  );
}

function PanelFrame({
  title,
  subtitle,
  controls,
  wide = false,
  children,
  refreshing = false,
  onRefresh,
}: PanelFrameProps) {
  const heading = useId();
  return (
    <section
      className={`dashboard-panel${wide ? ' dashboard-wide' : ''}`}
      aria-labelledby={heading}
    >
      <header className="dashboard-panel-heading">
        <div>
          <h2 id={heading}>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className="dashboard-controls">
          {controls}
          <CamoButton
            variant="ghost"
            size="icon"
            aria-label={`${title} 새로고침`}
            disabled={refreshing}
            onClick={onRefresh}
          >
            <RefreshCw
              className={refreshing ? 'dashboard-spinning' : ''}
              size={15}
            />
          </CamoButton>
        </div>
      </header>
      <div aria-busy={refreshing}>{children}</div>
    </section>
  );
}
