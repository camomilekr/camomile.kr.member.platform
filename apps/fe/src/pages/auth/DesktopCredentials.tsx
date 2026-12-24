import { useEffect, useRef, useState } from 'react';

export function DesktopCredentials() {
  const bridge = window.desktopCredentials;
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [available, setAvailable] = useState(false);
  const [remember, setRemember] = useState(false);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!bridge) return;
    let active = true;
    const form = container.current?.closest('form');
    let edited = false;
    const onInput = () => {
      edited = true;
    };
    form?.addEventListener('input', onInput);
    void bridge
      .read()
      .then((result) => {
        if (!active) return;
        setAvailable(result.available);
        setMessage(
          result.error ??
            (!result.available
              ? 'OS 보안 저장소를 사용할 수 없어 로그인 정보를 저장할 수 없습니다.'
              : ''),
        );
        setSaved(!!result.credentials || !!result.error);
        setRemember(!!result.credentials);
        if (result.credentials && !edited) {
          const email = form?.querySelector<HTMLInputElement>('[name="email"]');
          const password =
            form?.querySelector<HTMLInputElement>('[name="password"]');
          // 비동기 조회 전에 직접 입력했거나 브라우저가 채운 값은 보존합니다.
          if (email && password && !email.value && !password.value) {
            email.value = result.credentials.loginId;
            password.value = result.credentials.password;
          }
        }
      })
      .catch(() => {
        if (active)
          setMessage(
            'OS 보안 저장소에 연결할 수 없습니다. 직접 로그인해 주세요.',
          );
      })
      .finally(() => {
        if (active) setReady(true);
      });
    return () => {
      active = false;
      form?.removeEventListener('input', onInput);
    };
  }, [bridge]);

  if (!bridge) return null;
  const remove = async () => {
    setReady(false);
    try {
      if (!(await bridge.remove())) throw new Error();
      setRemember(false);
      setSaved(false);
      setMessage('저장된 로그인 정보를 삭제했습니다.');
    } catch {
      setMessage(
        '저장된 로그인 정보를 삭제하지 못했습니다. 다시 시도해 주세요.',
      );
    } finally {
      setReady(true);
    }
  };
  return (
    <div className="desktop-credentials" ref={container}>
      <input
        type="hidden"
        name="desktop-credentials-ready"
        value={ready ? 'ready' : 'loading'}
      />
      <label className="desktop-credentials-option">
        <input
          type="checkbox"
          name="remember-credentials"
          checked={remember}
          disabled={!ready || !available}
          onChange={(event) => {
            if (!event.target.checked && saved) void remove();
            else setRemember(event.target.checked);
          }}
        />
        이 기기에 아이디·비밀번호 저장
      </label>
      {saved && (
        <button
          className="desktop-credentials-delete"
          type="button"
          disabled={!ready}
          onClick={() => void remove()}
        >
          저장 정보 삭제
        </button>
      )}
      {message && (
        <p className="field-hint" role="status">
          {message}
        </p>
      )}
    </div>
  );
}
