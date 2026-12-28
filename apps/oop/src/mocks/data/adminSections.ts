import type {
  AdminOopSectionDto,
  AdminOopSectionInput,
} from '@aics/api-client';

import { getAdminCourse } from './adminCourses';
import {
  replaceMockMySections,
  updateMockSectionContactVisibility,
} from './sections';
import { replaceDemoAdminSections } from './users';

const professor = {
  email: 'admin@kgu.ac.kr',
  globalRole: 'ADMIN' as const,
  name: '관리자',
  phone: '010-0000-0000',
  studentNumber: '20260002',
};

type AdminSectionFixture = Omit<AdminOopSectionDto, 'course'> & {
  courseId: number;
};

type AdminSectionFixtureUpdate = Partial<
  Pick<
    AdminOopSectionInput,
    | 'capacity'
    | 'classTime'
    | 'code'
    | 'contactVisibleFrom'
    | 'contactVisibleUntil'
  >
>;

const initialSections: AdminSectionFixture[] = [
  {
    capacity: 40,
    classTime: '월요일 1-2교시',
    code: 'OOP-01',
    courseId: 1,
    id: 1,
    name: 'OOP-01',
    professor,
  },
  {
    capacity: 35,
    classTime: '화요일 3-4교시',
    code: 'WEB-01',
    courseId: 2,
    id: 2,
    name: 'WEB-01',
    professor,
  },
];

// Version the browser-only fixture so stale manual QA data does not leak into
// later MSW scenarios after the section/course fixture contract changes.
const storageKey = 'aics:msw-admin-sections:v2';

type PersistedSections = {
  nextSectionId: number;
  sections: AdminSectionFixture[];
};

function initialSectionState(): PersistedSections {
  return {
    nextSectionId: 3,
    sections: initialSections.map(section => ({ ...section })),
  };
}

function restoreSectionState(): PersistedSections {
  if (typeof localStorage === 'undefined') return initialSectionState();

  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '');
    if (
      !saved ||
      typeof saved !== 'object' ||
      !Array.isArray((saved as PersistedSections).sections) ||
      !Number.isSafeInteger((saved as PersistedSections).nextSectionId)
    )
      return initialSectionState();
    return saved as PersistedSections;
  } catch {
    return initialSectionState();
  }
}

function persistSectionState() {
  if (typeof localStorage === 'undefined') return;
  localStorage.setItem(storageKey, JSON.stringify({ nextSectionId, sections }));
}

const restoredSectionState = restoreSectionState();
let sections = restoredSectionState.sections;
let nextSectionId = restoredSectionState.nextSectionId;

function syncAdminSectionProjections() {
  const currentUserSections = sections.flatMap(section => {
    const course = getAdminCourse(section.courseId);
    if (!course) return [];

    return [
      {
        capacity: section.capacity,
        classTime: section.classTime,
        code: section.code,
        contactVisibleFrom: section.contactVisibleFrom ?? null,
        contactVisibleUntil: section.contactVisibleUntil ?? null,
        courseId: course.id,
        courseName: course.name,
        id: String(section.id),
        name: section.name,
        role: 'ASSISTANT' as const,
        semester: course.semester,
        status: course.status,
        year: course.year,
      },
    ];
  });
  const mySections = currentUserSections.map(section => ({
    ...section,
    id: Number(section.id),
  }));

  replaceDemoAdminSections(currentUserSections);
  replaceMockMySections(professor.studentNumber, mySections);
}

syncAdminSectionProjections();

export function getAdminSections({
  semester,
  status,
  year,
  professorId,
}: {
  professorId: string;
  semester?: AdminOopSectionDto['course']['semester'];
  status?: AdminOopSectionDto['course']['status'];
  year?: number;
}) {
  return sections
    .filter(section => section.professor.studentNumber === professorId)
    .flatMap(section => {
      const course = getAdminCourse(section.courseId);
      if (
        !course ||
        (semester && course.semester !== semester) ||
        (status && course.status !== status) ||
        (year && course.year !== year)
      )
        return [];
      return [
        {
          capacity: section.capacity,
          classTime: section.classTime,
          code: section.code,
          contactVisibleFrom: section.contactVisibleFrom,
          contactVisibleUntil: section.contactVisibleUntil,
          course,
          id: section.id,
          name: section.name,
          professor: section.professor,
        },
      ];
    });
}

export function getAdminSectionsByCourseId(courseId: number) {
  const course = getAdminCourse(courseId);
  if (!course) return [];

  return sections
    .filter(section => section.courseId === courseId)
    .map(section => ({
      capacity: section.capacity,
      classTime: section.classTime,
      code: section.code,
      contactVisibleFrom: section.contactVisibleFrom,
      contactVisibleUntil: section.contactVisibleUntil,
      course,
      id: section.id,
      name: section.name,
      professor: section.professor,
    }));
}

export function getAdminSection(sectionId: number) {
  const section = sections.find(candidate => candidate.id === sectionId);
  if (!section) return undefined;

  const course = getAdminCourse(section.courseId);
  if (!course) return undefined;

  return {
    capacity: section.capacity,
    classTime: section.classTime,
    code: section.code,
    contactVisibleFrom: section.contactVisibleFrom,
    contactVisibleUntil: section.contactVisibleUntil,
    course,
    id: section.id,
    name: section.name,
    professor: section.professor,
  };
}

export function createAdminSection(input: AdminOopSectionInput) {
  const course = getAdminCourse(input.courseId);
  if (!course) return null;

  const section: AdminSectionFixture = {
    capacity: input.capacity,
    classTime: input.classTime,
    code: input.code,
    courseId: input.courseId,
    contactVisibleFrom: input.contactVisibleFrom,
    contactVisibleUntil: input.contactVisibleUntil,
    id: nextSectionId,
    name: input.code,
    professor: {
      ...professor,
      studentNumber: input.professorId,
    },
  };
  nextSectionId += 1;
  sections = [...sections, section];
  syncAdminSectionProjections();
  persistSectionState();
  return {
    capacity: section.capacity,
    classTime: section.classTime,
    code: section.code,
    contactVisibleFrom: section.contactVisibleFrom,
    contactVisibleUntil: section.contactVisibleUntil,
    course,
    id: section.id,
    name: section.name,
    professor: section.professor,
  };
}

export function updateAdminSectionFixture(
  sectionId: number,
  input: AdminSectionFixtureUpdate,
) {
  const index = sections.findIndex(section => section.id === sectionId);
  if (index < 0) return null;
  const section = {
    ...sections[index]!,
    ...input,
  };
  sections = sections.map(item => (item.id === sectionId ? section : item));
  persistSectionState();
  if ('contactVisibleFrom' in input || 'contactVisibleUntil' in input) {
    updateMockSectionContactVisibility(sectionId, {
      contactVisibleFrom: section.contactVisibleFrom ?? null,
      contactVisibleUntil: section.contactVisibleUntil ?? null,
    });
  }
  syncAdminSectionProjections();
  return (
    getAdminSectionsByCourseId(section.courseId).find(
      item => item.id === sectionId,
    ) ?? null
  );
}

export function setAdminSectionProfessorFixture(
  sectionId: number,
  studentNumber: string,
) {
  const section = sections.find(item => item.id === sectionId);
  if (!section) return false;
  sections = sections.map(item =>
    item.id === sectionId
      ? {
          ...item,
          professor: { ...item.professor, studentNumber },
        }
      : item,
  );
  persistSectionState();
  return true;
}

export function removeAdminSectionFixture(sectionId: number) {
  const section = sections.find(item => item.id === sectionId);
  if (!section) return false;

  sections = sections.filter(item => item.id !== sectionId);
  persistSectionState();
  syncAdminSectionProjections();
  return true;
}

export function resetAdminSectionsMockData() {
  const initialState = initialSectionState();
  sections = initialState.sections;
  nextSectionId = initialState.nextSectionId;
  if (typeof localStorage !== 'undefined') localStorage.removeItem(storageKey);
  syncAdminSectionProjections();
}
