import ExcelJS from 'exceljs';

import {
  cellText,
  createExportReferences,
  readExportTables,
  type SourceTable,
} from './professorExportReferences';
import {
  exportValueLabels,
  normalizeExportHeader,
  professorColumnLabel,
  professorExportSchema,
  type ProfessorExportKey,
} from './professorExportSchema';

export type WorkbookConversionReport = {
  sheets: string[];
  excludedSheets: string[];
  tables: {
    source: string;
    sheet: string;
    rows: number;
    columns: number;
    firstDataRow: number;
    originalColumns: number[];
    excelTableName?: string;
  }[];
};

const navy = '17324D';
const enumHeaders = new Set([
  '상태',
  '유형',
  '종류',
  '이벤트',
  '대상유형',
  '수강역할',
  '수강상태',
  '회원상태',
  '팀상태',
]);
const isTechnical = (header: string) => /ID|식별자|분할번호/.test(header);

function originalColumnOrder(source: SourceTable) {
  return source.headers
    .map((_, index) => index)
    .sort(
      (left, right) =>
        Number(isTechnical(source.headers[left]!)) -
        Number(isTechnical(source.headers[right]!)),
    );
}

function uniqueTableHeaders(headers: string[]) {
  const used = new Set<string>();
  return headers.map(header => {
    let name = header;
    let suffix = 2;
    while (used.has(name.toLocaleLowerCase())) {
      name = `${header} (${suffix})`;
      suffix += 1;
    }
    used.add(name.toLocaleLowerCase());
    return name;
  });
}

/** Every source cell has a destination; enrichment is additional, never a replacement. */
export async function createProfessorWorkbook(
  bytes: Uint8Array,
  selected?: ProfessorExportKey[],
  sourceFile?: string,
  referenceInclude: ProfessorExportKey[] = [],
) {
  const source = new ExcelJS.Workbook();
  await source.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  const tables = readExportTables(source);
  const known = new Map(
    professorExportSchema.flatMap(category =>
      category.tables.map(
        definition => [definition.source, category.key] as const,
      ),
    ),
  );
  for (const item of tables) {
    if (item.name === '성적') continue;
    const key = known.get(item.name);
    if (!key)
      throw new Error(
        `알 수 없는 원본 시트 '${item.name}'가 있어 데이터 누락 방지를 위해 파일 정리를 중단했습니다.`,
      );
    if (selected && !selected.includes(key) && !referenceInclude.includes(key))
      throw new Error(
        `선택하지 않은 항목 '${item.name}'가 응답에 포함되어 있습니다.`,
      );
  }
  const categories = professorExportSchema.filter(category =>
    selected
      ? selected.includes(category.key)
      : tables.some(item => known.get(item.name) === category.key),
  );
  if (!categories.length) throw new Error('정리할 내보내기 항목이 없습니다.');
  for (const key of referenceInclude) {
    const definition = professorExportSchema.find(item => item.key === key);
    if (
      definition &&
      !definition.tables.some(table =>
        tables.some(source => source.name === table.source),
      )
    )
      throw new Error(
        `이름 연결에 필요한 '${definition.name}' 자료가 응답에 없습니다.`,
      );
  }
  const target = new ExcelJS.Workbook();
  target.creator = 'OOP Team Project';
  const references = createExportReferences(tables);
  const report: WorkbookConversionReport = {
    sheets: [],
    excludedSheets: tables
      .filter(item => item.name === '성적')
      .map(item => item.name),
    tables: [],
  };
  for (const category of categories) {
    const isPeerEvaluation = category.key === 'peerEvaluation';
    const sources = category.tables.flatMap(definition => {
      const data = tables.find(item => item.name === definition.source);
      return data ? [{ definition, data }] : [];
    });
    if (!sources.length)
      throw new Error(`'${category.name}' 원본 시트가 응답에 없습니다.`);
    const sheet = target.addWorksheet(category.name, {
      views: [{ state: 'frozen', ySplit: isPeerEvaluation ? 5 : 4 }],
      pageSetup: {
        orientation: 'landscape',
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
      },
    });
    report.sheets.push(category.name);
    const title = sheet.addRow([category.name]);
    title.font = {
      name: '맑은 고딕',
      size: 18,
      bold: true,
      color: { argb: navy },
    };
    title.height = 30;
    sheet.addRow([
      `원본: ${sourceFile ?? '분반별 학기결과.xlsx'} · 엑셀 정리 시각(UTC): ${new Date().toISOString()} · 항목마다 원본 조회 시점은 다를 수 있습니다.`,
    ]);
    sheet.addRow([
      `이 시트의 표: ${sources.map(({ definition }) => definition.title).join(' / ')}`,
    ]);
    sheet.addRow([
      '원본 행·열과 ID·코드를 보존했습니다. 긴 내용 이어쓰기 순서는 원본 내용의 분할 순서이며, 1만 있으면 분할되지 않은 기록입니다.',
    ]);
    sheet.mergeCells('A2:H2');
    sheet.mergeCells('A3:H3');
    sheet.mergeCells('A4:H4');
    sheet.getRow(3).height = 34;
    sheet.getRow(4).height = 34;
    for (const rowNumber of [2, 3, 4]) {
      sheet.getRow(rowNumber).alignment = {
        vertical: 'middle',
        wrapText: true,
      };
      sheet.getRow(rowNumber).font = {
        name: '맑은 고딕',
        size: 10,
        color: { argb: '526779' },
      };
    }
    if (isPeerEvaluation) {
      const notice = sheet.addRow([
        '익명 설정은 학생 간 익명입니다. 담당 교수자용 파일에는 평가자 이름·학번과 서술 답변이 포함됩니다.',
      ]);
      sheet.mergeCells(notice.number, 1, notice.number, 8);
      notice.height = 45;
      notice.getCell(1).alignment = { vertical: 'middle', wrapText: true };
      notice.getCell(1).font = {
        name: '맑은 고딕',
        size: 10,
        bold: true,
        color: { argb: navy },
      };
      notice.getCell(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'DFEAF3' },
      };
    }
    for (const { definition, data } of sources) {
      sheet.addRow([]);
      const sectionTitle = sheet.addRow([
        `${definition.title} · ${data.rows.length}건`,
      ]);
      sectionTitle.height = 25;
      sheet.mergeCells(sectionTitle.number, 1, sectionTitle.number, 8);
      sectionTitle.getCell(1).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: navy },
      };
      sectionTitle.font = {
        name: '맑은 고딕',
        size: 12,
        bold: true,
        color: { argb: 'FFFFFF' },
      };
      const description = sheet.addRow([
        `원본 표: ${data.name}${definition.description ? ` · ${definition.description}` : ''}`,
      ]);
      sheet.mergeCells(description.number, 1, description.number, 8);
      description.alignment = { wrapText: true, vertical: 'top' };
      description.height = definition.description ? 36 : 20;
      const extras = references(data);
      const codeColumns = data.headers
        .map((header, index) => ({ header, index }))
        .filter(
          ({ header, index }) =>
            enumHeaders.has(normalizeExportHeader(header)) &&
            data.rows.some(row => exportValueLabels[cellText(row[index])]),
        );
      for (const { header, index } of codeColumns)
        extras.push({
          label: professorColumnLabel(data.name, header),
          value: row => exportValueLabels[cellText(row[index])] ?? row[index],
        });
      const order = originalColumnOrder(data);
      const headers = uniqueTableHeaders([
        ...extras.map(column => column.label),
        ...order.map(
          index =>
            professorColumnLabel(data.name, data.headers[index]!) +
            (codeColumns.some(column => column.index === index)
              ? ' (원본 코드)'
              : ''),
        ),
      ]);
      const headerRow = sheet.addRow(headers);
      headerRow.font = {
        name: '맑은 고딕',
        size: 10,
        bold: true,
        color: { argb: navy },
      };
      headerRow.height = 32;
      headerRow.eachCell(cell => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'DFEAF3' },
        };
        cell.alignment = { vertical: 'middle', wrapText: true };
      });
      const firstDataRow = sheet.rowCount + 1;
      const tableRows: ExcelJS.CellValue[][] = [];
      for (const original of data.rows) {
        const values = [
          ...extras.map(column => column.value(original)),
          ...order.map(index => original[index]),
        ];
        const row = sheet.addRow(values);
        tableRows.push(values);
        row.font = { name: '맑은 고딕', size: 10 };
        row.alignment = { vertical: 'top', wrapText: true };
        let height = 22;
        row.eachCell((cell, column) => {
          const length = cellText(cell.value).length;
          height = Math.max(height, Math.min(120, Math.ceil(length / 28) * 15));
          cell.border = {
            bottom: { style: 'hair', color: { argb: 'DCE4EB' } },
          };
          if ((row.number - firstDataRow) % 2 === 1)
            cell.fill = {
              type: 'pattern',
              pattern: 'solid',
              fgColor: { argb: 'F5F8FB' },
            };
          if (
            column > extras.length &&
            isTechnical(data.headers[order[column - extras.length - 1]!]!)
          )
            cell.font = {
              name: '맑은 고딕',
              size: 10,
              color: { argb: '596A7A' },
            };
        });
        row.height = height;
      }
      if (!data.rows.length) sheet.addRow(['기록 없음']);
      headers.forEach((header, index) => {
        const column = sheet.getColumn(index + 1);
        column.width = Math.max(
          column.width ?? 0,
          /내용|평가$|본문|회고|의견|요약|소감|한줄|질문/.test(header)
            ? 42
            : /시각|일시/.test(header)
              ? 24
              : 20,
        );
      });
      // A worksheet only supports one range AutoFilter, but each Excel table
      // has its own filter. Empty sections remain labeled without a fake row.
      const excelTableName = tableRows.length
        ? `ExportTable${report.tables.length + 1}`
        : undefined;
      if (excelTableName)
        sheet.addTable({
          name: excelTableName,
          ref: headerRow.getCell(1).address,
          headerRow: true,
          totalsRow: false,
          style: { theme: 'TableStyleLight9', showRowStripes: true },
          columns: headers.map(name => ({ name, filterButton: true })),
          rows: tableRows,
        });
      report.tables.push({
        source: data.name,
        sheet: category.name,
        rows: data.rows.length,
        columns: data.headers.length,
        firstDataRow,
        originalColumns: data.headers.map(
          (_, index) => extras.length + order.indexOf(index) + 1,
        ),
        excelTableName,
      });
    }
  }
  return { bytes: new Uint8Array(await target.xlsx.writeBuffer()), report };
}
