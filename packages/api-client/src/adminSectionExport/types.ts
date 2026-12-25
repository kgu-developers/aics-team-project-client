import type { AdminOopCourseSemester } from '../adminCourse/types';

export type AdminSectionExportInclude =
  | 'proposal'
  | 'topic'
  | 'team'
  | 'students'
  | 'presurvey'
  | 'submission'
  | 'meeting'
  | 'message'
  | 'announcement'
  | 'presentationEvaluation'
  | 'peerEvaluation'
  | 'grade'
  | 'midReport'
  | 'milestone'
  | 'requiredArtifact'
  | 'auditLog';

export type AdminSectionExportInput = {
  year: number;
  semester: AdminOopCourseSemester;
  sectionIds: number[];
  include: AdminSectionExportInclude[];
};

export type AdminSectionExportDownload = {
  file: Blob;
  fileName: string;
};
