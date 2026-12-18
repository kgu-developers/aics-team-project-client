import ExcelJS from 'exceljs';
import { expect, it } from 'vitest';

import { createPeerEvaluationWorkbook } from './createPeerEvaluationWorkbook';

import {
  adminPeerEvaluationDetailFixture,
  adminPeerEvaluationTeamTwoDetailFixture,
} from '~/mocks/data/adminEvaluationResults';

it('팀별 원점수와 제출된 서술 응답을 한 시트에 담는다', async () => {
  const file = await createPeerEvaluationWorkbook([
    adminPeerEvaluationDetailFixture,
    adminPeerEvaluationTeamTwoDetailFixture,
  ]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());

  expect(workbook.worksheets).toHaveLength(1);
  const sheet = workbook.worksheets[0];
  expect(sheet?.name).toBe('상호평가 결과');
  const rows = sheet?.getRows(1, sheet.rowCount) ?? [];
  const values = rows.map(row =>
    Array.from({ length: 6 }, (_, index) => row.getCell(index + 1).value),
  );
  expect(values).toContainEqual([
    '평가자',
    '학번',
    '제출 상태',
    '제출 시각',
    '김민준 (20231234)',
    '이서연 (20235678)',
  ]);
  expect(values).toContainEqual([
    '김민준',
    '20231234',
    '제출',
    '2026-12-13/13:00',
    '본인',
    50,
  ]);
  expect(values).toContainEqual([
    '박지훈',
    '20239876',
    '미제출',
    '',
    '본인',
    '',
  ]);
  expect(values.some(row => row.includes('협업이 원활했습니다.'))).toBe(true);
  expect(
    values.some(row => row.includes('API 설계와 팀 조율을 담당했습니다.')),
  ).toBe(true);
});

it('임시 저장 응답의 점수와 서술 내용은 내보내지 않는다', async () => {
  const detail = {
    ...adminPeerEvaluationDetailFixture,
    evaluations: [
      {
        ...adminPeerEvaluationDetailFixture.evaluations[0]!,
        status: 'DRAFT' as const,
      },
    ],
  };
  const file = await createPeerEvaluationWorkbook([detail]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheet = workbook.worksheets[0]!;

  expect(
    Array.from(
      { length: 6 },
      (_, index) => sheet.getRow(4).getCell(index + 1).value,
    ),
  ).toEqual(['김민준', '20231234', '임시 저장', '', '본인', '']);
  expect(
    Array.from(
      { length: sheet.rowCount },
      (_, index) => sheet.getRow(index + 1).values,
    ).flat(),
  ).not.toContain('API 설계와 팀 조율을 담당했습니다.');
});

it('현재 팀원 명단에서 빠진 평가자와 평가 대상도 점수표에 남긴다', async () => {
  const detail = {
    ...adminPeerEvaluationDetailFixture,
    members: [adminPeerEvaluationDetailFixture.members[0]!],
  };
  const file = await createPeerEvaluationWorkbook([detail]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheet = workbook.worksheets[0]!;

  expect(sheet.getRow(3).getCell(6).value).toBe('이서연 (20235678)');
  expect(sheet.getRow(4).getCell(6).value).toBe(50);
  expect(sheet.getRow(5).getCell(1).value).toBe('이서연');
  expect(sheet.getRow(5).getCell(5).value).toBe(50);
});
