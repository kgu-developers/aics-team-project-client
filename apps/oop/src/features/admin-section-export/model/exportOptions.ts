import type { AdminSectionExportInclude } from '@aics/api-client';

export const exportGroups: {
  label: string;
  items: {
    key: AdminSectionExportInclude;
    label: string;
    description?: string;
  }[];
}[] = [
  {
    label: '팀·수강',
    items: [
      { key: 'team', label: '팀 구성' },
      { key: 'students', label: '수강생' },
      { key: 'presurvey', label: '사전 정보' },
    ],
  },
  {
    label: '프로젝트',
    items: [
      { key: 'proposal', label: '제안서' },
      { key: 'topic', label: '주제' },
      { key: 'midReport', label: '중간 보고서' },
    ],
  },
  {
    label: '제출·소통',
    items: [
      { key: 'submission', label: '제출물' },
      { key: 'meeting', label: '회의록' },
      {
        key: 'message',
        label: '메시지',
        description: '팀 쪽지와 제안서·중간보고서 피드백·답변',
      },
      { key: 'announcement', label: '공지' },
    ],
  },
  {
    label: '평가·성적',
    items: [
      { key: 'presentationEvaluation', label: '발표 평가' },
      { key: 'peerEvaluation', label: '상호 평가' },
      { key: 'grade', label: '성적' },
    ],
  },
  {
    label: '운영',
    items: [
      { key: 'milestone', label: '진행 일정' },
      { key: 'requiredArtifact', label: '필수 산출물 설정' },
      { key: 'auditLog', label: '감사 로그' },
    ],
  },
];

export const allExportKeys = exportGroups.flatMap(group =>
  group.items.map(item => item.key),
);
