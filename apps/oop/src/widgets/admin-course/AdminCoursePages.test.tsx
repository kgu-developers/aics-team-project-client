import { API_BASE_URL, ENDPOINTS, setApiAccessToken } from '@aics/api-client';
import { AstryxThemeProvider, ToastViewport } from '@aics/design-system';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  redirect,
  RouterProvider,
} from '@tanstack/react-router';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import ExcelJS from 'exceljs';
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

import { useAdminSectionExportDownloadStore } from '~/features/admin-section-export/model/useAdminSectionExportDownload';
import { useAuthStore } from '~/features/auth/authStore';

import AdminCourseDetailPage from './AdminCourseDetailPage';
import AdminCoursesPage from './AdminCoursesPage';

import * as authSession from '~/mocks/authSession';
import {
  issueMockSession,
  mockSessionResponseHeaders,
  resetMockSessionState,
} from '~/mocks/authSession';
import { resetAdminCoursesMockData } from '~/mocks/data/adminCourses';
import { resetAdminProfileMockData } from '~/mocks/data/adminProfile';
import {
  createAdminSection,
  removeAdminSectionFixture,
  resetAdminSectionsMockData,
  setAdminSectionProfessorFixture,
  updateAdminSectionFixture,
} from '~/mocks/data/adminSections';
import {
  demoAdmin,
  demoAdminAccessToken,
  demoAccessToken,
  demoPresentationProfessor,
  demoPresentationProfessorAccessToken,
  demoUserAccounts,
} from '~/mocks/data/users';
import { adminCourseHandlers } from '~/mocks/handlers/adminCourses';
import { adminProfileHandlers } from '~/mocks/handlers/adminProfile';
import { adminSectionArtifactHandlers } from '~/mocks/handlers/adminSectionArtifacts';
import { adminSectionMilestoneHandlers } from '~/mocks/handlers/adminSectionMilestones';
import { adminSectionHandlers } from '~/mocks/handlers/adminSections';
import {
  adminStudentTeamHandlers,
  resetAdminStudentTeamMockState,
} from '~/mocks/handlers/adminStudentTeams';
import { authHandlers } from '~/mocks/handlers/auth';
import { sectionHandlers } from '~/mocks/handlers/section';

// This screen suite exercises request, download and locking behavior. Workbook
// conversion is exercised separately against the downloaded sample file.
vi.mock(
  '~/features/admin-section-export/lib/createProfessorExportArchive',
  () => ({
    createProfessorExportArchive: async (bytes: ArrayBuffer) => ({
      bytes: new Uint8Array(bytes),
      reports: [],
    }),
  }),
);

const server = setupServer(
  ...adminCourseHandlers,
  ...adminSectionHandlers,
  ...adminSectionArtifactHandlers,
  ...adminSectionMilestoneHandlers,
  ...adminStudentTeamHandlers,
  ...adminProfileHandlers,
  ...authHandlers,
  ...sectionHandlers,
);
const queryClients: QueryClient[] = [];
// A complete ZIP with an empty README.txt entry.
const validZip = Uint8Array.from(
  atob(
    'UEsDBBQAAAAAAAAAIQAAAAAAAAAAAAAAAAAKAAAAUkVBRE1FLnR4dFBLAQIUABQAAAAAAAAAIQAAAAAAAAAAAAAAAAAKAAAAAAAAAAAAAACAAQAAAABSRUFETUUudHh0UEsFBgAAAAABAAEAOAAAACgAAAAAAA==',
  ),
  character => character.charCodeAt(0),
).buffer;

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  useAdminSectionExportDownloadStore.setState({ states: {}, selections: {} });
  resetMockSessionState();
  resetAdminCoursesMockData();
  resetAdminSectionsMockData();
  resetAdminStudentTeamMockState();
  resetAdminProfileMockData();
  mockSessionResponseHeaders(
    issueMockSession(
      demoUserAccounts.find(
        account => account.user.studentNumber === demoAdmin.studentNumber,
      )!,
    ),
  );
  setApiAccessToken(demoAdminAccessToken);
  useAuthStore.setState({
    accessToken: demoAdminAccessToken,
    currentUser: demoAdmin,
    sessionRole: 'ASSISTANT',
  });
});
afterEach(() => {
  server.resetHandlers();
  vi.restoreAllMocks();
  queryClients.splice(0).forEach(queryClient => queryClient.clear());
  resetMockSessionState();
  setApiAccessToken(null);
  useAuthStore.setState({ accessToken: null, currentUser: null });
});
afterAll(() => server.close());

function renderAt(initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  queryClients.push(queryClient);
  const root = createRootRoute({ component: Outlet });
  const sectionsRoute = createRoute({
    component: Outlet,
    getParentRoute: () => root,
    path: '/admin/sections',
  });
  const listRoute = createRoute({
    component: AdminCoursesPage,
    getParentRoute: () => sectionsRoute,
    path: '/',
  });
  function CourseDetailRoute() {
    const { sectionId, tab } = detailRoute.useSearch();
    return (
      <AdminCourseDetailPage
        initialSectionId={
          sectionId === undefined ? undefined : String(sectionId)
        }
        initialTab={tab ?? 'basic'}
      />
    );
  }
  const detailRoute = createRoute({
    beforeLoad: ({ search }) => {
      if (search.sectionId === undefined) {
        throw redirect({ replace: true, to: '/admin/sections' });
      }
    },
    component: CourseDetailRoute,
    getParentRoute: () => sectionsRoute,
    path: '/$courseId',
    validateSearch: (
      search: Record<string, unknown>,
    ): {
      sectionId?: number;
      tab?: 'students' | 'teams' | 'survey' | 'export';
    } => ({
      sectionId:
        typeof search.sectionId === 'number' ? search.sectionId : undefined,
      tab:
        search.tab === 'roster'
          ? 'students'
          : search.tab === 'students' ||
              search.tab === 'teams' ||
              search.tab === 'survey' ||
              search.tab === 'export'
            ? search.tab
            : undefined,
    }),
  });
  const studentTeamRoute = createRoute({
    component: () => <div>수강생·팀 관리 페이지</div>,
    getParentRoute: () => root,
    path: '/admin/student-team',
    validateSearch: (
      search: Record<string, unknown>,
    ): { sectionId?: number } => ({
      sectionId:
        typeof search.sectionId === 'number' ? search.sectionId : undefined,
    }),
  });
  const milestoneDetailRoute = createRoute({
    component: () => <div>마일스톤 상세</div>,
    getParentRoute: () => root,
    path: '/admin/milestones/$milestoneId',
    validateSearch: (
      search: Record<string, unknown>,
    ): { sectionId?: number } => ({
      sectionId:
        typeof search.sectionId === 'number' ? search.sectionId : undefined,
    }),
  });
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
    routeTree: root.addChildren([
      sectionsRoute.addChildren([listRoute, detailRoute]),
      milestoneDetailRoute,
      studentTeamRoute,
    ]),
  });
  render(
    <AstryxThemeProvider>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <ToastViewport />
      </QueryClientProvider>
    </AstryxThemeProvider>,
  );
  return router;
}

function setProfessorSession(ownsSection = true) {
  if (ownsSection) {
    setAdminSectionProfessorFixture(1, demoPresentationProfessor.studentNumber);
  }
  const account = demoUserAccounts.find(
    candidate =>
      candidate.user.studentNumber === demoPresentationProfessor.studentNumber,
  )!;
  mockSessionResponseHeaders(issueMockSession(account));
  setApiAccessToken(demoPresentationProfessorAccessToken);
  useAuthStore.setState({
    accessToken: demoPresentationProfessorAccessToken,
    currentUser: demoPresentationProfessor,
    sessionRole: 'ADMIN',
  });
}

async function openAssistantDialog(user: UserEvent) {
  const table = await screen.findByRole('table', {
    name: '선택한 분반 기본 설정',
  });
  await user.click(within(table).getByRole('button', { name: '분반 설정' }));
  const settingsDialog = await screen.findByRole('dialog', {
    name: '분반 정보 수정',
  });
  await user.click(
    within(settingsDialog).getByRole('button', { name: '조교 관리' }),
  );
  return screen.findByRole('dialog', { name: 'OOP-01 조교 관리' });
}

function courseLabel(courseName: string, year: number, semester: string) {
  return `${courseName} · ${year}년 ${semester}`;
}

function getCourseSection(courseName: string, year: number, semester: string) {
  const label = courseLabel(courseName, year, semester);
  const section = screen
    .getByRole('group', { name: `${label} 강좌 관리` })
    .closest('section');
  if (!section) throw new Error(`${label} 강좌 영역을 찾을 수 없습니다.`);
  return section;
}

describe('AdminCoursesPage', () => {
  it('학번 정보가 없고 등록된 분반이 없으면 등록 불가 사유를 표시한다', async () => {
    removeAdminSectionFixture(1);
    const adminAccount = demoUserAccounts.find(
      account => account.user.studentNumber === demoAdmin.studentNumber,
    );
    if (!adminAccount)
      throw new Error('관리자 테스트 계정을 찾을 수 없습니다.');
    mockSessionResponseHeaders(
      issueMockSession({
        ...adminAccount,
        user: { ...adminAccount.user, studentNumber: '' },
      }),
    );
    useAuthStore.setState({
      currentUser: { ...demoAdmin, studentNumber: '' },
    });
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.USER.ME}`, () =>
        HttpResponse.json({
          studentNumber: '',
          email: adminAccount.user.email,
          name: adminAccount.user.name,
          globalRole: 'ADMIN',
          phone: '010-0000-0000',
          sections: [],
        }),
      ),
    );

    renderAt('/admin/sections');

    const oopCourseLabel = courseLabel('객체지향 프로그래밍', 2026, '2학기');
    await screen.findByRole('group', {
      name: `${oopCourseLabel} 강좌 관리`,
    });
    const courseSection = getCourseSection(
      '객체지향 프로그래밍',
      2026,
      '2학기',
    );

    expect(
      await within(courseSection).findByText(
        '계정 학번 정보를 확인할 수 없어 분반을 등록할 수 없습니다.',
      ),
    ).toBeInTheDocument();
    expect(
      within(courseSection).queryByText(
        '아래의 추가 버튼으로 분반을 등록할 수 있습니다.',
      ),
    ).not.toBeInTheDocument();
    expect(
      within(courseSection).getByRole('button', { name: '분반 등록' }),
    ).toHaveAttribute('aria-disabled', 'true');
  });

  it('등록한 모든 강좌와 분반 목록을 함께 표시하고 분반을 누르면 운영 화면으로 이동한다', async () => {
    const user = userEvent.setup();
    const router = renderAt('/admin/sections');

    await screen.findAllByRole('heading', {
      level: 2,
      name: '객체지향 프로그래밍',
    });
    const oopCourseLabel = courseLabel('객체지향 프로그래밍', 2026, '2학기');
    const courseSummary = screen.getByRole('article', {
      name: `${oopCourseLabel} 강좌 요약`,
    });
    expect(within(courseSummary).getByText('운영 중')).toBeInTheDocument();
    expect(within(courseSummary).getByText('운영 학기')).toBeInTheDocument();
    expect(within(courseSummary).getByText('2026년 2학기')).toBeInTheDocument();
    expect(within(courseSummary).getByText('등록 분반')).toBeInTheDocument();
    expect(await within(courseSummary).findByText(/\d+개/)).toBeInTheDocument();
    expect(within(courseSummary).getByText('담당 교수자')).toBeInTheDocument();
    expect(within(courseSummary).getByText(demoAdmin.name)).toBeInTheDocument();
    const courseManagement = within(
      screen.getByRole('group', { name: `${oopCourseLabel} 강좌 관리` }),
    );
    expect(
      courseManagement.getByRole('button', { name: '강좌 정보 수정' }),
    ).toBeInTheDocument();
    expect(
      courseManagement.getByRole('button', { name: '강좌 삭제' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('article', {
        name: '웹 프로그래밍 · 2027년 1학기 강좌 요약',
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('article', { name: `${oopCourseLabel} 강좌 요약` }),
    ).toBeInTheDocument();
    const table = await screen.findByRole('table', {
      name: `${oopCourseLabel} 분반 목록`,
    });
    const row = within(table).getByRole('row', {
      name: 'OOP-01 분반 운영 화면 열기',
    });
    expect(within(row).getByText('월요일 1-2교시')).toBeInTheDocument();
    expect(
      within(table).queryByRole('columnheader', { name: '관리' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: '제출물 현황 다운로드' }),
    ).not.toBeInTheDocument();

    await user.click(row);
    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/sections/1'),
    );
    expect(router.state.location.search).toMatchObject({ sectionId: 1 });
    expect(
      await screen.findByRole('heading', { level: 2, name: '기본 설정' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('table', { name: '선택한 분반 기본 설정' }),
    ).toBeInTheDocument();
  });

  it('연도·학기·상태와 관계없이 등록한 강좌를 모두 표시한다', async () => {
    renderAt('/admin/sections');

    expect(
      await screen.findByRole('article', {
        name: '웹 프로그래밍 · 2027년 1학기 강좌 요약',
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('article', { name: /강좌 요약/ })).toHaveLength(
      3,
    );
    expect(
      screen.queryByRole('combobox', { name: '연도' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: '학기' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: '상태' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: '강좌' }),
    ).not.toBeInTheDocument();
  });

  it('강좌를 등록한다', async () => {
    const user = userEvent.setup();
    renderAt('/admin/sections');
    await screen.findAllByText('객체지향 프로그래밍');

    await user.click(screen.getByRole('button', { name: '강좌 등록' }));
    const dialog = screen.getByRole('dialog', { name: '강좌 등록' });
    expect(
      within(dialog).getByText(`담당 교수자: ${demoAdmin.name}`),
    ).toBeInTheDocument();
    await user.type(
      within(dialog).getByRole('textbox', { name: /강좌명/ }),
      '알고리즘',
    );
    const year = within(dialog).getByRole('textbox', { name: /연도/ });
    await user.clear(year);
    await user.type(year, '2027');
    await user.click(within(dialog).getByRole('button', { name: '등록' }));

    expect(
      await screen.findByRole('article', {
        name: '알고리즘 · 2027년 2학기 강좌 요약',
      }),
    ).toBeInTheDocument();
  });

  it('연도가 비어 있으면 강좌 등록을 막는다', async () => {
    const user = userEvent.setup();
    renderAt('/admin/sections');
    await screen.findAllByText('객체지향 프로그래밍');

    await user.click(screen.getByRole('button', { name: '강좌 등록' }));
    const dialog = screen.getByRole('dialog', { name: '강좌 등록' });
    await user.type(
      within(dialog).getByRole('textbox', { name: /강좌명/ }),
      '알고리즘',
    );
    await user.clear(within(dialog).getByRole('textbox', { name: /연도/ }));

    expect(within(dialog).getByRole('button', { name: '등록' })).toBeDisabled();
  });
});

describe('AdminCourseDetailPage', () => {
  it('조교에게 데이터 내보내기 탭을 표시하지 않는다', async () => {
    const router = renderAt('/admin/sections/1?sectionId=1&tab=export');

    await screen.findByRole('table', { name: '선택한 분반 기본 설정' });
    expect(
      screen.queryByRole('button', { name: '데이터 내보내기' }),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(router.state.location.search.tab).toBeUndefined(),
    );
  });

  it('다른 교수가 담당한 분반에는 데이터 내보내기 탭을 표시하지 않는다', async () => {
    setProfessorSession(false);
    const router = renderAt('/admin/sections/1?sectionId=1&tab=export');

    await screen.findByRole('table', {
      name: '선택한 분반 기본 설정',
    });
    expect(
      screen.queryByRole('button', { name: '데이터 내보내기' }),
    ).not.toBeInTheDocument();
    await waitFor(() =>
      expect(router.state.location.search.tab).toBeUndefined(),
    );
  });

  it('교수가 현재 분반의 선택한 항목만 ZIP으로 요청한다', async () => {
    const user = userEvent.setup();
    setProfessorSession();

    let requestUrl = '';
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_EXPORTS}`,
        ({ request }) => {
          requestUrl = request.url;
          return HttpResponse.arrayBuffer(validZip, {
            headers: {
              'Content-Disposition':
                "attachment; filename*=UTF-8''section-export.zip",
              'Content-Type': 'application/zip',
            },
          });
        },
      ),
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:section-export');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    let downloadedFileName = '';
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      downloadedFileName = this.download;
    });

    renderAt('/admin/sections/1?sectionId=1&tab=export');
    expect(
      await screen.findByRole('heading', { name: '데이터 내보내기' }),
    ).toBeInTheDocument();
    expect(screen.getByText('전체 15개 중 15개 선택')).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: '전체 선택' }));
    expect(
      screen.getByRole('button', { name: '0개 항목 ZIP 다운로드' }),
    ).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: '제안서' }));
    await user.click(screen.getByRole('checkbox', { name: '메시지' }));
    await user.click(
      screen.getByRole('button', { name: '2개 항목 ZIP 다운로드' }),
    );

    await waitFor(() => expect(requestUrl).not.toBe(''));
    const params = new URL(requestUrl).searchParams;
    expect(params.get('year')).toBe('2026');
    expect(params.get('semester')).toBe('FALL');
    expect(params.getAll('sectionIds')).toEqual(['1']);
    expect(new Set(params.getAll('include'))).toEqual(
      new Set(['proposal', 'message']),
    );
    await waitFor(() =>
      expect(downloadedFileName).toBe(
        '2026-2학기_데이터내려받기_OOP-01분반_교수자용.zip',
      ),
    );
  });

  it('상호 평가만 선택해도 이름 연결용 팀·수강생 명단을 함께 요청한다', async () => {
    const user = userEvent.setup();
    setProfessorSession();
    let requestUrl = '';
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_EXPORTS}`,
        ({ request }) => {
          requestUrl = request.url;
          return HttpResponse.arrayBuffer(validZip, {
            headers: { 'Content-Type': 'application/zip' },
          });
        },
      ),
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:section-export');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    renderAt('/admin/sections/1?sectionId=1&tab=export');
    await screen.findByRole('heading', { name: '데이터 내보내기' });
    await user.click(screen.getByRole('checkbox', { name: '전체 선택' }));
    await user.click(screen.getByRole('checkbox', { name: '상호 평가' }));
    expect(
      screen.getByText(/담당 교수자용 파일에는 평가자/),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole('button', { name: '1개 항목 ZIP 다운로드' }),
    );

    await waitFor(() => expect(requestUrl).not.toBe(''));
    expect(new Set(new URL(requestUrl).searchParams.getAll('include'))).toEqual(
      new Set(['team', 'students', 'peerEvaluation']),
    );
  });

  it('상위 항목 선택 후 하위 항목을 빼면 일부 선택과 요약을 갱신한다', async () => {
    const user = userEvent.setup();
    setProfessorSession();
    renderAt('/admin/sections/1?sectionId=1&tab=export');
    await screen.findByRole('heading', { name: '데이터 내보내기' });

    await user.click(screen.getByRole('checkbox', { name: '전체 선택' }));
    await user.click(screen.getByRole('checkbox', { name: '팀·수강' }));
    expect(screen.getByRole('checkbox', { name: '사전 정보' })).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: '사전 정보' }));

    expect(
      screen.getByRole('checkbox', { name: '팀·수강' }),
    ).toBePartiallyChecked();
    expect(
      screen.getByRole('checkbox', { name: '전체 선택' }),
    ).toBePartiallyChecked();
    const summary = screen.getByRole('complementary', {
      name: '선택한 데이터',
    });
    expect(within(summary).getByText('팀·수강 · 2개')).toBeInTheDocument();
    expect(within(summary).queryByText('사전 정보')).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '2개 항목 ZIP 다운로드' }),
    ).toBeEnabled();
    await user.click(screen.getByRole('checkbox', { name: '팀·수강' }));
    expect(screen.getByRole('checkbox', { name: '사전 정보' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '팀·수강' })).toBeChecked();
  });

  it('다운로드를 연속으로 눌러도 요청은 하나만 보낸다', async () => {
    setProfessorSession();
    let requests = 0;
    let finishRequest: (() => void) | undefined;
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_EXPORTS}`,
        async () => {
          requests += 1;
          await new Promise<void>(resolve => {
            finishRequest = resolve;
          });
          return HttpResponse.arrayBuffer(validZip);
        },
      ),
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:section-export');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    renderAt('/admin/sections/1?sectionId=1&tab=export');
    const button = await screen.findByRole('button', {
      name: '15개 항목 ZIP 다운로드',
    });
    fireEvent.click(button);
    fireEvent.click(button);
    await waitFor(() => expect(requests).toBe(1));
    expect(button).toBeDisabled();
    finishRequest?.();
    await waitFor(() => expect(button).toBeEnabled());
    expect(requests).toBe(1);
  });

  it('다운로드 중 탭을 다시 열어도 요청과 파일 저장은 한 번만 한다', async () => {
    const user = userEvent.setup();
    setProfessorSession();
    let requests = 0;
    let finishRequest: (() => void) | undefined;
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_EXPORTS}`,
        async () => {
          requests += 1;
          await new Promise<void>(resolve => {
            finishRequest = resolve;
          });
          return HttpResponse.arrayBuffer(validZip);
        },
      ),
    );
    const createObjectURL = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:section-export');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const saveClick = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    renderAt('/admin/sections/1?sectionId=1&tab=export');
    await screen.findByRole('checkbox', { name: '사전 정보' });
    await user.click(screen.getByRole('checkbox', { name: '사전 정보' }));
    fireEvent.click(
      await screen.findByRole('button', {
        name: '14개 항목 ZIP 다운로드',
      }),
    );
    await waitFor(() => expect(requests).toBe(1));

    const tabs = screen.getByRole('navigation', {
      name: '강좌·분반 관리 메뉴',
    });
    await user.click(within(tabs).getByRole('button', { name: '기본 설정' }));
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: '데이터 내보내기' }),
      ).not.toBeInTheDocument(),
    );
    await user.click(
      within(tabs).getByRole('button', { name: '데이터 내보내기' }),
    );
    const reopenedButton = await screen.findByRole('button', {
      name: '14개 항목 ZIP 다운로드',
    });
    expect(
      screen.getByRole('checkbox', { name: '사전 정보' }),
    ).not.toBeChecked();
    expect(reopenedButton).toBeDisabled();
    fireEvent.click(reopenedButton);
    expect(requests).toBe(1);

    finishRequest?.();
    await waitFor(() => expect(reopenedButton).toBeEnabled());
    expect(requests).toBe(1);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(saveClick).toHaveBeenCalledTimes(1);
  });

  it('다운로드 중 강좌 상세 경로를 떠났다가 돌아와도 다시 요청하지 않는다', async () => {
    const user = userEvent.setup();
    setProfessorSession();
    let requests = 0;
    let finishRequest: (() => void) | undefined;
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_EXPORTS}`,
        async () => {
          requests += 1;
          await new Promise<void>(resolve => {
            finishRequest = resolve;
          });
          return HttpResponse.arrayBuffer(validZip);
        },
      ),
    );
    const createObjectURL = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:section-export');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const saveClick = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    const router = renderAt('/admin/sections/1?sectionId=1&tab=export');
    await screen.findByRole('checkbox', { name: '사전 정보' });
    await user.click(screen.getByRole('checkbox', { name: '사전 정보' }));
    fireEvent.click(
      screen.getByRole('button', { name: '14개 항목 ZIP 다운로드' }),
    );
    await waitFor(() => expect(requests).toBe(1));

    await user.click(screen.getByRole('link', { name: '강좌·분반 관리' }));
    await screen.findByRole('table', {
      name: '객체지향 프로그래밍 · 2026년 2학기 분반 목록',
    });
    await router.navigate({
      params: { courseId: '1' },
      search: { sectionId: 1, tab: 'export' },
      to: '/admin/sections/$courseId',
    });

    const reopenedButton = await screen.findByRole('button', {
      name: '14개 항목 ZIP 다운로드',
    });
    expect(reopenedButton).toBeDisabled();
    fireEvent.click(reopenedButton);
    expect(requests).toBe(1);

    finishRequest?.();
    await waitFor(() => expect(reopenedButton).toBeEnabled());
    expect(requests).toBe(1);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(saveClick).toHaveBeenCalledTimes(1);
  });

  it('다운로드 실패 이유를 유지하고 다시 시도할 수 있다', async () => {
    const user = userEvent.setup();
    setProfessorSession();
    let requests = 0;
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_EXPORTS}`, () => {
        requests += 1;
        return requests === 1
          ? HttpResponse.json({ code: 'EXPORT_FAILED' }, { status: 503 })
          : HttpResponse.arrayBuffer(validZip);
      }),
    );
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:section-export');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    renderAt('/admin/sections/1?sectionId=1&tab=export');
    const button = await screen.findByRole('button', {
      name: '15개 항목 ZIP 다운로드',
    });
    const summary = screen.getByRole('complementary', {
      name: '선택한 데이터',
    });
    await user.click(button);
    expect(await within(summary).findByRole('alert')).toHaveTextContent(
      'ZIP 파일을 다운로드하지 못했습니다',
    );
    expect(button).toBeEnabled();

    await user.click(button);
    await waitFor(() => expect(requests).toBe(2));
    await waitFor(() =>
      expect(within(summary).queryByRole('alert')).not.toBeInTheDocument(),
    );
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  it('같은 세션에서는 오류를 유지하고 다시 로그인하면 이전 오류를 숨긴다', async () => {
    const user = userEvent.setup();
    setProfessorSession();
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_EXPORTS}`, () =>
        HttpResponse.json({ code: 'EXPORT_FAILED' }, { status: 503 }),
      ),
    );

    const router = renderAt('/admin/sections/1?sectionId=1&tab=export');
    await user.click(
      await screen.findByRole('button', {
        name: '15개 항목 ZIP 다운로드',
      }),
    );
    expect(
      await screen.findByText(/ZIP 파일을 다운로드하지 못했습니다/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: '강좌·분반 관리' }));
    await screen.findByRole('table', {
      name: '객체지향 프로그래밍 · 2026년 2학기 분반 목록',
    });
    await router.navigate({
      params: { courseId: '1' },
      search: { sectionId: 1, tab: 'export' },
      to: '/admin/sections/$courseId',
    });
    expect(
      await screen.findByText(/ZIP 파일을 다운로드하지 못했습니다/),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: '강좌·분반 관리' }));
    await screen.findByRole('table', {
      name: '객체지향 프로그래밍 · 2026년 2학기 분반 목록',
    });
    useAuthStore.setState(state => ({
      sessionEpoch: state.sessionEpoch + 1,
    }));
    await router.navigate({
      params: { courseId: '1' },
      search: { sectionId: 1, tab: 'export' },
      to: '/admin/sections/$courseId',
    });

    const button = await screen.findByRole('button', {
      name: '15개 항목 ZIP 다운로드',
    });
    expect(button).toBeEnabled();
    expect(
      screen.queryByText(/ZIP 파일을 다운로드하지 못했습니다/),
    ).not.toBeInTheDocument();
  });

  it('다운로드 중 세션이 바뀌어도 잠금을 유지하고 이전 실패를 새 세션에 표시하지 않는다', async () => {
    const user = userEvent.setup();
    setProfessorSession();
    let requests = 0;
    let finishRequest: (() => void) | undefined;
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_EXPORTS}`,
        async () => {
          requests += 1;
          if (requests === 1) {
            await new Promise<void>(resolve => {
              finishRequest = resolve;
            });
            return HttpResponse.json(
              { code: 'EXPORT_FAILED' },
              { status: 503 },
            );
          }
          return HttpResponse.arrayBuffer(validZip);
        },
      ),
    );
    const createObjectURL = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:section-export');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    const router = renderAt('/admin/sections/1?sectionId=1&tab=export');
    fireEvent.click(
      await screen.findByRole('button', {
        name: '15개 항목 ZIP 다운로드',
      }),
    );
    await waitFor(() => expect(requests).toBe(1));
    await user.click(screen.getByRole('link', { name: '강좌·분반 관리' }));
    await screen.findByRole('table', {
      name: '객체지향 프로그래밍 · 2026년 2학기 분반 목록',
    });
    useAuthStore.setState(state => ({
      sessionEpoch: state.sessionEpoch + 1,
    }));
    await router.navigate({
      params: { courseId: '1' },
      search: { sectionId: 1, tab: 'export' },
      to: '/admin/sections/$courseId',
    });

    const button = await screen.findByRole('button', {
      name: '15개 항목 ZIP 다운로드',
    });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(requests).toBe(1);

    finishRequest?.();
    await waitFor(() => expect(button).toBeEnabled());
    expect(
      screen.queryByText(/ZIP 파일을 다운로드하지 못했습니다/),
    ).not.toBeInTheDocument();
    await user.click(button);
    await waitFor(() => expect(requests).toBe(2));
    await waitFor(() => expect(createObjectURL).toHaveBeenCalledTimes(1));
  });

  it('전송이 끝나지 않은 ZIP은 저장하지 않고 재시도를 안내한다', async () => {
    const user = userEvent.setup();
    setProfessorSession();
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_EXPORTS}`, () =>
        HttpResponse.arrayBuffer(new Uint8Array([80, 75, 3, 4]).buffer),
      ),
    );
    const createObjectURL = vi.spyOn(URL, 'createObjectURL');

    renderAt('/admin/sections/1?sectionId=1&tab=export');
    await screen.findByRole('heading', { name: '데이터 내보내기' });
    await user.click(
      screen.getByRole('button', { name: '15개 항목 ZIP 다운로드' }),
    );

    expect(
      await screen.findByText(/ZIP 파일을 다운로드하지 못했습니다/),
    ).toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('내보내기 권한이 거부되면 파일을 저장하지 않고 이유를 표시한다', async () => {
    const user = userEvent.setup();
    setProfessorSession();
    server.use(
      http.get(`${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_EXPORTS}`, () =>
        HttpResponse.json({ code: 'FORBIDDEN' }, { status: 403 }),
      ),
    );
    const createObjectURL = vi.spyOn(URL, 'createObjectURL');

    renderAt('/admin/sections/1?sectionId=1&tab=export');
    await screen.findByRole('heading', { name: '데이터 내보내기' });
    await user.click(
      screen.getByRole('button', { name: '15개 항목 ZIP 다운로드' }),
    );

    expect(
      await screen.findByText('이 분반의 데이터를 내보낼 권한이 없습니다.'),
    ).toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('분반 없는 상세 주소는 목록으로 이동하고 목록에서 선택한 분반을 연다', async () => {
    const user = userEvent.setup();
    createAdminSection({
      capacity: 35,
      classTime: '화요일 3-4교시',
      code: 'OOP-02',
      courseId: 1,
      professorId: demoAdmin.studentNumber,
    });

    const router = renderAt('/admin/sections/1');

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/sections'),
    );
    const list = await screen.findByRole('table', {
      name: '객체지향 프로그래밍 · 2026년 2학기 분반 목록',
    });
    await user.click(
      within(list).getByRole('row', {
        name: 'OOP-01 분반 운영 화면 열기',
      }),
    );
    expect(
      screen.queryByRole('combobox', { name: '현재 분반' }),
    ).not.toBeInTheDocument();
    await user.click(screen.getByRole('link', { name: '강좌·분반 관리' }));
    const updatedList = await screen.findByRole('table', {
      name: '객체지향 프로그래밍 · 2026년 2학기 분반 목록',
    });
    await user.click(
      within(updatedList).getByRole('row', {
        name: 'OOP-02 분반 운영 화면 열기',
      }),
    );

    expect(
      await screen.findByRole('heading', { name: /^OOP-02 분반/ }),
    ).toBeInTheDocument();
    expect(router.state.location.search).toMatchObject({ sectionId: 3 });
  });

  it('기본 설정, 수강생, 팀 구성, 사전 정보를 한 화면의 탭으로 제공한다', async () => {
    const user = userEvent.setup();
    renderAt('/admin/sections/1?sectionId=1');

    expect(
      await screen.findByRole('table', { name: '선택한 분반 기본 설정' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByRole('heading', { name: '데이터 업로드' }),
    ).toBeInTheDocument();
    const scheduleTable = await screen.findByRole('table', {
      name: '분반 진행 일정',
    });
    const milestoneLink = within(scheduleTable).getByRole('link', {
      name: '제안서 마일스톤 상세 보기',
    });
    const milestoneUrl = new URL(
      milestoneLink.getAttribute('href')!,
      'https://aics.test',
    );
    expect(milestoneUrl.pathname).toBe('/admin/milestones/101');
    expect(milestoneUrl.searchParams.get('sectionId')).toBe('1');

    await user.click(
      within(
        screen.getByRole('navigation', { name: '강좌·분반 관리 메뉴' }),
      ).getByRole('button', { name: '수강생' }),
    );
    expect(
      await screen.findByRole('heading', { name: '수강생 목록' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: 'OOP-01 팀 구성' }),
    ).not.toBeInTheDocument();
    await user.click(
      within(
        screen.getByRole('navigation', { name: '강좌·분반 관리 메뉴' }),
      ).getByRole('button', { name: '팀 구성' }),
    );
    expect(
      await screen.findByRole('heading', { name: 'OOP-01 팀 구성' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('heading', { name: '수강생 목록' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('combobox', { name: '분반 선택' }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '사전 정보' }));
    const preSurveyHeader = (
      await screen.findByRole('heading', { name: '사전 정보 내역' })
    ).closest('header');
    expect(preSurveyHeader).not.toBeNull();
    expect(
      screen.queryByRole('combobox', { name: '분반' }),
    ).not.toBeInTheDocument();
    expect(
      within(preSurveyHeader!).getByRole('button', {
        name: '사전 정보 다운로드',
      }),
    ).toBeEnabled();
    expect(
      await within(preSurveyHeader!).findByText(
        /전체 \d+명 · 제출 \d+명 · 미제출 \d+명/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /사전 정보 (펼치기|접기)/ }),
    ).not.toBeInTheDocument();
  });

  it('진행 일정에서 제출물 현황 Excel 다운로드 대화상자를 연다', async () => {
    const user = userEvent.setup();
    renderAt('/admin/sections/1?sectionId=1');

    const button = await screen.findByRole(
      'button',
      { name: '제출물 현황 다운로드' },
      { timeout: 5000 },
    );
    await user.click(button);

    const dialog = screen.getByRole('dialog', {
      name: '제출물 현황 Excel 다운로드',
    });
    expect(
      within(dialog).getByText(
        '선택한 기준일을 기준으로 OOP-01 분반 전체 팀의 제출물 현황을 Excel 파일로 내려받습니다.',
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText('기준일')).toBeInTheDocument();
    expect(
      within(dialog).getByRole('button', { name: '다운로드' }),
    ).toBeDisabled();
  });

  it('데이터 내보내기에서 기준일 없이 전체 항목을 ZIP으로 선택한다', async () => {
    setProfessorSession();
    renderAt('/admin/sections/1?sectionId=1&tab=export');

    const exportPanel = await screen.findByRole('region', {
      name: '데이터 내보내기',
    });
    expect(within(exportPanel).queryByText('기준일')).not.toBeInTheDocument();
    expect(
      within(exportPanel).getByText('날짜 기준 선택은 지원하지 않습니다.', {
        exact: false,
      }),
    ).toBeInTheDocument();
    expect(
      within(exportPanel).getByRole('checkbox', { name: '전체 선택' }),
    ).toBeChecked();
    expect(
      within(exportPanel).getByText('전체 15개 중 15개 선택'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: '15개 항목 ZIP 다운로드' }),
    ).toBeEnabled();
  });

  it('진행 일정에서 마일스톤 관리 화면으로 이동한다', async () => {
    const user = userEvent.setup();
    const router = renderAt('/admin/sections/1?sectionId=1');

    await screen.findByRole('table', {
      name: '분반 진행 일정',
    });
    await user.click(screen.getByRole('button', { name: '마일스톤 관리' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/milestones'),
    );
    expect(router.state.location.search).toMatchObject({ sectionId: 1 });
  });

  it('사전 정보 내역을 8명씩 나누고 페이지를 전환한다', async () => {
    const user = userEvent.setup();
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_ENROLLMENTS(':sectionId')}`,
        () =>
          HttpResponse.json({
            contents: Array.from({ length: 9 }, (_, index) => {
              const number = String(index + 1).padStart(2, '0');
              return {
                createdAt: '2026-10-10T00:00:00.000Z',
                email: `survey-${number}@example.com`,
                id: index + 1,
                major: '컴퓨터공학과',
                name: `사전 정보 학생 ${number}`,
                phone: '010-1234-5678',
                role: 'STUDENT',
                status: 'ACTIVE',
                studentNumber: `202700${number}`,
              };
            }),
          }),
      ),
    );

    renderAt('/admin/sections/1?sectionId=1&tab=survey');

    const table = await screen.findByRole('table', {
      name: '사전 정보 내역',
    });
    expect(within(table).getByText('사전 정보 학생 01')).toBeInTheDocument();
    expect(
      within(table).queryByText('사전 정보 학생 09'),
    ).not.toBeInTheDocument();

    const pagination = screen.getByRole('navigation', {
      name: '사전 정보 내역 페이지 이동',
    });
    await user.click(
      within(pagination).getByRole('button', { name: '다음 페이지' }),
    );

    expect(
      await within(table).findByText('사전 정보 학생 09'),
    ).toBeInTheDocument();
    expect(
      within(table).queryByText('사전 정보 학생 01'),
    ).not.toBeInTheDocument();
  });

  it('학생 명단과 팀 명단이 모두 업로드되면 데이터 업로드를 기본 설정 맨 아래에 둔다', async () => {
    server.use(
      http.get(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_ROSTER_IMPORT_STATUS(
          ':sectionId',
        )}`,
        () =>
          HttpResponse.json({
            studentRoster: {
              appliedAt: '2026-10-10T10:00:00Z',
              fileName: '학생 명단.xlsx',
            },
            teamRoster: {
              appliedAt: '2026-10-10T10:10:00Z',
              fileName: '팀 명단.xlsx',
            },
          }),
      ),
    );

    renderAt('/admin/sections/1?sectionId=1');

    await waitFor(() => {
      const scheduleSection = screen
        .getByRole('table', { name: '분반 진행 일정' })
        .closest('section');
      const uploadSection = screen
        .getByRole('heading', { name: '데이터 업로드' })
        .closest('section');

      expect(scheduleSection).not.toBeNull();
      expect(uploadSection).not.toBeNull();
      expect(
        scheduleSection!.compareDocumentPosition(uploadSection!) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });

  it('사전 정보 패널에는 현재 강좌 조회로 불러온 분반만 전달한다', async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      currentUser: {
        ...demoAdmin,
        sections: [
          {
            ...demoAdmin.sections[0]!,
            code: '다른 강좌 분반',
            id: '999',
            name: '다른 강좌 분반',
          },
        ],
      },
    });

    renderAt('/admin/sections/1?sectionId=1');

    await user.click(await screen.findByRole('button', { name: '사전 정보' }));

    expect(
      await screen.findByRole('heading', { name: '사전 정보 내역' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('다른 강좌 분반')).not.toBeInTheDocument();
  });

  it('분반을 등록하면 표에 추가된다', async () => {
    const user = userEvent.setup();
    renderAt('/admin/sections');
    await screen.findByRole('group', {
      name: '객체지향 프로그래밍 · 2026년 2학기 강좌 관리',
    });

    await user.click(
      within(getCourseSection('객체지향 프로그래밍', 2026, '2학기')).getByRole(
        'button',
        { name: '분반 등록' },
      ),
    );
    const dialog = await screen.findByRole('dialog', {
      name: '객체지향 프로그래밍 분반 등록',
    });
    expect(
      within(dialog).queryByText('담당 교수: 관리자'),
    ).not.toBeInTheDocument();
    await user.type(
      within(dialog).getByRole('textbox', { name: /분반 코드/ }),
      'OOP-02',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: /수업 시간/ }),
      '수요일 3-4교시',
    );
    await user.click(within(dialog).getByRole('button', { name: '등록' }));

    expect(
      await screen.findByRole('row', {
        name: 'OOP-02 분반 운영 화면 열기',
      }),
    ).toBeInTheDocument();
  });

  it('분반 생성 후 목록 갱신이 실패하면 같은 분반을 다시 등록하지 않는다', async () => {
    const user = userEvent.setup();
    let sectionCreateRequests = 0;
    server.use(
      http.post(`${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_SECTIONS}`, () => {
        sectionCreateRequests += 1;
        return HttpResponse.json({ id: 99 }, { status: 201 });
      }),
      http.get(`${API_BASE_URL}${ENDPOINTS.USER.ME}`, () =>
        HttpResponse.json({ code: 'REFRESH_FAILED' }, { status: 500 }),
      ),
    );
    renderAt('/admin/sections');
    await screen.findByRole('row', {
      name: 'OOP-01 분반 운영 화면 열기',
    });

    await user.click(
      within(getCourseSection('객체지향 프로그래밍', 2026, '2학기')).getByRole(
        'button',
        { name: '분반 등록' },
      ),
    );
    const dialog = await screen.findByRole('dialog', {
      name: '객체지향 프로그래밍 분반 등록',
    });
    const codeInput = within(dialog).getByRole('textbox', {
      name: /분반 코드/,
    });
    await user.type(codeInput, 'OOP-02');
    await user.type(
      within(dialog).getByRole('textbox', { name: /수업 시간/ }),
      '수요일 3-4교시',
    );
    await user.click(within(dialog).getByRole('button', { name: '등록' }));

    expect(
      await within(dialog).findByText('분반 목록을 새로고침하지 못했습니다.'),
    ).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: '등록' })).toBeDisabled();

    await user.click(codeInput);
    await user.keyboard('{Enter}');
    await waitFor(() => expect(sectionCreateRequests).toBe(1));
  });

  it('분반 설정 버튼으로 설정을 열고 취소할 수 있다', async () => {
    const user = userEvent.setup();
    renderAt('/admin/sections/1?sectionId=1');
    await user.click(await screen.findByRole('button', { name: '분반 설정' }));
    const settingsDialog = await screen.findByRole('dialog', {
      name: '분반 정보 수정',
    });
    expect(
      within(settingsDialog).getByRole('heading', { name: '온보딩 기간' }),
    ).toBeInTheDocument();
    expect(
      within(settingsDialog).getByText(
        '시작일 00:00부터 팀원이 공개되고, 설정한 시작 시각부터 연락처 공개와 팀장 선정을 진행할 수 있습니다.',
      ),
    ).toBeInTheDocument();
    expect(within(settingsDialog).queryByText(/선택/)).not.toBeInTheDocument();
    await user.click(
      within(settingsDialog).getByRole('button', { name: '취소' }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole('dialog', { name: '분반 정보 수정' }),
      ).not.toBeInTheDocument(),
    );
  });

  it('분반 설정을 저장하는 동안 모든 설정 입력을 잠근다', async () => {
    const user = userEvent.setup();
    let resolveSectionUpdate: (() => void) | undefined;
    server.use(
      http.patch(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_SECTION(':sectionId')}`,
        async () => {
          await new Promise<void>(resolve => {
            resolveSectionUpdate = resolve;
          });
          return HttpResponse.json(updateAdminSectionFixture(1, {})!);
        },
      ),
    );

    renderAt('/admin/sections/1?sectionId=1');
    await user.click(await screen.findByRole('button', { name: '분반 설정' }));

    const settingsDialog = await screen.findByRole('dialog', {
      name: '분반 정보 수정',
    });
    await user.click(
      within(settingsDialog).getByRole('button', { name: '저장' }),
    );
    await waitFor(() => expect(resolveSectionUpdate).toBeTypeOf('function'));

    expect(
      within(settingsDialog).getByRole('textbox', { name: /^분반 코드/ }),
    ).toBeDisabled();
    expect(
      within(settingsDialog).getByRole('textbox', { name: /^수업 시간/ }),
    ).toBeDisabled();
    expect(
      within(settingsDialog).getByRole('textbox', { name: /^정원/ }),
    ).toBeDisabled();
    expect(
      within(settingsDialog).getByRole('combobox', {
        name: '온보딩 시작 날짜',
      }),
    ).toBeDisabled();
    expect(
      within(settingsDialog).getByRole('textbox', {
        name: '온보딩 시작 시간',
      }),
    ).toBeDisabled();
    expect(
      within(settingsDialog).getByRole('combobox', {
        name: '온보딩 종료 날짜',
      }),
    ).toBeDisabled();
    expect(
      within(settingsDialog).getByRole('textbox', {
        name: '온보딩 종료 시간',
      }),
    ).toBeDisabled();

    // This test owns the pending basic-save state only. Closing the dialog also
    // waits for the separate section-list and session refreshes, which are not
    // part of the input-locking contract exercised here.
    resolveSectionUpdate?.();
  });

  it('온보딩 KST 시간을 그대로 조회하고 수정한 시간 그대로 PATCH한다', async () => {
    const user = userEvent.setup();
    updateAdminSectionFixture(1, {
      contactVisibleFrom: '2026-10-24T03:00:00',
      contactVisibleUntil: '2026-10-24T18:00:00',
    });
    let sent: unknown;
    server.use(
      http.patch(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_SECTION_CONTACT_VISIBILITY(':sectionId')}`,
        async ({ request }) => {
          sent = await request.json();
          return HttpResponse.json(updateAdminSectionFixture(1, {})!);
        },
      ),
    );
    renderAt('/admin/sections/1?sectionId=1');
    await user.click(await screen.findByRole('button', { name: '분반 설정' }));
    const dialog = await screen.findByRole('dialog', {
      name: '분반 정보 수정',
    });
    const startTime = within(dialog).getByRole('textbox', {
      name: '온보딩 시작 시간',
    });
    expect(startTime).toHaveValue('03:00');
    expect(
      within(dialog).getByRole('textbox', { name: '온보딩 종료 시간' }),
    ).toHaveValue('18:00');
    fireEvent.change(startTime, { target: { value: '04:00' } });
    fireEvent.blur(startTime);
    await user.click(within(dialog).getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(sent).toEqual({
        visibleFrom: '2026-10-24T04:00:00',
        visibleUntil: '2026-10-24T18:00:00',
      }),
    );
  });

  it('분반 설정에서 삭제 확인 후 표에서 제거한다', async () => {
    const user = userEvent.setup();
    renderAt('/admin/sections/1?sectionId=1');
    await user.click(await screen.findByRole('button', { name: '분반 설정' }));
    const settingsDialog = await screen.findByRole('dialog', {
      name: '분반 정보 수정',
    });

    await user.click(
      within(settingsDialog).getByRole('button', { name: '분반 삭제' }),
    );
    await user.click(
      within(settingsDialog).getByRole('button', { name: '분반 삭제 확인' }),
    );

    await waitFor(() => {
      expect(
        screen.queryByRole('row', { name: 'OOP-01 분반 관리' }),
      ).not.toBeInTheDocument();
    });
  });

  it('조교 관리에서 조교 목록과 등록 버튼을 표시한다', async () => {
    const user = userEvent.setup();
    renderAt('/admin/sections/1?sectionId=1');
    const sectionDialog = await openAssistantDialog(user);
    expect(
      await within(sectionDialog).findByText('등록된 조교가 없습니다.'),
    ).toBeInTheDocument();
    expect(
      within(sectionDialog).getByRole('button', { name: '조교 등록' }),
    ).toBeInTheDocument();
  });

  it('조교를 등록하고 수정한 뒤 현재 분반에서만 제외할 수 있다', async () => {
    const user = userEvent.setup();
    renderAt('/admin/sections/1?sectionId=1');
    const sectionDialog = await openAssistantDialog(user);
    await user.click(
      within(sectionDialog).getByRole('button', { name: '조교 등록' }),
    );
    const enrollmentDialog = await screen.findByRole('dialog', {
      name: '조교 등록',
    });

    await user.type(
      within(enrollmentDialog).getByRole('textbox', { name: '학번' }),
      '202699999',
    );
    await user.type(
      within(enrollmentDialog).getByRole('textbox', { name: '이름' }),
      '테스트 조교',
    );
    await user.type(
      within(enrollmentDialog).getByRole('textbox', { name: '이메일' }),
      'assistant@example.com',
    );
    await user.type(
      within(enrollmentDialog).getByRole('textbox', { name: '전화번호' }),
      '010-0000-0000',
    );
    await user.type(
      within(enrollmentDialog).getByLabelText('초기 비밀번호'),
      'password123',
    );
    await user.click(
      within(enrollmentDialog).getByRole('button', { name: '조교 등록' }),
    );

    expect(
      await within(sectionDialog).findByText(/테스트 조교/),
    ).toBeInTheDocument();
    await user.click(
      within(sectionDialog).getByRole('button', { name: '수정' }),
    );
    const editDialog = await screen.findByRole('dialog', {
      name: '조교 정보 수정',
    });
    expect(
      within(editDialog).getByRole('textbox', { name: '이름' }),
    ).toHaveValue('테스트 조교');
    await user.clear(within(editDialog).getByRole('textbox', { name: '이름' }));
    await user.type(
      within(editDialog).getByRole('textbox', { name: '이름' }),
      '수정된 조교',
    );
    await user.click(
      within(editDialog).getByRole('button', { name: '수정 저장' }),
    );
    expect(
      await within(sectionDialog).findByText(/수정된 조교/),
    ).toBeInTheDocument();

    await user.click(
      within(sectionDialog).getByRole('button', { name: '분반에서 제외' }),
    );
    const deleteDialog = (
      await screen.findByText('조교를 이 분반에서 제외할까요?')
    ).closest('dialog');
    expect(deleteDialog).not.toBeNull();
    expect(
      within(deleteDialog!).getByText(/계정과 다른 분반 소속은 유지됩니다/),
    ).toBeInTheDocument();
    await user.click(
      within(deleteDialog!).getByRole('button', { name: '분반에서 제외' }),
    );
    await waitFor(() => {
      expect(
        within(sectionDialog).queryByText(/수정된 조교/),
      ).not.toBeInTheDocument();
    });
  });

  it('조교 등록 비밀번호는 조합과 무관하게 8자 이상 64자 이하만 허용한다', async () => {
    const user = userEvent.setup();
    renderAt('/admin/sections/1?sectionId=1');
    const sectionDialog = await openAssistantDialog(user);
    await user.click(
      within(sectionDialog).getByRole('button', { name: '조교 등록' }),
    );
    const dialog = await screen.findByRole('dialog', { name: '조교 등록' });

    await user.type(
      within(dialog).getByRole('textbox', { name: '학번' }),
      '202688888',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: '이름' }),
      '비밀번호 조교',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: '이메일' }),
      'password@example.com',
    );
    await user.type(
      within(dialog).getByRole('textbox', { name: '전화번호' }),
      '010-0000-0000',
    );
    const password = within(dialog).getByLabelText('초기 비밀번호');
    const submit = within(dialog).getByRole('button', { name: '조교 등록' });

    await user.type(password, '1234567');
    expect(submit).toBeDisabled();
    expect(
      within(dialog).getByText('비밀번호는 8자 이상 64자 이하여야 합니다.'),
    ).toBeInTheDocument();

    await user.type(password, '8');
    expect(submit).toBeEnabled();

    await user.type(password, 'a'.repeat(57));
    expect(submit).toBeDisabled();
  });

  it('강좌 정보 수정에서 운영 상태를 보관됨으로 바꾼다', async () => {
    const user = userEvent.setup();
    renderAt('/admin/sections');
    await screen.findByRole('article', {
      name: '객체지향 프로그래밍 · 2026년 2학기 강좌 요약',
    });

    await user.click(
      within(
        screen.getByRole('article', {
          name: '객체지향 프로그래밍 · 2026년 2학기 강좌 요약',
        }),
      ).getByRole('button', { name: '강좌 정보 수정' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: '강좌 상세 및 수정',
    });
    await user.click(
      within(dialog).getByRole('combobox', { name: '운영 상태' }),
    );
    await user.click(screen.getByRole('option', { name: '보관됨' }));
    await user.click(within(dialog).getByRole('button', { name: '수정 저장' }));

    expect((await screen.findAllByText('보관됨')).length).toBeGreaterThan(0);
  });

  it('강좌를 삭제하면 목록으로 돌아간다', async () => {
    const user = userEvent.setup();
    const router = renderAt('/admin/sections');
    await screen.findByRole('article', {
      name: '객체지향 프로그래밍 · 2026년 2학기 강좌 요약',
    });

    await user.click(
      within(
        screen.getByRole('group', {
          name: '객체지향 프로그래밍 · 2026년 2학기 강좌 관리',
        }),
      ).getByRole('button', { name: '강좌 삭제' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: '강좌 삭제 확인',
    });
    await user.click(within(dialog).getByRole('button', { name: '삭제' }));

    await waitFor(() =>
      expect(router.state.location.pathname).toBe('/admin/sections'),
    );
    expect(
      await screen.findByRole('article', {
        name: '웹 프로그래밍 · 2027년 1학기 강좌 요약',
      }),
    ).toBeVisible();
    await waitFor(() =>
      expect(
        screen.queryByRole('article', {
          name: '객체지향 프로그래밍 · 2026년 2학기 강좌 요약',
        }),
      ).not.toBeInTheDocument(),
    );
    expect(
      screen.getAllByRole('article', {
        name: /객체지향 프로그래밍 · .* 강좌 요약/,
      }),
    ).toHaveLength(1);
  });
});

describe('admin section API contract', () => {
  it('산출물 요약은 선택한 기준일을 쿼리로 전달한다', async () => {
    const response = await fetch(
      `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_ARTIFACT_SUMMARY('1')}?asOf=2026-09-15`,
      { headers: { Authorization: `Bearer ${demoAdminAccessToken}` } },
    );
    const body = (await response.json()) as {
      asOf: string;
      contents: Array<{ teamName: string }>;
    };

    expect(response.status).toBe(200);
    expect(body.asOf).toBe('2026-09-15');
    expect(body.contents).toEqual(
      expect.arrayContaining([expect.objectContaining({ teamName: '1팀' })]),
    );
  });

  it('산출물 다운로드는 두 시트가 담긴 Excel 파일을 반환한다', async () => {
    const response = await fetch(
      `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_ARTIFACT_DOWNLOAD('1')}?asOf=2026-09-15`,
      { headers: { Authorization: `Bearer ${demoAdminAccessToken}` } },
    );
    const workbook = new ExcelJS.Workbook();

    await workbook.xlsx.load(await response.arrayBuffer());

    expect(response.status).toBe(200);
    expect(workbook.worksheets.map(sheet => sheet.name)).toEqual([
      '팀별 요약',
      '단계별 제출 현황',
    ]);
    expect(
      workbook.getWorksheet('단계별 제출 현황')?.getCell(1, 13).value,
    ).toBe('전체 파일 용량');
  });

  it('산출물 다운로드 파일명은 요청한 분반 코드를 사용한다', async () => {
    updateAdminSectionFixture(1, { code: 'OOP-99' });
    const response = await fetch(
      `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_ARTIFACT_DOWNLOAD('1')}?asOf=2026-09-15`,
      { headers: { Authorization: `Bearer ${demoAdminAccessToken}` } },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toContain(
      "filename*=UTF-8''OOP-99-%EC%82%B0%EC%B6%9C%EB%AC%BC-2026-09-15.xlsx",
    );
  });

  it('담당하지 않는 분반의 산출물 조회는 403으로 처리한다', async () => {
    const presentationProfessor = demoUserAccounts.find(
      account => account.accessToken === demoPresentationProfessorAccessToken,
    );
    if (!presentationProfessor)
      throw new Error('발표 데모 교수 계정이 필요합니다.');

    const authenticationSpy = vi
      .spyOn(authSession, 'getMockAuthenticatedAccount')
      .mockReturnValue({
        ...presentationProfessor,
        user: {
          ...presentationProfessor.user,
          sections: presentationProfessor.user.sections.filter(
            section => String(section.id) === '1',
          ),
        },
      });
    try {
      const response = await fetch(
        `${API_BASE_URL}${ENDPOINTS.ADMIN.SECTION_ARTIFACT_SUMMARY('2')}?asOf=2026-09-15`,
        {
          headers: {
            Authorization: `Bearer ${demoPresentationProfessorAccessToken}`,
          },
        },
      );

      expect(response.status).toBe(403);
    } finally {
      authenticationSpy.mockRestore();
    }
  });

  it('분반 PATCH의 잘못된 body를 400으로 처리한다', async () => {
    const response = await fetch(
      `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_SECTION(1)}`,
      {
        body: 'null',
        headers: {
          Authorization: `Bearer ${demoAdminAccessToken}`,
          'Content-Type': 'application/json',
        },
        method: 'PATCH',
      },
    );

    expect(response.status).toBe(400);
  });

  it('분반 재배정 필드는 기본 정보 PATCH에서 거부한다', async () => {
    const response = await fetch(
      `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_SECTION(1)}`,
      {
        body: JSON.stringify({ courseId: 2 }),
        headers: {
          Authorization: `Bearer ${demoAdminAccessToken}`,
          'Content-Type': 'application/json',
        },
        method: 'PATCH',
      },
    );

    expect(response.status).toBe(400);
  });

  it('공개 기간이 역전되면 PATCH를 400으로 처리한다', async () => {
    const response = await fetch(
      `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_SECTION_CONTACT_VISIBILITY(1)}`,
      {
        body: JSON.stringify({
          visibleFrom: '2026-10-08T23:59:59',
          visibleUntil: '2026-10-01T09:00:00',
        }),
        headers: {
          Authorization: `Bearer ${demoAdminAccessToken}`,
          'Content-Type': 'application/json',
        },
        method: 'PATCH',
      },
    );

    expect(response.status).toBe(400);
  });

  it('공개 기간을 null로 보내면 공개 설정을 해제한다', async () => {
    const response = await fetch(
      `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_SECTION_CONTACT_VISIBILITY(1)}`,
      {
        body: JSON.stringify({ visibleFrom: null, visibleUntil: null }),
        headers: {
          Authorization: `Bearer ${demoAdminAccessToken}`,
          'Content-Type': 'application/json',
        },
        method: 'PATCH',
      },
    );
    const updated = (await response.json()) as {
      contactVisibleFrom: string | null;
      contactVisibleUntil: string | null;
    };

    expect(response.status).toBe(200);
    expect(updated.contactVisibleFrom).toBeNull();
    expect(updated.contactVisibleUntil).toBeNull();
  });

  it('분반 기본 정보와 공개 기간 PATCH를 각각 저장한다', async () => {
    const headers = {
      Authorization: `Bearer ${demoAdminAccessToken}`,
      'Content-Type': 'application/json',
    };
    const basicResponse = await fetch(
      `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_SECTION(1)}`,
      {
        body: JSON.stringify({
          capacity: 45,
          classTime: '목요일 1-2교시',
          code: 'OOP-01A',
        }),
        headers,
        method: 'PATCH',
      },
    );
    const visibilityResponse = await fetch(
      `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_SECTION_CONTACT_VISIBILITY(1)}`,
      {
        body: JSON.stringify({
          visibleFrom: '2026-10-01T09:00:00',
          visibleUntil: '2026-10-08T23:59:59',
        }),
        headers,
        method: 'PATCH',
      },
    );
    const updated = (await visibilityResponse.json()) as {
      capacity: number;
      code: string;
      contactVisibleFrom: string;
      contactVisibleUntil: string;
    };

    expect(basicResponse.status).toBe(200);
    expect(visibilityResponse.status).toBe(200);
    expect(updated).toMatchObject({
      capacity: 45,
      code: 'OOP-01A',
      contactVisibleFrom: '2026-10-01T09:00:00',
      contactVisibleUntil: '2026-10-08T23:59:59',
    });

    const studentSectionsResponse = await fetch(
      `${API_BASE_URL}${ENDPOINTS.SECTION.MY_SECTIONS}`,
      { headers: { Cookie: `accessToken=${demoAccessToken}` } },
    );
    const studentSections = (await studentSectionsResponse.json()) as {
      contents: Array<{
        contactVisibleFrom: string | null;
        contactVisibleUntil: string | null;
        id: number;
      }>;
    };

    expect(studentSectionsResponse.status).toBe(200);
    expect(studentSections.contents).toContainEqual(
      expect.objectContaining({
        contactVisibleFrom: '2026-10-01T09:00:00',
        contactVisibleUntil: '2026-10-08T23:59:59',
        id: 1,
      }),
    );
  });

  it('교수 분반 조회에서 담당한 모든 강좌의 분반을 반환한다', async () => {
    const response = await fetch(
      `${API_BASE_URL}${ENDPOINTS.ADMIN.OOP_SECTIONS}?professorId=${demoAdmin.studentNumber}`,
      { headers: { Authorization: `Bearer ${demoAdminAccessToken}` } },
    );
    const body = (await response.json()) as {
      contents: Array<{ code: string }>;
    };

    expect(response.status).toBe(200);
    expect(body.contents.map(section => section.code)).toEqual(
      expect.arrayContaining(['OOP-01', 'WEB-01']),
    );
  });
});
