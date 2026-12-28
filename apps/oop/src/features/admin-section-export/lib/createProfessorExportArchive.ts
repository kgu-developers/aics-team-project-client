import JSZip from 'jszip';

import {
  createProfessorWorkbook,
  type WorkbookConversionReport,
} from './createProfessorWorkbook';
import { ProfessorExportError } from './professorExportError';
import { professorSectionFolderName } from './professorExportFileName';
import {
  professorExportKeys,
  professorExportSchema,
  type ProfessorExportKey,
} from './professorExportSchema';

// Only the server's section workbook is transformed. Uploaded Excel attachments
// deeper in the ZIP are ordinary attachments and must remain byte-for-byte intact.
const sectionWorkbookPath = /^(?:[^/]+\/)?분반(\d+)\/분반\1_학기결과\.xlsx$/;
const fileFolderKeys: Record<string, ProfessorExportKey> = {
  제안서: 'proposal',
  회의록: 'meeting',
  제출원본: 'submission',
  중간보고서: 'midReport',
  공지: 'announcement',
};

export async function createProfessorExportArchive(
  bytes: ArrayBuffer | Uint8Array,
  options: {
    include?: ProfessorExportKey[];
    referenceInclude?: ProfessorExportKey[];
    sectionIds?: number[];
    sectionNames?: Record<number, string>;
    archiveRootName?: string;
  } = {},
) {
  try {
    const zip = await JSZip.loadAsync(bytes);
    const allEntries = Object.values(zip.files);
    if (
      allEntries.some(
        entry =>
          entry.unsafeOriginalName && entry.unsafeOriginalName !== entry.name,
      )
    )
      throw new Error('ZIP 내부 경로를 확인할 수 없습니다.');
    const workbooks = allEntries.filter(entry =>
      sectionWorkbookPath.test(entry.name),
    );
    if (!workbooks.length)
      throw new Error('ZIP 안에서 분반별 학기결과 엑셀을 찾지 못했습니다.');
    const ids = workbooks.map(entry =>
      Number(sectionWorkbookPath.exec(entry.name)?.[1]),
    );
    if (
      new Set(ids).size !== ids.length ||
      (options.sectionIds &&
        (ids.length !== options.sectionIds.length ||
          ids.some(id => !options.sectionIds?.includes(id))))
    )
      throw new Error('요청한 분반과 ZIP 안의 엑셀 구성이 일치하지 않습니다.');
    if (options.archiveRootName && /[<>:"/\\|?*]/.test(options.archiveRootName))
      throw new Error('ZIP 폴더 이름을 확인할 수 없습니다.');
    const workbookRoot = (name: string) => {
      const segments = name.split('/');
      return segments.length === 3 ? `${segments[0]}/` : '';
    };
    const rootPrefix = workbookRoot(workbooks[0]!.name);
    if (workbooks.some(entry => workbookRoot(entry.name) !== rootPrefix))
      throw new Error('분반별 엑셀의 상위 폴더가 서로 다릅니다.');
    const selected = new Set(options.include ?? professorExportKeys);
    const entriesToCopy = allEntries.filter(entry => {
      if (rootPrefix && !entry.name.startsWith(rootPrefix))
        throw new Error(`요청 범위 밖의 ZIP 항목입니다: ${entry.name}`);
      const relative = entry.name.slice(rootPrefix.length);
      if (!relative || relative === 'README.txt') return true;
      const match = /^분반(\d+)(?:\/(.*))?$/.exec(relative);
      if (!match || !ids.includes(Number(match[1])))
        throw new Error(`요청 분반 밖의 ZIP 항목입니다: ${entry.name}`);
      const [, sectionNumber, inside = ''] = match;
      if (!inside || inside === `분반${sectionNumber}_학기결과.xlsx`)
        return true;
      const folder = inside.split('/')[0]!;
      const key = fileFolderKeys[folder];
      if (!key || !inside.startsWith(`${folder}/`))
        throw new Error(`출처를 확인할 수 없는 ZIP 파일입니다: ${entry.name}`);
      if (!selected.has(key)) {
        // The server creates this empty folder even without include=submission.
        if (entry.dir && inside === '제출원본/') return false;
        throw new Error(`선택하지 않은 항목의 파일입니다: ${entry.name}`);
      }
      return true;
    });
    const outputRoot = options.archiveRootName
      ? `${options.archiveRootName}/`
      : rootPrefix;
    const destinationPath = (sourcePath: string) => {
      if (rootPrefix && !sourcePath.startsWith(rootPrefix)) return sourcePath;
      let relative = sourcePath.slice(rootPrefix.length);
      const sectionMatch = /^분반(\d+)(?=\/|$)/.exec(relative);
      if (sectionMatch) {
        const sectionId = Number(sectionMatch[1]);
        const sectionName = options.sectionNames?.[sectionId];
        if (sectionName !== undefined) {
          const folderName = professorSectionFolderName({
            sectionName,
            sectionId,
          });
          relative = `${folderName}${relative.slice(sectionMatch[0].length)}`;
          if (sectionWorkbookPath.test(sourcePath))
            relative = relative.replace(
              /[^/]+$/,
              `${folderName}_학기데이터.xlsx`,
            );
        }
      }
      return outputRoot + relative;
    };
    const destinationPaths = new Map<string, string>();
    for (const entry of entriesToCopy) {
      const destination = destinationPath(entry.name);
      const previous = destinationPaths.get(destination);
      if (previous && previous !== entry.name)
        throw new Error(`ZIP 안의 이름이 겹칩니다: ${destination}`);
      destinationPaths.set(destination, entry.name);
    }
    const guidePath = `${outputRoot}교수자용_정리안내.txt`;
    if (destinationPaths.has(guidePath))
      throw new Error('이미 정리된 ZIP 파일입니다.');
    const converted = new Map<string, Uint8Array>();
    const reports: {
      file: string;
      sourceFile: string;
      report: WorkbookConversionReport;
    }[] = [];
    for (const entry of workbooks) {
      const file = destinationPath(entry.name);
      const result = await createProfessorWorkbook(
        await entry.async('uint8array'),
        options.include,
        file,
        options.referenceInclude,
      );
      converted.set(entry.name, result.bytes);
      reports.push({
        file,
        sourceFile: entry.name,
        report: result.report,
      });
    }
    const output = new JSZip();
    for (const entry of entriesToCopy) {
      const destination = destinationPath(entry.name);
      if (entry.dir) output.folder(destination);
      else
        output.file(
          destination,
          converted.get(entry.name) ?? (await entry.async('uint8array')),
          { date: entry.date },
        );
    }
    output.file(
      guidePath,
      [
        '교수자용 학기 데이터',
        '선택한 항목당 시트 하나로 구성했습니다. 각 시트 안의 제목별 표에 원본 행과 열을 보존했습니다.',
        '각 표의 열 제목에 있는 필터 버튼으로 해당 표만 조회할 수 있습니다. 기록이 없는 구역에는 필터가 없습니다.',
        '성적은 합의된 산정 기준을 확인하기 전까지 제외합니다. 원본 README는 서버의 원래 요청 기록입니다.',
        ...(selected.has('peerEvaluation')
          ? [
              '상호평가의 익명 설정은 학생 간 익명입니다. 담당 교수자용 파일에는 평가자 이름·학번과 서술 답변이 포함됩니다. 학생에게 배포하지 마세요.',
              '이름 연결용 수강생·팀 명단은 조회했더라도 선택하지 않았다면 파일에 넣지 않았습니다.',
            ]
          : []),
        '이름·팀·질문은 같은 엑셀에 포함된 자료로 연결했습니다. 참조 자료가 없으면 원래 ID를 확인하세요.',
        '상태 등의 한국어 설명을 추가하고 원본 코드도 보존했습니다. ID와 긴 내용 이어쓰기 순서는 오른쪽 열에 있습니다.',
        '질문형 상호평가와 팀원별 기여도 평가는 별도 기록입니다. 두 표의 점수를 합산하지 마세요.',
        '긴 내용은 셀 한도를 넘지 않도록 원본의 분할 행을 유지합니다. 행 높이보다 긴 내용은 셀을 선택해 전체 내용을 확인하세요.',
        '선택 항목에 대해 서버가 제공한 파일만 보존했습니다. 서버가 제공하지 않은 제출 원본까지 포함하는 완전한 백업을 뜻하지 않습니다.',
        ...professorExportSchema
          .filter(category => selected.has(category.key))
          .map(category => {
            const folder = Object.entries(fileFolderKeys).find(
              ([, key]) => key === category.key,
            )?.[0];
            const count = folder
              ? entriesToCopy.filter(
                  entry =>
                    !entry.dir &&
                    entry.name.slice(rootPrefix.length).split('/')[1] ===
                      folder,
                ).length
              : 0;
            return `${category.name} · ZIP에 포함된 별도 파일: ${count}개`;
          }),
        '',
        ...reports.flatMap(({ file, sourceFile, report }) => [
          file,
          `서버 원본 파일: ${sourceFile}`,
          `시트 ${report.sheets.length}개: ${report.sheets.join(', ')}`,
          ...report.tables.map(
            table =>
              `- ${table.source} → ${table.sheet}: 원본 ${table.rows}행 / ${table.columns}열 보존`,
          ),
          ...(report.excludedSheets.length
            ? [`- 명시적 제외: ${report.excludedSheets.join(', ')}`]
            : []),
          '',
        ]),
      ].join('\n'),
    );
    return {
      bytes: await output.generateAsync({
        type: 'uint8array',
        compression: 'DEFLATE',
      }),
      reports,
    };
  } catch (error) {
    throw new ProfessorExportError(
      `엑셀을 정리하지 못했습니다. ${error instanceof Error ? error.message : '파일 형식을 확인해 주세요.'} 파일은 저장되지 않았습니다.`,
    );
  }
}
