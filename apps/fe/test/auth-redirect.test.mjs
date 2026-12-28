import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getSafeRedirect, withRedirect } from '../src/router/redirect.ts';

test('내부 경로의 쿼리와 해시를 유지한다', () => {
  assert.equal(
    getSafeRedirect('/users/42?page=2#profile'),
    '/users/42?page=2#profile',
  );
  assert.equal(getSafeRedirect('/dashboard?days=30'), '/dashboard?days=30');
  assert.equal(getSafeRedirect('/account'), '/account');
});

test('값이 없거나 잘못된 경로이면 홈으로 이동한다', () => {
  for (const value of [null, '', 'users', '/%broken'])
    assert.equal(getSafeRedirect(value), '/');
});

test('외부 URL과 제어 문자를 통한 이동을 거부한다', () => {
  for (const value of [
    'https://outside.invalid/users',
    '//outside.invalid/users',
    '/\\outside.invalid/users',
    'javascript:alert(1)',
    '/\n/outside.invalid',
    '/users\u0000',
  ])
    assert.equal(getSafeRedirect(value), '/');
});

test('인증 화면을 복귀 경로로 지정해도 반복 이동하지 않는다', () => {
  for (const value of [
    '/login',
    '/LOGIN/',
    '/signup?redirect=/users',
    '/forgot-password',
    '/verify-email',
    '/reset-password',
    '/users/../login',
    '/%6cogin',
  ])
    assert.equal(getSafeRedirect(value), '/');
});

test('인증 단계 사이에서 같은 redirect 값을 전달한다', () => {
  const target = '/users/42?view=detail&name=김#profile';
  for (const path of [
    '/login',
    '/signup',
    '/verify-email',
    '/forgot-password',
    '/reset-password',
  ]) {
    const url = new URL(
      withRedirect(path, target),
      'https://member-platform.invalid',
    );
    assert.equal(url.pathname, path);
    assert.equal(
      url.searchParams.get('redirect'),
      '/users/42?view=detail&name=%EA%B9%80#profile',
    );
  }
  assert.equal(withRedirect('/login', '/'), '/login');
  assert.equal(withRedirect('/login', '//outside.invalid'), '/login');
});
