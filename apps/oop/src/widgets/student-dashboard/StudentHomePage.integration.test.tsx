import { API_BASE_URL, ENDPOINTS } from '@aics/api-client';
import type { ProjectProposalResponse, TeamMessage } from '@aics/core';
import { AstryxThemeProvider } from '@aics/design-system';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterContextProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { PropsWithChildren } from 'react';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { useAuthStore } from '~/features/auth/authStore';
import { studentHomeKeys } from '~/features/student-home/queries';

import StudentHomePage from './StudentHomePage';

import {
  createProjectProposalFixture,
  createProposalSectionsFixture,
} from '~/mocks/data/projectProposal';
import { liveHomeTeam, liveHomeUser } from '~/mocks/data/studentHomeLive';
import { studentMilestoneFixtures } from '~/mocks/data/studentMilestones';
import { studentHomeLiveHandlers } from '~/mocks/handlers/studentHomeLive';

const list = studentMilestoneFixtures(2).slice(0, 2);
const requests: string[] = [];
const requestLog: { method: string; path: string }[] = [];
const midReportFieldKeys: Record<string, string[]> = {
  topic: ['title', 'description'],
  'gui-design': ['guiScreens'],
  'engine-design': ['features', 'architecture', 'testCases'],
  'project-plan': ['completed', 'inProgress', 'remaining', 'help'],
};
function midReportFixture(
  blocks: { key: string; status: string; lastSavedAt?: string }[] = [
    { key: 'topic', status: 'COMPLETED', lastSavedAt: '2026-09-10 10:00' },
    {
      key: 'gui-design',
      status: 'IN_PROGRESS',
      lastSavedAt: '2026-09-11 09:00',
    },
    { key: 'engine-design', status: 'IN_PROGRESS' },
    { key: 'project-plan', status: 'IN_PROGRESS' },
  ],
  status = 'DRAFT',
) {
  return {
    id: 701,
    teamId: 7,
    title: '중간 보고서',
    version: 3,
    dueDate: '2026-10-01 23:59',
    status,
    teamLeaderName: liveHomeUser.name,
    submittedAt: null,
    submittedBy: null,
    blocks: blocks.map(block => ({
      key: block.key,
      title: block.key,
      description: '',
      fields: midReportFieldKeys[block.key]!.map(key => ({
        key,
        label: key,
        value:
          key === 'guiScreens' && block.status === 'COMPLETED'
            ? JSON.stringify([
                {
                  id: 'home',
                  name: '홈',
                  description: '홈 화면을 보여 줍니다.',
                },
              ])
            : '',
      })),
      status: block.status,
      lock: null,
      lastEditedBy: block.lastSavedAt ? liveHomeUser.studentNumber : '',
      lastEditedByName: block.lastSavedAt ? liveHomeUser.name : '',
      lastSavedAt: block.lastSavedAt ?? '2026-09-01 09:00',
    })),
  };
}

const server = setupServer(
  http.get(`${API_BASE_URL}${ENDPOINTS.SECTION.MY_SECTIONS}`, () =>
    HttpResponse.json({
      contents: [
        {
          id: 2,
          code: 'OOP-2',
          name: '테스트 분반',
          classTime: '',
          capacity: 40,
          contactVisibleFrom: '2020-01-01T00:00:00+09:00',
          contactVisibleUntil: null,
          courseId: 1,
          courseName: 'OOP',
          year: 2026,
          semester: 'FALL',
          status: 'ACTIVE',
        },
      ],
    }),
  ),
  http.get(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.CURRENT}`, () =>
    HttpResponse.json(midReportFixture()),
  ),
  http.get(`${API_BASE_URL}${ENDPOINTS.EDIT_LOCKS.ROOT}`, () =>
    HttpResponse.json({ locked: false }),
  ),
  http.get(`${API_BASE_URL}${ENDPOINTS.TEAM_THREAD.BY_TEAM('7')}`, () =>
    HttpResponse.json({
      threadId: 70,
      teamId: 7,
      createdAt: '2026-09-01 09:00',
    }),
  ),
  http.get(`${API_BASE_URL}${ENDPOINTS.TEAM_MESSAGE.BY_TEAM('7')}`, () =>
    HttpResponse.json({
      contents: [],
      pageable: {
        page: 0,
        size: 100,
        totalElements: 0,
        totalPages: 0,
        isEnd: true,
      },
    }),
  ),
  http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
    HttpResponse.json({ code: 'PROJECT_NOT_FOUND' }, { status: 404 }),
  ),
  http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT_PROPOSAL.SECTIONS(21)}`, () =>
    HttpResponse.json(createProposalSectionsFixture()),
  ),
  ...studentHomeLiveHandlers,
  http.get(`${API_BASE_URL}/api/v1/teams/7/topic-candidates`, () =>
    HttpResponse.json({ contents: [] }),
  ),
  http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
    HttpResponse.json({ contents: list }),
  ),
  http.get(
    `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(':id')}`,
    ({ params }) =>
      HttpResponse.json({
        id: 9000 + Number(params.id),
        milestoneId: Number(params.id),
        teamId: 7,
        status:
          Number(params.id) === list[0]!.id
            ? 'COMPLETED'
            : 'REVISION_REQUESTED',
        currentVersion: 2,
        canSubmitNow: Number(params.id) !== list[0]!.id,
        hasPendingReview: false,
      }),
  ),
);
let queryClient: QueryClient;
let navigationHistory = createMemoryHistory({ initialEntries: ['/student'] });
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  server.events.on('request:start', ({ request }) => {
    const path = new URL(request.url).pathname;
    requests.push(path);
    requestLog.push({ method: request.method, path });
  });
});
beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(
    Date.parse('2026-09-17T12:00:00+09:00'),
  );
  sessionStorage.clear();
  navigationHistory = createMemoryHistory({ initialEntries: ['/student'] });
  useAuthStore.getState().setCurrentUser(liveHomeUser);
  useAuthStore.getState().markAuthenticated('STUDENT');
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
});
afterEach(() => {
  queryClient.clear();
  server.resetHandlers();
  useAuthStore.getState().clearSession();
  requests.length = 0;
  requestLog.length = 0;
  vi.restoreAllMocks();
});
afterAll(() => server.close());
function Wrapper({ children }: PropsWithChildren) {
  const router = createRouter({
    routeTree: createRootRoute(),
    history: navigationHistory,
  });
  return (
    <AstryxThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterContextProvider router={router}>
          {children}
        </RouterContextProvider>
      </QueryClientProvider>
    </AstryxThemeProvider>
  );
}

describe('학생 홈의 히어로·목록·제출 상태 API 연결', () => {
  it('제안서 작성 단계에서 답변하고 이력을 복원해도 단계와 제출 상태는 유지된다', async () => {
    const milestone = { ...list[0]!, title: '제안서' };
    const messages: TeamMessage[] = [
      {
        id: 901,
        threadId: 70,
        senderId: 'test-professor',
        relatedType: 'PROPOSAL',
        relatedId: 21,
        message: '핵심 기능과 역할 분담을 구체적으로 정리해 주세요.',
        createdAt: '2026-09-10 10:00',
        important: false,
        read: false,
      },
    ];
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        HttpResponse.json({
          ...createProjectProposalFixture(),
          teamOperation: {
            ...createProjectProposalFixture().teamOperation,
            id: 7,
          },
          id: 21,
          teamId: 7,
          title: '서버 프로젝트',
          goal: '팀 목표',
        }),
      ),
    );
    const posts: unknown[] = [];
    // The page's fresh /me result must win over stale session team metadata.
    useAuthStore.getState().setCurrentUser({ ...liveHomeUser, teamId: '8' });
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
        HttpResponse.json({ contents: [milestone] }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(String(milestone.id))}`,
        () =>
          HttpResponse.json({
            id: 9000,
            milestoneId: milestone.id,
            teamId: 7,
            status: 'NOT_SUBMITTED',
            currentVersion: 0,
            canSubmitNow: true,
            hasPendingReview: false,
          }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.TEAM_MESSAGE.BY_TEAM('7')}`,
        ({ request }) => {
          expect(new URL(request.url).searchParams.get('relatedType')).toBe(
            'PROPOSAL',
          );
          return HttpResponse.json({
            contents: [...messages].reverse(),
            pageable: {
              page: 0,
              size: 100,
              totalElements: messages.length,
              totalPages: 1,
              isEnd: true,
            },
          });
        },
      ),
      http.post(
        `${API_BASE_URL}${ENDPOINTS.TEAM_MESSAGE.BY_TEAM('7')}`,
        async ({ request }) => {
          const input = await request.json();
          posts.push(input);
          const reply = {
            id: 902,
            threadId: 70,
            senderId: liveHomeUser.studentNumber,
            relatedType: 'PROPOSAL' as const,
            relatedId: 21,
            message: '핵심 기능과 역할 분담을 반영했습니다.',
            createdAt: '2026-09-10 10:10',
          };
          messages.push({ ...reply, important: false, read: false });
          return HttpResponse.json(reply, { status: 201 });
        },
      ),
    );
    const view = render(<StudentHomePage />, { wrapper: Wrapper });
    expect(await screen.findByText(messages[0]!.message)).toBeInTheDocument();
    expect(screen.getAllByText('제안서 작성').length).toBeGreaterThan(0);
    expect(screen.queryByText('피드백 반영')).not.toBeInTheDocument();
    expect(screen.queryByText('주제 선정')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '후보 추가' }),
    ).not.toBeInTheDocument();
    const user = userEvent.setup();
    await user.type(
      screen.getByRole('textbox', { name: /피드백 반영 답변/ }),
      '핵심 기능과 역할 분담을 반영했습니다.',
    );
    await user.click(screen.getByRole('button', { name: '답변 보내기' }));
    expect(
      await screen.findByText('핵심 기능과 역할 분담을 반영했습니다.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(posts).toEqual([
      {
        message: '핵심 기능과 역할 분담을 반영했습니다.',
        relatedType: 'PROPOSAL',
        relatedId: 21,
      },
    ]);
    expect(
      queryClient.getQueryData(
        studentHomeKeys.submission('2', '7', milestone.id),
      ),
    ).toMatchObject({
      status: 'NOT_SUBMITTED',
      currentVersion: 0,
    });
    expect(requests.some(path => path.includes('/reviews/'))).toBe(false);
    view.unmount();
    queryClient.clear();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(<StudentHomePage />, { wrapper: Wrapper });
    expect(await screen.findByText(messages[0]!.message)).toBeInTheDocument();
    expect(
      await screen.findByText('핵심 기능과 역할 분담을 반영했습니다.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: /피드백 반영 답변/ }),
    ).toHaveValue('');
  });

  it('피드백 조회가 실패하면 작성 단계는 유지하고 피드백 영역에는 실패 안내만 보여 준다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        HttpResponse.json({
          id: 21,
          teamId: 7,
          title: '서버 프로젝트',
          goal: '팀 목표',
        }),
      ),
      http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
        HttpResponse.json({ contents: [list[0]] }),
      ),
      http.get(`${API_BASE_URL}${ENDPOINTS.TEAM_MESSAGE.BY_TEAM('7')}`, () =>
        HttpResponse.json({ code: 'ACCESS_DENIED' }, { status: 403 }),
      ),
      proposalDraftSubmissionHandler(),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });
    expect(
      (
        await screen.findAllByText(
          '피드백을 불러오지 못했어요. 최신 화면에서 다시 확인해 주세요.',
        )
      ).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText('주제 선정')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '후보 추가' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '답변 보내기' }),
    ).not.toBeInTheDocument();
  });

  it.each(['PROPOSAL', 'MID_REPORT'] as const)(
    '%s 작성 단계는 미제출·빈 대화에서는 피드백 영역을 감춘다',
    async type => {
      const milestone = {
        ...list[0]!,
        type,
        title: type === 'PROPOSAL' ? '제안서' : '중간보고서',
      };
      server.use(
        http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
          HttpResponse.json({
            id: 21,
            teamId: 7,
            title: '서버 프로젝트',
            goal: '팀 목표',
          }),
        ),
        http.get(
          `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`,
          () => HttpResponse.json({ contents: [milestone] }),
        ),
        http.get(
          `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(String(milestone.id))}`,
          () =>
            HttpResponse.json({
              id: 9000,
              milestoneId: milestone.id,
              teamId: 7,
              status: 'NOT_SUBMITTED',
              currentVersion: 0,
              canSubmitNow: true,
              hasPendingReview: false,
            }),
        ),
      );
      render(<StudentHomePage />, { wrapper: Wrapper });
      // Nothing has been submitted and nobody has written yet: the room stays
      // hidden so students are not invited to send feedback while drafting.
      await screen.findAllByText(
        type === 'PROPOSAL' ? '제안서 작성' : '중간보고서 작성',
      );
      expect(
        screen.queryByRole('textbox', { name: /피드백 반영 답변/ }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('textbox', { name: /대면 피드백 반영 내용/ }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: '반영 방향 보내기' }),
      ).not.toBeInTheDocument();
    },
  );

  it('프로젝트가 존재하면 새 세션의 홈에서도 제안서 작성 단계로 복원한다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        HttpResponse.json({
          id: 21,
          teamId: 7,
          title: '서버 프로젝트',
          goal: '팀 목표',
        }),
      ),
      proposalDraftSubmissionHandler(),
    );
    const first = render(<StudentHomePage />, { wrapper: Wrapper });
    expect(
      (await screen.findAllByRole('button', { name: '작성하기' })).length,
    ).toBeGreaterThan(0);
    expect(screen.getAllByText('제안서 작성').length).toBeGreaterThan(0);
    expect(screen.getByText('서버 프로젝트')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '후보 추가' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('주제 선정')).not.toBeInTheDocument();
    first.unmount();
    queryClient.clear();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(<StudentHomePage />, { wrapper: Wrapper });
    expect(
      (await screen.findAllByRole('button', { name: '작성하기' })).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText('주제 선정')).not.toBeInTheDocument();
  });
  it('확정 성공으로 홈의 후보 영역이 사라져도 작성 화면으로 이동한다', async () => {
    let finalized = false;
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        finalized
          ? HttpResponse.json({ id: 21, teamId: 7, title: '팀 프로젝트' })
          : HttpResponse.json({ code: 'PROJECT_NOT_FOUND' }, { status: 404 }),
      ),
      http.get(`${API_BASE_URL}${ENDPOINTS.TOPIC.CANDIDATES('7')}`, () =>
        HttpResponse.json({
          contents: [
            {
              id: 1,
              title: '팀 프로젝트',
              description: '설명',
              proposerUserId: '202600002',
              voteCount: 2,
              votedByMe: true,
            },
          ],
        }),
      ),
      http.patch(`${API_BASE_URL}${ENDPOINTS.TOPIC.FINALIZE('7')}`, () => {
        finalized = true;
        return HttpResponse.json({
          projectId: 21,
          candidateId: 1,
          title: '팀 프로젝트',
        });
      }),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });
    const user = userEvent.setup();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '주제 확정' })).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: '주제 확정' }));
    await user.click(
      within(screen.getByRole('dialog', { name: '팀 주제 확정' })).getByRole(
        'radio',
        { name: '팀 프로젝트' },
      ),
    );
    await user.type(screen.getByLabelText('프로젝트 목표'), '공동 목표');
    await user.click(screen.getByRole('button', { name: '이 주제로 확정' }));
    await waitFor(() =>
      expect(navigationHistory.location.pathname).toBe(
        '/student/editor/proposal/team-info',
      ),
    );
    expect(
      (await screen.findAllByRole('button', { name: '작성하기' })).length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole('button', { name: '후보 추가' }),
    ).not.toBeInTheDocument();
  });

  it('후보와 투표 없이 직접 제출하면 실제 홈이 제안서 작성 단계로 전환된다', async () => {
    let finalized = false;
    server.use(
      proposalSectionsHandler(),
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        finalized
          ? HttpResponse.json({ id: 21, teamId: 7, title: '팀 프로젝트' })
          : HttpResponse.json({ code: 'PROJECT_NOT_FOUND' }, { status: 404 }),
      ),
      http.get(`${API_BASE_URL}${ENDPOINTS.TOPIC.CANDIDATES('7')}`, () =>
        HttpResponse.json({
          contents: [],
        }),
      ),
      http.patch(
        `${API_BASE_URL}${ENDPOINTS.TOPIC.DIRECT_FINALIZE('7')}`,
        () => {
          finalized = true;
          return HttpResponse.json({
            projectId: 21,
            candidateId: null,
            title: '팀 프로젝트',
          });
        },
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });
    const user = userEvent.setup();
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: '주제 직접 제출' }),
      ).toBeEnabled(),
    );
    await user.click(screen.getByRole('button', { name: '주제 직접 제출' }));
    await user.click(screen.getByRole('button', { name: '확인하고 계속' }));
    await user.type(screen.getByLabelText('주제 제목'), '팀 프로젝트');
    await user.type(screen.getByLabelText('주제 설명'), '설명');
    await user.click(screen.getByRole('button', { name: '주제 제출' }));
    await waitFor(() =>
      expect(navigationHistory.location.pathname).toBe(
        '/student/editor/proposal/team-info',
      ),
    );
    expect(
      (await screen.findAllByRole('button', { name: '작성하기' })).length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole('button', { name: '후보 추가' }),
    ).not.toBeInTheDocument();
  });

  it('주제 선정 일정이 열리면 후보를 등록하고 실제 팀 목록을 다시 조회한다', async () => {
    const candidate = {
      id: 81,
      title: '팀 일정',
      description: '함께 관리',
      proposerUserId: liveHomeUser.studentNumber,
    };
    let saved = false;
    let rejectFirst = true;
    let voted: number | undefined;
    const others = [82, 83].map(id => ({
      id,
      title: `다른 후보 ${id}`,
      description: '팀원 후보',
      proposerUserId: '202600002',
    }));
    const now = Date.now();
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
        HttpResponse.json({
          contents: [
            {
              ...list[0],
              title: '제안서',
              type: 'PROPOSAL',
              schedule: {
                opensAt: new Date(now - 60000).toISOString(),
                dueAt: new Date(now + 60000).toISOString(),
              },
            },
          ],
        }),
      ),
      http.get(`${API_BASE_URL}/api/v1/teams/7/topic-candidates`, () =>
        HttpResponse.json({
          contents: [...others, ...(saved ? [candidate] : [])].map(item => ({
            ...item,
            voteCount: voted === item.id ? 1 : 0,
            votedByMe: voted === item.id,
          })),
        }),
      ),
      http.post(
        `${API_BASE_URL}/api/v1/topic-candidates/:id/vote`,
        ({ params }) => {
          voted = Number(params.id);
          return HttpResponse.json(
            {
              id: 1,
              candidateId: voted,
              voterUserId: liveHomeUser.studentNumber,
            },
            { status: 201 },
          );
        },
      ),
      http.delete(`${API_BASE_URL}/api/v1/topic-candidates/:id/vote`, () => {
        voted = undefined;
        return new HttpResponse(null, { status: 204 });
      }),
      http.post(
        `${API_BASE_URL}/api/v1/teams/7/topic-candidates`,
        async ({ request }) => {
          expect(await request.json()).toEqual({
            title: candidate.title,
            description: candidate.description,
          });
          if (rejectFirst) {
            rejectFirst = false;
            return HttpResponse.json({}, { status: 403 });
          }
          saved = true;
          return HttpResponse.json(candidate, { status: 201 });
        },
      ),
    );
    const user = userEvent.setup();
    render(<StudentHomePage />, { wrapper: Wrapper });
    const add = await screen.findByRole('button', { name: '후보 추가' });
    await waitFor(() => expect(add).toBeEnabled());
    await user.click(add);
    await user.type(screen.getByLabelText('후보 제목'), candidate.title);
    await user.type(screen.getByLabelText('후보 설명'), candidate.description);
    await user.click(
      within(screen.getByRole('dialog', { name: '주제 후보 추가' })).getByRole(
        'button',
        { name: '후보 추가' },
      ),
    );
    expect(
      await within(
        screen.getByRole('dialog', { name: '주제 후보 추가' }),
      ).findByText('이 팀의 주제 보드에 접근할 수 없어요.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: '후보 제목' })).toHaveValue(
      candidate.title,
    );
    await user.click(
      within(screen.getByRole('dialog', { name: '주제 후보 추가' })).getByRole(
        'button',
        { name: '후보 추가' },
      ),
    );
    expect(
      await screen.findByRole('radio', { name: candidate.title }),
    ).toBeDisabled();
    expect(
      screen.queryByRole('dialog', { name: '주제 후보 추가' }),
    ).not.toBeInTheDocument();
    const first = screen.getByRole('radio', { name: '다른 후보 82' });
    const second = screen.getByRole('radio', { name: '다른 후보 83' });
    await waitFor(() => expect(first).toBeEnabled());
    await user.click(first);
    await waitFor(() => expect(first).toBeChecked());
    await waitFor(() => expect(second).toBeEnabled());
    await user.click(second);
    await waitFor(() => expect(second).toBeChecked());
    expect(first).not.toBeChecked();
    await waitFor(() => expect(second).toBeEnabled());
    await user.click(second);
    await waitFor(() => expect(second).not.toBeChecked());
  });
  it('구 dashboard 없이 히어로 탭과 서버 단계·제출 상태를 표시한다', async () => {
    const user = userEvent.setup();
    render(<StudentHomePage />, { wrapper: Wrapper });
    expect(await screen.findByText('공지 4')).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', {
        name: '중간보고서 진행 상태를 확인해 주세요.',
      }),
    ).toBeInTheDocument();
    expect(
      document.getElementById(`student-milestone-${list[0]!.id}`),
    ).toHaveTextContent('완료');
    expect(
      document.getElementById(`student-milestone-${list[1]!.id}`),
    ).toHaveTextContent('진행 중');
    expect(
      document.querySelectorAll(
        '[id^=student-milestone-] button[aria-expanded]',
      ),
    ).toHaveLength(2);
    // The mid-report document itself is still unsubmitted in this fixture,
    // so the feedback room (inline form or first-message button) stays hidden.
    expect(
      screen.queryByRole('textbox', { name: /대면 피드백 반영 내용/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '반영 방향 보내기' }),
    ).not.toBeInTheDocument();
    expect(
      queryClient.getQueryData(
        studentHomeKeys.submission('2', '7', list[1]!.id),
      ),
    ).toMatchObject({ status: 'REVISION_REQUESTED', currentVersion: 2 });
    const proposal = document.getElementById(
      `student-milestone-${list[0]!.id}`,
    )!;
    expect(proposal).toHaveTextContent('주제 후보 선택');
    expect(
      screen.queryByRole('heading', { name: '우리 팀 주제 후보' }),
    ).not.toBeInTheDocument();
    const trigger = proposal.querySelector('button[aria-expanded]')!;
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await user.click(trigger);
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByRole('heading', { name: '주제 후보 선택' }),
    ).toBeVisible();
    expect(screen.queryByText('제출 가능 여부')).not.toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: '회의록' }));
    expect(await screen.findByText('회의 4')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: '액션 플랜' }));
    expect(await screen.findByText('액션 4')).toBeInTheDocument();
    expect(screen.queryByText('액션 6')).not.toBeInTheDocument();
    expect(
      requests.some(
        path =>
          path.includes('/dashboard/') ||
          path.includes('/admin/') ||
          path.startsWith('/proposals/'),
      ),
    ).toBe(false);
  });
  it('목록 실패 시 공지 히어로를 유지하고 목록만 재시도한다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
        HttpResponse.json({}, { status: 403 }),
      ),
    );
    const user = userEvent.setup();
    render(<StudentHomePage />, { wrapper: Wrapper });
    expect(await screen.findByText('공지 4')).toBeInTheDocument();
    await user.click(
      await screen.findByRole('button', { name: '마일스톤 목록 다시 시도' }),
    );
    expect(
      requests.filter(path => path.endsWith('/announcements')),
    ).toHaveLength(1);
  });
  it('한 단계의 제출 실패를 미제출로 표시하지 않고 다른 단계는 유지한다', async () => {
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(String(list[1]!.id))}`,
        () => HttpResponse.json({}, { status: 403 }),
      ),
    );
    const user = userEvent.setup();
    render(<StudentHomePage />, { wrapper: Wrapper });
    await screen.findByRole('button', { name: '제출 상태 다시 시도' });
    expect(
      document.getElementById(`student-milestone-${list[0]!.id}`),
    ).toHaveTextContent('완료');
    expect(
      document.getElementById(`student-milestone-${list[1]!.id}`),
    ).toHaveTextContent('조회 실패');
    expect(
      document.getElementById(`student-milestone-${list[1]!.id}`),
    ).not.toHaveTextContent('미제출');
    server.resetHandlers();
    await user.click(
      screen.getByRole('button', { name: '제출 상태 다시 시도' }),
    );
    await waitFor(() =>
      expect(
        document.getElementById(`student-milestone-${list[1]!.id}`),
      ).toHaveTextContent('진행 중'),
    );
    expect(
      requests.filter(path => path === ENDPOINTS.STUDENT_MILESTONE.LIST('2')),
    ).toHaveLength(1);
  });
  it('다음 단계 시작 전에는 이전 단계가 미완료여도 기간 전으로 표시한다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
        HttpResponse.json({
          contents: list.map((item, index) => ({
            ...item,
            schedule: {
              opensAt:
                index === 0
                  ? '2026-09-01T09:00:00+09:00'
                  : '2099-09-23T09:00:00+09:00',
              dueAt: '2099-12-15T23:59:00+09:00',
            },
          })),
        }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(':id')}`,
        ({ params }) =>
          HttpResponse.json({
            id: 9000 + Number(params.id),
            milestoneId: Number(params.id),
            teamId: 7,
            status: 'NOT_SUBMITTED',
            currentVersion: 0,
            canSubmitNow: false,
            hasPendingReview: false,
          }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    const futureCardId = `student-milestone-${list[1]!.id}`;
    await waitFor(() =>
      expect(document.getElementById(futureCardId)).toHaveTextContent(
        '진행 전',
      ),
    );
    expect(document.getElementById(futureCardId)).not.toHaveTextContent(
      '이전 단계 완료 필요',
    );
    const futureCard = document.getElementById(futureCardId);
    if (!futureCard) throw new Error('미래 마일스톤 카드를 찾을 수 없습니다.');
    expect(
      within(futureCard).getByRole('button', { name: '작성하기' }),
    ).toBeDisabled();
  });

  it('진행 중 단계가 남으면 기존 히어로와 활성 CTA를 유지한다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
        HttpResponse.json({
          contents: list.map(item => ({
            ...item,
            type: 'GENERAL',
            status: 'PUBLISHED',
            schedule: { dueAt: '2099-01-01T00:00:00+09:00' },
          })),
        }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(':id')}`,
        ({ params }) =>
          HttpResponse.json({
            id: 9000 + Number(params.id),
            milestoneId: Number(params.id),
            teamId: 7,
            status: 'REVISION_REQUESTED',
            currentVersion: 1,
            canSubmitNow: Number(params.id) === list[0]!.id,
            hasPendingReview: true,
          }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });
    const button = await screen.findByRole('button', {
      name: '진행 단계 확인',
    });
    expect(
      screen.getByRole('heading', {
        name: '팀 프로젝트 진행 상태를 확인해 주세요.',
      }),
    ).toBeVisible();
    await waitFor(() =>
      expect(button).not.toHaveAttribute('aria-disabled', 'true'),
    );
    expect(
      document.getElementById(`student-milestone-${list[0]!.id}`),
    ).not.toHaveTextContent('이전 단계 완료 필요');
  });

  it('모든 단계가 마감되면 학기 종료 히어로와 기록 탭만 유지한다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
        HttpResponse.json({
          contents: list.map(item => ({
            ...item,
            type: 'GENERAL',
            status: 'CLOSED',
            schedule: { dueAt: '2020-01-01T00:00:00+09:00' },
          })),
        }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(':id')}`,
        ({ params }) =>
          HttpResponse.json({
            id: 9000 + Number(params.id),
            milestoneId: Number(params.id),
            teamId: 7,
            status: 'SUBMITTED',
            currentVersion: 1,
            canSubmitNow: false,
            hasPendingReview: false,
          }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    expect(
      await screen.findByRole('heading', {
        name: '한 학기 동안 수고 많으셨습니다.',
      }),
    ).toBeVisible();
    expect(
      screen.getByText(
        '모든 팀 프로젝트 일정이 마감되었습니다. 아래에서 제출 결과와 활동 기록을 확인할 수 있어요.',
      ),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: '진행 단계 확인' }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: '공지사항' })).toBeVisible();
    expect(screen.getByRole('tab', { name: '회의록' })).toBeVisible();
    expect(screen.getByRole('tab', { name: '액션 플랜' })).toBeVisible();
  });
  it.each([
    {
      name: '평가 기간 중',
      now: '2026-09-17T12:00:00+09:00',
      configuredEvaluationWindow: true,
      milestoneStatus: 'PUBLISHED',
      presentationStatus: '진행 중',
      presentationCanSubmit: false,
    },
    {
      name: '평가 기간 중 제출 재개방',
      now: '2026-09-17T12:00:00+09:00',
      configuredEvaluationWindow: true,
      milestoneStatus: 'PUBLISHED',
      presentationStatus: '진행 중',
      presentationCanSubmit: true,
    },
    {
      name: '평가 마감 시각',
      now: '2026-09-18T00:00:00+09:00',
      configuredEvaluationWindow: true,
      milestoneStatus: 'PUBLISHED',
      presentationStatus: '완료',
      presentationCanSubmit: false,
    },
    {
      name: '평가 마감 후 제출 재개방',
      now: '2026-09-18T00:00:00+09:00',
      configuredEvaluationWindow: true,
      milestoneStatus: 'PUBLISHED',
      presentationStatus: '완료',
      presentationCanSubmit: true,
    },
    {
      name: '평가 시작 전 서버 마감',
      now: '2026-09-12T00:00:00+09:00',
      configuredEvaluationWindow: true,
      milestoneStatus: 'CLOSED',
      presentationStatus: '완료',
      presentationCanSubmit: false,
    },
    {
      name: '평가 일정 없이 서버 마감',
      now: '2026-09-18T00:00:00+09:00',
      configuredEvaluationWindow: false,
      milestoneStatus: 'CLOSED',
      presentationStatus: '완료',
      presentationCanSubmit: false,
    },
  ])(
    '발표 $name에는 제출 완료 처리 없이 최종보고서를 독립적으로 연다',
    async ({
      now,
      configuredEvaluationWindow,
      milestoneStatus,
      presentationStatus,
      presentationCanSubmit,
    }) => {
      vi.spyOn(Date, 'now').mockReturnValue(Date.parse(now));
      const presentation = {
        ...studentMilestoneFixtures(2)[2]!,
        status: milestoneStatus,
        schedule: configuredEvaluationWindow
          ? {
              dueAt: '2026-09-10T23:59:00+09:00',
              evaluationOpensAt: '2026-09-15T00:00:00+09:00',
              evaluationClosesAt: '2026-09-18T00:00:00+09:00',
            }
          : {
              opensAt: '2026-09-01T00:00:00+09:00',
              dueAt: '2026-09-10T23:59:00+09:00',
            },
      };
      const finalReport = {
        ...studentMilestoneFixtures(2)[3]!,
        schedule: {
          opensAt: '2026-09-01T00:00:00+09:00',
          dueAt: '2026-10-01T23:59:00+09:00',
        },
      };
      server.use(
        http.get(
          `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`,
          () => HttpResponse.json({ contents: [presentation, finalReport] }),
        ),
        http.get(
          `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(':id')}`,
          ({ params }) =>
            HttpResponse.json({
              id: 9000 + Number(params.id),
              milestoneId: Number(params.id),
              teamId: 7,
              status:
                Number(params.id) === presentation.id
                  ? 'SUBMITTED'
                  : 'NOT_SUBMITTED',
              currentVersion: Number(params.id) === presentation.id ? 1 : 0,
              canSubmitNow:
                Number(params.id) === presentation.id
                  ? presentationCanSubmit
                  : true,
              hasPendingReview: false,
            }),
        ),
        http.get(
          `${API_BASE_URL}${ENDPOINTS.SUBMISSION.MILESTONE_PRESENTATIONS(String(presentation.id))}`,
          () => HttpResponse.json({ contents: [] }),
        ),
        http.get(
          `${API_BASE_URL}${ENDPOINTS.SUBMISSION.DETAIL(String(9000 + presentation.id))}`,
          () =>
            HttpResponse.json({
              id: 9000 + presentation.id,
              milestoneId: presentation.id,
              teamId: 7,
              status: 'SUBMITTED',
              currentVersion: 1,
              canSubmitNow: presentationCanSubmit,
              hasPendingReview: false,
            }),
        ),
        http.get(
          `${API_BASE_URL}${ENDPOINTS.SUBMISSION.VERSIONS(String(9000 + presentation.id))}`,
          () => HttpResponse.json({ contents: [] }),
        ),
        http.get(
          `${API_BASE_URL}/api/v1/sections/2/milestones/${presentation.id}/required-artifacts`,
          () =>
            HttpResponse.json({
              contents: [
                {
                  id: 101,
                  type: 'FILE',
                  label: '발표 자료 PDF',
                  required: true,
                  allowedExtensions: ['pdf'],
                  maxFileSizeMb: 20,
                },
              ],
            }),
        ),
        http.get(
          `${API_BASE_URL}${ENDPOINTS.SUBMISSION.DETAIL(String(9000 + finalReport.id))}`,
          () =>
            HttpResponse.json({
              id: 9000 + finalReport.id,
              milestoneId: finalReport.id,
              teamId: 7,
              status: 'NOT_SUBMITTED',
              currentVersion: 0,
              canSubmitNow: true,
              hasPendingReview: false,
            }),
        ),
        http.get(
          `${API_BASE_URL}${ENDPOINTS.SUBMISSION.VERSIONS(String(9000 + finalReport.id))}`,
          () => HttpResponse.json({ contents: [] }),
        ),
      );

      render(<StudentHomePage />, { wrapper: Wrapper });

      const presentationCardId = `student-milestone-${presentation.id}`;
      const finalReportCardId = `student-milestone-${finalReport.id}`;
      await waitFor(() =>
        expect(document.getElementById(presentationCardId)).toHaveTextContent(
          presentationStatus,
        ),
      );
      const presentationCard = document.getElementById(presentationCardId)!;
      const finalReportCard = document.getElementById(finalReportCardId)!;
      if (configuredEvaluationWindow) {
        expect(presentationCard).toHaveTextContent('평가 기간 :');
      }
      const presentationTrigger = presentationCard.querySelector(
        'button[aria-expanded]',
      );
      const finalReportTrigger = finalReportCard.querySelector(
        'button[aria-expanded]',
      );
      if (presentationStatus === '진행 중') {
        await waitFor(() =>
          expect(presentationTrigger).toHaveAttribute('aria-expanded', 'true'),
        );
        expect(finalReportTrigger).toHaveAttribute('aria-expanded', 'false');
        expect(
          screen.getByRole('heading', {
            name: '발표 진행 상태를 확인해 주세요.',
          }),
        ).toBeVisible();
      } else {
        await waitFor(() =>
          expect(finalReportTrigger).toHaveAttribute('aria-expanded', 'true'),
        );
        expect(presentationTrigger).toHaveAttribute('aria-expanded', 'false');
        expect(
          screen.getByRole('heading', {
            name: '최종보고서 진행 상태를 확인해 주세요.',
          }),
        ).toBeVisible();
        if (presentationCanSubmit) {
          expect(presentationCard).toHaveTextContent('발표 자료 재제출 가능');
        }
      }
      if (configuredEvaluationWindow) {
        expect(presentationCard).toHaveTextContent('발표 평가');
        expect(presentationCard).toHaveTextContent('내 발표 자료');
        expect(presentationCard).toHaveTextContent('v1 제출됨');
        expect(
          within(presentationCard).getByRole('button', {
            name: presentationCanSubmit ? '파일 재제출' : '제출 내역',
          }),
        ).toBeEnabled();
        expect(presentationCard).not.toHaveTextContent('발표 순서');
        await userEvent.click(
          within(presentationCard).getByRole('button', {
            name: presentationCanSubmit ? '파일 재제출' : '제출 내역',
          }),
        );
        const dialog = await screen.findByRole('dialog', {
          name: '발표 자료 제출',
        });
        expect(dialog).toBeVisible();
        const uploadAction = await within(dialog).findByRole('button', {
          name: '파일 재제출',
        });
        if (presentationCanSubmit) {
          expect(uploadAction).toBeEnabled();
        } else {
          expect(screen.getByText('지금은 제출할 수 없어요.')).toBeVisible();
          expect(uploadAction).toBeDisabled();
        }
      } else {
        expect(presentationCard).toHaveTextContent('발표 자료 제출');
        expect(presentationCard).not.toHaveTextContent('평가 기간');
      }
      await waitFor(() => {
        const finalReportCard = document.getElementById(finalReportCardId);
        expect(finalReportCard).toHaveTextContent('진행 중');
        expect(finalReportCard).not.toHaveTextContent('이전 단계 완료 필요');
      });
      expect(
        within(document.getElementById(presentationCardId)!).queryByRole(
          'button',
          { name: /완료/ },
        ),
      ).not.toBeInTheDocument();
      expect(
        requestLog.some(
          request =>
            request.method === 'PATCH' &&
            /\/submissions\/\d+\/complete$/.test(request.path),
        ),
      ).toBe(false);
    },
  );

  it('제출 응답의 팀이 맞지 않으면 발표 재제출 동작을 노출하지 않는다', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(
      Date.parse('2026-09-17T12:00:00+09:00'),
    );
    const presentation = {
      ...studentMilestoneFixtures(2)[2]!,
      schedule: {
        dueAt: '2026-09-10T23:59:00+09:00',
        evaluationOpensAt: '2026-09-15T00:00:00+09:00',
        evaluationClosesAt: '2026-09-18T00:00:00+09:00',
      },
    };
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
        HttpResponse.json({ contents: [presentation] }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(':id')}`,
        () =>
          HttpResponse.json({
            id: 9000 + presentation.id,
            milestoneId: presentation.id,
            teamId: 999,
            status: 'SUBMITTED',
            currentVersion: 1,
            canSubmitNow: true,
            hasPendingReview: false,
          }),
      ),
    );

    render(<StudentHomePage />, { wrapper: Wrapper });

    const card = await waitFor(() => {
      const current = document.getElementById(
        `student-milestone-${presentation.id}`,
      );
      expect(current).toHaveTextContent('제출 상태 조회 실패');
      return current!;
    });
    expect(
      within(card).queryByRole('button', { name: /파일 (재)?제출/ }),
    ).not.toBeInTheDocument();
  });

  it('발표 자료가 미제출이고 제출 권한이 닫혀 있으면 빈 제출 내역 버튼을 숨긴다', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(
      Date.parse('2026-09-17T12:00:00+09:00'),
    );
    const presentation = {
      ...studentMilestoneFixtures(2)[2]!,
      schedule: {
        dueAt: '2026-09-10T23:59:00+09:00',
        evaluationOpensAt: '2026-09-15T00:00:00+09:00',
        evaluationClosesAt: '2026-09-18T00:00:00+09:00',
      },
    };
    const submissionId = 9000 + presentation.id;
    const submission = {
      id: submissionId,
      milestoneId: presentation.id,
      teamId: 7,
      status: 'NOT_SUBMITTED',
      currentVersion: 0,
      canSubmitNow: false,
      hasPendingReview: false,
    };
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
        HttpResponse.json({ contents: [presentation] }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(':id')}`,
        () => HttpResponse.json(submission),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.SUBMISSION.DETAIL(String(submissionId))}`,
        () => HttpResponse.json(submission),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.SUBMISSION.VERSIONS(String(submissionId))}`,
        () => HttpResponse.json({ contents: [] }),
      ),
    );

    render(<StudentHomePage />, { wrapper: Wrapper });

    const card = await waitFor(() => {
      const current = document.getElementById(
        `student-milestone-${presentation.id}`,
      );
      expect(current).toHaveTextContent('미제출 · 현재 제출 불가');
      return current!;
    });
    expect(
      within(card).queryByRole('button', { name: '제출 내역' }),
    ).not.toBeInTheDocument();
  });

  it('빈 목록은 조회 실패와 구분한다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
        HttpResponse.json({ contents: [] }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });
    expect(
      await screen.findByText('등록된 마일스톤이 없어요.'),
    ).toBeInTheDocument();
    expect(requests.some(path => path.endsWith('/my-team-submission'))).toBe(
      false,
    );
  });
});

const peerMilestone = {
  ...list[1]!,
  id: 2313,
  title: '개인 상호평가',
  type: 'PEER_EVALUATION',
  weekNumber: 10,
};
function servePeerEvaluation(
  myResponse: Record<string, unknown> | null = null,
) {
  server.use(
    http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
      HttpResponse.json({ contents: [list[0], peerMilestone] }),
    ),
    http.get(`${API_BASE_URL}${ENDPOINTS.EVALUATION.CONTEXT('2')}`, () =>
      HttpResponse.json({
        presentationMilestoneId: null,
        peerEvaluationFormId: '1',
      }),
    ),
    http.get(`${API_BASE_URL}${ENDPOINTS.EVALUATION.PEER_TARGETS('1')}`, () =>
      HttpResponse.json({
        formId: 1,
        title: '개인 상호평가',
        windowState: 'OPEN',
        windowMessage: '',
        targets: [{ userId: '202600003', name: '팀원', role: '개발' }],
        myResponse,
      }),
    ),
  );
}

describe('학생 홈의 개인 상호평가 연결', () => {
  it('팀 문서 제출 상태를 조회하지 않고 내 상호평가 작성 화면으로 이동한다', async () => {
    servePeerEvaluation();
    render(<StudentHomePage />, { wrapper: Wrapper });
    const user = userEvent.setup();
    const button = await screen.findByRole('button', { name: '상호평가 작성' });
    const card = button.closest('#student-milestone-2313')! as HTMLElement;
    expect(within(card).getByText('진행 중')).toBeInTheDocument();
    await waitFor(() =>
      expect(requests).not.toContain(
        ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION('2313'),
      ),
    );
    await user.click(button);
    await waitFor(() =>
      expect(navigationHistory.location.pathname).toBe('/student/peer-review'),
    );
  });

  it.each([
    ['DRAFT', '진행 중', '이어 작성'],
    ['SUBMITTED', '완료', '제출 내역 보기'],
  ])(
    '내 응답 %s를 새 조회에서도 홈에 복원한다',
    async (status, label, action) => {
      servePeerEvaluation({
        id: 11,
        status,
        selfContribution: null,
        projectReviewComment: null,
        answers: [],
        updatedAt: '2026-09-09T10:00:00',
        submittedAt: status === 'SUBMITTED' ? '2026-09-09T10:00:00' : null,
      });
      render(<StudentHomePage />, { wrapper: Wrapper });
      const button = await screen.findByRole('button', { name: action });
      const card = button.closest('#student-milestone-2313')! as HTMLElement;
      expect(within(card).getByText(label)).toBeInTheDocument();
      expect(requests).not.toContain(
        ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION('2313'),
      );
    },
  );

  it('상호평가 조회가 실패해도 다른 마일스톤은 표시하고 실패한 상태를 재조회한다', async () => {
    let shouldFailPeerTargets = true;
    servePeerEvaluation();
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.EVALUATION.PEER_TARGETS('1')}`,
        () =>
          shouldFailPeerTargets
            ? HttpResponse.json({ code: 'FORBIDDEN' }, { status: 403 })
            : HttpResponse.json({
                formId: 1,
                title: '개인 상호평가',
                windowState: 'OPEN',
                windowMessage: '',
                targets: [{ userId: '202600003', name: '팀원', role: '개발' }],
                myResponse: null,
              }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });
    const retry = await screen.findByRole('button', {
      name: '상호평가 상태 다시 시도',
    });
    expect(screen.getByText('조회 실패')).toBeInTheDocument();
    expect(screen.getByText(list[0]!.title)).toBeInTheDocument();
    shouldFailPeerTargets = false;
    await userEvent.setup().click(retry);
    expect(
      await screen.findByRole('button', { name: '상호평가 작성' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('조회 실패')).not.toBeInTheDocument();
  });

  it('현재 평가 폼의 제출 완료를 여러 마일스톤 전체에 표시하지 않는다', async () => {
    servePeerEvaluation({
      id: 11,
      status: 'SUBMITTED',
      selfContribution: null,
      projectReviewComment: null,
      answers: [],
      updatedAt: '2026-09-09T10:00:00',
      submittedAt: '2026-09-09T10:00:00',
    });
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.LIST('2')}`, () =>
        HttpResponse.json({
          contents: [
            peerMilestone,
            {
              ...peerMilestone,
              id: 2314,
              weekNumber: 11,
              title: '추가 상호평가',
            },
          ],
        }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });
    await waitFor(() =>
      expect(screen.getAllByText('상태 확인 필요')).toHaveLength(2),
    );
    expect(screen.queryByText('이전 단계 완료 필요')).not.toBeInTheDocument();
    expect(screen.queryByText('제출 완료')).not.toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: '상호평가 확인' }),
    ).toHaveLength(2);
  });
});

function teamProposalFixture(): ProjectProposalResponse {
  return {
    sectionVersions: { TOPIC: 0, DATA: 0, SCREEN: 0, TEAM_OPERATION: 0 },
    id: 21,
    teamId: 7,
    title: '서버 프로젝트',
    description: '도서 대출을 관리한다',
    goal: '팀 목표',
    dataConfiguration: [],
    screenConfiguration: [],
    projectSchedule: null,
    repositoryUrl: null,
    externalLinks: null,
    proposalCompletedAt: null,
    teamOperation: {
      id: 7,
      name: '테스트 팀',
      kickoffRule: '매주 회고',
      meetingSchedule: '금요일',
      members: [
        {
          id: 1,
          studentNumber: liveHomeUser.studentNumber,
          name: liveHomeUser.name,
          isLeader: true,
          projectRole: '개발',
        },
      ],
    },
  };
}

function proposalDraftSubmissionHandler() {
  return http.get(
    `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(String(list[0]!.id))}`,
    () =>
      HttpResponse.json({
        id: 9000 + list[0]!.id,
        milestoneId: list[0]!.id,
        teamId: 7,
        status: 'NOT_SUBMITTED',
        currentVersion: 0,
        canSubmitNow: true,
        hasPendingReview: false,
      }),
  );
}

function proposalSectionsHandler(
  contents: {
    assigneeUserId?: string | null;
    completed: boolean;
    completedAt?: string | null;
    section: string;
  }[] = [
    { section: 'TOPIC', completed: true, completedAt: '2026-09-10T10:00:00' },
    { section: 'DATA', completed: false, assigneeUserId: '20260001' },
    { section: 'SCREEN', completed: false },
    { section: 'TEAM_OPERATION', completed: false },
  ],
) {
  return http.get(
    `${API_BASE_URL}${ENDPOINTS.PROJECT_PROPOSAL.SECTIONS(21)}`,
    () =>
      HttpResponse.json({
        allCompleted: contents.every(item => item.completed),
        contents: contents.map(item => ({
          assigneeName: null,
          assigneeUserId: item.assigneeUserId ?? null,
          completed: item.completed,
          completedAt: item.completedAt ?? null,
          section: item.section,
        })),
      }),
  );
}

describe('제안서 작성 영역 상태와 팀장 제출', () => {
  beforeEach(() => server.use(proposalDraftSubmissionHandler()));

  it('작성 영역 상태를 서버 값으로 채운다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        HttpResponse.json(teamProposalFixture()),
      ),
      proposalSectionsHandler(),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    const area = async (label: RegExp, href: string) => {
      const links = await screen.findAllByRole('link', { name: label });
      const link = links.find(item => item.getAttribute('href') === href);
      if (!link) throw new Error(`${href} 링크를 찾을 수 없습니다.`);
      return link;
    };
    expect(
      await area(/주제/, '/student/editor/proposal/topic'),
    ).toHaveTextContent('작성 완료');
    expect(
      await area(/데이터 구성/, '/student/editor/proposal/data-composition'),
    ).toHaveTextContent('작성 중');
    expect(
      await area(/화면 구성/, '/student/editor/proposal/screen-composition'),
    ).toHaveTextContent('작성 전');
    expect(
      screen.queryByRole('link', { name: /팀 정보/ }),
    ).not.toBeInTheDocument();
  });

  it('제출한 제안서는 작성·제출 버튼을 남기지 않는다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        HttpResponse.json({
          ...teamProposalFixture(),
          proposalCompletedAt: '2026-09-12T10:00:00',
        }),
      ),
      proposalSectionsHandler([
        { section: 'TOPIC', completed: true },
        { section: 'DATA', completed: true },
        { section: 'SCREEN', completed: true },
        { section: 'TEAM_OPERATION', completed: true },
      ]),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    const card = (
      await screen.findAllByText(/제출 완료 · 피드백 대기 중/)
    )[0]!.closest('article');
    if (!card) throw new Error('제안서 마일스톤 카드를 찾을 수 없습니다.');
    expect(
      within(card).queryByRole('button', { name: '작성하기' }),
    ).not.toBeInTheDocument();
    expect(
      within(card).queryByRole('button', { name: '제출하기' }),
    ).not.toBeInTheDocument();
  });

  it('다른 제안서의 피드백은 현재 제안서 대기 상태와 대화 영역을 열지 않는다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        HttpResponse.json({
          ...teamProposalFixture(),
          proposalCompletedAt: '2026-09-12T10:00:00',
        }),
      ),
      proposalSectionsHandler([
        { section: 'TOPIC', completed: true },
        { section: 'DATA', completed: true },
        { section: 'SCREEN', completed: true },
        { section: 'TEAM_OPERATION', completed: true },
      ]),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.TEAM_MESSAGE.BY_TEAM('7')}`,
        ({ request }) => {
          const relatedType = new URL(request.url).searchParams.get(
            'relatedType',
          );
          const contents =
            relatedType === 'PROPOSAL'
              ? [
                  {
                    id: 900,
                    threadId: 70,
                    senderId: 'test-professor',
                    relatedType: 'PROPOSAL',
                    relatedId: 20,
                    message: '다른 제안서 피드백',
                    createdAt: '2026-09-11T10:00:00',
                    important: false,
                    read: true,
                  },
                ]
              : [];
          return HttpResponse.json({
            contents,
            pageable: {
              page: 0,
              size: 100,
              totalElements: contents.length,
              totalPages: contents.length ? 1 : 0,
              isEnd: true,
            },
          });
        },
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    expect(
      (await screen.findAllByText(/제출 완료 · 피드백 대기 중/)).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText('다른 제안서 피드백')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('textbox', { name: /피드백 반영 답변/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('이전 단계 완료 필요')).not.toBeInTheDocument();
  });

  it('피드백 반영 재제출이 완료된 제안서는 대기 상태로 돌아가지 않는다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        HttpResponse.json({
          ...teamProposalFixture(),
          proposalCompletedAt: '2026-09-12T10:00:00',
        }),
      ),
      proposalSectionsHandler([
        { section: 'TOPIC', completed: true },
        { section: 'DATA', completed: true },
        { section: 'SCREEN', completed: true },
        { section: 'TEAM_OPERATION', completed: true },
      ]),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(String(list[0]!.id))}`,
        () =>
          HttpResponse.json({
            id: 9000 + list[0]!.id,
            milestoneId: list[0]!.id,
            teamId: 7,
            status: 'COMPLETED',
            currentVersion: 2,
            canSubmitNow: false,
            hasPendingReview: false,
            completedAt: '2026-09-12T10:00:00',
          }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.TEAM_MESSAGE.BY_TEAM('7')}`,
        ({ request }) => {
          const relatedType = new URL(request.url).searchParams.get(
            'relatedType',
          );
          const contents =
            relatedType === 'PROPOSAL'
              ? [
                  {
                    id: 901,
                    threadId: 70,
                    senderId: 'test-professor',
                    relatedType: 'PROPOSAL',
                    relatedId: 21,
                    message: '제안서 내용을 보완해 주세요.',
                    createdAt: '2026-09-11T10:00:00',
                    important: false,
                    read: true,
                  },
                  {
                    id: 902,
                    threadId: 70,
                    senderId: liveHomeUser.studentNumber,
                    relatedType: 'PROPOSAL',
                    relatedId: 21,
                    message: '보완 내용을 반영했습니다.',
                    createdAt: '2026-09-11T11:00:00',
                    important: false,
                    read: true,
                  },
                ]
              : [];
          return HttpResponse.json({
            contents,
            pageable: {
              page: 0,
              size: 100,
              totalElements: contents.length,
              totalPages: contents.length ? 1 : 0,
              isEnd: true,
            },
          });
        },
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    expect(
      await screen.findByText('피드백 반영 및 재제출 완료'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/피드백 대기 중/)).not.toBeInTheDocument();
    const midReportCard = screen.getByText('중간보고서').closest('article');
    if (!midReportCard) throw new Error('중간 점검 카드를 찾을 수 없습니다.');
    expect(
      within(midReportCard).queryByText('이전 단계 완료 필요'),
    ).not.toBeInTheDocument();
  });

  it('작성 영역 상태 조회가 실패하면 실패 문구를 보여준다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        HttpResponse.json(teamProposalFixture()),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.PROJECT_PROPOSAL.SECTIONS(21)}`,
        () => HttpResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    expect(
      await screen.findAllByText('상태를 불러오지 못했어요.'),
    ).toHaveLength(4);
  });

  it('모든 영역이 완료되면 팀장에게 제출하기를 보여주고 제출한다', async () => {
    const completed = [
      { section: 'TOPIC', completed: true },
      { section: 'DATA', completed: true },
      { section: 'SCREEN', completed: true },
      { section: 'TEAM_OPERATION', completed: true },
    ];
    const submit = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        HttpResponse.json(teamProposalFixture()),
      ),
      proposalSectionsHandler(completed),
      http.get(`${API_BASE_URL}${ENDPOINTS.EDIT_LOCKS.ROOT}`, () =>
        HttpResponse.json({ locked: false }),
      ),
      http.patch(
        `${API_BASE_URL}${ENDPOINTS.PROJECT_PROPOSAL.COMPLETE(21)}`,
        submit,
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    await userEvent.click(
      await screen.findByRole('button', { name: '제출하기' }),
    );

    await waitFor(() => expect(submit).toHaveBeenCalled());
  });

  it('팀장이 아니면 제출하기 대신 작성하기를 보여준다', async () => {
    const completed = [
      { section: 'TOPIC', completed: true },
      { section: 'DATA', completed: true },
      { section: 'SCREEN', completed: true },
      { section: 'TEAM_OPERATION', completed: true },
    ];
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.TEAM.KICKOFF('7')}`, () =>
        HttpResponse.json({
          ...liveHomeTeam,
          members: liveHomeTeam.members.map(member => ({
            ...member,
            isLeader: false,
          })),
        }),
      ),
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        HttpResponse.json(teamProposalFixture()),
      ),
      proposalSectionsHandler(completed),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    expect(
      (await screen.findAllByRole('button', { name: '작성하기' })).length,
    ).toBeGreaterThan(0);
    expect(screen.getByText('팀장이 제출할 수 있어요.')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '제출하기' }),
    ).not.toBeInTheDocument();
  });

  it('필수 입력이 비어 있으면 제출 대신 채워야 할 항목을 알린다', async () => {
    const completed = [
      { section: 'TOPIC', completed: true },
      { section: 'DATA', completed: true },
      { section: 'SCREEN', completed: true },
      { section: 'TEAM_OPERATION', completed: true },
    ];
    const submit = vi.fn(() => new HttpResponse(null, { status: 204 }));
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
        HttpResponse.json({ ...teamProposalFixture(), goal: '   ' }),
      ),
      proposalSectionsHandler(completed),
      http.patch(
        `${API_BASE_URL}${ENDPOINTS.PROJECT_PROPOSAL.COMPLETE(21)}`,
        submit,
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    await userEvent.click(
      await screen.findByRole('button', { name: '제출하기' }),
    );

    expect(
      await screen.findByText(
        '프로젝트 목표를 채워야 제출할 수 있어요. 주제 영역에서 입력해 주세요.',
      ),
    ).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
  });
});

describe('중간보고서 작성 영역 상태와 팀장 제출', () => {
  it('피드백 요청 없이 제출 완료된 보고서는 교수자 확인 완료로 오인하지 않는다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.CURRENT}`, () =>
        HttpResponse.json({
          ...midReportFixture(undefined, 'SUBMITTED'),
          submittedAt: '2026-09-12T10:00:00',
          submittedBy: liveHomeUser.studentNumber,
          revision: null,
        }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(String(list[1]!.id))}`,
        () =>
          HttpResponse.json({
            id: 9000 + list[1]!.id,
            milestoneId: list[1]!.id,
            teamId: 7,
            status: 'COMPLETED',
            currentVersion: 1,
            canSubmitNow: false,
            hasPendingReview: false,
            completedAt: '2026-09-12T10:00:00',
          }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    const midReportCard = (
      await screen.findAllByText('중간보고서')
    )[0]!.closest('article');
    if (!midReportCard) throw new Error('중간 점검 카드를 찾을 수 없습니다.');
    await waitFor(() =>
      expect(
        within(midReportCard).getByRole('img', { name: '완료' }),
      ).toBeInTheDocument(),
    );
    expect(
      within(midReportCard).queryByText('교수자 최종 확인 완료'),
    ).not.toBeInTheDocument();
  });

  it('중간보고서를 재제출해도 교수자 확인 전에는 완료로 표시하지 않는다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.CURRENT}`, () =>
        HttpResponse.json({
          ...midReportFixture(undefined, 'SUBMITTED'),
          submittedAt: '2026-09-12T10:00:00',
          submittedBy: liveHomeUser.studentNumber,
          revision: {
            affectedBlockKeys: [],
            changedBlockKeys: [],
            requestedAt: '2026-09-11T10:00:00',
            resubmittedAt: '2026-09-12T10:00:00',
            completedAt: null,
            completedBy: null,
          },
        }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(String(list[1]!.id))}`,
        () =>
          HttpResponse.json({
            id: 9000 + list[1]!.id,
            milestoneId: list[1]!.id,
            teamId: 7,
            status: 'COMPLETED',
            currentVersion: 2,
            canSubmitNow: false,
            hasPendingReview: false,
            completedAt: '2026-09-12T10:00:00',
          }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    expect(
      await screen.findByText('피드백 반영 제출 완료 · 교수자 최종 확인 대기'),
    ).toBeInTheDocument();
    expect(screen.queryByText('교수자 최종 확인 완료')).not.toBeInTheDocument();
    expect(
      screen.queryByText(/반영 방향을 보내 주세요/),
    ).not.toBeInTheDocument();
  });

  it('교수자 최종 확인 시각이 오면 학생에게 확인 완료를 표시한다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.CURRENT}`, () =>
        HttpResponse.json({
          ...midReportFixture(undefined, 'SUBMITTED'),
          submittedAt: '2026-09-12T10:00:00',
          submittedBy: liveHomeUser.studentNumber,
          revision: {
            affectedBlockKeys: [],
            changedBlockKeys: [],
            requestedAt: '2026-09-11T10:00:00',
            resubmittedAt: '2026-09-12T10:00:00',
            completedAt: '2026-09-13T10:00:00',
            completedBy: 'test-professor',
          },
        }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.STUDENT_MILESTONE.MY_TEAM_SUBMISSION(String(list[1]!.id))}`,
        () =>
          HttpResponse.json({
            id: 9000 + list[1]!.id,
            milestoneId: list[1]!.id,
            teamId: 7,
            status: 'NOT_SUBMITTED',
            currentVersion: 0,
            canSubmitNow: false,
            hasPendingReview: false,
          }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    expect(
      await screen.findByText('교수자 최종 확인 완료'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('피드백 반영 제출 완료 · 교수자 최종 확인 대기'),
    ).not.toBeInTheDocument();
  });

  it('블록 상태를 작성 영역 상태로 보여준다', async () => {
    render(<StudentHomePage />, { wrapper: Wrapper });

    expect(await screen.findByText('미제출')).toBeVisible();
    const links = await screen.findAllByRole('link', { name: /주제/ });
    const topic = links.find(
      item => item.getAttribute('href') === '/student/editor/mid-review/topic',
    );
    expect(topic).toHaveTextContent('작성 완료');
    expect(
      screen.getByRole('link', { name: /화면 GUI 설계/ }),
    ).toHaveTextContent('작성 중');
    expect(screen.getByRole('link', { name: /엔진부 설계/ })).toHaveTextContent(
      '작성 전',
    );
  });

  it('GUI 카드의 상세 누락 내용은 마일스톤 푸터에 노출하지 않는다', async () => {
    const completed = [
      { key: 'topic', status: 'COMPLETED' },
      { key: 'gui-design', status: 'COMPLETED' },
      { key: 'engine-design', status: 'COMPLETED' },
      { key: 'project-plan', status: 'COMPLETED' },
    ];
    const report = midReportFixture(completed);
    const guiBlock = report.blocks.find(block => block.key === 'gui-design');
    if (!guiBlock) throw new Error('GUI 작성 영역을 찾을 수 없습니다.');
    guiBlock.fields[0]!.value = JSON.stringify([
      { id: 'home', name: '홈', description: '홈 화면입니다.' },
      { id: 'detail', name: '상세', description: '  ' },
    ]);
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.CURRENT}`, () =>
        HttpResponse.json(report),
      ),
    );

    render(<StudentHomePage />, { wrapper: Wrapper });

    await waitFor(() =>
      expect(
        screen.getByRole('link', { name: /화면 GUI 설계/ }),
      ).toHaveTextContent('작성 완료'),
    );
    const card = document.getElementById(`student-milestone-${list[1]!.id}`);
    if (!card) throw new Error('중간보고서 마일스톤 카드를 찾을 수 없습니다.');
    expect(within(card).getByText('미제출')).toBeVisible();
    expect(card).not.toHaveTextContent('화면 GUI 영역을 확인해 주세요.');
    expect(card).not.toHaveTextContent('화면 2: 설명');
  });

  it('모든 블록이 완료되면 팀장에게 제출하기를 보여주고 제출한다', async () => {
    const submit = vi.fn(() => HttpResponse.json(midReportFixture()));
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.CURRENT}`, () =>
        HttpResponse.json(
          midReportFixture([
            { key: 'topic', status: 'COMPLETED' },
            { key: 'gui-design', status: 'COMPLETED' },
            { key: 'engine-design', status: 'COMPLETED' },
            { key: 'project-plan', status: 'COMPLETED' },
          ]),
        ),
      ),
      http.post(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.SUBMIT('701')}`, submit),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    await userEvent.click(
      await screen.findByRole('button', { name: '제출하기' }),
    );

    await waitFor(() => expect(submit).toHaveBeenCalled());
  });

  it('제출 직전 최신 버전을 조회하고 잠금 확인 중에는 중복 제출을 막는다', async () => {
    let version = 3;
    let lockReads = 0;
    const posts: unknown[] = [];
    let releaseLocks!: () => void;
    const locksPending = new Promise<void>(resolve => {
      releaseLocks = resolve;
    });
    const completed = [
      'topic',
      'gui-design',
      'engine-design',
      'project-plan',
    ].map(key => ({ key, status: 'COMPLETED' }));
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.CURRENT}`, () =>
        HttpResponse.json({ ...midReportFixture(completed), version }),
      ),
      http.get(`${API_BASE_URL}${ENDPOINTS.EDIT_LOCKS.ROOT}`, async () => {
        lockReads++;
        await locksPending;
        return HttpResponse.json({ locked: false });
      }),
      http.post(
        `${API_BASE_URL}${ENDPOINTS.MID_REPORT.SUBMIT('701')}`,
        async ({ request }) => {
          posts.push(await request.json());
          return HttpResponse.json({
            ...midReportFixture(completed, 'SUBMITTED'),
            version: 8,
          });
        },
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });
    const button = await screen.findByRole('button', { name: '제출하기' });
    await waitFor(() => expect(button).toBeEnabled());
    version = 7;
    const user = userEvent.setup();
    await user.click(button);
    await waitFor(() => expect(lockReads).toBe(4));
    expect(button).toBeDisabled();
    await user.click(button);
    expect(posts).toEqual([]);
    releaseLocks();
    await waitFor(() => expect(posts).toEqual([{ version: 7 }]));
    await waitFor(() =>
      expect(
        screen.queryByRole('button', { name: '제출하기' }),
      ).not.toBeInTheDocument(),
    );
  });

  it('다른 팀원이 영역을 편집 중이면 제출 요청을 보내지 않는다', async () => {
    const submit = vi.fn(() => HttpResponse.json(midReportFixture()));
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.CURRENT}`, () =>
        HttpResponse.json(
          midReportFixture([
            { key: 'topic', status: 'COMPLETED' },
            { key: 'gui-design', status: 'COMPLETED' },
            { key: 'engine-design', status: 'COMPLETED' },
            { key: 'project-plan', status: 'COMPLETED' },
          ]),
        ),
      ),
      http.get(`${API_BASE_URL}${ENDPOINTS.EDIT_LOCKS.ROOT}`, ({ request }) =>
        HttpResponse.json(
          new URL(request.url).searchParams.get('sectionKey') === 'gui-design'
            ? {
                locked: true,
                lockedBy: '20260003',
                lockedByName: '다른 팀원',
                lockedAt: '2026-09-12 10:00',
              }
            : { locked: false },
        ),
      ),
      http.post(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.SUBMIT('701')}`, submit),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    await userEvent.click(
      await screen.findByRole('button', { name: '제출하기' }),
    );

    expect(
      await screen.findByText(
        /다른 팀원님이 .*영역을 편집 중이라 제출할 수 없어요/,
      ),
    ).toBeInTheDocument();
    expect(submit).not.toHaveBeenCalled();
  });

  it('제출한 뒤에는 작성·제출 버튼을 남기지 않는다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.CURRENT}`, () =>
        HttpResponse.json(
          midReportFixture(
            [
              { key: 'topic', status: 'COMPLETED' },
              { key: 'gui-design', status: 'COMPLETED' },
              { key: 'engine-design', status: 'COMPLETED' },
              { key: 'project-plan', status: 'COMPLETED' },
            ],
            'SUBMITTED',
          ),
        ),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    expect(await screen.findAllByText(/제출 완료/)).not.toHaveLength(0);
    expect(
      screen.queryByRole('button', { name: '제출하기' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '작성하기' }),
    ).not.toBeInTheDocument();
  });

  it('학생이 대면 피드백 기록을 남기면 재제출 단계로 표시한다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.CURRENT}`, () =>
        HttpResponse.json({
          ...midReportFixture(
            [
              { key: 'topic', status: 'COMPLETED' },
              { key: 'gui-design', status: 'COMPLETED' },
              { key: 'engine-design', status: 'COMPLETED' },
              { key: 'project-plan', status: 'COMPLETED' },
            ],
            'SUBMITTED',
          ),
          submittedAt: '2026-09-11 10:00',
        }),
      ),
      http.get(`${API_BASE_URL}${ENDPOINTS.TEAM_THREAD.BY_TEAM('7')}`, () =>
        HttpResponse.json({ threadId: 70, teamId: 7, createdAt: '2026-09-01' }),
      ),
      http.get(`${API_BASE_URL}${ENDPOINTS.TEAM_MESSAGE.BY_TEAM('7')}`, () =>
        HttpResponse.json({
          contents: [
            {
              id: 11,
              threadId: 70,
              senderId: liveHomeUser.studentNumber,
              relatedType: 'MID_REPORT',
              relatedId: 701,
              message: '대면 피드백을 반영했어요.',
              createdAt: '2026-09-12 09:00',
              important: false,
              read: true,
            },
          ],
          pageable: {
            page: 0,
            size: 100,
            totalElements: 1,
            totalPages: 1,
            isEnd: true,
          },
        }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    expect(await screen.findByText('중간보고서 재제출')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '재제출' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('팀장이 아니면 제출하기를 보여주지 않는다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.MID_REPORT.CURRENT}`, () =>
        HttpResponse.json({
          ...midReportFixture([
            { key: 'topic', status: 'COMPLETED' },
            { key: 'gui-design', status: 'COMPLETED' },
            { key: 'engine-design', status: 'COMPLETED' },
            { key: 'project-plan', status: 'COMPLETED' },
          ]),
          teamLeaderName: '다른 팀원',
        }),
      ),
    );
    render(<StudentHomePage />, { wrapper: Wrapper });

    expect(
      (await screen.findAllByRole('button', { name: '작성하기' })).length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole('button', { name: '제출하기' }),
    ).not.toBeInTheDocument();
  });
});

it('does not offer topic selection while project lookup is pending or failed, then enables it only for PROJECT_NOT_FOUND', async () => {
  let release!: () => void;
  const pending = new Promise<void>(resolve => {
    release = resolve;
  });
  server.use(
    http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, async () => {
      await pending;
      return HttpResponse.json({}, { status: 500 });
    }),
  );
  render(<StudentHomePage />, { wrapper: Wrapper });
  await screen.findByText('프로젝트를 확인하는 중이에요.');
  expect(
    screen.queryByRole('button', { name: '후보 추가' }),
  ).not.toBeInTheDocument();
  await act(async () => release());
  await screen.findByRole('button', { name: '프로젝트 다시 시도' });
  expect(
    screen.queryByRole('button', { name: '후보 추가' }),
  ).not.toBeInTheDocument();
  server.use(
    http.get(`${API_BASE_URL}${ENDPOINTS.PROJECT.BY_TEAM('7')}`, () =>
      HttpResponse.json({ code: 'PROJECT_NOT_FOUND' }, { status: 404 }),
    ),
  );
  await userEvent
    .setup()
    .click(screen.getByRole('button', { name: '프로젝트 다시 시도' }));
  expect(
    await screen.findByRole('button', { name: '후보 추가' }),
  ).toBeInTheDocument();
});
