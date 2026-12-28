import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';

import { createProfessorExportArchive } from './createProfessorExportArchive';

const originalRoot = '2026-2_학기종료_데이터/';
const namedRoot = '2026-2학기_데이터내려받기_1111분반_교수자용/';

async function loadZipWorkbook(zip: JSZip, path: string) {
  const workbook = new ExcelJS.Workbook();
  const bytes = await zip.file(path)!.async('uint8array');
  await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  return workbook;
}

async function sectionArchive(extraSheet?: string, withMeetingSheet = false) {
  const workbook = new ExcelJS.Workbook();
  const team = workbook.addWorksheet('팀현황');
  team.addRow(['팀 ID', '팀명', '분할번호']);
  team.addRow([7, '가나다팀', 1]);
  const members = workbook.addWorksheet('팀원명단');
  members.addRow(['팀 ID', '학번', '이름', '분할번호']);
  members.addRow([7, '20260001', '학생 A', 1]);
  const grade = workbook.addWorksheet('성적');
  grade.addRow(['학번', '최종 점수']);
  grade.addRow(['20260001', 99]);
  if (withMeetingSheet) {
    const meeting = workbook.addWorksheet('회의록');
    meeting.addRow(['회의록 ID', '팀', '제목', '교수자 ID']);
    meeting.addRow([1, '가나다팀', '첫 회의', '20260001']);
  }
  if (extraSheet) workbook.addWorksheet(extraSheet).addRow(['새 열']);

  const zip = new JSZip();
  zip.file(
    `${originalRoot}분반04/분반04_학기결과.xlsx`,
    await workbook.xlsx.writeBuffer(),
  );
  zip.file(
    `${originalRoot}분반04/회의록/첨부.xlsx`,
    new Uint8Array([1, 2, 3, 4]),
  );
  zip.file(`${originalRoot}README.txt`, '원본 요청 기록');
  return zip.generateAsync({ type: 'uint8array' });
}

describe('교수자용 분반 내보내기', () => {
  it('선택 항목당 한 시트로 묶고 성적을 빼며 원본 셀과 첨부파일을 보존한다', async () => {
    const source = await sectionArchive(undefined, true);
    const result = await createProfessorExportArchive(source, {
      include: ['team', 'meeting'],
      sectionIds: [4],
      sectionNames: { 4: '1111분반' },
      archiveRootName: namedRoot.slice(0, -1),
    });
    const zip = await JSZip.loadAsync(result.bytes);
    const workbook = await loadZipWorkbook(
      zip,
      `${namedRoot}1111분반/1111분반_학기데이터.xlsx`,
    );

    expect(workbook.worksheets.map(sheet => sheet.name)).toEqual([
      '팀 구성',
      '회의록',
    ]);
    expect(workbook.getWorksheet('팀 구성')!.getCell('A2').text).toContain(
      `${namedRoot}1111분반/1111분반_학기데이터.xlsx`,
    );
    expect(workbook.getWorksheet('팀 구성')!.getCell('A3').text).toContain(
      '팀별 구성 정보 / 팀원 명단',
    );
    expect(result.reports[0]!.report.excludedSheets).toEqual(['성적']);
    const tables = result.reports[0]!.report.tables;
    expect(tables.map(table => table.source)).toEqual([
      '팀현황',
      '팀원명단',
      '회의록',
    ]);
    const team = tables[0]!;
    const member = tables[1]!;
    expect(workbook.getWorksheet('팀 구성')!.getTables()).toHaveLength(2);
    expect(
      workbook.getWorksheet('회의록')!.getRow(tables[2]!.firstDataRow - 1)
        .values,
    ).not.toContain('교수자 이름');
    expect(team.excelTableName).toBeDefined();
    expect(member.excelTableName).toBeDefined();
    expect(
      workbook
        .getWorksheet('팀 구성')!
        .getRow(team.firstDataRow)
        .getCell(team.originalColumns[1]!).value,
    ).toBe('가나다팀');
    expect(
      workbook
        .getWorksheet('팀 구성')!
        .getRow(member.firstDataRow)
        .getCell(member.originalColumns[2]!).value,
    ).toBe('학생 A');
    expect(
      await zip
        .file(`${namedRoot}1111분반/회의록/첨부.xlsx`)!
        .async('uint8array'),
    ).toEqual(new Uint8Array([1, 2, 3, 4]));
    expect(await zip.file(`${namedRoot}README.txt`)!.async('string')).toBe(
      '원본 요청 기록',
    );
    expect(zip.file(`${originalRoot}분반04/분반04_학기결과.xlsx`)).toBeNull();
    expect(zip.file(`${namedRoot}교수자용_정리안내.txt`)).not.toBeNull();
  });

  it('선택하지 않은 회의록 첨부는 저장하지 않고 오류로 처리한다', async () => {
    await expect(
      createProfessorExportArchive(await sectionArchive(), {
        include: ['team'],
        sectionIds: [4],
      }),
    ).rejects.toThrow('선택하지 않은 항목의 파일');
  });

  it('서버가 기본으로 만든 빈 제출원본 폴더는 선택 범위 오류로 보지 않는다', async () => {
    const zip = await JSZip.loadAsync(await sectionArchive());
    zip.remove(`${originalRoot}분반04/회의록/`);
    zip.folder(`${originalRoot}분반04/제출원본/`);
    const result = await createProfessorExportArchive(
      await zip.generateAsync({ type: 'uint8array' }),
      { include: ['team'], sectionIds: [4] },
    );
    const output = await JSZip.loadAsync(result.bytes);
    expect(Object.keys(output.files)).not.toContain(
      `${originalRoot}분반04/제출원본/`,
    );
  });

  it('요청하지 않은 분반의 파일이 섞이면 중단한다', async () => {
    const zip = await JSZip.loadAsync(await sectionArchive());
    zip.file(`${originalRoot}분반05/회의록/다른분반.pdf`, '다른 분반');
    await expect(
      createProfessorExportArchive(
        await zip.generateAsync({ type: 'uint8array' }),
        { include: ['team', 'meeting'], sectionIds: [4] },
      ),
    ).rejects.toThrow('요청 분반 밖의 ZIP 항목');
  });

  it('상호평가 이름 연결에는 명단을 사용하되 선택하지 않은 명단 시트는 제외한다', async () => {
    const zip = await JSZip.loadAsync(await sectionArchive());
    zip.remove(`${originalRoot}분반04/회의록/`);
    const workbookPath = `${originalRoot}분반04/분반04_학기결과.xlsx`;
    const source = await loadZipWorkbook(zip, workbookPath);
    const students = source.addWorksheet('학생명단');
    students.addRow(['학번', '이름']);
    students.addRow(['20260001', '학생 A']);
    const submissions = source.addWorksheet('상호평가제출');
    submissions.addRow(['제출ID', '평가자학번']);
    submissions.addRow([9, '20260001']);
    zip.file(workbookPath, await source.xlsx.writeBuffer());

    const result = await createProfessorExportArchive(
      await zip.generateAsync({ type: 'uint8array' }),
      {
        include: ['peerEvaluation'],
        referenceInclude: ['team', 'students'],
        sectionIds: [4],
      },
    );
    const output = await JSZip.loadAsync(result.bytes);
    const workbook = await loadZipWorkbook(output, workbookPath);
    expect(workbook.worksheets.map(sheet => sheet.name)).toEqual(['상호 평가']);
    expect(workbook.getWorksheet('상호 평가')!.getCell('A5').text).toContain(
      '익명 설정은 학생 간 익명입니다',
    );
    const table = result.reports[0]!.report.tables[0]!;
    expect(
      workbook.getWorksheet('상호 평가')!.getRow(table.firstDataRow).getCell(1)
        .value,
    ).toBe('학생 A');
  });

  it('새 서버 시트가 있으면 조용히 누락하지 않고 다운로드 정리를 중단한다', async () => {
    await expect(
      createProfessorExportArchive(await sectionArchive('새 기록'), {
        include: ['team', 'meeting'],
        sectionIds: [4],
      }),
    ).rejects.toThrow("알 수 없는 원본 시트 '새 기록'");
  });
});
