import { API_BASE_URL, ENDPOINTS, setApiAccessToken } from '@aics/api-client';
import { AstryxThemeProvider } from '@aics/design-system';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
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

import { adminMilestoneSubmissionsKeys } from '~/features/admin-milestone-review/queries';
import { useAuthStore } from '~/features/auth/authStore';

import AdminSubmissionDetailPage from './AdminSubmissionDetailPage';
import AdminSubmissionsPage from './AdminSubmissionsPage';

import {
  issueMockSession,
  mockSessionResponseHeaders,
  resetMockSessionState,
} from '~/mocks/authSession';
import { resetAdminCoursesMockData } from '~/mocks/data/adminCourses';
import {
  adminPeerEvaluationListFixture,
  adminPresentationEvaluationListFixture,
} from '~/mocks/data/adminEvaluationResults';
import {
  getAdminMilestoneSubmissionsFixture,
  resetAdminMilestoneSubmissionsFixture,
  updatePresentationOrderFixture,
} from '~/mocks/data/adminMilestoneSubmissions';
import { getAdminSectionMilestonesFixture } from '~/mocks/data/adminSectionMilestones';
import { createProjectProposalFixture } from '~/mocks/data/projectProposal';
import {
  demoAdmin,
  demoAdminAccessToken,
  demoUserAccounts,
} from '~/mocks/data/users';
import { adminCourseHandlers } from '~/mocks/handlers/adminCourses';
import { adminEvaluationResultHandlers } from '~/mocks/handlers/adminEvaluationResults';
import { adminMeetingHandlers } from '~/mocks/handlers/adminMeetings';
import {
  adminMidReportHandlers,
  resetAdminMidReportScenario,
} from '~/mocks/handlers/adminMidReports';
import { adminMilestoneSubmissionDetailHandlers } from '~/mocks/handlers/adminMilestoneSubmissionDetails';
import { adminMilestoneSubmissionsHandlers } from '~/mocks/handlers/adminMilestoneSubmissions';
import {
  adminPresentationEvaluationHandlers,
  resetPresentationEvaluationScenario,
} from '~/mocks/handlers/adminPresentationEvaluations';
import {
  adminProposalFeedbackHandlers,
  resetAdminProposalFeedbackScenario,
} from '~/mocks/handlers/adminProposalFeedbacks';
import { adminSectionMilestoneHandlers } from '~/mocks/handlers/adminSectionMilestones';
import { adminStudentTeamHandlers } from '~/mocks/handlers/adminStudentTeams';
import { authHandlers } from '~/mocks/handlers/auth';
import { createTeamMessageHandlers } from '~/mocks/handlers/teamMessages';

const server = setupServer(
  http.get(
    `${API_BASE_URL}${ENDPOINTS.PROJECT_PROPOSAL.BY_TEAM(':teamId')}`,
    () => HttpResponse.json({ code: 'PROJECT_NOT_FOUND' }, { status: 404 }),
  ),
  ...adminCourseHandlers,
  ...adminMeetingHandlers,
  ...adminMidReportHandlers,
  ...adminMilestoneSubmissionDetailHandlers,
  ...adminMilestoneSubmissionsHandlers,
  ...adminEvaluationResultHandlers,
  ...adminPresentationEvaluationHandlers,
  ...adminProposalFeedbackHandlers,
  ...adminSectionMilestoneHandlers,
  ...adminStudentTeamHandlers,
  ...authHandlers,
  ...createTeamMessageHandlers(),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  resetAdminCoursesMockData();
  sessionStorage.clear();
  resetMockSessionState();
  mockSessionResponseHeaders(
    issueMockSession(
      demoUserAccounts.find(
        account => account.accessToken === demoAdminAccessToken,
      )!,
    ),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  resetAdminMilestoneSubmissionsFixture();
  resetAdminMidReportScenario();
  resetPresentationEvaluationScenario();
  resetAdminProposalFeedbackScenario();
  resetMockSessionState();
  setApiAccessToken(null);
  useAuthStore.setState({ accessToken: null, currentUser: null });
  server.resetHandlers();
});
afterAll(() => server.close());

function mockPreEvaluationTime() {
  // The default fixture opens on November 19 at 09:00 KST.
  vi.spyOn(Date, 'now').mockReturnValue(
    Date.parse('2026-11-18T09:00:00+09:00'),
  );
}

function renderPage(
  initialEntry = '/admin/submissions?sectionId=1',
  currentUser = demoAdmin,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  const rootRoute = createRootRoute();
  const submissionsRoute = createRoute({
    component: () => (
      <AstryxThemeProvider>
        <QueryClientProvider client={queryClient}>
          <AdminSubmissionsPage />
        </QueryClientProvider>
      </AstryxThemeProvider>
    ),
    getParentRoute: () => rootRoute,
    path: '/admin/submissions',
    validateSearch: search =>
      search as { milestoneId?: string; sectionId?: string },
  });
  const submissionDetailRoute = createRoute({
    component: () => (
      <AstryxThemeProvider>
        <QueryClientProvider client={queryClient}>
          <AdminSubmissionDetailPage />
        </QueryClientProvider>
      </AstryxThemeProvider>
    ),
    getParentRoute: () => rootRoute,
    path: '/admin/submissions/$submissionId',
    validateSearch: search =>
      search as { milestoneId?: string; sectionId?: string; teamId?: string },
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
    routeTree: rootRoute.addChildren([submissionsRoute, submissionDetailRoute]),
  });

  setApiAccessToken(demoAdminAccessToken);
  useAuthStore.setState({
    accessToken: demoAdminAccessToken,
    currentUser,
  });

  return { ...render(<RouterProvider router={router} />), queryClient };
}

describe('AdminSubmissionsPage', () => {
  it('세션 동안 마지막으로 선택한 분반과 단계를 복원한다', async () => {
    sessionStorage.setItem(
      'aics.oop.admin.submissions-selection',
      JSON.stringify({ milestoneId: 'midterm', sectionId: '1' }),
    );

    renderPage('/admin/submissions');

    expect(
      await screen.findByRole('tab', { name: '중간 보고서' }),
    ).toHaveAttribute('aria-selected', 'true');
    const sectionTabs = await screen.findByRole('tablist', {
      name: '조회할 분반',
    });
    expect(
      within(sectionTabs).getByRole('tab', {
        name: 'OOP-01 · 월요일 1-2교시',
      }),
    ).toHaveAttribute('aria-selected', 'true');
    expect(
      await screen.findByRole('tabpanel', {
        name: '선택한 분반 제출·평가 현황',
      }),
    ).toHaveAttribute('id', 'submission-section-panel-1');
  });

  it('일반 제출물과 상호평가 목록을 팀명순으로 표시한다', async () => {
    const user = userEvent.setup();
    const proposalSubmissions = getAdminMilestoneSubmissionsFixture('101')!;

    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('101')}`,
        () =>
          HttpResponse.json({
            contents: [...proposalSubmissions.contents].reverse(),
          }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_PEER_EVALUATIONS('1')}`,
        () =>
          HttpResponse.json({
            ...adminPeerEvaluationListFixture,
            teams: [...adminPeerEvaluationListFixture.teams].reverse(),
          }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_PRESENTATION_EVALUATIONS('1')}`,
        () =>
          HttpResponse.json({
            ...adminPresentationEvaluationListFixture,
            teams: [...adminPresentationEvaluationListFixture.teams].reverse(),
          }),
      ),
    );

    renderPage('/admin/submissions?milestoneId=proposal&sectionId=1');

    expect(
      (await screen.findAllByText(/^OOP-01 - [12]팀$/)).map(
        label => label.textContent,
      ),
    ).toEqual(['OOP-01 - 1팀', 'OOP-01 - 2팀']);

    await user.click(await screen.findByRole('tab', { name: '상호 평가' }));

    expect(
      (await screen.findAllByRole('row')).slice(1).map(row => row.textContent),
    ).toEqual([
      expect.stringContaining('OOP-01 - 1팀'),
      expect.stringContaining('OOP-01 - 2팀'),
    ]);

    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    expect(
      (await screen.findAllByRole('row')).slice(1).map(row => row.textContent),
    ).toEqual([
      expect.stringContaining('OOP-01 - 1팀'),
      expect.stringContaining('OOP-01 - 2팀'),
    ]);
  });

  it('피드백 건수를 누를 때만 팀의 제안서 피드백 기록을 펼친다', async () => {
    const user = userEvent.setup();
    const proposalSubmissions = getAdminMilestoneSubmissionsFixture('101')!;
    const firstSubmission = proposalSubmissions.contents[0]!;
    let feedbackRequestCount = 0;
    let feedbackSort: string | null = null;

    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('101')}`,
        () =>
          HttpResponse.json({
            ...proposalSubmissions,
            contents: [
              { ...firstSubmission, feedbackCount: 1 },
              ...proposalSubmissions.contents.slice(1),
            ],
          }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_PROPOSAL('1', String(firstSubmission.teamId))}/feedbacks`,
        ({ request }) => {
          feedbackRequestCount += 1;
          feedbackSort = new URL(request.url).searchParams.get('sort');
          return HttpResponse.json({
            contents: [
              {
                createdAt: '2026-10-10T10:00:00Z',
                message: '피드백 기록을 펼쳐 확인합니다.',
                messageId: 1,
                projectId: 1,
                senderId: demoAdmin.studentNumber,
                senderName: demoAdmin.name,
                teamId: Number(firstSubmission.teamId),
              },
            ],
            pageable: {
              isEnd: true,
              page: 0,
              size: 20,
              totalElements: 1,
              totalPages: 1,
            },
          });
        },
      ),
    );

    renderPage('/admin/submissions?milestoneId=proposal&sectionId=1');

    const toggle = await screen.findByRole('button', {
      name: '교수 피드백 1건 ▾',
    });
    expect(feedbackRequestCount).toBe(0);

    await user.click(toggle);

    expect(
      await screen.findByText('피드백 기록을 펼쳐 확인합니다.'),
    ).toBeVisible();
    expect(
      screen.getByRole('textbox', { name: '제안서 피드백 내용' }),
    ).toBeVisible();
    expect(feedbackRequestCount).toBe(1);
    expect(feedbackSort).toBe('messageId,desc');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    const feedbackInput = screen.getByRole('textbox', {
      name: '제안서 피드백 내용',
    });
    await user.type(feedbackInput, '접어도 남아야 하는 초안');
    const draftStorageKey = `aics.oop.admin.submission-feedback-draft:${demoAdmin.studentNumber}:proposal:1:${firstSubmission.teamId}`;
    await waitFor(() =>
      expect(sessionStorage.getItem(draftStorageKey)).toBe(
        '접어도 남아야 하는 초안',
      ),
    );
    expect(
      sessionStorage.getItem(
        `aics.oop.admin.submission-feedback-draft:proposal:1:${firstSubmission.teamId}`,
      ),
    ).toBeNull();

    await user.click(toggle);
    expect(screen.queryByText('피드백 기록을 펼쳐 확인합니다.')).toBeNull();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');

    await user.click(toggle);
    expect(
      await screen.findByRole('textbox', { name: '제안서 피드백 내용' }),
    ).toHaveValue('접어도 남아야 하는 초안');
  });

  it('피드백 전송 중 새로 입력한 내용은 성공 응답 뒤에도 초안으로 보존한다', async () => {
    const user = userEvent.setup();
    const proposalSubmissions = getAdminMilestoneSubmissionsFixture('101')!;
    const firstSubmission = proposalSubmissions.contents[0]!;
    const posted = vi.fn();
    let releaseResponse!: () => void;
    const responseGate = new Promise<void>(resolve => {
      releaseResponse = resolve;
    });

    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('101')}`,
        () =>
          HttpResponse.json({
            ...proposalSubmissions,
            contents: [
              { ...firstSubmission, feedbackCount: 1 },
              ...proposalSubmissions.contents.slice(1),
            ],
          }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_PROPOSAL('1', String(firstSubmission.teamId))}/feedbacks`,
        () =>
          HttpResponse.json({
            contents: [],
            pageable: {
              isEnd: true,
              page: 0,
              size: 20,
              totalElements: 0,
              totalPages: 0,
            },
          }),
      ),
      http.post(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_PROPOSAL('1', String(firstSubmission.teamId))}/feedback`,
        async ({ request }) => {
          const body = (await request.json()) as { message: string };
          posted(body);
          await responseGate;
          return HttpResponse.json({
            createdAt: '2026-10-10T10:00:00Z',
            message: body.message,
            messageId: 2,
            projectId: 1,
            senderId: demoAdmin.studentNumber,
            senderName: demoAdmin.name,
            teamId: Number(firstSubmission.teamId),
          });
        },
      ),
    );

    renderPage('/admin/submissions?milestoneId=proposal&sectionId=1');
    await user.click(
      await screen.findByRole('button', { name: '교수 피드백 1건 ▾' }),
    );
    const feedbackInput = await screen.findByRole('textbox', {
      name: '제안서 피드백 내용',
    });
    await user.type(feedbackInput, '먼저 보낼 내용');
    await user.click(screen.getByRole('button', { name: '피드백 보내기' }));
    await waitFor(() =>
      expect(posted).toHaveBeenCalledExactlyOnceWith({
        message: '먼저 보낼 내용',
      }),
    );

    await user.type(feedbackInput, ' 뒤에 입력한 내용');
    releaseResponse();

    const expectedDraft = '먼저 보낼 내용 뒤에 입력한 내용';
    await waitFor(() => expect(feedbackInput).toHaveValue(expectedDraft));
    await waitFor(() =>
      expect(
        sessionStorage.getItem(
          `aics.oop.admin.submission-feedback-draft:${demoAdmin.studentNumber}:proposal:1:${firstSubmission.teamId}`,
        ),
      ).toBe(expectedDraft),
    );
  });

  it('피드백 전송 중 기록을 접어도 전송한 초안은 성공 응답 뒤 제거한다', async () => {
    const user = userEvent.setup();
    const proposalSubmissions = getAdminMilestoneSubmissionsFixture('101')!;
    const firstSubmission = proposalSubmissions.contents[0]!;
    const posted = vi.fn();
    let releaseResponse!: () => void;
    const responseGate = new Promise<void>(resolve => {
      releaseResponse = resolve;
    });
    const draftStorageKey = `aics.oop.admin.submission-feedback-draft:${demoAdmin.studentNumber}:proposal:1:${firstSubmission.teamId}`;

    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('101')}`,
        () =>
          HttpResponse.json({
            ...proposalSubmissions,
            contents: [
              { ...firstSubmission, feedbackCount: 1 },
              ...proposalSubmissions.contents.slice(1),
            ],
          }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_PROPOSAL('1', String(firstSubmission.teamId))}/feedbacks`,
        () =>
          HttpResponse.json({
            contents: [],
            pageable: {
              isEnd: true,
              page: 0,
              size: 20,
              totalElements: 0,
              totalPages: 0,
            },
          }),
      ),
      http.post(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_PROPOSAL('1', String(firstSubmission.teamId))}/feedback`,
        async ({ request }) => {
          const body = (await request.json()) as { message: string };
          posted(body);
          await responseGate;
          return HttpResponse.json({
            createdAt: '2026-10-10T10:00:00Z',
            message: body.message,
            messageId: 3,
            projectId: 1,
            senderId: demoAdmin.studentNumber,
            senderName: demoAdmin.name,
            teamId: Number(firstSubmission.teamId),
          });
        },
      ),
    );

    renderPage('/admin/submissions?milestoneId=proposal&sectionId=1');
    const toggle = await screen.findByRole('button', {
      name: '교수 피드백 1건 ▾',
    });
    await user.click(toggle);
    const feedbackInput = await screen.findByRole('textbox', {
      name: '제안서 피드백 내용',
    });
    await user.type(feedbackInput, '전송 후 제거할 초안');
    await waitFor(() =>
      expect(sessionStorage.getItem(draftStorageKey)).toBe(
        '전송 후 제거할 초안',
      ),
    );
    await user.click(screen.getByRole('button', { name: '피드백 보내기' }));
    await waitFor(() => expect(posted).toHaveBeenCalledTimes(1));

    await user.click(toggle);
    expect(
      screen.queryByRole('textbox', { name: '제안서 피드백 내용' }),
    ).not.toBeInTheDocument();
    releaseResponse();

    await waitFor(() =>
      expect(sessionStorage.getItem(draftStorageKey)).toBeNull(),
    );
  });

  it('제출·평가 현황에서는 산출물 현황 다운로드를 제공하지 않는다', async () => {
    renderPage('/admin/submissions?sectionId=1');

    expect(
      within(
        await screen.findByRole('tablist', { name: '조회할 분반' }),
      ).getByRole('tab', { name: 'OOP-01 · 월요일 1-2교시' }),
    ).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByText('분반 선택')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '제출물 현황 다운로드' }),
    ).not.toBeInTheDocument();
  });

  it('현재 분반과 마일스톤 탭을 유지한 채 일반 메시지를 보낸다', async () => {
    const posted: unknown[] = [];
    const user = userEvent.setup();

    server.use(
      http.post(
        `${API_BASE_URL}${ENDPOINTS.TEAM_MESSAGE.BY_TEAM('1')}`,
        async ({ request }) => {
          posted.push(await request.json());
          return HttpResponse.json({
            createdAt: '2026-10-12T04:00:00Z',
            id: 99,
            message: '팀 상담 일정을 확인해 주세요.',
            relatedType: 'GENERAL',
            senderId: demoAdmin.studentNumber,
            senderName: demoAdmin.name,
            threadId: 1,
          });
        },
      ),
    );
    renderPage('/admin/submissions?milestoneId=midterm&sectionId=1');

    const composeButton = await screen.findByRole('button', {
      name: '일반 메시지 보내기',
    });
    await waitFor(() => expect(composeButton).toBeEnabled());
    await user.click(composeButton);
    const panel = screen.getByRole('complementary', {
      name: '일반 메시지 작성 패널',
    });

    expect(
      within(panel).getByRole('combobox', { name: '분반' }),
    ).toHaveTextContent('OOP-01 · 월요일 1-2교시');
    expect(screen.getByRole('tab', { name: '중간 보고서' })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    await user.click(within(panel).getByRole('combobox', { name: '팀' }));
    await user.click(await screen.findByRole('option', { name: '1팀' }));
    await user.type(
      within(panel).getByRole('textbox', { name: '일반 메시지 내용' }),
      '팀 상담 일정을 확인해 주세요.',
    );
    await user.click(within(panel).getByRole('button', { name: '보내기' }));

    expect(
      await within(panel).findByText(
        '일반 메시지를 보냈습니다. 쪽지함에서 전송 내역을 확인할 수 있습니다.',
      ),
    ).toBeVisible();
    expect(panel).toBeInTheDocument();

    await waitFor(() =>
      expect(posted).toEqual([
        {
          message: '팀 상담 일정을 확인해 주세요.',
          relatedType: 'GENERAL',
        },
      ]),
    );
    expect(screen.getByRole('tab', { name: '중간 보고서' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
  });

  it('운영 분반 조회 실패를 제출물 접근 거부로 표시하지 않는다', async () => {
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_COURSES}`, () =>
        HttpResponse.json({ code: 'INTERNAL_SERVER_ERROR' }, { status: 500 }),
      ),
    );

    renderPage('/admin/submissions?milestoneId=proposal&sectionId=1');

    expect(
      await screen.findByText('운영 중인 분반을 불러오지 못했습니다.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText('접근할 수 없는 분반입니다.'),
    ).not.toBeInTheDocument();
  });

  it.each(['2026-09-13T10:00:00'])(
    '제출 완료된 제안서는 일반 제출 버전 없이도 프로젝트 문서·이미지를 조회하며 전송 실패 시 입력을 유지한다 (%s)',
    async completedAt => {
      const project = {
        ...createProjectProposalFixture(),
        // The list request and the project-document request describe the
        // same submitted proposal in this scenario. Keep the project approval
        // state aligned so the proposal enrichment does not turn it back into
        // a revision request.
        approvalStatus: 'APPROVED' as const,
        teamId: 1,
        teamOperation: {
          ...createProjectProposalFixture().teamOperation,
          id: 1,
        },
        proposalCompletedAt: completedAt,
        screenConfiguration: [
          {
            title: '도서 검색',
            description: '제출한 화면',
            imageFileId: 41,
            imageUrl: 'https://example.test/screen.png',
          },
        ],
      };
      const response = getAdminMilestoneSubmissionsFixture('101')!;
      response.contents[0] = {
        ...response.contents[0]!,
        currentVersion: 0,
        feedbackRequested: false,
        hasPendingReview: false,
        proposalCompletedAt: completedAt,
        status: 'SUBMITTED',
      };
      server.use(
        http.get(
          `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('101')}`,
          () => HttpResponse.json(response),
        ),
        http.get(`${API_BASE_URL}${ENDPOINTS.ADMIN.SUBMISSION('1001')}`, () =>
          HttpResponse.json(response.contents[0]),
        ),
        http.get(
          `${API_BASE_URL}${ENDPOINTS.PROJECT_PROPOSAL.BY_TEAM('1')}`,
          () => HttpResponse.json(project),
        ),
      );
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('link', { name: '상세보기' }));
      expect(await screen.findByText(project.title)).toBeVisible();
      expect(screen.getByText(project.goal)).toBeVisible();
      expect(screen.getByRole('img', { name: '도서 검색' })).toHaveAttribute(
        'src',
        'https://example.test/screen.png',
      );
      expect(screen.getByText('상태: 제출 완료')).toBeVisible();
      expect(screen.getByText('2026-09-13/10:00')).toBeVisible();
      expect(
        screen.queryByText('표시할 제출 버전이 없습니다.'),
      ).not.toBeInTheDocument();
      const posted = vi.fn();
      server.use(
        http.get(
          `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_PROPOSAL('1', '1')}/feedbacks`,
          () =>
            HttpResponse.json({
              contents: [],
              pageable: {
                isEnd: true,
                page: 0,
                size: 20,
                totalElements: 0,
                totalPages: 0,
              },
            }),
        ),
        http.post(
          `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_PROPOSAL('1', '1')}/feedback`,
          async ({ request }) => {
            posted(await request.json());
            return HttpResponse.json(
              {
                code: 'DATA_CONFLICT',
                message: '요청이 기존 데이터와 충돌합니다.',
              },
              { status: 409 },
            );
          },
        ),
      );
      await user.type(
        screen.getByRole('textbox', { name: '제안서 피드백 내용' }),
        '예외 처리를 보완해 주세요.',
      );
      await user.click(screen.getByRole('button', { name: '피드백 보내기' }));
      await waitFor(
        () =>
          expect(posted).toHaveBeenCalledExactlyOnceWith({
            message: '예외 처리를 보완해 주세요.',
          }),
        { timeout: 5_000 },
      );
      expect(
        await screen.findByText(
          '피드백을 보내지 못했습니다. 입력 내용을 확인한 뒤 다시 시도해 주세요.',
        ),
      ).toHaveAttribute('role', 'alert');
      expect(
        screen.getByRole('textbox', { name: '제안서 피드백 내용' }),
      ).toHaveValue('예외 처리를 보완해 주세요.');
    },
  );

  it('저장한 발표 순서를 설정 창 재진입 후에도 분반 팀 목록에 복원한다', async () => {
    mockPreEvaluationTime();
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));
    const open = await screen.findByRole('button', {
      name: '평가 설정',
    });
    await waitFor(() => expect(open).toBeEnabled());
    await user.click(open);
    const first = screen.getByRole('spinbutton', { name: '1팀 발표 순서' });
    const second = screen.getByRole('spinbutton', { name: '2팀 발표 순서' });
    await user.clear(first);
    await user.type(first, '2');
    await user.clear(second);
    await user.type(second, '1');
    await user.click(screen.getByRole('button', { name: '발표 순서 저장' }));
    await waitFor(() =>
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument(),
    );
    await user.click(open);
    const reopenedFirst = screen.getByRole('spinbutton', {
      name: '1팀 발표 순서',
    });
    const reopenedSecond = screen.getByRole('spinbutton', {
      name: '2팀 발표 순서',
    });
    expect(reopenedFirst).toHaveValue('2');
    expect(reopenedSecond).toHaveValue('1');
  });

  it('발표 평가 결과 Excel 다운로드 버튼을 표시하지 않는다', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    expect(
      screen.queryByRole('button', { name: '엑셀 다운로드' }),
    ).not.toBeInTheDocument();
  });

  it('제안서 목록에 팀별 프로젝트 주제를 표시한다', async () => {
    renderPage();

    expect(
      await screen.findByText('프로젝트 주제: AI 기반 팀 프로젝트 관리 서비스'),
    ).toBeInTheDocument();
    expect(screen.getByText('프로젝트 주제: -')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: '팀 전체 회의록 2건' }),
    ).toHaveAttribute('href', '/admin/meetings?sectionId=1&teamId=1');
    expect(
      screen.getByRole('link', { name: '팀 전체 회의록 1건' }),
    ).toHaveAttribute('href', '/admin/meetings?sectionId=1&teamId=2');
    expect(screen.getByText('팀장 김민준')).toBeInTheDocument();
    expect(screen.getByText('팀장 박지훈')).toBeInTheDocument();
  });

  it('팀 전체 회의록 수가 0건이면 빈 회의록 목록으로 이동시키지 않는다', async () => {
    const response = getAdminMilestoneSubmissionsFixture('101')!;
    response.contents[0] = {
      ...response.contents[0]!,
      totalMeetingRecordCount: 0,
    };
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('101')}`,
        () => HttpResponse.json(response),
      ),
    );

    renderPage();

    expect(await screen.findByText('팀 전체 회의록 0건')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: '팀 전체 회의록 0건' }),
    ).not.toBeInTheDocument();
  });

  it('제안서와 중간 보고서 목록은 왼쪽에 상태와 제출 정보를 표시한다', async () => {
    const user = userEvent.setup();

    renderPage();
    expect(screen.queryByText('학생 답글 없음')).not.toBeInTheDocument();
    await user.click(await screen.findByRole('tab', { name: '중간 보고서' }));

    expect(await screen.findAllByText('검토 대기 중')).toHaveLength(1);
    expect(screen.getAllByText('학생 답글 없음')).toHaveLength(2);
    expect(await screen.findByText('2026-10-14/18:00')).toBeInTheDocument();
    expect(screen.getByText('제출자: 20230001')).toBeInTheDocument();
    expect(screen.queryByText('현재 버전: 2차')).not.toBeInTheDocument();
  });

  it('중간 보고서 목록의 첫 조회가 실패하면 오류 화면을 표시한다', async () => {
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('102')}`,
        () => HttpResponse.json({ code: 'TEMPORARY_FAILURE' }, { status: 500 }),
      ),
    );

    renderPage('/admin/submissions?milestoneId=midterm&sectionId=1');

    expect(
      await screen.findByText('제출물 목록을 불러오지 못했습니다.'),
    ).toBeVisible();
    expect(
      screen.queryByText(/이전 조회 결과를 표시합니다/),
    ).not.toBeInTheDocument();
  });

  it('중간 보고서 목록 갱신이 실패해도 기존 팀을 유지하고 오류를 알린다', async () => {
    const { queryClient } = renderPage(
      '/admin/submissions?milestoneId=midterm&sectionId=1',
    );
    expect(await screen.findByText('검토 대기 중')).toBeVisible();

    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('102')}`,
        () => HttpResponse.json({ code: 'TEMPORARY_FAILURE' }, { status: 500 }),
      ),
    );
    await queryClient.refetchQueries({
      queryKey: adminMilestoneSubmissionsKeys.list('102'),
      type: 'active',
    });

    expect(
      await screen.findByText(
        '제출물 목록을 새로 고치지 못했습니다. 이전 조회 결과를 표시합니다.',
      ),
    ).toHaveAttribute('role', 'alert');
    expect(screen.getByText('검토 대기 중')).toBeVisible();
    expect(
      screen.queryByText('제출물 목록을 불러오지 못했습니다.'),
    ).not.toBeInTheDocument();
  });

  it('학생 답글 이력이 있는 팀은 이력을 표시하고 대화를 열 수 있다', async () => {
    const response = getAdminMilestoneSubmissionsFixture('102')!;
    response.contents[0] = {
      ...response.contents[0]!,
      feedbackCount: 0,
      studentFeedbackSubmitted: true,
    };
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('102')}`,
        () => HttpResponse.json(response),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_MID_REPORT('1', '1')}/feedbacks`,
        () =>
          HttpResponse.json({
            contents: [
              {
                createdAt: '2026-11-20 10:00',
                message: '대면 피드백 반영 방향을 보냈습니다.',
                messageId: 801,
                midReportId: 401,
                senderId: '20260001',
                senderName: '학생',
                teamId: 1,
              },
            ],
            pageable: {
              isEnd: true,
              page: 0,
              size: 20,
              totalElements: 1,
              totalPages: 1,
            },
          }),
      ),
    );

    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '중간 보고서' }));

    expect(await screen.findByText('학생 답글 없음')).toBeVisible();
    expect(screen.getByText('학생 답글 이력 있음')).toBeVisible();
    const open = screen.getByRole('button', {
      name: '피드백 대화 보기 (교수 0건) ▾',
    });
    const feedbackSummary = open.closest('[role="group"]');
    expect(feedbackSummary).toHaveAttribute('aria-label', '피드백 대화 요약');
    expect(feedbackSummary).toContainElement(open);
    await user.click(open);
    expect(
      await screen.findByText('대면 피드백 반영 방향을 보냈습니다.'),
    ).toBeVisible();
  });

  it('서버에 학생 답글 필드가 없으면 미제출로 단정하지 않는다', async () => {
    const response = getAdminMilestoneSubmissionsFixture('102')!;
    response.contents = response.contents.map(item => ({
      ...item,
      studentFeedbackSubmitted: undefined,
    }));
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('102')}`,
        () => HttpResponse.json(response),
      ),
    );

    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '중간 보고서' }));

    expect(await screen.findAllByText('답글 여부 확인 불가')).toHaveLength(2);
    expect(screen.queryByText('학생 답글 없음')).not.toBeInTheDocument();
    expect(screen.queryByText('학생 답글 이력 있음')).not.toBeInTheDocument();
  });

  it('수정 요청 중에는 검토 대기 중을 함께 표시하지 않고 재제출 뒤에만 표시한다', async () => {
    const user = userEvent.setup();
    const proposalResponse = getAdminMilestoneSubmissionsFixture('101')!;
    proposalResponse.contents[0] = {
      ...proposalResponse.contents[0]!,
      feedbackRequested: true,
      hasPendingReview: true,
    };
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('101')}`,
        () => HttpResponse.json(proposalResponse),
      ),
    );

    renderPage();

    expect(await screen.findByText('수정 요청')).toBeVisible();
    expect(screen.queryByText('검토 대기 중')).not.toBeInTheDocument();

    await user.click(await screen.findByRole('tab', { name: '중간 보고서' }));

    expect(await screen.findAllByText('검토 대기 중')).toHaveLength(1);
  });

  it('제출 팀은 상세보기로 이동하고 미제출 팀은 상세보기가 비활성화된다', async () => {
    const user = userEvent.setup();

    renderPage();

    const detailLink = await screen.findByRole('link', { name: '상세보기' });
    expect(screen.getByRole('button', { name: '상세보기' })).toBeDisabled();

    await user.click(detailLink);
    expect(
      await screen.findByRole('heading', { name: 'OOP-01 · 1팀 제안서' }),
    ).toBeInTheDocument();
    expect(screen.getByText('상태: 수정 요청 · 현재 버전: 2차')).toBeVisible();
    expect(screen.getByText('팀장')).toBeVisible();
    expect(screen.getByText('김민준')).toBeVisible();
    expect(
      screen.queryByText('SUBMISSION / READ ONLY'),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: '팀 전체 회의록 (2건)' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('row', { name: /프로젝트 킥오프 회의록 보기/ }),
    ).toHaveAttribute('tabindex', '0');
  });

  it('제안서와 중간 보고서 상세에는 해당 단계의 피드백만 표시한다', async () => {
    const user = userEvent.setup();
    const midReportFeedbackRequest = vi.fn();
    const proposalFeedbacks = [
      {
        createdAt: '2026-09-01 09:30',
        message: '제안서의 문제 정의와 구현 범위를 보완해 주세요.',
        messageId: 710,
        projectId: 1001,
        senderId: demoAdmin.studentNumber,
        senderName: demoAdmin.name,
      },
      {
        createdAt: '2026-08-31 09:30',
        message: '제안서 초안의 문제 정의를 먼저 확인해 주세요.',
        messageId: 709,
        projectId: 1001,
        senderId: '20260001',
        senderName: '학생',
      },
    ];

    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_PROPOSAL('1', '1')}/feedbacks`,
        () =>
          HttpResponse.json({
            contents: proposalFeedbacks,
            pageable: {
              isEnd: true,
              page: 0,
              size: 100,
              totalElements: proposalFeedbacks.length,
              totalPages: 1,
            },
          }),
      ),
      http.post(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_PROPOSAL('1', '1')}/feedback`,
        async ({ request }) => {
          const body = (await request.json()) as { message: string };
          const feedback = {
            createdAt: '2026-09-13 16:00',
            message: body.message,
            messageId: 713,
            projectId: 1001,
            senderId: demoAdmin.studentNumber,
            senderName: demoAdmin.name,
            teamId: 1,
          };
          proposalFeedbacks.push(feedback);
          return HttpResponse.json(feedback);
        },
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.PROJECT_PROPOSAL.BY_TEAM('1')}`,
        () => {
          const project = createProjectProposalFixture();
          return HttpResponse.json({
            ...project,
            id: 1001,
            teamId: 1,
            teamOperation: { ...project.teamOperation, id: 1 },
          });
        },
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_MID_REPORT('1', '1')}/feedbacks`,
        () =>
          HttpResponse.json({
            contents: [
              {
                createdAt: '2026-09-13 15:00',
                message: '중간보고서 수정 전 학생 답변입니다.',
                messageId: 702,
                midReportId: 401,
                senderId: '20260001',
                senderName: '학생',
                teamId: 1,
              },
              {
                createdAt: '2026-09-12 10:30',
                message: 'GUI 화면 흐름과 예외 처리 계획을 보완해 주세요.',
                messageId: 701,
                midReportId: 401,
                senderId: demoAdmin.studentNumber,
                senderName: demoAdmin.name,
                teamId: 1,
              },
            ],
            pageable: {
              isEnd: true,
              page: 0,
              size: 20,
              totalElements: 2,
              totalPages: 1,
            },
          }),
      ),
      http.post(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_MID_REPORT('1', '1')}/feedback`,
        async ({ request }) => {
          midReportFeedbackRequest(await request.json());
          return HttpResponse.json({
            createdAt: '2026-09-13 16:00',
            message: '중간보고서 수정 요청을 전송합니다.',
            messageId: 702,
            midReportId: 401,
            senderId: demoAdmin.id,
            senderName: demoAdmin.name,
            teamId: 1,
          });
        },
      ),
    );

    renderPage('/admin/submissions/1001?milestoneId=proposal&sectionId=1');

    expect(
      await screen.findByRole('heading', {
        name: /^제안서 피드백 \(교수 피드백 \d+건\)$/,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('제안서의 문제 정의와 구현 범위를 보완해 주세요.'),
    ).toBeInTheDocument();
    const oldestProposalFeedback = screen.getByText(
      '제안서 초안의 문제 정의를 먼저 확인해 주세요.',
    );
    const latestProposalFeedback = screen.getByText(
      '제안서의 문제 정의와 구현 범위를 보완해 주세요.',
    );
    expect(
      oldestProposalFeedback.compareDocumentPosition(latestProposalFeedback) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(
      screen.getByRole('heading', { name: '팀 전체 회의록 (2건)' }),
    ).toBeInTheDocument();

    await user.type(
      screen.getByRole('textbox', { name: '제안서 피드백 내용' }),
      '제안서 피드백을 상세 화면에서 바로 보냅니다.',
    );
    await user.click(screen.getByRole('button', { name: '피드백 보내기' }));
    expect(
      await screen.findByText('제안서 피드백을 상세 화면에서 바로 보냅니다.'),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: '제안서 목록으로' }));
    await user.click(await screen.findByRole('tab', { name: '중간 보고서' }));
    const midtermDetailLinks = await screen.findAllByRole('link', {
      name: '상세보기',
    });
    await user.click(midtermDetailLinks[0]!);

    expect(
      await screen.findByRole('heading', {
        name: 'OOP-01 · 1팀 중간 보고서',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('GUI 화면 흐름과 예외 처리 계획을 보완해 주세요.'),
    ).toBeInTheDocument();
    const oldestMidReportFeedback = screen.getByText(
      'GUI 화면 흐름과 예외 처리 계획을 보완해 주세요.',
    );
    const latestMidReportFeedback = screen.getByText(
      '중간보고서 수정 전 학생 답변입니다.',
    );
    expect(
      oldestMidReportFeedback.compareDocumentPosition(latestMidReportFeedback) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(
      screen.queryByRole('heading', { name: '이전 단계 제안서 피드백' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText('제안서의 문제 정의와 구현 범위를 보완해 주세요.'),
    ).not.toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: '팀 전체 회의록 (2건)' }),
    ).toBeInTheDocument();
    const midReportFeedbackHeading = screen.getByRole('heading', {
      name: /^중간 보고서 피드백 \(교수 피드백 \d+건\)$/,
    });
    const midReportMeetingsHeading = screen.getByRole('heading', {
      name: '팀 전체 회의록 (2건)',
    });
    expect(
      midReportFeedbackHeading.compareDocumentPosition(
        midReportMeetingsHeading,
      ) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(
      screen.getByText(
        /학생이 수정본을 재제출하기 전까지 추가 수정 요청을 보낼 수 없습니다/,
      ),
    ).toBeVisible();
    expect(
      screen.getByText(/추가 안내는 쪽지함의 일반 메시지로 전달할 수 있습니다/),
    ).toBeVisible();

    await user.type(
      screen.getByRole('textbox', { name: '중간 보고서 피드백 내용' }),
      '중간보고서 수정 요청을 전송합니다.',
    );
    await user.click(screen.getByRole('button', { name: '수정 요청 보내기' }));
    await waitFor(() =>
      expect(midReportFeedbackRequest).toHaveBeenCalledWith({
        message: '중간보고서 수정 요청을 전송합니다.',
      }),
    );
  });

  it('중간보고서 피드백 최종 확인 후 확인 시각을 보여준다', async () => {
    const user = userEvent.setup();
    const base = `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_MID_REPORT('1', '1')}`;
    const feedback = await fetch(`${base}/feedback`, {
      body: JSON.stringify({ message: '학생 반영 내용을 확인해 주세요.' }),
      headers: {
        Authorization: `Bearer ${demoAdminAccessToken}`,
        'Content-Type': 'application/json',
      },
      method: 'POST',
    });
    expect(feedback.status).toBe(200);

    renderPage('/admin/submissions?sectionId=1');
    await user.click(await screen.findByRole('tab', { name: '중간 보고서' }));
    const detailLinks = await screen.findAllByRole('link', {
      name: '상세보기',
    });
    await user.click(detailLinks[0]!);

    const complete = await screen.findByRole('button', {
      name: '피드백 반영 최종 확인',
    });
    await user.click(complete);

    const confirmation = await screen.findByRole('alertdialog', {
      name: '중간보고서 피드백 최종 확인',
    });
    expect(screen.queryByText(/교수자 최종 확인:/)).not.toBeInTheDocument();
    await user.click(
      within(confirmation).getByRole('button', { name: '취소' }),
    );
    expect(
      screen.queryByRole('alertdialog', {
        name: '중간보고서 피드백 최종 확인',
      }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/교수자 최종 확인:/)).not.toBeInTheDocument();

    await user.click(complete);
    await user.click(
      within(
        await screen.findByRole('alertdialog', {
          name: '중간보고서 피드백 최종 확인',
        }),
      ).getByRole('button', { name: '최종 확인' }),
    );

    expect(await screen.findByText(/교수자 최종 확인:/)).toHaveTextContent(
      /\d{4}-\d{2}-\d{2}\/\d{2}:\d{2}/,
    );
    expect(
      screen.queryByRole('button', { name: '피드백 반영 최종 확인' }),
    ).not.toBeInTheDocument();
  });

  it('팀 전체 회의록이 여러 페이지면 다음 페이지를 조회한다', async () => {
    const user = userEvent.setup();
    const requestedPages = vi.fn();

    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MEETING_RECORDS_LIST}`,
        ({ request }) => {
          const page = Number(
            new URL(request.url).searchParams.get('page') ?? '0',
          );
          requestedPages(page);

          return HttpResponse.json({
            contents: [
              {
                authorId: '20230001',
                content: '',
                id: page === 0 ? 1 : 2,
                location: null,
                meetingAt: '2026-10-01 00:00',
                participantCount: 2,
                phase: 'PROPOSAL',
                sectionId: 1,
                sectionName: 'OOP-01',
                teamId: 1,
                teamName: '1팀',
                title: page === 0 ? '첫 번째 회의록' : '두 번째 회의록',
              },
            ],
            pageable: {
              isEnd: page === 1,
              page,
              size: 100,
              totalElements: 101,
              totalPages: 2,
            },
          });
        },
      ),
    );

    renderPage('/admin/submissions/1001?milestoneId=proposal&sectionId=1');

    expect(
      await screen.findByRole('row', { name: /첫 번째 회의록 회의록 보기/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '다음 페이지' }));

    expect(
      await screen.findByRole('row', { name: /두 번째 회의록 회의록 보기/ }),
    ).toBeInTheDocument();
    expect(requestedPages).toHaveBeenCalledWith(0);
    expect(requestedPages).toHaveBeenCalledWith(1);
  });

  it('제출 버전과 아티팩트를 서버 계약 기준으로 표시하고 이전 버전을 선택한다', async () => {
    const user = userEvent.setup();

    renderPage('/admin/submissions/1001?milestoneId=proposal&sectionId=1');

    expect(await screen.findByText('보완된 제안서')).toBeInTheDocument();
    expect(screen.getByText('피드백 반영')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'proposal-v2.pdf' }),
    ).toHaveAttribute('download', 'proposal-v2.pdf');
    expect(
      screen.getByRole('link', {
        name: 'https://github.com/kgu-developers/example',
      }),
    ).toHaveAttribute('target', '_blank');

    await user.click(screen.getByRole('button', { name: /1차 · 20230001/ }));

    expect(
      await screen.findByText('초기 제안서 내용입니다.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'proposal-v1.pdf' }),
    ).toHaveAttribute('download', 'proposal-v1.pdf');
  });

  it('버전 목록 순서와 관계없이 현재 버전을 먼저 표시한다', async () => {
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SUBMISSION_VERSIONS('1001')}`,
        () =>
          HttpResponse.json({
            contents: [
              {
                description: '초기 제안서',
                late: false,
                submittedAt: '2026-09-01T09:00:00Z',
                submittedBy: '20230001',
                version: 1,
              },
              {
                changeNote: '피드백 반영',
                description: '보완된 제안서',
                late: false,
                submittedAt: '2026-09-07T23:30:00Z',
                submittedBy: '20230001',
                version: 2,
              },
            ],
          }),
      ),
    );

    renderPage('/admin/submissions/1001?milestoneId=proposal&sectionId=1');

    expect(await screen.findByText('보완된 제안서')).toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: /2차 · 20230001 · 2026-09-08\/08:30/,
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('link', { name: 'proposal-v2.pdf' }),
    ).toBeInTheDocument();
  });

  it('중간 보고서는 팀 식별자로 전용 조회 API의 블록과 제출 상태를 표시한다', async () => {
    renderPage(
      '/admin/submissions/1003?milestoneId=midterm&sectionId=1&teamId=1',
    );

    expect(
      await screen.findByRole('heading', {
        name: 'OOP-01 · 1팀 중간 보고서',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('상태: 제출 완료 · 현재 버전: 1차')).toBeVisible();
    expect(
      screen.queryByText('MID REPORT / READ ONLY'),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '3. 핵심 로직/엔진 설계' }),
    ).toBeInTheDocument();
  });

  it('중간 보고서 2팀을 팀 식별자로 분리해 조회한다', async () => {
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAM_PROPOSAL('1', '2')}/feedbacks`,
        () =>
          HttpResponse.json({
            contents: [],
            pageable: {
              isEnd: true,
              page: 0,
              size: 20,
              totalElements: 0,
              totalPages: 0,
            },
          }),
      ),
    );

    renderPage(
      '/admin/submissions/1004?milestoneId=midterm&sectionId=1&teamId=2',
    );

    expect(
      await screen.findByRole('heading', {
        name: 'OOP-01 · 2팀 중간 보고서',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('프로젝트 주제')).toBeInTheDocument();
    expect(
      screen.getByText('캠퍼스 학습 일정 관리 서비스'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/"value":/)).not.toBeInTheDocument();
    expect(screen.getByRole('img', { name: '홈 화면' })).toHaveAttribute(
      'src',
      'https://example.com/home.png',
    );
    expect(
      screen.getByText('팀 현황과 마일스톤을 확인합니다.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: '번호' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('columnheader', { name: '기대 출력값' }),
    ).toBeInTheDocument();
    expect(screen.getByText('제출물을 작성해 제출합니다.')).toBeInTheDocument();
    expect(screen.getByText('title=중간보고서')).toBeInTheDocument();
    expect(screen.getByText('제출 완료')).toBeInTheDocument();
  });

  it('담당하지 않은 분반의 상세 URL은 서버 요청을 보내지 않는다', async () => {
    let detailRequestCount = 0;
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.ADMIN.SUBMISSION('1001')}`, () => {
        detailRequestCount += 1;
        return HttpResponse.json({});
      }),
    );

    renderPage(
      '/admin/submissions/1001?milestoneId=proposal&sectionId=not-assigned-section',
    );

    expect(
      await screen.findByText('접근할 수 없는 제출물입니다.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(detailRequestCount).toBe(0));
  });

  it('최종 보고서는 상세보기 대신 제출물 ZIP 다운로드를 제공한다', async () => {
    const user = userEvent.setup();

    renderPage();
    await user.click(await screen.findByRole('tab', { name: '최종 보고서' }));

    expect(await screen.findByText('OOP-01 - 2팀')).toBeInTheDocument();
    expect(screen.getByText('미제출')).toBeInTheDocument();
    const finalDownloadButtons = screen.getAllByRole('button', {
      name: '일괄 다운로드',
    });
    expect(finalDownloadButtons[0]).toBeEnabled();
    expect(finalDownloadButtons[1]).toBeDisabled();
    expect(
      await screen.findByRole('link', { name: 'final-report.pdf' }),
    ).toHaveAttribute('download', 'final-report.pdf');
    expect(
      screen.getByRole('link', { name: 'final-deliverable.zip' }),
    ).toHaveAttribute('download', 'final-deliverable.zip');
    expect(screen.getByText('현재 버전: 1차')).toBeInTheDocument();
    expect(screen.getByText('제출자: 20230001')).toBeInTheDocument();
    expect(
      screen.queryByRole('link', { name: '상세보기' }),
    ).not.toBeInTheDocument();
  });

  it('서로 다른 제출 규칙에 같은 파일이 연결되어도 두 항목을 안정적으로 렌더링한다', async () => {
    const consoleError = vi
      .spyOn(console, 'error')
      .mockImplementation(() => {});
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SUBMISSION_VERSION('1005', 1)}`,
        () =>
          HttpResponse.json({
            artifacts: [
              {
                downloadUrl: 'https://files.example.com/e2e-submission.pdf',
                fileId: 41,
                fileName: 'e2e-submission.pdf',
                requiredArtifactId: 51,
                type: 'FILE',
              },
              {
                downloadUrl: 'https://files.example.com/e2e-submission.pdf',
                fileId: 41,
                fileName: 'e2e-submission.pdf',
                requiredArtifactId: 52,
                type: 'FILE',
              },
            ],
            late: false,
            submittedAt: '2026-12-01T09:00:00Z',
            submittedBy: '20230001',
            version: 1,
          }),
      ),
    );

    try {
      const user = userEvent.setup();
      renderPage();
      await user.click(await screen.findByRole('tab', { name: '최종 보고서' }));

      expect(
        await screen.findAllByRole('link', { name: 'e2e-submission.pdf' }),
      ).toHaveLength(2);
      expect(
        consoleError.mock.calls.some(call =>
          call.some(value => String(value).includes('same key')),
        ),
      ).toBe(false);
    } finally {
      consoleError.mockRestore();
    }
  });

  it('발표 자료 제출은 현재 파일과 발표 순서를 표시하고 ZIP 다운로드만 제공한다', async () => {
    const user = userEvent.setup();

    renderPage();
    await user.click(
      await screen.findByRole('tab', { name: '발표 자료 제출' }),
    );

    expect(await screen.findByText('현재 버전: 1차')).toBeInTheDocument();
    expect(screen.getByText('발표 순서: 1번')).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'presentation.pdf' }),
    ).toHaveAttribute('download', 'presentation.pdf');
    expect(
      screen.getByRole('link', { name: 'presentation-demo.zip' }),
    ).toHaveAttribute('download', 'presentation-demo.zip');
    expect(
      screen.getByRole('link', { name: 'https://youtu.be/demo-oop-01-1' }),
    ).toHaveAttribute('target', '_blank');
    const presentationDownloadButtons = screen.getAllByRole('button', {
      name: '다운로드',
    });
    expect(presentationDownloadButtons[0]).toBeEnabled();
    expect(presentationDownloadButtons[1]).toBeDisabled();
    expect(
      screen.queryByRole('link', { name: '상세보기' }),
    ).not.toBeInTheDocument();
  });

  it('팀 조회가 실패하면 평가 현황 오류와 재시도를 표시한다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T12:00:00+09:00'));
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_TEAMS('1')}`, () =>
        HttpResponse.json({ code: 'TEMPORARY_FAILURE' }, { status: 500 }),
      ),
    );
    const user = userEvent.setup();
    renderPage(undefined, { ...demoAdmin, globalRole: 'PROFESSOR' });
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    expect(
      await screen.findByText(
        '팀 또는 발표 순서를 조회하지 못해 교수자 평가 현황을 표시할 수 없습니다.',
      ),
    ).toHaveAttribute('role', 'alert');
    expect(
      screen.getByRole('button', { name: '평가 현황 다시 시도' }),
    ).toBeVisible();
  });

  it('교수자 평가 현황에서 자료 제출 여부와 관계없이 팀별 기록 링크를 제공한다', async () => {
    const user = userEvent.setup();
    renderPage(undefined, { ...demoAdmin, globalRole: 'PROFESSOR' });
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    const heading = await screen.findByRole('heading', {
      name: '교수자 평가 현황',
    });
    const section = heading.closest('section')!;
    expect(within(section).queryByText('발표 순서순')).toBeNull();
    expect(within(section).getByText('1번째')).toBeVisible();
    expect(within(section).queryByText(/자료 미제출/)).toBeNull();
    expect(
      within(section).getByRole('link', { name: /1팀, .*발표 기록 보기/ }),
    ).toBeVisible();
    expect(within(section).getAllByRole('link')).toHaveLength(2);
  });

  it('모든 팀의 교수자 평가가 저장되면 완료 안내를 상태 메시지로 제공한다', async () => {
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_PRESENTATION_EVALUATION_PROFESSOR('1', '103', ':teamId')}`,
        ({ params }) =>
          HttpResponse.json({
            editable: false,
            memo: null,
            milestoneId: 103,
            scores: [],
            submittedAt: '2026-11-19T12:00:00Z',
            teamId: Number(params.teamId),
          }),
      ),
    );
    const user = userEvent.setup();
    renderPage(undefined, { ...demoAdmin, globalRole: 'PROFESSOR' });
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    const section = (
      await screen.findByRole('heading', {
        name: '교수자 평가 현황',
      })
    ).closest('section')!;
    expect(await within(section).findByRole('status')).toHaveTextContent(
      '모든 팀의 교수자 평가가 저장되었습니다.',
    );
    expect(within(section).getByText('미평가 0팀')).toBeVisible();
  });

  it('발표 평가 표에는 팀명 정렬과 무관하게 저장된 발표 순서를 표시한다', async () => {
    const submissions = getAdminMilestoneSubmissionsFixture('103')!;
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.MILESTONE_SUBMISSIONS('103')}`,
        () =>
          HttpResponse.json({
            contents: submissions.contents.map(team => ({
              ...team,
              presentationOrder: team.teamId === 1 ? 2 : 1,
            })),
          }),
      ),
    );

    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    expect(
      await screen.findByRole('columnheader', { name: '순서' }),
    ).toBeInTheDocument();
    const firstTeam = await screen.findByRole('row', {
      name: 'OOP-01 - 1팀 발표 평가 보기',
    });
    const secondTeam = screen.getByRole('row', {
      name: 'OOP-01 - 2팀 발표 평가 보기',
    });
    await waitFor(() =>
      expect(within(firstTeam).getAllByRole('cell')[0]).toHaveTextContent('2'),
    );
    expect(within(secondTeam).getAllByRole('cell')[0]).toHaveTextContent('1');
  });

  it('발표 평가 마일스톤을 찾아 순서 설정을 제공한다', async () => {
    mockPreEvaluationTime();
    const user = userEvent.setup();

    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    const settingsButton = await screen.findByRole('button', {
      name: '평가 설정',
    });
    await waitFor(() => expect(settingsButton).toBeEnabled());
    expect(
      screen.queryByRole('heading', { name: '발표 평가 목록' }),
    ).not.toBeInTheDocument();
    expect(screen.getByText('시작 준비 완료')).toBeVisible();
    expect(
      screen.getByText('평가 기간 2026-11-19 09:00 ~ 2026-11-26 09:00'),
    ).toBeVisible();

    const startButton = screen.getByRole('button', {
      name: '발표 평가 시작',
    });
    expect(startButton).toBeEnabled();
    await user.click(startButton);
    expect(
      await screen.findByRole('heading', { name: '발표 평가 시작' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        /평가 시작 후에는 평가 항목을 추가·수정·삭제할 수 없습니다/,
      ),
    ).toBeVisible();
    await user.click(screen.getByRole('button', { name: '취소' }));

    await user.click(screen.getByRole('button', { name: '평가 설정' }));
    expect(
      await screen.findByRole('heading', { name: '발표 순서·평가 항목 설정' }),
    ).toBeInTheDocument();
  });

  it('발표 평가 목록을 합계 높은 순과 낮은 순으로 정렬한다', async () => {
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_PRESENTATION_EVALUATIONS('1')}`,
        () =>
          HttpResponse.json({
            ...adminPresentationEvaluationListFixture,
            teams: [
              ...adminPresentationEvaluationListFixture.teams,
              {
                evaluationCount: 3,
                projectTitle: '높은 점수 프로젝트',
                scores: [],
                teamId: 3,
                teamName: 'OOP-01 - 3팀',
                totalScore: 20,
              },
              {
                evaluationCount: 0,
                projectTitle: '미평가 프로젝트',
                scores: [],
                teamId: 4,
                teamName: 'OOP-01 - 4팀',
                totalScore: null,
              },
            ],
          }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    const getTeamRowOrder = () =>
      screen
        .getAllByRole('row')
        .slice(1)
        .map(row => row.textContent);

    await screen.findByText('OOP-01 - 3팀');
    await user.click(
      screen.getByRole('button', { name: '합계 높은 순으로 정렬' }),
    );
    expect(getTeamRowOrder()[0]).toContain('OOP-01 - 3팀');
    expect(getTeamRowOrder()[1]).toContain('OOP-01 - 1팀');
    expect(getTeamRowOrder()[2]).toContain('OOP-01 - 2팀');
    expect(getTeamRowOrder()[3]).toContain('OOP-01 - 4팀');

    await user.click(
      screen.getByRole('button', { name: '합계 낮은 순으로 정렬' }),
    );
    expect(getTeamRowOrder()[0]).toContain('OOP-01 - 1팀');
    expect(getTeamRowOrder()[1]).toContain('OOP-01 - 3팀');
    expect(getTeamRowOrder()[2]).toContain('OOP-01 - 2팀');
    expect(getTeamRowOrder()[3]).toContain('OOP-01 - 4팀');
  });

  it('발표 순서만 설정된 경우 평가 항목 설정 필요 상태를 표시한다', async () => {
    const evaluationStartsAt = new Date(
      Date.now() + 48 * 60 * 60 * 1000,
    ).toISOString();
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_MILESTONES('1')}`,
        () =>
          HttpResponse.json({
            content: getAdminSectionMilestonesFixture('1')!.content.map(
              milestone =>
                milestone.id === 103
                  ? {
                      ...milestone,
                      schedule: {
                        ...milestone.schedule,
                        evaluationOpensAt: evaluationStartsAt,
                      },
                    }
                  : milestone,
            ),
          }),
      ),
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_PRESENTATION_EVALUATIONS('1')}`,
        () =>
          HttpResponse.json({
            ...adminPresentationEvaluationListFixture,
            criteria: [],
          }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    expect(await screen.findByText('평가 항목 설정 필요')).toBeVisible();
    const setupNotice = screen
      .getByText(
        '발표 순서와 평가 항목을 설정한 뒤 발표 평가를 시작할 수 있습니다.',
      )
      .closest('[role="alert"]');
    expect(setupNotice).not.toBeNull();
    expect(setupNotice).toHaveTextContent(
      '평가 항목을 1개 이상 추가해 주세요.',
    );
    expect(
      screen.queryByText(
        '발표 평가 설정이 완료되지 않았습니다. 평가 시작 전에 확인해 주세요.',
      ),
    ).not.toBeInTheDocument();
  });

  it('발표 평가 항목이 1개여도 목록에서는 완료 상태만 표시한다', async () => {
    mockPreEvaluationTime();
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_PRESENTATION_EVALUATIONS('1')}`,
        () =>
          HttpResponse.json({
            ...adminPresentationEvaluationListFixture,
            criteria: adminPresentationEvaluationListFixture.criteria.slice(
              0,
              1,
            ),
          }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    expect(
      screen.queryByText(/발표 평가 항목이 1개뿐입니다/),
    ).not.toBeInTheDocument();
    expect(screen.queryByText('항목 수 확인 필요')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '발표 평가 시작' }));
    expect(
      await screen.findByText(
        '현재 학생에게는 발표 평가 항목 1개만 표시됩니다. 의도한 구성인지 확인한 뒤 평가를 시작해 주세요.',
      ),
    ).toBeVisible();
  });

  it('평가 기간이 없어도 순서와 항목이 설정된 발표 평가는 시작을 준비한다', async () => {
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_MILESTONES('1')}`,
        () =>
          HttpResponse.json({
            content: getAdminSectionMilestonesFixture('1')!
              .content.filter(milestone => milestone.id === 103)
              .map(milestone => ({
                ...milestone,
                schedule: {
                  ...milestone.schedule,
                  dueAt: '2020-01-01T09:00:00+09:00',
                  evaluationClosesAt: null,
                  evaluationOpensAt: null,
                },
              })),
          }),
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    expect(await screen.findByText('시작 준비 완료')).toBeVisible();
    expect(screen.queryByText('기간 설정 필요')).not.toBeInTheDocument();
    const startButton = await screen.findByRole('button', {
      name: '발표 평가 시작',
    });
    expect(startButton).toBeEnabled();
    await user.click(startButton);
    expect(
      await screen.findByRole('heading', { name: '발표 평가 시작' }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('평가 진행 시간(분)')).toHaveValue('60');
  });

  it('평가가 종료된 뒤에도 순서는 변경하고 평가 항목은 읽기 전용으로 확인할 수 있다', async () => {
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_MILESTONES('1')}`,
        () =>
          HttpResponse.json({
            content: getAdminSectionMilestonesFixture('1')!.content.map(
              milestone =>
                milestone.id === 103
                  ? {
                      ...milestone,
                      schedule: {
                        ...milestone.schedule,
                        evaluationClosesAt: '2020-01-01T10:00:00+09:00',
                        evaluationOpensAt: '2020-01-01T09:00:00+09:00',
                      },
                    }
                  : milestone,
            ),
          }),
      ),
    );
    const user = userEvent.setup();
    renderPage(undefined, { ...demoAdmin, globalRole: 'PROFESSOR' });
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    expect(await screen.findByText('평가 종료')).toBeVisible();
    expect(
      screen.getByRole('button', { name: '발표 기록 보기' }),
    ).toBeEnabled();
    expect(
      screen.queryByRole('button', { name: '발표 자료 보기·평가' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '발표 순서 관리' }));

    await screen.findByRole('heading', { name: '발표 순서·평가 항목 설정' });
    expect(
      screen.getByRole('spinbutton', { name: '1팀 발표 순서' }),
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: '발표 순서 저장' }),
    ).toBeEnabled();
    expect(
      screen.getByRole('button', { name: '평가 항목 추가' }),
    ).toBeDisabled();
  });

  it('진행 중인 발표 평가는 기존 시작 시각을 유지한 채 조기 종료한다', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-20T12:00:00+09:00'));
    const milestones = getAdminSectionMilestonesFixture('1')!.content.map(
      milestone =>
        milestone.id === 103
          ? {
              ...milestone,
              schedule: {
                ...milestone.schedule,
                dueAt: '2026-09-01T09:00:00+09:00',
                evaluationClosesAt: '2026-12-01T10:00:00+09:00',
                evaluationOpensAt: '2026-09-15T09:00:00+09:00',
              },
            }
          : milestone,
    );
    let closeRequestCount = 0;
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_MILESTONES('1')}`,
        () => HttpResponse.json({ content: milestones }),
      ),
      http.patch(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_MILESTONE_EVALUATION_WINDOW_CLOSE('1', '103')}`,
        () => {
          closeRequestCount += 1;
          const presentationMilestone = milestones.find(
            milestone => milestone.id === 103,
          )!;
          presentationMilestone.schedule = {
            ...presentationMilestone.schedule,
            evaluationClosesAt: '2020-01-01T10:00:00',
          };
          return new HttpResponse(null, { status: 204 });
        },
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    expect(await screen.findByText('평가 진행 중')).toBeVisible();
    await user.click(screen.getByRole('button', { name: '평가 조기 종료' }));
    const dialog = await screen.findByRole('dialog', {
      name: '발표 평가 조기 종료',
    });
    expect(within(dialog).getByText('유의사항')).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: '평가 종료' }));

    await waitFor(() => expect(closeRequestCount).toBe(1));
    expect(
      milestones.find(milestone => milestone.id === 103)?.schedule
        .evaluationOpensAt,
    ).toBe('2026-09-15T09:00:00+09:00');
    expect(await screen.findByText('평가 종료')).toBeVisible();
  });

  it('종료된 발표 평가는 기존 시작 시각을 유지한 채 재개하고, 실패하면 종료 상태를 유지한다', async () => {
    const milestones = getAdminSectionMilestonesFixture('1')!.content.map(
      milestone =>
        milestone.id === 103
          ? {
              ...milestone,
              schedule: {
                ...milestone.schedule,
                dueAt: '2026-09-01T09:00:00+09:00',
                evaluationClosesAt: '2026-09-20T10:00:00+09:00',
                evaluationOpensAt: '2026-09-15T09:00:00+09:00',
              },
            }
          : milestone,
    );
    let shouldFail = true;
    const requestBodies: { evaluationClosesAt: string }[] = [];
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_MILESTONES('1')}`,
        () => HttpResponse.json({ content: milestones }),
      ),
      http.patch(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_MILESTONE_EVALUATION_WINDOW_REOPEN('1', '103')}`,
        async ({ request }) => {
          const requestBody =
            (await request.json()) as (typeof requestBodies)[number];
          requestBodies.push(requestBody);
          if (shouldFail) {
            return HttpResponse.json(
              { code: 'INVALID_MILESTONE_REQUEST' },
              { status: 400 },
            );
          }
          const presentationMilestone = milestones.find(
            milestone => milestone.id === 103,
          )!;
          presentationMilestone.schedule = {
            ...presentationMilestone.schedule,
            evaluationClosesAt: requestBody.evaluationClosesAt,
          };
          return new HttpResponse(null, { status: 204 });
        },
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    expect(await screen.findByText('평가 종료')).toBeVisible();
    await user.click(screen.getByRole('button', { name: '평가 재개' }));
    let dialog = await screen.findByRole('dialog', {
      name: '발표 평가 재개',
    });
    await user.clear(within(dialog).getByLabelText('평가 진행 시간(분)'));
    await user.type(within(dialog).getByLabelText('평가 진행 시간(분)'), '30');
    await user.click(within(dialog).getByRole('button', { name: '평가 재개' }));

    expect(await screen.findByText(/HTTP 400/)).toBeVisible();
    expect(
      screen.getByRole('heading', { name: '발표 평가 재개' }),
    ).toBeVisible();
    expect(screen.getByText('평가 종료')).toBeVisible();

    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    expect(
      screen.queryByRole('dialog', { name: '발표 평가 재개' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '평가 재개' }));
    dialog = await screen.findByRole('dialog', { name: '발표 평가 재개' });
    expect(within(dialog).queryByText(/HTTP 400/)).not.toBeInTheDocument();

    shouldFail = false;
    await user.click(within(dialog).getByRole('button', { name: '평가 재개' }));
    await waitFor(() => expect(requestBodies).toHaveLength(2));
    expect(requestBodies[1]).toMatchObject({
      evaluationClosesAt: expect.any(String),
    });
    expect(
      milestones.find(milestone => milestone.id === 103)?.schedule
        .evaluationOpensAt,
    ).toBe('2026-09-15T09:00:00+09:00');
    expect(await screen.findByText('평가 진행 중')).toBeVisible();
  });

  it('설정 완료 상태에서 평가 시작은 전용 기간 API에 현재 시작 시각과 종료 시각을 보낸다', async () => {
    const requests: unknown[] = [];
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_MILESTONES('1')}`,
        () =>
          HttpResponse.json({
            content: getAdminSectionMilestonesFixture('1')!
              .content.filter(milestone => milestone.id === 103)
              .map(milestone => ({
                ...milestone,
                schedule: {
                  ...milestone.schedule,
                  dueAt: '2020-01-01T09:00:00+09:00',
                  evaluationClosesAt: null,
                  evaluationOpensAt: null,
                },
              })),
          }),
      ),
      http.patch(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_MILESTONE_EVALUATION_WINDOW('1', '103')}`,
        async ({ request }) => {
          requests.push(await request.json());
          return new HttpResponse(null, { status: 204 });
        },
      ),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));
    await user.click(
      await screen.findByRole('button', { name: '발표 평가 시작' }),
    );
    await user.clear(screen.getByLabelText('평가 진행 시간(분)'));
    await user.type(screen.getByLabelText('평가 진행 시간(분)'), '90');
    await user.click(screen.getByRole('button', { name: '평가 시작' }));

    await waitFor(() => expect(requests).toHaveLength(1));
    expect(requests[0]).toMatchObject({
      evaluationClosesAt: expect.any(String),
      evaluationOpensAt: expect.any(String),
    });
  });

  it('발표 평가 설정에서 분반별 평가 항목을 조회하고 생성한다', async () => {
    mockPreEvaluationTime();
    const user = userEvent.setup();
    const createRequest = vi.fn();

    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_TEAM_EVALUATION_CRITERIA('1')}`,
        () =>
          HttpResponse.json({
            contents: [
              {
                displayOrder: 0,
                id: 1,
                maxScore: 5,
                title: '프로젝트 완성도',
              },
              {
                displayOrder: 1,
                id: 2,
                maxScore: 5,
                title: '기능 구성과 구현',
              },
              {
                displayOrder: 2,
                id: 3,
                maxScore: 5,
                title: '발표 전달력',
              },
            ],
          }),
      ),
      http.post(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_TEAM_EVALUATION_CRITERIA('1')}`,
        async ({ request }) => {
          createRequest(await request.json());
          return HttpResponse.json({ id: 4 }, { status: 201 });
        },
      ),
    );

    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));
    await user.click(await screen.findByRole('button', { name: '평가 설정' }));

    expect(
      await screen.findByText(/프로젝트 완성도 · 5점/),
    ).toBeInTheDocument();

    await user.type(
      screen.getByRole('textbox', { name: /평가 항목명/ }),
      '문제 해결 과정',
    );
    await user.type(screen.getByRole('spinbutton', { name: '배점' }), '20');
    await user.click(screen.getByRole('button', { name: '평가 항목 추가' }));

    await waitFor(() =>
      expect(createRequest).toHaveBeenCalledWith({
        displayOrder: 3,
        maxScore: 20,
        title: '문제 해결 과정',
      }),
    );
  });

  it('발표 평가 목록의 클릭 가능한 팀 행에 항목 점수·합계·평가 수를 표시한다', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('tab', { name: '발표 평가' }));

    expect(
      await screen.findByRole('columnheader', {
        name: '프로젝트 완성도 (10)',
      }),
    ).toBeInTheDocument();
    const row = await screen.findByRole('row', {
      name: 'OOP-01 - 1팀 발표 평가 보기',
    });
    expect(row).toHaveAttribute('tabindex', '0');
    expect(within(row).getByRole('cell', { name: '9' })).toBeInTheDocument();
    expect(within(row).getByRole('cell', { name: '17' })).toBeInTheDocument();
    expect(within(row).getByRole('cell', { name: '2건' })).toBeInTheDocument();
    expect(
      within(row).queryByRole('link', { name: 'OOP-01 - 1팀' }),
    ).not.toBeInTheDocument();
  });

  it('발표 자료 제출 fixture의 최신 버전을 조회한다', async () => {
    renderPage(
      '/admin/submissions/1011?milestoneId=presentation-submit&sectionId=1',
    );

    expect(
      await screen.findByRole('heading', {
        name: 'OOP-01 · 1팀 발표 자료 제출',
      }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('link', { name: 'presentation.pdf' }),
    ).toHaveAttribute('download', 'presentation.pdf');
  });

  it('상호 평가 목록의 팀 행은 결과 상세로 이동할 수 있게 표시한다', async () => {
    const user = userEvent.setup();

    renderPage();
    await user.click(await screen.findByRole('tab', { name: '상호 평가' }));

    expect(
      await screen.findByRole('row', { name: /OOP-01 - 1팀 상호평가 보기/ }),
    ).toHaveAttribute('tabindex', '0');
    expect(screen.getByText('2명 제출/2명')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '상호평가 엑셀 다운로드' }),
    ).toBeEnabled();
    expect(
      screen.queryByRole('columnheader', { name: '전체 회의록' }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/^마감 /)).not.toBeInTheDocument();
  });

  it('상호평가 양식이 없으면 다운로드 버튼의 비활성화 이유를 안내한다', async () => {
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_PEER_EVALUATIONS('1')}`,
        () =>
          HttpResponse.json({
            ...adminPeerEvaluationListFixture,
            formId: null,
          }),
      ),
    );
    renderPage('/admin/submissions?milestoneId=peer-review&sectionId=1');

    expect(
      await screen.findByText(
        '상호평가 양식이 없어 엑셀을 내려받을 수 없습니다.',
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '상호평가 엑셀 다운로드' }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('알 수 없는 마일스톤 키는 제출 목록 fixture에서 찾지 않는다', () => {
    expect(getAdminMilestoneSubmissionsFixture('constructor')).toBeUndefined();
  });

  it('발표 순서 fixture는 초기화 후 원래 순서로 돌아온다', () => {
    updatePresentationOrderFixture([
      { order: 2, teamId: 1 },
      { order: 1, teamId: 2 },
    ]);

    expect(
      getAdminMilestoneSubmissionsFixture('103')?.contents[0]
        ?.presentationOrder,
    ).toBe(2);

    resetAdminMilestoneSubmissionsFixture();

    expect(
      getAdminMilestoneSubmissionsFixture('103')?.contents[0]
        ?.presentationOrder,
    ).toBe(1);
  });
});
