import type {
  AdminOopSectionDto,
  AdminRosterImportAppliedDto,
} from '@aics/api-client';
import {
  Badge,
  BreadcrumbItem,
  Breadcrumbs,
  Button,
  Card,
  DateInput,
  Dialog,
  EmptyState,
  Heading,
  IconButton,
  proportional,
  Tab,
  TabList,
  Table,
  Text,
  useToast,
  type DateInputProps,
} from '@aics/design-system';
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { Pencil } from 'lucide-react';
import {
  forwardRef,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type FormEvent,
} from 'react';

import { ROUTES } from '~/app/constants/routes';

import { formatAdminSectionLabel } from '~/shared/lib/formatAdminSectionLabel';
import { saveDownload } from '~/shared/lib/saveDownload';

import {
  SectionAssistantManagement,
  SectionSettingsDialog,
} from '~/features/admin-course/components/AdminCourseDialogs';
import {
  contactVisibilityBadgeVariant,
  contactVisibilityStatus,
} from '~/features/admin-course/model/courseLabels';
import { useAdminOopCourseQuery } from '~/features/admin-course/queries';
import { useAdminOopSectionsQuery } from '~/features/admin-section/queries';
import { useDownloadAdminSectionArtifactsExcelMutation } from '~/features/admin-section-artifact/queries';
import AdminSectionExportPanel from '~/features/admin-section-export/components/AdminSectionExportPanel';
import { useAdminSectionExportDownload } from '~/features/admin-section-export/model/useAdminSectionExportDownload';
import EnrollmentImportDialog from '~/features/admin-student-team/components/EnrollmentImportDialog';
import TeamImportDialog from '~/features/admin-student-team/components/TeamImportDialog';
import {
  useAdminRosterImportStatusQuery,
  useAdminSectionEnrollmentsQuery,
} from '~/features/admin-student-team/queries';
import { useAuthStore } from '~/features/auth/authStore';
import { fetchSessionUser } from '~/features/auth/fetchSessionUser';
import { AdminGeneralMessageDialog } from '~/features/team-message/components';

import { AdminPreSurveyResponses } from '~/widgets/admin-profile/AdminPreSurveyResponses';
import { formatRosterImportAppliedAt } from '~/widgets/admin-profile/formatRosterImportAppliedAt';
import AdminStudentTeamManagement from '~/widgets/admin-student-team/AdminStudentTeamManagement';

import * as styles from './AdminCourseDetailPage.css';
import AdminSectionScheduleTable from './AdminSectionScheduleTable';

type UploadFileKind = 'studentRoster' | 'teamRoster';
export type AdminCourseDetailTab =
  'basic' | 'students' | 'teams' | 'survey' | 'export';

const uploadCopy: Record<
  UploadFileKind,
  { description: string; label: string; title: string }
> = {
  studentRoster: {
    description: '학번 필수, 이름·이메일·전화번호·역할 선택 Excel (.xls/.xlsx)',
    label: '학생 명단 파일 선택',
    title: '학생 명단',
  },
  teamRoster: {
    description: '팀명·학번 필수, 이름·팀장·역할 등 선택 Excel (.xls/.xlsx)',
    label: '팀 구성 명단 파일 선택',
    title: '팀 구성 명단',
  },
};

function rosterImportStatusLabel(
  record: AdminRosterImportAppliedDto | null | undefined,
  isError: boolean,
  isPending: boolean,
) {
  if (isPending) return '불러오는 중';
  if (isError) return '조회 실패';
  if (!record || !record.fileName) return '파일 없음';
  return `${record.fileName} · ${formatRosterImportAppliedAt(record.appliedAt)}`;
}

type CourseBreadcrumbLinkProps = Omit<
  ComponentPropsWithoutRef<typeof Link>,
  'to'
> & { href: string };

// BreadcrumbItem speaks `href`; TanStack Router speaks `to`. Bridge here.
const CourseBreadcrumbLink = forwardRef<
  HTMLAnchorElement,
  CourseBreadcrumbLinkProps
>(function CourseBreadcrumbLink({ href, ...props }, ref) {
  return <Link ref={ref} to={href as '/admin/sections'} {...props} />;
});

function AssistantCount({ sectionId }: { sectionId: string }) {
  const enrollmentsQuery = useAdminSectionEnrollmentsQuery(sectionId);
  if (enrollmentsQuery.isPending) return <>확인 중</>;
  if (enrollmentsQuery.isError) return <>조회 실패</>;
  const count = (enrollmentsQuery.data?.contents ?? []).filter(
    enrollment =>
      enrollment.role === 'ASSISTANT' && enrollment.status === 'ACTIVE',
  ).length;
  return <>{count === 0 ? '없음' : `${count}명`}</>;
}

export default function AdminCourseDetailPage({
  initialSectionId,
  initialTab = 'basic',
}: {
  initialSectionId?: string;
  initialTab?: AdminCourseDetailTab;
}) {
  const navigate = useNavigate({ from: '/admin/sections/$courseId' });
  const toast = useToast();
  const { courseId } = useParams({ from: '/admin/sections/$courseId' });
  const sessionRole = useAuthStore(state => state.sessionRole);
  const currentUser = useAuthStore(state => state.currentUser);
  const setCurrentUser = useAuthStore(state => state.setCurrentUser);
  const numericCourseId = /^\d+$/.test(courseId) ? Number(courseId) : undefined;
  const courseQuery = useAdminOopCourseQuery(numericCourseId);
  const sectionsQuery = useAdminOopSectionsQuery(
    numericCourseId === undefined ? undefined : { courseId: numericCourseId },
  );
  const sections = useMemo(
    () => sectionsQuery.data?.contents ?? [],
    [sectionsQuery.data],
  );
  const [sectionToEdit, setSectionToEdit] = useState<AdminOopSectionDto | null>(
    null,
  );
  const [assistantSection, setAssistantSection] =
    useState<AdminOopSectionDto | null>(null);
  const assistantManagementButtonRef = useRef<HTMLButtonElement | null>(null);
  const [
    shouldRestoreAssistantManagementFocus,
    setShouldRestoreAssistantManagementFocus,
  ] = useState(false);
  const [uploadKind, setUploadKind] = useState<UploadFileKind | null>(null);
  const [uploadSectionId, setUploadSectionId] = useState('');
  const [activeTab, setActiveTab] = useState<AdminCourseDetailTab>(initialTab);
  const [detailSectionId, setDetailSectionId] = useState<string | undefined>(
    initialSectionId,
  );
  const [isGeneralMessageDialogOpen, setIsGeneralMessageDialogOpen] =
    useState(false);
  const [isArtifactDownloadDialogOpen, setIsArtifactDownloadDialogOpen] =
    useState(false);
  const [artifactAsOf, setArtifactAsOf] = useState('');
  const artifactDownloadMutation =
    useDownloadAdminSectionArtifactsExcelMutation();
  const sectionExportDownload = useAdminSectionExportDownload();

  const sectionIds = sections.map(section => String(section.id));
  const sectionIdsKey = sectionIds.join('|');

  useEffect(() => {
    if (!sectionToEdit || !shouldRestoreAssistantManagementFocus) return;

    assistantManagementButtonRef.current?.focus();
    setShouldRestoreAssistantManagementFocus(false);
  }, [sectionToEdit, shouldRestoreAssistantManagementFocus]);

  useEffect(() => {
    if (!sectionsQuery.isSuccess) return;

    const nextSectionId =
      initialSectionId !== undefined && sectionIds.includes(initialSectionId)
        ? initialSectionId
        : undefined;

    setDetailSectionId(nextSectionId);
    if (initialSectionId === undefined || nextSectionId !== undefined) return;

    void navigate({
      replace: true,
      search: previous => ({
        ...previous,
        sectionId: undefined,
      }),
    });
  }, [initialSectionId, navigate, sectionIdsKey, sectionsQuery.isSuccess]);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialSectionId, initialTab]);

  const detailSection = detailSectionId
    ? sections.find(section => String(section.id) === detailSectionId)
    : undefined;
  const detailSectionLabel = detailSection
    ? formatAdminSectionLabel(detailSection)
    : '';
  const detailSectionBreadcrumb = detailSection
    ? detailSectionLabel === detailSection.code
      ? `${detailSection.code} 분반`
      : detailSectionLabel.replace(
          `${detailSection.code} · `,
          `${detailSection.code} 분반 · `,
        )
    : '';
  const canExport =
    currentUser?.globalRole === 'PROFESSOR' &&
    detailSection?.professor.studentNumber === currentUser.studentNumber &&
    currentUser.sections.some(
      section => section.id === detailSectionId && section.role === 'PROFESSOR',
    );
  const visibleTab = activeTab === 'export' && !canExport ? 'basic' : activeTab;
  const detailRosterStatusQuery =
    useAdminRosterImportStatusQuery(detailSectionId);

  useEffect(() => {
    if (activeTab !== 'export' || !detailSection || !currentUser || canExport) {
      return;
    }
    setActiveTab('basic');
    void navigate({
      replace: true,
      search: previous => ({ ...previous, tab: undefined }),
    });
  }, [activeTab, canExport, currentUser, detailSection, navigate]);

  async function refreshCurrentUserSections() {
    if (!sessionRole) return false;
    try {
      setCurrentUser(await fetchSessionUser(sessionRole));
      return true;
    } catch {
      toast({ body: '분반 목록을 새로고침하지 못했습니다.' });
      return false;
    }
  }

  async function refreshSectionsAndSession() {
    const sectionResult = await sectionsQuery.refetch();
    const sessionRefreshed = await refreshCurrentUserSections();
    return !sectionResult.isError && sessionRefreshed;
  }

  const selectedCourseSections = detailSection ? [detailSection] : [];
  const uploadSections = selectedCourseSections.map(section => ({
    classTime: section.classTime,
    code: section.code,
    id: String(section.id),
    name: section.name,
  }));

  function openUpload(kind: UploadFileKind) {
    if (!detailSection) return;
    setUploadKind(kind);
    setUploadSectionId(String(detailSection.id));
  }

  function closeUpload() {
    setUploadKind(null);
    setUploadSectionId('');
  }

  function openArtifactDownloadDialog() {
    setArtifactAsOf('');
    setIsArtifactDownloadDialogOpen(true);
  }

  function closeArtifactDownloadDialog() {
    if (artifactDownloadMutation.isPending) return;
    setIsArtifactDownloadDialogOpen(false);
  }

  function handleArtifactDownload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detailSection || !artifactAsOf || artifactDownloadMutation.isPending) {
      return;
    }

    artifactDownloadMutation.mutate(
      { asOf: artifactAsOf, sectionId: String(detailSection.id) },
      {
        onError: () => {
          toast({
            body: '제출물 현황 Excel 파일을 다운로드하지 못했습니다. 잠시 후 다시 시도해 주세요.',
          });
        },
        onSuccess: download => {
          saveDownload(download.file, download.fileName);
          toast({ body: '제출물 현황 Excel 파일을 다운로드했어요.' });
          setIsArtifactDownloadDialogOpen(false);
        },
      },
    );
  }

  if (numericCourseId === undefined || courseQuery.isError) {
    return (
      <div className={styles.page}>
        <EmptyState
          actions={
            <Button
              label='강좌 목록으로'
              onClick={() => void navigate({ to: ROUTES.ADMIN_SECTIONS })}
              variant='secondary'
            />
          }
          description='강좌가 삭제되었거나 주소가 올바르지 않습니다.'
          title='강좌를 찾을 수 없습니다.'
        />
      </div>
    );
  }
  if (courseQuery.isPending) {
    return (
      <div className={styles.page}>
        <Text aria-live='polite' role='status'>
          강좌 정보를 불러오는 중입니다.
        </Text>
      </div>
    );
  }
  if (sectionsQuery.isPending) {
    return (
      <div className={styles.page}>
        <Text aria-live='polite' role='status'>
          분반 정보를 불러오는 중입니다.
        </Text>
      </div>
    );
  }
  if (sectionsQuery.isError) {
    return (
      <div className={styles.page}>
        <EmptyState
          description='잠시 후 다시 시도해 주세요.'
          title='분반 정보를 불러오지 못했습니다.'
        />
      </div>
    );
  }
  if (!detailSection) {
    return (
      <div className={styles.page}>
        <EmptyState
          actions={
            <Button
              label='강좌 목록으로'
              onClick={() => void navigate({ to: ROUTES.ADMIN_SECTIONS })}
              variant='secondary'
            />
          }
          description='분반이 삭제되었거나 주소가 올바르지 않습니다.'
          title='분반을 찾을 수 없습니다.'
        />
      </div>
    );
  }
  const hasImportedBothRosters = Boolean(
    detailRosterStatusQuery.data?.studentRoster?.fileName &&
    detailRosterStatusQuery.data?.teamRoster?.fileName,
  );
  const dataUploadPanel = (
    <section aria-labelledby='course-upload-title' className={styles.block}>
      <div className={styles.blockHeader}>
        <div>
          <Heading id='course-upload-title' level={2}>
            데이터 업로드
          </Heading>
        </div>
      </div>
      {selectedCourseSections.length === 0 ? (
        <Text color='secondary' role='status'>
          분반을 먼저 등록하면 명단 파일을 업로드할 수 있습니다.
        </Text>
      ) : (
        <>
          <div className={styles.uploadGrid}>
            {(['studentRoster', 'teamRoster'] as const).map(kind => (
              <Card key={kind} padding={4} variant='muted'>
                <div className={styles.uploadCard}>
                  <div className={styles.uploadCopy}>
                    <Text as='p' display='block' weight='medium'>
                      {uploadCopy[kind].title}
                    </Text>
                    <Text
                      as='p'
                      color='secondary'
                      display='block'
                      type='supporting'
                    >
                      {uploadCopy[kind].description}
                    </Text>
                  </div>
                  <Button
                    label={uploadCopy[kind].label}
                    onClick={() => openUpload(kind)}
                    size='sm'
                    variant='secondary'
                  />
                </div>
              </Card>
            ))}
          </div>
          <Card padding={0}>
            <Table
              aria-label='분반별 업로드 현황'
              columns={[
                {
                  align: 'start',
                  header: '분반',
                  key: 'code',
                  width: proportional(0.7, { minWidth: 100 }),
                },
                {
                  align: 'start',
                  header: '학생 명단',
                  key: 'classTime',
                  renderCell: () =>
                    rosterImportStatusLabel(
                      detailRosterStatusQuery.data?.studentRoster,
                      detailRosterStatusQuery.isError,
                      detailRosterStatusQuery.isPending,
                    ),
                  width: proportional(1.5, { minWidth: 200 }),
                },
                {
                  align: 'start',
                  header: '팀 구성 명단',
                  key: 'capacity',
                  renderCell: () =>
                    rosterImportStatusLabel(
                      detailRosterStatusQuery.data?.teamRoster,
                      detailRosterStatusQuery.isError,
                      detailRosterStatusQuery.isPending,
                    ),
                  width: proportional(1.5, { minWidth: 200 }),
                },
              ]}
              data={selectedCourseSections}
              dividers='rows'
              idKey='id'
              textOverflow='wrap'
              verticalAlign='middle'
            />
          </Card>
        </>
      )}
    </section>
  );
  return (
    <div className={styles.page}>
      <Breadcrumbs label='강좌 경로'>
        <BreadcrumbItem as={CourseBreadcrumbLink} href={ROUTES.ADMIN_SECTIONS}>
          강좌·분반 관리
        </BreadcrumbItem>
        <BreadcrumbItem isCurrent>{detailSectionBreadcrumb}</BreadcrumbItem>
      </Breadcrumbs>

      <h1 className={styles.visuallyHidden}>{detailSectionBreadcrumb}</h1>

      {detailSection ? (
        <div className={styles.tabRow}>
          <TabList
            aria-label='강좌·분반 관리 메뉴'
            onChange={value => {
              if (
                value === 'basic' ||
                value === 'students' ||
                value === 'teams' ||
                value === 'survey' ||
                (value === 'export' && canExport)
              ) {
                setActiveTab(value);
                void navigate({
                  search: previous => ({
                    ...previous,
                    tab: value === 'basic' ? undefined : value,
                  }),
                });
              }
            }}
            value={visibleTab}
          >
            <Tab label='기본 설정' value='basic' />
            <Tab label='수강생' value='students' />
            <Tab label='팀 구성' value='teams' />
            <Tab label='사전 정보' value='survey' />
            {canExport ? <Tab label='데이터 내보내기' value='export' /> : null}
          </TabList>
          <Button
            label='일반 메시지 보내기'
            onClick={() => setIsGeneralMessageDialogOpen(true)}
            size='sm'
            variant='secondary'
          />
        </div>
      ) : null}

      {detailSection && visibleTab === 'basic' ? (
        <>
          {!hasImportedBothRosters ? dataUploadPanel : null}
          <section
            aria-labelledby='section-settings-title'
            className={styles.block}
          >
            <div className={styles.blockHeader}>
              <div>
                <Heading id='section-settings-title' level={2}>
                  기본 설정
                </Heading>
              </div>
            </div>
            <Card padding={0}>
              <Table
                aria-label='선택한 분반 기본 설정'
                columns={[
                  {
                    align: 'start',
                    header: '분반 코드',
                    key: 'code',
                    width: proportional(0.9, { minWidth: 110 }),
                  },
                  {
                    align: 'start',
                    header: '수업 시간',
                    key: 'classTime',
                    width: proportional(1.2, { minWidth: 140 }),
                  },
                  {
                    align: 'start',
                    header: '온보딩 기간',
                    key: 'contactVisibleFrom',
                    renderCell: section => {
                      const status = contactVisibilityStatus(
                        section.contactVisibleFrom,
                        section.contactVisibleUntil,
                      );
                      return (
                        <Badge
                          label={status}
                          variant={contactVisibilityBadgeVariant(status)}
                        />
                      );
                    },
                    width: proportional(0.9, { minWidth: 120 }),
                  },
                  {
                    align: 'start',
                    header: '조교',
                    key: 'id',
                    renderCell: section => (
                      <AssistantCount sectionId={String(section.id)} />
                    ),
                    width: proportional(0.8, { minWidth: 100 }),
                  },
                  {
                    align: 'center',
                    header: '관리',
                    key: 'capacity',
                    renderCell: section => (
                      <IconButton
                        icon={<Pencil aria-hidden='true' size={16} />}
                        label='분반 설정'
                        onClick={() => setSectionToEdit(section)}
                        size='sm'
                        tooltip='분반 설정'
                        variant='ghost'
                      />
                    ),
                    width: proportional(0.45, { minWidth: 64 }),
                  },
                ]}
                data={[detailSection]}
                dividers='rows'
                idKey='id'
                verticalAlign='middle'
              />
            </Card>
          </section>

          <AdminSectionScheduleTable
            actions={
              <div className={styles.rowActions}>
                <Button
                  label='제출물 현황 다운로드'
                  onClick={openArtifactDownloadDialog}
                  size='sm'
                  variant='secondary'
                />
                <Button
                  label='마일스톤 관리'
                  onClick={() =>
                    void navigate({
                      search: { sectionId: Number(detailSection.id) },
                      to: ROUTES.ADMIN_MILESTONES,
                    })
                  }
                  size='sm'
                  variant='primary'
                />
              </div>
            }
            sectionId={String(detailSection.id)}
          />
          {hasImportedBothRosters ? dataUploadPanel : null}
        </>
      ) : null}

      {detailSection &&
      (visibleTab === 'students' || visibleTab === 'teams') ? (
        <AdminStudentTeamManagement
          initialSectionId={String(detailSection.id)}
          isEmbedded
          showSectionFilter={false}
          view={visibleTab}
        />
      ) : null}

      {detailSection && visibleTab === 'survey' ? (
        <AdminPreSurveyResponses
          initialSectionId={String(detailSection.id)}
          sections={uploadSections}
          showSectionSelector={false}
        />
      ) : null}

      {detailSection && visibleTab === 'export' && canExport ? (
        <AdminSectionExportPanel
          downloadError={sectionExportDownload.stateFor(detailSection.id).error}
          isDownloading={
            sectionExportDownload.stateFor(detailSection.id).isPending
          }
          key={detailSection.id}
          onClearError={() =>
            sectionExportDownload.clearError(detailSection.id)
          }
          onDownload={include =>
            void sectionExportDownload.download(detailSection, include)
          }
          onSelectionChange={include =>
            sectionExportDownload.select(detailSection.id, include)
          }
          section={detailSection}
          selectedKeys={sectionExportDownload.selectionFor(detailSection.id)}
        />
      ) : null}

      {sectionToEdit ? (
        <SectionSettingsDialog
          assistantManagementButtonRef={assistantManagementButtonRef}
          isOpen
          onClose={() => {
            setShouldRestoreAssistantManagementFocus(false);
            setSectionToEdit(null);
          }}
          onDeleted={refreshSectionsAndSession}
          onManageAssistants={section => {
            setShouldRestoreAssistantManagementFocus(false);
            setSectionToEdit(null);
            setAssistantSection(section);
          }}
          onSaved={refreshSectionsAndSession}
          section={sectionToEdit}
        />
      ) : null}
      {assistantSection ? (
        <SectionAssistantManagement
          isOpen
          onClose={() => {
            setShouldRestoreAssistantManagementFocus(true);
            setSectionToEdit(assistantSection);
            setAssistantSection(null);
          }}
          section={assistantSection}
        />
      ) : null}
      <AdminGeneralMessageDialog
        isOpen={isGeneralMessageDialogOpen}
        onClose={() => setIsGeneralMessageDialogOpen(false)}
        sectionId={String(detailSection.id)}
        sectionLabel={formatAdminSectionLabel(detailSection)}
      />
      <Dialog
        aria-label='제출물 현황 Excel 다운로드'
        isOpen={isArtifactDownloadDialogOpen}
        onOpenChange={open => {
          if (!open) closeArtifactDownloadDialog();
        }}
        purpose='form'
        width={420}
      >
        <form
          className={styles.artifactDownloadForm}
          onSubmit={handleArtifactDownload}
        >
          <Heading level={2}>제출물 현황 Excel 다운로드</Heading>
          <Text color='secondary'>
            선택한 기준일을 기준으로 {detailSection.code} 분반 전체 팀의 제출물
            현황을 Excel 파일로 내려받습니다.
          </Text>
          <DateInput
            isDisabled={artifactDownloadMutation.isPending}
            isRequired
            label='기준일'
            onChange={date => setArtifactAsOf(date ?? '')}
            placeholder='기준일 선택'
            value={
              artifactAsOf
                ? (artifactAsOf as DateInputProps['value'])
                : undefined
            }
            width='100%'
          />
          <div className={styles.dialogActions}>
            <Button
              isDisabled={artifactDownloadMutation.isPending}
              label='취소'
              onClick={closeArtifactDownloadDialog}
              type='button'
              variant='secondary'
            />
            <Button
              isDisabled={!artifactAsOf || artifactDownloadMutation.isPending}
              isLoading={artifactDownloadMutation.isPending}
              label='다운로드'
              type='submit'
              variant='primary'
            />
          </div>
        </form>
      </Dialog>
      <EnrollmentImportDialog
        isOpen={uploadKind === 'studentRoster' && uploadSectionId !== ''}
        onClose={closeUpload}
        onSectionChange={setUploadSectionId}
        sectionId={uploadSectionId}
        sections={uploadSections}
      />
      <TeamImportDialog
        isOpen={uploadKind === 'teamRoster' && uploadSectionId !== ''}
        onClose={closeUpload}
        onSectionChange={setUploadSectionId}
        sectionId={uploadSectionId}
        sections={uploadSections}
      />
    </div>
  );
}
