export const developmentRendererUrl = 'http://localhost:5173/';

export function productionRendererUrl(
  value: unknown = developmentRendererUrl,
): string {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error('ELECTRON_RENDERER_URL에 FE 주소를 설정하세요.');
  }
  const url = new URL(value);
  const isLocalHttp =
    url.protocol === 'http:' &&
    ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (
    (!isLocalHttp && url.protocol !== 'https:') ||
    url.username ||
    url.password
  ) {
    throw new Error(
      'FE 주소는 로컬 HTTP 또는 자격 증명이 없는 HTTPS URL이어야 합니다.',
    );
  }
  return url.href;
}

export function isAllowedNavigation(
  target: string,
  rendererUrl: string,
): boolean {
  try {
    const url = new URL(target);
    const renderer = new URL(rendererUrl);
    return (
      url.protocol === renderer.protocol &&
      url.origin === renderer.origin &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
}
