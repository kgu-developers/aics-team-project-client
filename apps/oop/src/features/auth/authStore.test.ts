import { expect, it } from 'vitest';

import { useAuthStore } from './authStore';

it('인증 세션이 시작되거나 끝나면 세션 번호를 갱신한다', () => {
  const session = useAuthStore.getState();
  const initialEpoch = session.sessionEpoch;

  session.clearSession();
  expect(useAuthStore.getState().sessionEpoch).toBe(initialEpoch + 1);

  session.markAuthenticated('ADMIN');
  expect(useAuthStore.getState().sessionEpoch).toBe(initialEpoch + 2);

  session.clearSession();
});
