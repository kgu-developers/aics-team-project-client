import { AstryxThemeProvider, ToastViewport } from '@aics/design-system';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { useDownloadAdminPeerEvaluationsMutation } from './useDownloadAdminPeerEvaluationsMutation';

import {
  adminPeerEvaluationDetailFixture,
  adminPeerEvaluationListFixture,
  adminPeerEvaluationTeamTwoDetailFixture,
} from '~/mocks/data/adminEvaluationResults';

const { fetchDetail, saveDownload } = vi.hoisted(() => ({
  fetchDetail: vi.fn(),
  saveDownload: vi.fn(),
}));

vi.mock('@aics/api-client', async importOriginal => ({
  ...(await importOriginal<typeof import('@aics/api-client')>()),
  fetchAdminPeerEvaluationTeamDetail: fetchDetail,
}));
vi.mock('~/shared/lib/saveDownload', () => ({ saveDownload }));

const client = new QueryClient({
  defaultOptions: { mutations: { retry: false } },
});

afterEach(() => {
  client.clear();
  vi.clearAllMocks();
});

function renderDownload() {
  return renderHook(() => useDownloadAdminPeerEvaluationsMutation(), {
    wrapper: ({ children }) => (
      <AstryxThemeProvider>
        <QueryClientProvider client={client}>
          <ToastViewport isTopLayer={false}>{children}</ToastViewport>
        </QueryClientProvider>
      </AstryxThemeProvider>
    ),
  });
}

it('같은 양식의 모든 팀 상세를 불러온 뒤 엑셀 한 파일을 내려받는다', async () => {
  fetchDetail.mockImplementation((_sectionId, { teamId }) =>
    Promise.resolve(
      teamId === 1
        ? adminPeerEvaluationDetailFixture
        : adminPeerEvaluationTeamTwoDetailFixture,
    ),
  );
  const { result } = renderDownload();
  await act(async () => {
    await result.current.mutateAsync({
      formId: 501,
      sectionId: '1',
      sectionLabel: '1152 · 월/수',
      teams: adminPeerEvaluationListFixture.teams,
    });
  });

  expect(fetchDetail).toHaveBeenCalledTimes(2);
  expect(fetchDetail).toHaveBeenCalledWith('1', { formId: 501, teamId: 1 });
  expect(saveDownload).toHaveBeenCalledOnce();
  expect(saveDownload).toHaveBeenCalledWith(
    expect.any(Blob),
    '상호평가-1152 · 월-수.xlsx',
  );
});

it('팀 상세 조회가 실패하면 일부 팀만 담긴 파일을 내려받지 않는다', async () => {
  fetchDetail.mockImplementation((_sectionId, { teamId }) =>
    teamId === 1
      ? Promise.resolve(adminPeerEvaluationDetailFixture)
      : Promise.reject(new Error('팀 조회 실패')),
  );
  const { result } = renderDownload();
  await act(async () => {
    await expect(
      result.current.mutateAsync({
        formId: 501,
        sectionId: '1',
        sectionLabel: '1152 · 월/수',
        teams: adminPeerEvaluationListFixture.teams,
      }),
    ).rejects.toThrow('팀 조회 실패');
  });
  await waitFor(() => expect(result.current.isError).toBe(true));
  expect(saveDownload).not.toHaveBeenCalled();
});

it('다른 상호평가 양식의 팀 상세 응답은 거부한다', async () => {
  fetchDetail.mockResolvedValue({
    ...adminPeerEvaluationDetailFixture,
    formId: 999,
  });
  const { result } = renderDownload();
  await act(async () => {
    await expect(
      result.current.mutateAsync({
        formId: 501,
        sectionId: '1',
        sectionLabel: '1152 · 월/수',
        teams: [adminPeerEvaluationListFixture.teams[0]!],
      }),
    ).rejects.toThrow('상호평가 응답의 팀 또는 양식이 일치하지 않습니다.');
  });
  expect(saveDownload).not.toHaveBeenCalled();
});
