import { ApiError } from '@/types/error';
import { CamoButton } from '@/components/camo/button';

export function RequestError({
  error,
  retry,
}: {
  error: Error;
  retry?: () => void;
}) {
  const status = error instanceof ApiError ? error.status : 0;
  return (
    <div className="space-y-4 py-16 text-center text-sm" role="alert">
      <p>
        {status === 401
          ? '로그인 세션을 다시 확인해 주세요.'
          : error instanceof ApiError
            ? error.message
            : '서버에 연결할 수 없습니다.'}
      </p>
      {status !== 404 && (
        <CamoButton
          variant="outline"
          onClick={
            status === 401 || !retry ? () => window.location.reload() : retry
          }
        >
          다시 시도
        </CamoButton>
      )}
    </div>
  );
}
