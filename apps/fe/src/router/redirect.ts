const base = 'https://member-platform.invalid';
const anonymousPaths = new Set([
  '/login',
  '/signup',
  '/forgot-password',
  '/verify-email',
  '/reset-password',
]);

export function getSafeRedirect(value: string | null): string {
  if (
    !value?.startsWith('/') ||
    value.startsWith('//') ||
    Array.from(value).some(
      (char) =>
        char === '\\' || char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
    )
  )
    return '/';
  try {
    const url = new URL(value, base);
    const pathname = decodeURIComponent(url.pathname)
      .replace(/\/+$/, '')
      .toLowerCase();
    // 외부 이동과 로그인 화면으로 되돌아오는 반복 이동을 막습니다.
    if (url.origin !== base || anonymousPaths.has(pathname)) return '/';
    return url.pathname + url.search + url.hash;
  } catch {
    return '/';
  }
}

export function withRedirect(path: string, redirect: string): string {
  const target = getSafeRedirect(redirect);
  if (target === '/') return path;
  return `${path}?${new URLSearchParams({ redirect: target })}`;
}
