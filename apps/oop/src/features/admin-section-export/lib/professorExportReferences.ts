import type { CellValue, Workbook } from 'exceljs';

import { normalizeExportHeader } from './professorExportSchema';

export type SourceTable = {
  name: string;
  headers: string[];
  rows: CellValue[][];
};
export type ExtraColumn = {
  label: string;
  value: (row: CellValue[]) => CellValue;
};

export function readExportTables(workbook: Workbook): SourceTable[] {
  return workbook.worksheets.map(sheet => {
    const headers = Array.from(
      { length: sheet.columnCount },
      (_, index) => sheet.getRow(1).getCell(index + 1).text,
    );
    if (!headers.length || headers.some(header => !header))
      throw new Error(`${sheet.name}: 열 이름을 확인할 수 없습니다.`);
    const rows: CellValue[][] = [];
    for (let rowIndex = 2; rowIndex <= sheet.rowCount; rowIndex += 1) {
      rows.push(
        headers.map((_, column) => {
          const value = sheet.getRow(rowIndex).getCell(column + 1).value;
          if (
            value &&
            typeof value === 'object' &&
            ('formula' in value || 'sharedFormula' in value)
          ) {
            throw new Error(
              `${sheet.name}: 수식이 포함된 원본은 자동으로 재구성할 수 없습니다.`,
            );
          }
          return value;
        }),
      );
    }
    return { name: sheet.name, headers, rows };
  });
}

export function cellText(value: CellValue): string {
  if (value == null) return '';
  if (typeof value === 'object' && 'richText' in value)
    return value.richText.map(part => part.text).join('');
  if (typeof value === 'object' && 'text' in value) return value.text;
  return String(value);
}

function valueAt(
  table: SourceTable | undefined,
  row: CellValue[],
  header: string,
) {
  const index =
    table?.headers.findIndex(
      item => normalizeExportHeader(item) === normalizeExportHeader(header),
    ) ?? -1;
  return index < 0 ? null : (row[index] ?? null);
}

export function createExportReferences(tables: SourceTable[]) {
  const table = (name: string) => tables.find(item => item.name === name);
  const index = (name: string, key: string) => {
    const source = table(name);
    const result = new Map<string, CellValue[]>();
    source?.rows.forEach(row => {
      const id = cellText(valueAt(source, row, key));
      if (id && !result.has(id)) result.set(id, row);
    });
    return (id: CellValue, field: string) =>
      valueAt(source, result.get(cellText(id)) ?? [], field);
  };
  const names = new Map<string, CellValue>();
  const teamsByStudent = new Map<string, CellValue>();
  for (const name of ['학생명단', '팀원명단']) {
    const source = table(name);
    source?.rows.forEach(row => {
      const id = cellText(valueAt(source, row, '학번'));
      const person = valueAt(source, row, '이름');
      if (id && person) names.set(id, person);
      const team = valueAt(source, row, '팀명');
      if (id && team) teamsByStudent.set(id, team);
    });
  }
  const response = index('상호평가응답', '응답ID');
  const submission = index('상호평가제출', '제출ID');
  const question = index('상호평가질문', '질문ID');
  const team = index('팀현황', '팀 ID');
  const milestone = index('마일스톤', '마일스톤 ID');
  const missingName = (id: CellValue) =>
    id ? (names.get(cellText(id)) ?? '이름 정보 미포함') : '';

  return (source: SourceTable): ExtraColumn[] => {
    const get = (row: CellValue[], field: string) =>
      valueAt(source, row, field);
    const has = (field: string) =>
      source.headers.some(
        header =>
          normalizeExportHeader(header) === normalizeExportHeader(field),
      );
    const columns: ExtraColumn[] = [];
    if (source.name === '상호평가답변') {
      const evaluator = (row: CellValue[]) =>
        response(get(row, '응답ID'), '평가자학번');
      const target = (row: CellValue[]) =>
        response(get(row, '응답ID'), '평가대상학번');
      columns.push(
        { label: '평가자 이름', value: row => missingName(evaluator(row)) },
        { label: '평가자 학번', value: evaluator },
        { label: '평가 대상 이름', value: row => missingName(target(row)) },
        { label: '평가 대상 학번', value: target },
        {
          label: '질문 내용',
          value: row =>
            question(get(row, '질문ID'), '질문') ?? '질문 정보 미포함',
        },
        {
          label: '최대 점수',
          value: row => question(get(row, '질문ID'), '최대점수'),
        },
      );
    }
    if (source.name === '상호평가팀원답변') {
      const evaluator = (row: CellValue[]) =>
        submission(get(row, '제출ID'), '평가자학번');
      columns.push(
        { label: '평가자 이름', value: row => missingName(evaluator(row)) },
        { label: '평가자 학번', value: evaluator },
        {
          label: '평가자 소속 팀',
          value: row =>
            teamsByStudent.get(cellText(evaluator(row))) ?? '팀 정보 미포함',
        },
        {
          label: '제출 시각',
          value: row => submission(get(row, '제출ID'), '제출시각'),
        },
      );
    }
    for (const [idField, label] of [
      ['평가자학번', '평가자 이름'],
      ['평가대상학번', '평가 대상 이름'],
      ['학번', '학생 이름'],
      ['행위자 학번', '변경한 사람 이름'],
    ] as const) {
      if (has(idField) && !has('이름'))
        columns.push({ label, value: row => missingName(get(row, idField)) });
    }
    if (has('팀 ID') && !has('팀명'))
      columns.push({
        label: '팀 이름',
        value: row => team(get(row, '팀 ID'), '팀명') ?? '팀 정보 미포함',
      });
    if (source.name !== '마일스톤' && has('마일스톤 ID') && !has('마일스톤'))
      columns.push({
        label: '진행 단계 이름',
        value: row =>
          milestone(get(row, '마일스톤 ID'), '제목') ?? '진행 일정 정보 미포함',
      });
    if (source.name === '감사 로그')
      columns.push({
        label: '변경 대상 이름',
        value: row =>
          cellText(get(row, '대상 유형')) === 'TEAM'
            ? (team(get(row, '대상 식별자'), '팀명') ?? '팀 정보 미포함')
            : '',
      });
    return columns;
  };
}
