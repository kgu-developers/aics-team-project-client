import { describe, expect, it } from 'vitest';

import { professorExportFileName } from './professorExportFileName';

describe('교수자용 내보내기 파일명', () => {
  it('학기와 분반 이름을 담고 학기 종료 표현을 쓰지 않는다', () => {
    expect(
      professorExportFileName({
        year: 2026,
        semester: 'FALL',
        sectionName: '1111 분반',
        sectionId: 4,
      }),
    ).toBe('2026-2학기_데이터내려받기_1111_분반_교수자용.zip');
  });

  it('파일명에 사용할 수 없는 문자를 치환하고 빈 분반 이름은 ID로 표시한다', () => {
    expect(
      professorExportFileName({
        year: 2026,
        semester: 'SUMMER',
        sectionName: 'OOP/1: A',
        sectionId: 7,
      }),
    ).toBe('2026-여름학기_데이터내려받기_OOP_1_A분반_교수자용.zip');
    expect(
      professorExportFileName({
        year: 2026,
        semester: 'WINTER',
        sectionName: ' ',
        sectionId: 7,
      }),
    ).toBe('2026-겨울학기_데이터내려받기_분반7_교수자용.zip');
  });
});
