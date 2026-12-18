import {
  AdminMilestoneType,
  type AdminSectionMilestoneDto,
} from '@aics/api-client';
import {
  Badge,
  Button,
  Card,
  Divider,
  EmptyState,
  Heading,
  HStack,
  Icon,
  IconButton,
  proportional,
  Tab,
  TabList,
  Table,
  type TableProps,
  Text,
  VStack,
} from '@aics/design-system';
import { Link, useNavigate, useSearch } from '@tanstack/react-router';
import { ArrowDown, ArrowDownUp, ArrowUp, ClipboardCheck } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { ROUTES } from '~/app/constants/routes';

import { cx } from '~/shared/lib/cx';
import { formatAdminSectionLabel } from '~/shared/lib/formatAdminSectionLabel';
import { formatSeoulDateTime } from '~/shared/lib/formatSeoulDateTime';
import { paginate } from '~/shared/lib/pagination';
import { seoulInstant } from '~/shared/lib/seoulInstant';
import ListPagination from '~/shared/ui/ListPagination/ListPagination';

import { useActiveAdminSections } from '~/features/admin-course/queries';
import {
  useAdminPeerEvaluationsQuery,
  useDownloadAdminPeerEvaluationsMutation,
  useAdminPresentationEvaluationsQuery,
} from '~/features/admin-evaluation/queries';
import { AdminMilestoneSubmissionCard } from '~/features/admin-milestone-review/components/AdminMilestoneSubmissionCard';
import {
  AdminMilestoneSubmissionBulkDownloadAction,
  AdminMilestoneSubmissionDetailAction,
} from '~/features/admin-milestone-review/components/AdminMilestoneSubmissionDetailAction';
import {
  isPresentationEvaluationMilestone,
  isPresentationSubmissionMilestone,
  formatAdminTotalMeetingRecordCount,
  hasAdminTotalMeetingRecords,
  type AdminMilestoneSubmissionView,
  type AdminSubmissionVersionDetailView,
} from '~/features/admin-milestone-review/model';
import {
  useAdminMilestoneSubmissionsQuery,
  useAdminSectionMilestonesQuery,
  useAdminSubmissionVersionDetailsQueries,
  useDownloadAdminSubmissionArtifactsMutation,
} from '~/features/admin-milestone-review/queries';
import { useAdminSectionTeamsQuery } from '~/features/admin-student-team/queries';
import { useAdminSubmissionReadState } from '~/features/admin-submission-read/useAdminSubmissionReadState';
import { useAuthStore } from '~/features/auth/authStore';
import { AdminGeneralMessageDialog } from '~/features/team-message/components';

import { AdminPresentationEvaluationEndDialog } from './AdminPresentationEvaluationEndDialog';
import { AdminPresentationEvaluationSettingsDialog } from './AdminPresentationEvaluationSettingsDialog';
import { AdminPresentationEvaluationStartDialog } from './AdminPresentationEvaluationStartDialog';
import {
  getPresentationEvaluationStartReadiness,
  hasConfiguredPresentationOrders,
} from './adminPresentationOrder';
import { AdminPresentationUnevaluatedTeams } from './AdminPresentationUnevaluatedTeams';
import { AdminSubmissionFeedbackHistory } from './AdminSubmissionFeedbackHistory';
import * as styles from './AdminSubmissionsPage.css';

const MILESTONE_TABS = [
  { id: 'proposal', isListAvailable: true, label: '제안서' },
  { id: 'midterm', isListAvailable: true, label: '중간 보고서' },
  {
    id: 'presentation-submit',
    isListAvailable: true,
    label: '발표 자료 제출',
  },
  {
    id: 'presentation-evaluate',
    isListAvailable: true,
    label: '발표 평가',
  },
  { id: 'final-report', isListAvailable: true, label: '최종 보고서' },
  { id: 'peer-review', isListAvailable: true, label: '상호 평가' },
] as const;

type MilestoneTabId = (typeof MILESTONE_TABS)[number]['id'];

type PresentationEvaluationTeam = NonNullable<
  ReturnType<typeof useAdminPresentationEvaluationsQuery>['data']
>['teams'][number];

type PeerEvaluationTeam = NonNullable<
  ReturnType<typeof useAdminPeerEvaluationsQuery>['data']
>['teams'][number];

type PresentationEvaluationTablePlugin = NonNullable<
  TableProps<PresentationEvaluationTeam>['plugins']
>[string];

type PeerEvaluationTablePlugin = NonNullable<
  TableProps<PeerEvaluationTeam>['plugins']
>[string];

type PresentationTotalScoreSort = 'ascending' | 'default' | 'descending';

const selectionStorageKey = 'aics.oop.admin.submissions-selection';

type StoredSubmissionSelection = {
  milestoneId: MilestoneTabId;
  sectionId: string;
};

const koreanCollator = new Intl.Collator('ko-KR', {
  numeric: true,
  sensitivity: 'base',
});

function sortTeamRowsByName<
  T extends { teamId: number | string; teamName: string },
>(teams: readonly T[]) {
  return [...teams].sort(
    (left, right) =>
      koreanCollator.compare(left.teamName, right.teamName) ||
      koreanCollator.compare(String(left.teamId), String(right.teamId)),
  );
}

function TeamNameWithLeader({
  keepOnOneLine = false,
  leaderName,
  teamName,
}: {
  keepOnOneLine?: boolean;
  leaderName?: string | null;
  teamName: string;
}) {
  return (
    <HStack align='center' gap={2} wrap={keepOnOneLine ? 'nowrap' : 'wrap'}>
      <Text className={keepOnOneLine ? styles.presentationTeamName : undefined}>
        {teamName}
      </Text>
      {leaderName ? (
        <Badge label={`팀장 ${leaderName}`} variant='neutral' />
      ) : null}
    </HStack>
  );
}

function getNextPresentationTotalScoreSort(
  sort: PresentationTotalScoreSort,
): PresentationTotalScoreSort {
  if (sort === 'default') return 'descending';
  if (sort === 'descending') return 'ascending';
  return 'default';
}

function getPresentationTotalScoreSortButton(sort: PresentationTotalScoreSort) {
  if (sort === 'default') {
    return {
      icon: <ArrowDownUp aria-hidden='true' size={16} />,
      label: '합계 높은 순으로 정렬',
    };
  }
  if (sort === 'descending') {
    return {
      icon: <ArrowDown aria-hidden='true' size={16} />,
      label: '합계 낮은 순으로 정렬',
    };
  }
  return {
    icon: <ArrowUp aria-hidden='true' size={16} />,
    label: '합계 기본순으로 정렬',
  };
}

const milestoneTypeByTab: Partial<Record<MilestoneTabId, AdminMilestoneType>> =
  {
    'final-report': 'FINAL_REPORT',
    midterm: 'MID_REPORT',
    'peer-review': 'PEER_EVALUATION',
    'presentation-submit': 'PRESENTATION',
    proposal: 'PROPOSAL',
  };

const versionDetailMilestoneIds = new Set<MilestoneTabId>([
  'midterm',
  'proposal',
]);

const versionMetadataMilestoneIds = new Set<MilestoneTabId>([
  'final-report',
  'midterm',
  'presentation-submit',
  'proposal',
]);

function formatPresentationEvaluationPeriod(
  startsAt: string | null | undefined,
  endsAt: string | null | undefined,
) {
  if (
    Number.isNaN(seoulInstant(startsAt)) ||
    Number.isNaN(seoulInstant(endsAt))
  ) {
    return '평가 기간 미정';
  }

  const start = formatSeoulDateTime(startsAt!).replace('/', ' ');
  const end = formatSeoulDateTime(endsAt!).replace('/', ' ');
  return `평가 기간 ${start} ~ ${end}`;
}

function isMilestoneTabId(value: string | undefined): value is MilestoneTabId {
  return MILESTONE_TABS.some(tab => tab.id === value);
}

function readStoredSubmissionSelection():
  StoredSubmissionSelection | undefined {
  if (typeof window === 'undefined') return undefined;

  try {
    const value = sessionStorage.getItem(selectionStorageKey);
    if (!value) return undefined;

    const selection = JSON.parse(value) as Partial<StoredSubmissionSelection>;
    return typeof selection.sectionId === 'string' &&
      isMilestoneTabId(selection.milestoneId)
      ? { milestoneId: selection.milestoneId, sectionId: selection.sectionId }
      : undefined;
  } catch {
    return undefined;
  }
}

function findMilestoneForTab(
  milestones: readonly AdminSectionMilestoneDto[] | undefined,
  tabId: MilestoneTabId,
) {
  if (tabId === 'presentation-evaluate') {
    const presentationMilestones = milestones?.filter(
      milestone => milestone.type === 'PRESENTATION',
    );
    const configuredEvaluationMilestones = presentationMilestones?.filter(
      isPresentationEvaluationMilestone,
    );
    if (configuredEvaluationMilestones?.length === 1) {
      return configuredEvaluationMilestones[0];
    }
    return presentationMilestones?.length === 1
      ? presentationMilestones[0]
      : undefined;
  }

  if (tabId === 'presentation-submit') {
    return milestones?.find(isPresentationSubmissionMilestone);
  }

  const type = milestoneTypeByTab[tabId];
  if (!type) return undefined;

  return milestones?.find(milestone => milestone.type === type);
}

function getSubmissionMetadata(
  submission: AdminMilestoneSubmissionView,
  version: AdminSubmissionVersionDetailView | undefined,
) {
  if (!submission.submissionId || !version) return null;

  return (
    <>
      <Text className={styles.submissionMetadataText}>
        {formatSeoulDateTime(version.submittedAt)}
      </Text>
      <Text className={styles.submissionMetadataText}>
        제출자: {version.submittedBy}
      </Text>
    </>
  );
}

function getProposalSummary(submission: AdminMilestoneSubmissionView) {
  return <Text>프로젝트 주제: {submission.projectTitle ?? '-'}</Text>;
}

function getDownloadSummary(
  submission: AdminMilestoneSubmissionView,
  version: AdminSubmissionVersionDetailView | undefined,
  isVersionError: boolean,
  isVersionPending: boolean,
) {
  const artifacts = version?.artifacts.filter(
    artifact => artifact.type === 'FILE' || artifact.type === 'LINK',
  );

  return (
    <>
      <Text>
        현재 버전:{' '}
        {submission.currentVersion > 0 ? `${submission.currentVersion}차` : '-'}
      </Text>
      {submission.presentationOrder !== null ? (
        <Text>발표 순서: {submission.presentationOrder}번</Text>
      ) : null}
      {!submission.submissionId ? null : isVersionPending ? (
        <Text>제출 파일을 불러오는 중입니다.</Text>
      ) : isVersionError ? (
        <Text>제출 파일 정보를 불러오지 못했습니다.</Text>
      ) : version ? (
        <>
          {artifacts && artifacts.length > 0 ? (
            <ul className={styles.submissionArtifactList}>
              {artifacts.map(artifact => (
                <li key={artifact.identityKey}>
                  {artifact.type === 'FILE' &&
                  artifact.downloadUrl &&
                  artifact.fileName ? (
                    <a
                      className={styles.submissionArtifactLink}
                      download={artifact.fileName}
                      href={artifact.downloadUrl}
                    >
                      {artifact.fileName}
                    </a>
                  ) : artifact.type === 'LINK' && artifact.url ? (
                    <a
                      className={styles.submissionArtifactLink}
                      href={artifact.url}
                      rel='noreferrer'
                      target='_blank'
                    >
                      {artifact.url}
                    </a>
                  ) : (
                    (artifact.fileName ?? artifact.url ?? '이름 없는 제출물')
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Text>제출된 파일이 없습니다.</Text>
          )}
        </>
      ) : null}
    </>
  );
}

export default function AdminSubmissionsPage() {
  const currentUser = useAuthStore(state => state.currentUser);
  const submissionReadState = useAdminSubmissionReadState(currentUser?.id);
  const navigate = useNavigate();
  const [isEvaluationSettingsOpen, setIsEvaluationSettingsOpen] =
    useState(false);
  const [isEvaluationStartOpen, setIsEvaluationStartOpen] = useState(false);
  const [isEvaluationEndOpen, setIsEvaluationEndOpen] = useState(false);
  const [isEvaluationResumeOpen, setIsEvaluationResumeOpen] = useState(false);
  const [isGeneralMessageDialogOpen, setIsGeneralMessageDialogOpen] =
    useState(false);
  const [generalMessageTeamId, setGeneralMessageTeamId] = useState<
    string | undefined
  >();
  const [presentationTotalScoreSort, setPresentationTotalScoreSort] =
    useState<PresentationTotalScoreSort>('default');
  const [storedSelection] = useState(readStoredSubmissionSelection);
  const [presentationReadinessClock, setPresentationReadinessClock] = useState(
    () => Date.now(),
  );
  const downloadArtifactsMutation =
    useDownloadAdminSubmissionArtifactsMutation();
  const downloadPeerEvaluationsMutation =
    useDownloadAdminPeerEvaluationsMutation();
  const search = useSearch({ from: '/admin/submissions' }) as {
    milestoneId?: string;
    sectionId?: string | number;
  };
  const { milestoneId } = search;
  const sectionId =
    search.sectionId === undefined ? undefined : String(search.sectionId);
  const activeMilestoneId =
    milestoneId === undefined
      ? (storedSelection?.milestoneId ?? 'proposal')
      : isMilestoneTabId(milestoneId)
        ? milestoneId
        : 'proposal';
  const activeTab = MILESTONE_TABS.find(tab => tab.id === activeMilestoneId);
  const activeSectionsQuery = useActiveAdminSections();
  const accessibleSections = activeSectionsQuery.data;
  const accessibleSectionIds = accessibleSections.map(section => section.id);
  const effectiveSectionId =
    sectionId ??
    (storedSelection?.sectionId &&
    accessibleSectionIds.includes(storedSelection.sectionId)
      ? storedSelection.sectionId
      : accessibleSectionIds[0]);
  const sectionPanelId = `submission-section-panel-${effectiveSectionId ?? 'unselected'}`;
  const selectedSection = accessibleSections.find(
    section => section.id === effectiveSectionId,
  );
  const isAccessibleSection = Boolean(
    effectiveSectionId && accessibleSectionIds.includes(effectiveSectionId),
  );

  useEffect(() => {
    if (!isAccessibleSection || !effectiveSectionId) return;

    try {
      sessionStorage.setItem(
        selectionStorageKey,
        JSON.stringify({
          milestoneId: activeMilestoneId,
          sectionId: effectiveSectionId,
        } satisfies StoredSubmissionSelection),
      );
    } catch {
      // Browsers can disable storage; the page still works through URL state.
    }
  }, [activeMilestoneId, effectiveSectionId, isAccessibleSection]);
  const selectedMilestoneType = milestoneTypeByTab[activeMilestoneId];
  const shouldLoadSectionMilestones =
    isAccessibleSection &&
    (activeMilestoneId === 'presentation-evaluate' ||
      selectedMilestoneType !== undefined);
  const sectionMilestonesQuery = useAdminSectionMilestonesQuery(
    shouldLoadSectionMilestones ? effectiveSectionId : undefined,
  );
  const selectedMilestone = findMilestoneForTab(
    sectionMilestonesQuery.data?.content,
    activeMilestoneId,
  );
  const submissionsQuery = useAdminMilestoneSubmissionsQuery(
    selectedMilestone ? String(selectedMilestone.id) : undefined,
    isAccessibleSection && selectedMilestone !== undefined,
    undefined,
    activeMilestoneId === 'proposal',
    activeMilestoneId === 'midterm',
  );
  const submissionRefreshWarning = submissionsQuery.isRefetchError ? (
    <Text role='alert'>
      제출물 목록을 새로 고치지 못했습니다. 이전 조회 결과를 표시합니다.
    </Text>
  ) : null;
  const [submissionPage, setSubmissionPage] = useState(0);
  const [expandedFeedbackKeys, setExpandedFeedbackKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const submissionListKey = `${effectiveSectionId ?? ''}:${activeMilestoneId}`;
  const [pagedListKey, setPagedListKey] = useState(submissionListKey);
  if (pagedListKey !== submissionListKey) {
    // Reset paging when the tab or section changes (render-time state sync).
    setPagedListKey(submissionListKey);
    setSubmissionPage(0);
  }

  useEffect(() => {
    setExpandedFeedbackKeys(new Set());
  }, [activeMilestoneId, effectiveSectionId]);
  const sortedSubmissions = useMemo(
    () => sortTeamRowsByName(submissionsQuery.data?.submissions ?? []),
    [submissionsQuery.data?.submissions],
  );
  const pagedSubmissions = paginate(sortedSubmissions, submissionPage);
  const versionMetadataTargets = useMemo(
    () =>
      versionMetadataMilestoneIds.has(activeMilestoneId)
        ? (submissionsQuery.data?.submissions ?? []).flatMap(submission =>
            submission.submissionId && submission.currentVersion > 0
              ? [
                  {
                    submissionId: submission.submissionId,
                    version: submission.currentVersion,
                  },
                ]
              : [],
          )
        : [],
    [activeMilestoneId, submissionsQuery.data?.submissions],
  );
  const versionMetadataQueries = useAdminSubmissionVersionDetailsQueries(
    versionMetadataTargets,
    versionMetadataMilestoneIds.has(activeMilestoneId),
  );
  const versionMetadataQueriesBySubmissionId = new Map(
    versionMetadataTargets.map((target, index) => [
      target.submissionId,
      versionMetadataQueries[index],
    ]),
  );
  const presentationEvaluationMilestone = findMilestoneForTab(
    sectionMilestonesQuery.data?.content,
    'presentation-evaluate',
  );
  const presentationSubmissionMilestone = findMilestoneForTab(
    sectionMilestonesQuery.data?.content,
    'presentation-submit',
  );
  const presentationEvaluationsQuery = useAdminPresentationEvaluationsQuery(
    activeMilestoneId === 'presentation-evaluate' && isAccessibleSection
      ? effectiveSectionId
      : undefined,
    presentationEvaluationMilestone
      ? { milestoneId: presentationEvaluationMilestone.id }
      : {},
  );
  const presentationTeamsQuery = useAdminSectionTeamsQuery(
    activeMilestoneId === 'presentation-evaluate' && isAccessibleSection
      ? effectiveSectionId
      : undefined,
  );
  // Existing orders belong to milestone submissions, but every section team must
  // be selectable before a team creates its presentation submission.
  const presentationOrdersQuery = useAdminMilestoneSubmissionsQuery(
    presentationEvaluationMilestone
      ? String(presentationEvaluationMilestone.id)
      : undefined,
    activeMilestoneId === 'presentation-evaluate' && isAccessibleSection,
  );
  const peerEvaluationsQuery = useAdminPeerEvaluationsQuery(
    activeMilestoneId === 'peer-review' && isAccessibleSection
      ? effectiveSectionId
      : undefined,
  );
  const presentationOrderTeams = useMemo(() => {
    const ordersByTeamId = new Map(
      (presentationOrdersQuery.data?.submissions ?? []).map(team => [
        Number(team.teamId),
        team.presentationOrder,
      ]),
    );

    return (presentationTeamsQuery.data?.contents ?? []).map(team => ({
      presentationOrder: ordersByTeamId.get(team.id) ?? null,
      teamId: team.id,
      teamName: team.name,
    }));
  }, [
    presentationOrdersQuery.data?.submissions,
    presentationTeamsQuery.data?.contents,
  ]);
  const presentationOrderByTeamId = useMemo(
    () =>
      new Map(
        presentationOrderTeams.map(team => [
          team.teamId,
          team.presentationOrder,
        ]),
      ),
    [presentationOrderTeams],
  );
  const presentationEvaluationStartsAt =
    presentationEvaluationMilestone?.schedule.evaluationOpensAt ?? null;
  const presentationEvaluationEndsAt =
    presentationEvaluationMilestone?.schedule.evaluationClosesAt ?? null;
  const isPresentationMilestonePublished =
    presentationEvaluationMilestone?.status === 'PUBLISHED';
  const presentationStartReadiness =
    presentationEvaluationMilestone &&
    presentationEvaluationsQuery.data &&
    presentationTeamsQuery.data &&
    presentationOrdersQuery.data
      ? getPresentationEvaluationStartReadiness({
          criteriaCount: presentationEvaluationsQuery.data.criteria.length,
          teams: presentationOrderTeams,
        })
      : null;
  const presentationEvaluationStartsAtInstant = seoulInstant(
    presentationEvaluationStartsAt,
  );
  const isPresentationEvaluationStarted =
    isPresentationMilestonePublished &&
    !Number.isNaN(presentationEvaluationStartsAtInstant) &&
    presentationReadinessClock >= presentationEvaluationStartsAtInstant;
  const presentationEvaluationClosesAtInstant = seoulInstant(
    presentationEvaluationEndsAt,
  );
  const hasConfiguredPresentationEvaluationPeriod =
    !Number.isNaN(presentationEvaluationStartsAtInstant) &&
    !Number.isNaN(presentationEvaluationClosesAtInstant) &&
    presentationEvaluationStartsAtInstant <
      presentationEvaluationClosesAtInstant;
  const isPresentationConfigurationLoading =
    presentationEvaluationsQuery.isPending ||
    presentationTeamsQuery.isPending ||
    presentationOrdersQuery.isPending;
  const hasPresentationConfigurationError =
    presentationEvaluationsQuery.isError ||
    presentationTeamsQuery.isError ||
    presentationOrdersQuery.isError;
  const hasConfiguredPresentationEvaluationOrder =
    !isPresentationConfigurationLoading &&
    hasConfiguredPresentationOrders(presentationOrderTeams);
  const hasConfiguredPresentationEvaluationCriteria =
    (presentationEvaluationsQuery.data?.criteria.length ?? 0) > 0;
  const presentationConfigurationBadge = isPresentationConfigurationLoading
    ? { label: '설정 확인 중', variant: 'neutral' as const }
    : hasPresentationConfigurationError
      ? { label: '설정 상태 확인 실패', variant: 'neutral' as const }
      : !isPresentationMilestonePublished
        ? { label: '마일스톤 공개 필요', variant: 'neutral' as const }
        : presentationStartReadiness?.isComplete
          ? {
              label: isPresentationEvaluationStarted
                ? '설정 완료'
                : '시작 준비 완료',
              variant: 'success' as const,
            }
          : hasConfiguredPresentationEvaluationOrder
            ? { label: '평가 항목 설정 필요', variant: 'neutral' as const }
            : hasConfiguredPresentationEvaluationCriteria
              ? { label: '발표 순서 설정 필요', variant: 'neutral' as const }
              : { label: '순서·항목 설정 필요', variant: 'neutral' as const };
  const isPresentationEvaluationEnded =
    isPresentationEvaluationStarted &&
    !Number.isNaN(presentationEvaluationClosesAtInstant) &&
    presentationReadinessClock >= presentationEvaluationClosesAtInstant;
  const hasPresentationEvaluationWindow =
    hasConfiguredPresentationEvaluationPeriod;
  const presentationMilestoneCandidates =
    sectionMilestonesQuery.data?.content.filter(
      milestone => milestone.type === 'PRESENTATION',
    ) ?? [];
  const hasAmbiguousPresentationMilestone =
    !presentationEvaluationMilestone &&
    presentationMilestoneCandidates.length > 0;
  const isPresentationRecordAvailable =
    currentUser?.globalRole === 'PROFESSOR' &&
    isPresentationMilestonePublished &&
    isPresentationEvaluationStarted &&
    presentationEvaluationMilestone !== undefined &&
    effectiveSectionId !== undefined;
  const isPresentationTeamListReady =
    presentationTeamsQuery.isSuccess && presentationOrdersQuery.isSuccess;
  const isPresentationTeamListError =
    presentationTeamsQuery.isError || presentationOrdersQuery.isError;

  useEffect(() => {
    if (activeMilestoneId !== 'presentation-evaluate') return;
    setPresentationReadinessClock(Date.now());
    const timer = window.setInterval(
      () => setPresentationReadinessClock(Date.now()),
      60_000,
    );
    return () => window.clearInterval(timer);
  }, [activeMilestoneId]);
  const isPresentationMilestoneLoading = sectionMilestonesQuery.isPending;
  const isPresentationMilestoneError = sectionMilestonesQuery.isError;
  const isPresentationMilestoneMissing =
    sectionMilestonesQuery.isSuccess && !presentationEvaluationMilestone;
  const presentationEvaluationTeams = useMemo(() => {
    const teams = sortTeamRowsByName(
      presentationEvaluationsQuery.data?.teams ?? [],
    );
    if (presentationTotalScoreSort === 'default') return teams;

    return [...teams].sort((left, right) => {
      if (left.totalScore == null && right.totalScore == null) {
        return koreanCollator.compare(left.teamName, right.teamName);
      }
      if (left.totalScore == null) return 1;
      if (right.totalScore == null) return -1;
      const scoreDifference =
        presentationTotalScoreSort === 'descending'
          ? right.totalScore - left.totalScore
          : left.totalScore - right.totalScore;
      return (
        scoreDifference || koreanCollator.compare(left.teamName, right.teamName)
      );
    });
  }, [presentationEvaluationsQuery.data?.teams, presentationTotalScoreSort]);
  const peerEvaluationTeams = useMemo(
    () => sortTeamRowsByName(peerEvaluationsQuery.data?.teams ?? []),
    [peerEvaluationsQuery.data?.teams],
  );
  const peerEvaluationFormId = peerEvaluationsQuery.data?.formId ?? null;
  const presentationTotalScoreSortButton = getPresentationTotalScoreSortButton(
    presentationTotalScoreSort,
  );
  const presentationEvaluationRowPlugin =
    useMemo<PresentationEvaluationTablePlugin>(
      () => ({
        transformBodyRow: (rowRenderProps, team) => {
          const openEvaluation = () =>
            void navigate({
              params: {
                evaluationType: 'presentation',
                teamId: String(team.teamId),
              },
              search: {
                milestoneId: presentationEvaluationsQuery.data?.milestoneId,
                sectionId: effectiveSectionId,
              },
              to: ROUTES.ADMIN_EVALUATION_DETAIL,
            });
          const onClick = rowRenderProps.htmlProps.onClick;
          const onKeyDown = rowRenderProps.htmlProps.onKeyDown;

          return {
            ...rowRenderProps,
            htmlProps: {
              ...rowRenderProps.htmlProps,
              'aria-label': `${team.teamName} 발표 평가 보기`,
              className: cx(
                rowRenderProps.htmlProps.className,
                styles.clickableRow,
              ),
              style: {
                ...rowRenderProps.htmlProps.style,
                cursor: 'pointer',
              },
              onClick: event => {
                onClick?.(event);
                if (!event.defaultPrevented) openEvaluation();
              },
              onKeyDown: event => {
                onKeyDown?.(event);
                if (
                  event.defaultPrevented ||
                  (event.key !== 'Enter' && event.key !== ' ')
                )
                  return;
                event.preventDefault();
                openEvaluation();
              },
              tabIndex: 0,
            },
          };
        },
      }),
      [
        effectiveSectionId,
        navigate,
        presentationEvaluationsQuery.data?.milestoneId,
      ],
    );
  const peerEvaluationRowPlugin = useMemo<PeerEvaluationTablePlugin>(
    () => ({
      transformBodyRow: (rowRenderProps, team) => {
        const openEvaluation = () =>
          void navigate({
            params: {
              evaluationType: 'peer',
              teamId: String(team.teamId),
            },
            search: {
              formId: peerEvaluationsQuery.data?.formId ?? undefined,
              sectionId: effectiveSectionId,
            },
            to: ROUTES.ADMIN_EVALUATION_DETAIL,
          });
        const onClick = rowRenderProps.htmlProps.onClick;
        const onKeyDown = rowRenderProps.htmlProps.onKeyDown;

        return {
          ...rowRenderProps,
          htmlProps: {
            ...rowRenderProps.htmlProps,
            'aria-label': `${team.teamName} 상호평가 보기`,
            className: cx(
              rowRenderProps.htmlProps.className,
              styles.clickableRow,
            ),
            style: {
              ...rowRenderProps.htmlProps.style,
              cursor: 'pointer',
            },
            onClick: event => {
              onClick?.(event);
              if (!event.defaultPrevented) openEvaluation();
            },
            onKeyDown: event => {
              onKeyDown?.(event);
              if (
                event.defaultPrevented ||
                (event.key !== 'Enter' && event.key !== ' ')
              )
                return;
              event.preventDefault();
              openEvaluation();
            },
            tabIndex: 0,
          },
        };
      },
    }),
    [effectiveSectionId, navigate, peerEvaluationsQuery.data?.formId],
  );

  if (!activeTab) return null;

  function selectTab(tabId: string) {
    if (!isMilestoneTabId(tabId)) return;

    navigate({
      search: { milestoneId: tabId, sectionId: effectiveSectionId },
      to: ROUTES.ADMIN_SUBMISSIONS,
    });
  }

  function selectSection(nextSectionId: string) {
    navigate({
      search: { milestoneId: activeMilestoneId, sectionId: nextSectionId },
      to: ROUTES.ADMIN_SUBMISSIONS,
    });
  }

  return (
    <div className={styles.page}>
      <div className={styles.header}>
        <div className={styles.headerContent}>
          <div className={styles.pageHeading}>
            <Icon icon={ClipboardCheck} size='lg' />
            <Heading level={1}>제출·평가 현황</Heading>
          </div>
          {accessibleSections.length > 0 ? (
            <TabList
              aria-label='조회할 분반'
              onChange={selectSection}
              role='tablist'
              value={effectiveSectionId ?? ''}
            >
              {accessibleSections.map(section => (
                <Tab
                  key={section.id}
                  label={formatAdminSectionLabel(section)}
                  panelId={`submission-section-panel-${section.id}`}
                  value={section.id}
                />
              ))}
            </TabList>
          ) : null}
          <Divider className={styles.sectionTabDivider} />
        </div>
      </div>

      <section
        aria-label='선택한 분반 제출·평가 현황'
        className={styles.listSection}
        id={sectionPanelId}
        role='tabpanel'
      >
        <div className={styles.milestoneTabRow}>
          <TabList
            aria-label='마일스톤 선택'
            onChange={selectTab}
            role='tablist'
            value={activeTab.id}
          >
            {MILESTONE_TABS.map(tab => (
              <Tab
                key={tab.id}
                label={tab.label}
                panelId={`submission-panel-${tab.id}`}
                value={tab.id}
              />
            ))}
          </TabList>
          <Button
            isDisabled={!isAccessibleSection}
            label='일반 메시지 보내기'
            onClick={() => {
              setGeneralMessageTeamId(undefined);
              setIsGeneralMessageDialogOpen(true);
            }}
            variant='secondary'
          />
        </div>

        <div
          aria-label={`${activeTab.label} 제출·평가 내용`}
          className={styles.tabPanel}
          id={`submission-panel-${activeTab.id}`}
          role='tabpanel'
        >
          {activeSectionsQuery.isPending ? (
            <Text aria-live='polite' role='status'>
              운영 중인 분반을 불러오는 중입니다.
            </Text>
          ) : activeSectionsQuery.isError ? (
            <EmptyState
              description='잠시 후 다시 시도해 주세요.'
              title='운영 중인 분반을 불러오지 못했습니다.'
            />
          ) : activeMilestoneId === 'presentation-evaluate' ? (
            !isAccessibleSection ? (
              <EmptyState
                description='담당 분반만 제출물을 조회할 수 있습니다.'
                title='접근할 수 없는 분반입니다.'
              />
            ) : (
              <>
                <div
                  aria-label='발표 평가 운영 설정'
                  className={styles.evaluationHeader}
                >
                  <div className={styles.evaluationPeriod}>
                    {hasConfiguredPresentationEvaluationPeriod ? (
                      <>
                        <Text weight='medium'>
                          {formatPresentationEvaluationPeriod(
                            presentationEvaluationStartsAt,
                            presentationEvaluationEndsAt,
                          )}
                        </Text>
                        <Text aria-hidden='true' color='secondary'>
                          ·
                        </Text>
                      </>
                    ) : null}
                    <Badge
                      label={presentationConfigurationBadge.label}
                      variant={presentationConfigurationBadge.variant}
                    />
                    {isPresentationEvaluationStarted ? (
                      <Badge
                        label={
                          isPresentationEvaluationEnded
                            ? '평가 종료'
                            : '평가 진행 중'
                        }
                        variant={
                          isPresentationEvaluationEnded ? 'neutral' : 'success'
                        }
                      />
                    ) : null}
                  </div>
                  <div className={styles.evaluationActions}>
                    {!isPresentationEvaluationStarted ? (
                      <>
                        <Button
                          isDisabled={
                            !presentationStartReadiness?.isComplete ||
                            !isPresentationMilestonePublished
                          }
                          label='발표 평가 시작'
                          onClick={() => setIsEvaluationStartOpen(true)}
                          tooltip={
                            !isPresentationMilestonePublished
                              ? '발표 마일스톤을 공개한 뒤 평가를 시작할 수 있습니다.'
                              : presentationStartReadiness?.isComplete
                                ? hasPresentationEvaluationWindow
                                  ? '기존 시작 예정 시각 대신 지금부터 평가를 시작합니다.'
                                  : '평가 진행 시간을 정한 뒤 학생 발표 평가를 시작합니다.'
                                : '평가 항목과 모든 팀의 발표 순서를 설정한 뒤 평가 진행 시간을 정해 시작할 수 있습니다.'
                          }
                        />
                        <Button
                          isDisabled={
                            isPresentationMilestoneLoading ||
                            isPresentationMilestoneError ||
                            isPresentationMilestoneMissing ||
                            presentationEvaluationsQuery.isPending ||
                            presentationEvaluationsQuery.isError ||
                            !presentationEvaluationsQuery.data ||
                            presentationTeamsQuery.isPending ||
                            presentationTeamsQuery.isError ||
                            !presentationTeamsQuery.data ||
                            presentationOrdersQuery.isPending ||
                            presentationOrdersQuery.isError ||
                            !presentationOrdersQuery.data
                          }
                          label='평가 설정'
                          onClick={() => setIsEvaluationSettingsOpen(true)}
                          tooltip={
                            isPresentationMilestoneLoading
                              ? '발표 평가 마일스톤을 불러오는 중입니다.'
                              : isPresentationMilestoneError
                                ? '발표 평가 마일스톤을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
                                : isPresentationMilestoneMissing
                                  ? '발표 마일스톤을 먼저 만들어 주세요.'
                                  : presentationEvaluationsQuery.isPending
                                    ? '발표 평가 결과를 불러오는 중입니다.'
                                    : presentationEvaluationsQuery.isError
                                      ? '발표 평가 결과를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
                                      : presentationTeamsQuery.isPending
                                        ? '분반 팀을 불러오는 중입니다.'
                                        : presentationTeamsQuery.isError
                                          ? '분반 팀을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
                                          : presentationOrdersQuery.isPending
                                            ? '발표 순서를 불러오는 중입니다.'
                                            : presentationOrdersQuery.isError
                                              ? '발표 순서를 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.'
                                              : undefined
                          }
                        />
                      </>
                    ) : (
                      <>
                        <Button
                          label='발표 순서 관리'
                          onClick={() => setIsEvaluationSettingsOpen(true)}
                          variant='secondary'
                        />
                        <Button
                          label={
                            isPresentationEvaluationEnded
                              ? '평가 재개'
                              : '평가 조기 종료'
                          }
                          onClick={() =>
                            isPresentationEvaluationEnded
                              ? setIsEvaluationResumeOpen(true)
                              : setIsEvaluationEndOpen(true)
                          }
                          variant={
                            isPresentationEvaluationEnded
                              ? 'secondary'
                              : 'destructive'
                          }
                        />
                        {isPresentationRecordAvailable ? (
                          <Button
                            label='발표 기록 보기'
                            onClick={() =>
                              void navigate({
                                search: {
                                  milestoneId: String(
                                    presentationEvaluationMilestone.id,
                                  ),
                                  sectionId: effectiveSectionId,
                                },
                                to: ROUTES.ADMIN_PRESENTATION_PROGRESS,
                              })
                            }
                          />
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
                {!isPresentationEvaluationStarted &&
                presentationStartReadiness &&
                !presentationStartReadiness.isComplete ? (
                  <Card className={styles.setupNotice} variant='muted'>
                    <div className={styles.setupNoticeContent} role='alert'>
                      <Text>
                        발표 순서와 평가 항목을 설정한 뒤 발표 평가를 시작할 수
                        있습니다.
                      </Text>
                      {presentationStartReadiness.issues.map(issue => (
                        <Text key={issue}>{issue}</Text>
                      ))}
                    </div>
                  </Card>
                ) : null}
                {hasAmbiguousPresentationMilestone ? (
                  <EmptyState
                    description='발표 자료 제출과 평가 기간을 하나의 발표 마일스톤으로 관리합니다. 기존 발표 마일스톤 구성을 확인해 주세요.'
                    title='발표 마일스톤을 하나로 확인할 수 없습니다.'
                  />
                ) : isPresentationMilestoneMissing ? (
                  <EmptyState
                    actions={
                      presentationSubmissionMilestone && effectiveSectionId ? (
                        <Button
                          label='발표 마일스톤에서 평가 기간 설정'
                          onClick={() =>
                            void navigate({
                              params: {
                                milestoneId: String(
                                  presentationSubmissionMilestone.id,
                                ),
                              },
                              search: { sectionId: effectiveSectionId },
                              to: ROUTES.ADMIN_MILESTONE_DETAIL,
                            })
                          }
                          variant='secondary'
                        />
                      ) : (
                        <Button
                          label='발표 마일스톤 추가'
                          onClick={() =>
                            void navigate({
                              search: {
                                milestoneId: 'presentation-submit',
                                sectionId: effectiveSectionId,
                              },
                              to: ROUTES.ADMIN_MILESTONE_NEW,
                            })
                          }
                          variant='secondary'
                        />
                      )
                    }
                    description='발표 마일스톤을 만들면 이 탭에서 발표 순서와 평가 항목을 설정하고 평가를 시작할 수 있습니다.'
                    title='발표 마일스톤이 없습니다.'
                  />
                ) : presentationEvaluationsQuery.isPending ? (
                  <Text aria-live='polite' role='status'>
                    발표 평가 목록을 불러오는 중입니다.
                  </Text>
                ) : presentationEvaluationsQuery.isError ? (
                  <EmptyState
                    description='잠시 후 다시 시도해 주세요.'
                    title='발표 평가 목록을 불러오지 못했습니다.'
                  />
                ) : presentationEvaluationsQuery.data ? (
                  <>
                    <Card>
                      <Table
                        className={styles.clickableTable}
                        columns={[
                          {
                            align: 'center',
                            header: '순서',
                            key: 'presentationOrder',
                            renderCell: team =>
                              presentationOrderByTeamId.get(
                                Number(team.teamId),
                              ) ?? '-',
                            width: proportional(0.5, { minWidth: 64 }),
                          },
                          {
                            align: 'start',
                            header: '팀',
                            key: 'teamName',
                            renderCell: team => (
                              <TeamNameWithLeader
                                keepOnOneLine
                                leaderName={team.leaderName}
                                teamName={team.teamName}
                              />
                            ),
                            width: proportional(1.4, { minWidth: 192 }),
                          },
                          {
                            align: 'start',
                            header: '프로젝트 제목',
                            key: 'projectTitle',
                            renderCell: team =>
                              team.projectTitle ? (
                                <span
                                  className={styles.presentationProjectTitle}
                                  title={team.projectTitle}
                                >
                                  {team.projectTitle}
                                </span>
                              ) : (
                                '-'
                              ),
                            width: proportional(1, { minWidth: 120 }),
                          },
                          ...presentationEvaluationsQuery.data.criteria.map(
                            criterion => ({
                              align: 'center' as const,
                              header: `${criterion.title} (${criterion.maxScore})`,
                              key: String(criterion.criterionId),
                              renderCell: (
                                team: (typeof presentationEvaluationsQuery.data.teams)[number],
                              ) =>
                                team.scores.find(
                                  (score: (typeof team.scores)[number]) =>
                                    score.criterionId === criterion.criterionId,
                                )?.score ?? '-',
                              width: proportional(1, { minWidth: 116 }),
                            }),
                          ),
                          {
                            align: 'center',
                            header: (
                              <HStack align='center' gap={0}>
                                합계
                                <IconButton
                                  icon={presentationTotalScoreSortButton.icon}
                                  label={presentationTotalScoreSortButton.label}
                                  onClick={() =>
                                    setPresentationTotalScoreSort(
                                      getNextPresentationTotalScoreSort(
                                        presentationTotalScoreSort,
                                      ),
                                    )
                                  }
                                  size='sm'
                                  tooltip={
                                    presentationTotalScoreSortButton.label
                                  }
                                  variant='ghost'
                                />
                              </HStack>
                            ),
                            key: 'total',
                            renderCell: team => team.totalScore ?? '-',
                            width: proportional(0.7, { minWidth: 72 }),
                          },
                          {
                            align: 'center',
                            header: '평가 수',
                            key: 'evaluationCount',
                            renderCell: team => `${team.evaluationCount}건`,
                            width: proportional(0.7, { minWidth: 72 }),
                          },
                        ]}
                        data={presentationEvaluationTeams}
                        dividers='rows'
                        hasHover
                        idKey='teamId'
                        plugins={{
                          rowInteraction: presentationEvaluationRowPlugin,
                        }}
                        textOverflow='wrap'
                        verticalAlign='middle'
                      />
                    </Card>
                    {isPresentationRecordAvailable &&
                    effectiveSectionId &&
                    presentationEvaluationMilestone ? (
                      presentationTeamsQuery.data &&
                      presentationOrdersQuery.data ? (
                        <>
                          {presentationTeamsQuery.isError ||
                          presentationOrdersQuery.isError ? (
                            <VStack align='start' gap={2}>
                              <Text role='alert'>
                                팀 또는 발표 순서를 다시 조회하지 못했습니다.
                                현황에 이전 정보가 표시될 수 있습니다.
                              </Text>
                              <Button
                                label='평가 현황 다시 시도'
                                onClick={() => {
                                  void presentationTeamsQuery.refetch();
                                  void presentationOrdersQuery.refetch();
                                }}
                                size='sm'
                                type='button'
                                variant='secondary'
                              />
                            </VStack>
                          ) : null}
                          <AdminPresentationUnevaluatedTeams
                            milestoneId={String(
                              presentationEvaluationMilestone.id,
                            )}
                            sectionId={effectiveSectionId}
                            teams={presentationOrderTeams}
                          />
                        </>
                      ) : presentationTeamsQuery.isPending ||
                        presentationOrdersQuery.isPending ? (
                        <Text role='status'>
                          교수자 평가 현황을 불러오는 중입니다.
                        </Text>
                      ) : (
                        <VStack align='start' gap={2}>
                          <Text role='alert'>
                            팀 또는 발표 순서를 조회하지 못해 교수자 평가 현황을
                            표시할 수 없습니다.
                          </Text>
                          <Button
                            label='평가 현황 다시 시도'
                            onClick={() => {
                              void presentationTeamsQuery.refetch();
                              void presentationOrdersQuery.refetch();
                            }}
                            size='sm'
                            type='button'
                            variant='secondary'
                          />
                        </VStack>
                      )
                    ) : null}
                    {effectiveSectionId && presentationEvaluationMilestone ? (
                      <>
                        <AdminPresentationEvaluationSettingsDialog
                          evaluationStartsAt={
                            isPresentationMilestonePublished
                              ? (presentationEvaluationMilestone.schedule
                                  .evaluationOpensAt ?? null)
                              : null
                          }
                          isOpen={isEvaluationSettingsOpen}
                          milestoneId={String(
                            presentationEvaluationMilestone.id,
                          )}
                          sectionId={effectiveSectionId}
                          onClose={() => setIsEvaluationSettingsOpen(false)}
                          teams={presentationOrderTeams}
                        />
                        <AdminPresentationEvaluationStartDialog
                          criteriaCount={
                            presentationEvaluationsQuery.data.criteria.length
                          }
                          isOpen={isEvaluationStartOpen}
                          milestone={presentationEvaluationMilestone}
                          onClose={() => setIsEvaluationStartOpen(false)}
                          onWindowUpdated={() =>
                            setPresentationReadinessClock(Date.now())
                          }
                          sectionId={effectiveSectionId}
                          teams={[...presentationOrderTeams].sort(
                            (left, right) =>
                              (left.presentationOrder ?? 0) -
                              (right.presentationOrder ?? 0),
                          )}
                        />
                        <AdminPresentationEvaluationStartDialog
                          criteriaCount={
                            presentationEvaluationsQuery.data.criteria.length
                          }
                          isOpen={isEvaluationResumeOpen}
                          milestone={presentationEvaluationMilestone}
                          mode='resume'
                          onClose={() => setIsEvaluationResumeOpen(false)}
                          onWindowUpdated={() =>
                            setPresentationReadinessClock(Date.now())
                          }
                          sectionId={effectiveSectionId}
                          teams={[...presentationOrderTeams].sort(
                            (left, right) =>
                              (left.presentationOrder ?? 0) -
                              (right.presentationOrder ?? 0),
                          )}
                        />
                        <AdminPresentationEvaluationEndDialog
                          canViewProfessorEvaluations={
                            currentUser?.globalRole === 'PROFESSOR'
                          }
                          isOpen={isEvaluationEndOpen}
                          isTeamListError={isPresentationTeamListError}
                          isTeamListReady={isPresentationTeamListReady}
                          milestone={presentationEvaluationMilestone}
                          onClose={() => setIsEvaluationEndOpen(false)}
                          onWindowUpdated={() =>
                            setPresentationReadinessClock(Date.now())
                          }
                          sectionId={effectiveSectionId}
                          teams={presentationOrderTeams}
                        />
                      </>
                    ) : null}
                  </>
                ) : null}
              </>
            )
          ) : activeMilestoneId === 'peer-review' ? (
            !isAccessibleSection ? (
              <EmptyState
                description='담당 분반만 상호평가 결과를 조회할 수 있습니다.'
                title='접근할 수 없는 분반입니다.'
              />
            ) : peerEvaluationsQuery.isPending ? (
              <Text aria-live='polite' role='status'>
                상호평가 결과를 불러오는 중입니다.
              </Text>
            ) : peerEvaluationsQuery.isError ? (
              <EmptyState
                description='잠시 후 다시 시도해 주세요.'
                title='상호평가 결과를 불러오지 못했습니다.'
              />
            ) : peerEvaluationsQuery.data ? (
              <>
                <div className={styles.evaluationHeader}>
                  <Text aria-live='polite' color='secondary' role='status'>
                    {downloadPeerEvaluationsMutation.isPending
                      ? '분반의 상호평가 엑셀 파일을 준비 중입니다.'
                      : peerEvaluationFormId === null
                        ? '상호평가 양식이 없어 엑셀을 내려받을 수 없습니다.'
                        : '분반의 팀별 원점수와 서술 응답을 한 파일로 내려받습니다.'}
                  </Text>
                  <Button
                    isDisabled={
                      peerEvaluationTeams.length === 0 ||
                      peerEvaluationFormId === null ||
                      downloadPeerEvaluationsMutation.isPending
                    }
                    label={
                      downloadPeerEvaluationsMutation.isPending
                        ? '엑셀 준비 중'
                        : '상호평가 엑셀 다운로드'
                    }
                    onClick={() => {
                      if (peerEvaluationFormId === null || !effectiveSectionId)
                        return;
                      downloadPeerEvaluationsMutation.mutate({
                        formId: peerEvaluationFormId,
                        sectionId: effectiveSectionId,
                        sectionLabel: selectedSection
                          ? formatAdminSectionLabel(selectedSection)
                          : `분반-${effectiveSectionId}`,
                        teams: peerEvaluationTeams,
                      });
                    }}
                    tooltip={
                      peerEvaluationFormId === null
                        ? '상호평가 양식을 만든 뒤 다운로드할 수 있습니다.'
                        : undefined
                    }
                    variant='secondary'
                  />
                </div>
                {peerEvaluationTeams.length === 0 ? (
                  <EmptyState
                    description='상호평가 양식 또는 팀 구성을 확인해 주세요.'
                    title='표시할 상호평가 결과가 없습니다.'
                  />
                ) : (
                  <Card>
                    <Table
                      className={styles.clickableTable}
                      columns={[
                        {
                          align: 'start',
                          header: '팀',
                          key: 'teamName',
                          renderCell: team => (
                            <TeamNameWithLeader
                              leaderName={team.leaderName}
                              teamName={team.teamName}
                            />
                          ),
                          width: proportional(1.3, { minWidth: 160 }),
                        },
                        {
                          align: 'center',
                          header: '제출 현황',
                          key: 'submitted',
                          renderCell: team => (
                            <Badge
                              label={`${team.submittedCount}명 제출/${team.totalMemberCount}명`}
                              variant={
                                team.totalMemberCount > 0 &&
                                team.submittedCount === team.totalMemberCount
                                  ? 'success'
                                  : 'neutral'
                              }
                            />
                          ),
                          width: proportional(0.9, { minWidth: 112 }),
                        },
                        {
                          align: 'center',
                          header: '최근 제출',
                          key: 'lastSubmittedAt',
                          renderCell: team =>
                            team.lastSubmittedAt
                              ? formatSeoulDateTime(team.lastSubmittedAt)
                              : '-',
                          width: proportional(1.3, { minWidth: 148 }),
                        },
                      ]}
                      data={peerEvaluationTeams}
                      dividers='rows'
                      hasHover
                      idKey='teamId'
                      plugins={{ rowInteraction: peerEvaluationRowPlugin }}
                      verticalAlign='middle'
                    />
                  </Card>
                )}
              </>
            ) : null
          ) : activeTab.isListAvailable ? (
            <>
              {accessibleSectionIds.length === 0 ? (
                <EmptyState
                  description='담당 분반이 없어 제출물을 조회할 수 없습니다.'
                  title='표시할 제출물이 없습니다.'
                />
              ) : !isAccessibleSection ? (
                <EmptyState
                  description='담당 분반만 제출물을 조회할 수 있습니다.'
                  title='접근할 수 없는 분반입니다.'
                />
              ) : sectionMilestonesQuery.isPending ? (
                <Text aria-live='polite' role='status'>
                  마일스톤 정보를 불러오는 중입니다.
                </Text>
              ) : sectionMilestonesQuery.isError ? (
                <EmptyState
                  description='잠시 후 다시 시도해 주세요.'
                  title='마일스톤 정보를 불러오지 못했습니다.'
                />
              ) : !selectedMilestone ? (
                <EmptyState
                  description={`분반에 ${activeTab.label} 마일스톤을 먼저 설정해 주세요.`}
                  title='표시할 제출물이 없습니다.'
                />
              ) : submissionsQuery.isPending ? (
                <Text aria-live='polite' role='status'>
                  제출물 목록을 불러오는 중입니다.
                </Text>
              ) : submissionsQuery.isError && !submissionsQuery.data ? (
                <EmptyState
                  description='잠시 후 다시 시도해 주세요.'
                  title='제출물 목록을 불러오지 못했습니다.'
                />
              ) : submissionsQuery.data?.submissions.length === 0 ? (
                <>
                  {submissionRefreshWarning}
                  <EmptyState
                    description='이 마일스톤의 팀별 제출 정보가 없습니다.'
                    title='표시할 제출물이 없습니다.'
                  />
                </>
              ) : (
                <>
                  {submissionRefreshWarning}
                  <div className={styles.list}>
                    {pagedSubmissions.items.map(submission => {
                      const submissionId = submission.submissionId;
                      const supportsInlineFeedbackHistory =
                        activeMilestoneId === 'proposal' ||
                        activeMilestoneId === 'midterm';
                      const feedbackHistoryKey = `${activeMilestoneId}:${submission.teamId}`;
                      const isFeedbackHistoryExpanded =
                        expandedFeedbackKeys.has(feedbackHistoryKey);
                      const feedbackHistoryId = `submission-feedback-${activeMilestoneId}-${submission.teamId}`;
                      const hasFeedbackHistory =
                        (submission.feedbackCount ?? 0) > 0 ||
                        (activeMilestoneId === 'midterm' &&
                          submission.studentFeedbackSubmitted === true);
                      let feedbackHistoryLabel =
                        submission.feedbackCount === null
                          ? '피드백 대화 보기'
                          : `교수 피드백 ${submission.feedbackCount}건`;
                      if (
                        submission.feedbackCount === 0 &&
                        submission.studentFeedbackSubmitted === true
                      ) {
                        feedbackHistoryLabel = '피드백 대화 보기 (교수 0건)';
                      }
                      const feedbackToggleLabel = `${feedbackHistoryLabel}${hasFeedbackHistory ? ` ${isFeedbackHistoryExpanded ? '▴' : '▾'}` : ''}`;
                      const readTarget = effectiveSectionId
                        ? {
                            milestoneId: selectedMilestone.id,
                            sectionId: effectiveSectionId,
                            submissionId,
                            version: submission.currentVersion,
                          }
                        : null;
                      const isVersionDetailAvailable =
                        versionDetailMilestoneIds.has(activeMilestoneId);
                      const versionMetadataQuery =
                        versionMetadataQueriesBySubmissionId.get(
                          submission.submissionId ?? '',
                        );
                      return (
                        <div
                          className={styles.submissionEntry}
                          key={submission.teamId}
                        >
                          <AdminMilestoneSubmissionCard
                            studentFeedbackStatus={
                              activeMilestoneId === 'midterm'
                                ? submission.studentFeedbackSubmitted
                                : undefined
                            }
                            feedbackCountLabel={
                              submission.feedbackCount !== null ||
                              (activeMilestoneId === 'midterm' &&
                                submission.studentFeedbackSubmitted ===
                                  true) ? (
                                supportsInlineFeedbackHistory &&
                                effectiveSectionId ? (
                                  <Button
                                    aria-controls={
                                      hasFeedbackHistory
                                        ? feedbackHistoryId
                                        : undefined
                                    }
                                    aria-expanded={
                                      hasFeedbackHistory
                                        ? isFeedbackHistoryExpanded
                                        : undefined
                                    }
                                    className={styles.feedbackCountToggle}
                                    isDisabled={!hasFeedbackHistory}
                                    label={feedbackToggleLabel}
                                    onClick={() => {
                                      if (!hasFeedbackHistory) return;
                                      setExpandedFeedbackKeys(current => {
                                        const next = new Set(current);
                                        if (next.has(feedbackHistoryKey)) {
                                          next.delete(feedbackHistoryKey);
                                        } else {
                                          next.add(feedbackHistoryKey);
                                        }
                                        return next;
                                      });
                                    }}
                                    type='button'
                                    variant='ghost'
                                  >
                                    <span
                                      className={styles.feedbackCountToggleText}
                                    >
                                      {feedbackToggleLabel}
                                    </span>
                                  </Button>
                                ) : (
                                  `교수 피드백 ${submission.feedbackCount}건`
                                )
                              ) : undefined
                            }
                            meetingCountLabel={
                              hasAdminTotalMeetingRecords(
                                submission.totalMeetingRecordCount,
                              ) ? (
                                <Link
                                  className={styles.footerCountLink}
                                  to={ROUTES.ADMIN_MEETINGS}
                                  search={{
                                    sectionId: effectiveSectionId
                                      ? Number(effectiveSectionId)
                                      : undefined,
                                    teamId: Number(submission.teamId),
                                  }}
                                >
                                  {formatAdminTotalMeetingRecordCount(
                                    submission.totalMeetingRecordCount,
                                  )}
                                </Link>
                              ) : (
                                formatAdminTotalMeetingRecordCount(
                                  submission.totalMeetingRecordCount,
                                )
                              )
                            }
                            action={
                              activeMilestoneId === 'final-report' ||
                              activeMilestoneId === 'presentation-submit' ? (
                                <AdminMilestoneSubmissionBulkDownloadAction
                                  label={
                                    activeMilestoneId === 'presentation-submit'
                                      ? '다운로드'
                                      : undefined
                                  }
                                  isLoading={
                                    downloadArtifactsMutation.isPending
                                  }
                                  onClick={
                                    submissionId &&
                                    submission.currentVersion > 0
                                      ? () => {
                                          downloadArtifactsMutation.mutate(
                                            submissionId,
                                            {
                                              onSuccess: () => {
                                                if (readTarget)
                                                  submissionReadState.markAsRead(
                                                    readTarget,
                                                  );
                                              },
                                            },
                                          );
                                        }
                                      : undefined
                                  }
                                />
                              ) : (
                                <AdminMilestoneSubmissionDetailAction
                                  milestoneId={activeTab.id}
                                  proposalCompletedAt={
                                    submission.proposalCompletedAt
                                  }
                                  sectionId={effectiveSectionId}
                                  submissionId={submissionId}
                                  teamId={submission.teamId}
                                  onOpen={
                                    readTarget
                                      ? () =>
                                          submissionReadState.markAsRead(
                                            readTarget,
                                          )
                                      : undefined
                                  }
                                  unavailableReason={
                                    isVersionDetailAvailable
                                      ? undefined
                                      : '이 마일스톤의 전용 상세 조회 API 확인 후 제공 예정입니다.'
                                  }
                                />
                              )
                            }
                            isUnread={
                              readTarget !== null &&
                              !submissionReadState.isRead(readTarget)
                            }
                            label={submission.teamName}
                            leaderName={submission.leaderName}
                            secondaryLabel={submission.statusLabel}
                            submissionMetadata={getSubmissionMetadata(
                              submission,
                              versionMetadataQuery?.data,
                            )}
                            summary={
                              activeMilestoneId === 'proposal'
                                ? getProposalSummary(submission)
                                : activeMilestoneId === 'final-report' ||
                                    activeMilestoneId === 'presentation-submit'
                                  ? getDownloadSummary(
                                      submission,
                                      versionMetadataQuery?.data,
                                      Boolean(versionMetadataQuery?.isError),
                                      Boolean(versionMetadataQuery?.isPending),
                                    )
                                  : null
                            }
                          />
                          {isFeedbackHistoryExpanded &&
                          effectiveSectionId &&
                          (activeMilestoneId === 'proposal' ||
                            activeMilestoneId === 'midterm') ? (
                            <AdminSubmissionFeedbackHistory
                              id={feedbackHistoryId}
                              milestoneId={activeMilestoneId}
                              sectionId={effectiveSectionId}
                              teamId={String(submission.teamId)}
                              teamName={submission.teamName}
                              onOpenGeneralMessage={() => {
                                setGeneralMessageTeamId(
                                  String(submission.teamId),
                                );
                                setIsGeneralMessageDialogOpen(true);
                              }}
                            />
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                  <ListPagination
                    label='제출물 페이지 이동'
                    onPageChange={setSubmissionPage}
                    page={pagedSubmissions.page}
                    pageCount={pagedSubmissions.pageCount}
                  />
                </>
              )}
            </>
          ) : (
            <EmptyState
              description={`${activeTab.label} 결과를 확인하는 화면은 후속 작업에서 연결합니다.`}
              title={`${activeTab.label} 목록을 준비하고 있습니다.`}
            />
          )}
        </div>
      </section>
      {effectiveSectionId && selectedSection ? (
        <AdminGeneralMessageDialog
          initialTeamId={generalMessageTeamId}
          isOpen={isGeneralMessageDialogOpen}
          onClose={() => {
            setIsGeneralMessageDialogOpen(false);
            setGeneralMessageTeamId(undefined);
          }}
          sectionId={effectiveSectionId}
          sectionLabel={formatAdminSectionLabel(selectedSection)}
        />
      ) : null}
    </div>
  );
}
