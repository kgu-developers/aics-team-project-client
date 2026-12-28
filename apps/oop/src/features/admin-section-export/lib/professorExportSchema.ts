import type { AdminSectionExportInclude } from '@aics/api-client';

export type ProfessorExportKey = Exclude<AdminSectionExportInclude, 'grade'>;
export type ExportTableDefinition = {
  source: string;
  title: string;
  description?: string;
};

const table = (
  source: string,
  title = source,
  description?: string,
): ExportTableDefinition => ({
  source,
  title,
  description,
});

// These are server workbook sheet names, not API keys. An unknown sheet must
// stop conversion rather than silently disappear from the professor's file.
export const professorExportSchema: {
  key: ProfessorExportKey;
  name: string;
  tables: ExportTableDefinition[];
}[] = [
  {
    key: 'team',
    name: '팀 구성',
    tables: [table('팀현황', '팀별 구성 정보'), table('팀원명단', '팀원 명단')],
  },
  {
    key: 'students',
    name: '수강생',
    tables: [table('학생명단', '수강생 명단')],
  },
  {
    key: 'presurvey',
    name: '사전 정보',
    tables: [table('사전조사 응답', '학생별 사전 정보')],
  },
  {
    key: 'proposal',
    name: '제안서',
    tables: [
      table('제안서목록', '팀별 제안서 현황'),
      table('제안서본문', '제안서 본문'),
      table('제안서데이터', '데이터 계획'),
      table('제안서화면', '화면 설계'),
      table('제안서링크', '관련 링크'),
      table('제안서작성현황', '항목별 작성 현황'),
      table('제안서팀원동의', '제안서 팀원 동의'),
    ],
  },
  {
    key: 'topic',
    name: '주제',
    tables: [
      table('주제선정현황', '팀별 주제 선정 현황'),
      table('주제후보', '주제 후보'),
      table('주제투표', '주제 투표 기록'),
      table('주제승인현황(제안서동의)', '주제 승인·제안서 동의'),
    ],
  },
  {
    key: 'midReport',
    name: '중간 보고서',
    tables: [table('중간보고서', '팀별 중간 보고서')],
  },
  {
    key: 'submission',
    name: '제출물',
    tables: [
      table('제출 현황', '최종보고서·발표자료 제출 현황'),
      table('제출 버전 이력', '제출 버전 이력'),
      table(
        '팀원 확인',
        '제출물 팀원 확인',
        '팀원이 확인한 제출 버전과 확인 시각입니다. 단계 열에서 최종보고서 등 해당 제출물을 확인하세요.',
      ),
      table(
        '제출 산출물',
        '제출한 산출물 · 최신 버전',
        '최종보고서와 발표자료 중 실제 제출된 최신 버전의 파일·링크·내용입니다.',
      ),
    ],
  },
  {
    key: 'meeting',
    name: '회의록',
    tables: [
      table('회의록'),
      table('액션플랜', '회의별 액션플랜'),
      table('회의록 수정 로그', '회의록 수정 이력'),
    ],
  },
  {
    key: 'message',
    name: '메시지',
    tables: [
      table('쪽지', '팀 쪽지·문서 피드백'),
      table('일괄 발송', '일괄 발송 기록'),
    ],
  },
  { key: 'announcement', name: '공지', tables: [table('공지', '공지사항')] },
  {
    key: 'presentationEvaluation',
    name: '발표 평가',
    tables: [
      table('팀 발표평가 항목', '발표 평가 기준'),
      table('교수 발표평가', '교수자 발표 평가'),
      table('학생 발표평가', '학생 발표 평가'),
    ],
  },
  {
    key: 'peerEvaluation',
    name: '상호 평가',
    tables: [
      table(
        '상호평가팀원답변',
        '팀원별 기여도 평가',
        '평가자가 본인을 제외한 팀원에게 배분한 기여도와 서술 평가입니다.',
      ),
      table('상호평가제출', '프로젝트 평가 · 개인 응답과 제출 상태'),
      table(
        '상호평가답변',
        '질문형 상호평가 · 질문별 답변',
        '질문형 저장 기록입니다. 위 팀원별 기여도 평가와 합산하지 않습니다. 원본 ID로 연결한 평가자·대상·질문을 함께 표시합니다.',
      ),
      table('상호평가응답', '질문형 상호평가 · 평가자와 대상'),
      table('상호평가질문', '질문형 평가 문항'),
      table('상호평가양식', '상호평가 기간·양식 설정'),
    ],
  },
  {
    key: 'milestone',
    name: '진행 일정',
    tables: [table('마일스톤', '진행 일정')],
  },
  {
    key: 'requiredArtifact',
    name: '산출물 설정',
    tables: [
      table(
        '필수 산출물',
        '단계별 산출물 설정 · 필수 및 선택',
        '학생의 실제 제출물이 아니라 교수자가 설정한 제출 항목입니다.',
      ),
    ],
  },
  {
    key: 'auditLog',
    name: '팀 변경 이력',
    tables: [
      table(
        '감사 로그',
        '팀 변경 이력',
        '원본 감사 로그의 변경 기록입니다. 대상 유형과 ID를 보존하며 변경 전후 내용은 원본에 포함된 범위에서만 확인할 수 있습니다.',
      ),
    ],
  },
];

export const professorExportKeys = professorExportSchema.map(item => item.key);

export function normalizeExportHeader(value: string) {
  return value.replace(/\s/g, '');
}

const labels: Record<string, string> = {
  팀명: '팀 이름',
  팀: '팀 이름',
  학번: '학번',
  평가자학번: '평가자 학번',
  평가대상학번: '평가 대상 학번',
  분할번호: '긴 내용 이어쓰기 순서',
  생성시각: '등록 시각',
  수정시각: '마지막 수정 시각',
  시작시각: '시작 시각',
  종료시각: '종료 시각',
  제출시각: '제출 시각',
  익명여부: '학생 간 익명 평가 여부',
  표시순서: '표시 순서',
  최대점수: '최대 점수',
  서술답변: '서술 답변',
  마일스톤: '진행 단계',
  단계: '진행 단계',
  마일스톤ID: '진행 단계 ID',
  행위자학번: '변경한 사람 학번',
  이벤트: '변경 종류',
  대상식별자: '변경 대상 ID',
  본인기여내용: '자신의 역할 요약',
  성찰내용: '소감 또는 팀원 칭찬',
  본인기여도: '본인 기여도 (%)',
  기여도: '기여도 (%)',
  기여상세: '기여 내용',
  팀원평가: '한줄평가',
  확인한버전: '확인한 제출 버전',
  요구산출물: '설정된 제출 항목',
  산출물명: '제출 항목 이름',
  파일용량: '파일 용량',
  팀레코드생성시각: '팀 등록 시각',
  팀레코드수정시각: '팀 정보 수정 시각',
  소속레코드생성시각: '팀 가입 기록 시각',
  소속레코드수정시각: '팀 소속 수정 시각',
};

export function professorColumnLabel(source: string, header: string) {
  const key = normalizeExportHeader(header);
  if (key === '프로젝트회고')
    return source === '상호평가제출'
      ? '팀 프로젝트 평가'
      : '프로젝트 회고 · 질문형 기록';
  return labels[key] ?? header.replace(/([^\s])ID/g, '$1 ID');
}

// Display labels accompany the original value; unknown/new server codes stay intact.
export const exportValueLabels: Record<string, string> = {
  TEAM_UPDATED: '팀 정보 수정',
  TEAM_NAME_UPDATED: '팀 이름 수정',
  TEAM_RULE_UPDATED: '팀 운영규칙 수정',
  TEAM: '팀',
  USER: '사용자',
  MEETING_RECORD: '회의록',
  SUBMISSION: '제출물',
  MILESTONE: '진행 일정',
  SUBMITTED: '제출 완료',
  NOT_SUBMITTED: '미제출',
  DRAFT: '임시 저장',
  COMPLETED: '완료',
  CONFIRMED: '확정',
  ACTIVE: '활성',
  ARCHIVED: '보관',
  PUBLISHED: '공개',
  CLOSED: '종료',
  TEXT: '텍스트',
  LINK: '링크',
  FILE: '파일',
  SCALE: '점수형',
  PROPOSAL: '제안서',
  MID_REPORT: '중간 보고서',
  FINAL_REPORT: '최종 보고서',
  PRESENTATION: '발표',
  PEER_EVALUATION: '상호평가',
  GENERAL: '일반',
  STUDENT: '학생',
  PROFESSOR: '교수자',
  ASSISTANT: '조교',
  ADMIN: '관리자',
};
