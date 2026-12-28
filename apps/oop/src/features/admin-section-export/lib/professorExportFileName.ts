import type { AdminOopCourseSemester } from '@aics/api-client';

const termNames: Record<AdminOopCourseSemester, string> = {
  SPRING: '1학기',
  SUMMER: '여름학기',
  FALL: '2학기',
  WINTER: '겨울학기',
};

export function professorSectionFolderName({
  sectionName,
  sectionId,
}: {
  sectionName: string;
  sectionId: number;
}) {
  const safeName = sectionName
    .trim()
    .split('')
    .map(character => (character.charCodeAt(0) < 32 ? '_' : character))
    .join('')
    .replace(/[<>:"/\\|?*\s_]+/g, '_')
    .slice(0, 60)
    .replace(/[._]+$/g, '');
  const namedSection = safeName || `분반${sectionId}`;
  return namedSection.includes('분반') ? namedSection : `${namedSection}분반`;
}

export function professorExportFileName({
  year,
  semester,
  sectionName,
  sectionId,
}: {
  year: number;
  semester: AdminOopCourseSemester;
  sectionName: string;
  sectionId: number;
}) {
  const sectionPart = professorSectionFolderName({ sectionName, sectionId });
  return `${year}-${termNames[semester]}_데이터내려받기_${sectionPart}_교수자용.zip`;
}
