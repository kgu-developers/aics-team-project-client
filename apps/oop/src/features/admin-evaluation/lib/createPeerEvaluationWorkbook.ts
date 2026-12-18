import type { AdminPeerEvaluationTeamDetailResponse } from '@aics/api-client';

import { formatSeoulDateTime } from '~/shared/lib/formatSeoulDateTime';

/** Keep each team's score matrix and written answers together in a single sheet. */
export async function createPeerEvaluationWorkbook(
  details: AdminPeerEvaluationTeamDetailResponse[],
): Promise<Blob> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('상호평가 결과');
  sheet.getColumn(1).width = 18;
  sheet.getColumn(2).width = 18;
  sheet.getColumn(3).width = 20;
  sheet.getColumn(4).width = 24;
  // Columns 5 and 6 also hold the written answers below each score matrix.
  sheet.getColumn(5).width = 42;
  sheet.getColumn(6).width = 42;

  for (const detail of details) {
    const participants = new Map<string, { name: string; userId: string }>();
    const addParticipant = (userId: string, name: string) => {
      if (!participants.has(userId)) participants.set(userId, { name, userId });
    };
    for (const member of detail.members) {
      addParticipant(member.userId, member.name);
    }
    for (const evaluation of detail.evaluations) {
      addParticipant(evaluation.evaluatorId, evaluation.evaluatorName);
      if (evaluation.status !== 'SUBMITTED') continue;
      for (const score of evaluation.scores) {
        addParticipant(score.targetUserId, score.targetUserName);
      }
      for (const answer of evaluation.teammateAssessments) {
        addParticipant(answer.targetUserId, answer.targetUserName);
      }
    }
    const people = [...participants.values()];
    for (let column = 7; column < people.length + 5; column += 1) {
      sheet.getColumn(column).width = 24;
    }

    const title = sheet.addRow([`${detail.teamName} (팀 ID ${detail.teamId})`]);
    title.font = { bold: true, size: 14 };
    sheet.addRow(['평가자별 원점수 (%)']);
    const header = sheet.addRow([
      '평가자',
      '학번',
      '제출 상태',
      '제출 시각',
      ...people.map(member => `${member.name} (${member.userId})`),
    ]);
    header.font = { bold: true };

    const evaluations = new Map(
      detail.evaluations.map(evaluation => [
        evaluation.evaluatorId,
        evaluation,
      ]),
    );
    for (const member of people) {
      const evaluation = evaluations.get(member.userId);
      const submitted = evaluation?.status === 'SUBMITTED';
      sheet.addRow([
        member.name,
        member.userId,
        submitted
          ? '제출'
          : evaluation?.status === 'DRAFT'
            ? '임시 저장'
            : '미제출',
        submitted && evaluation.submittedAt
          ? formatSeoulDateTime(evaluation.submittedAt)
          : '',
        ...people.map(target => {
          if (target.userId === member.userId) return '본인';
          if (!submitted) return '';
          return (
            evaluation.scores.find(
              score => score.targetUserId === target.userId,
            )?.contributionPercent ?? ''
          );
        }),
      ]);
    }

    sheet.addRow([]);
    sheet.addRow(['팀원별 서술 응답']).font = { bold: true };
    sheet.addRow([
      '평가자',
      '학번',
      '대상 팀원',
      '대상 학번',
      '기여 내용',
      '팀원 평가',
    ]).font = {
      bold: true,
    };
    for (const evaluation of detail.evaluations) {
      if (evaluation.status !== 'SUBMITTED') continue;
      for (const answer of evaluation.teammateAssessments) {
        sheet.addRow([
          evaluation.evaluatorName,
          evaluation.evaluatorId,
          answer.targetUserName,
          answer.targetUserId,
          answer.contributionDetail ?? '',
          answer.teammateAssessment ?? '',
        ]);
      }
    }

    sheet.addRow([]);
    sheet.addRow(['평가자별 기타 응답']).font = { bold: true };
    sheet.addRow([
      '평가자',
      '학번',
      '본인 기여',
      '프로젝트 총평',
      '개인 회고',
    ]).font = {
      bold: true,
    };
    for (const evaluation of detail.evaluations) {
      if (evaluation.status !== 'SUBMITTED') continue;
      sheet.addRow([
        evaluation.evaluatorName,
        evaluation.evaluatorId,
        evaluation.selfContribution ?? '',
        evaluation.projectReviewComment ?? '',
        evaluation.reflectionComment ?? '',
      ]);
    }
    sheet.addRow([]);
    sheet.addRow([]);
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([new Uint8Array(buffer)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}
