import type {
  AdminOopSectionDto,
  AdminSectionExportInclude,
} from '@aics/api-client';
import { useToast } from '@aics/design-system';
import { isAxiosError } from 'axios';
import { create } from 'zustand';

import { saveDownload } from '~/shared/lib/saveDownload';

import { allExportKeys } from '~/features/admin-section-export/model/exportOptions';
import { useDownloadAdminSectionExportMutation } from '~/features/admin-section-export/queries';
import { useAuthStore } from '~/features/auth/authStore';

import { ProfessorExportError } from '../lib/professorExportError';
import { professorExportFileName } from '../lib/professorExportFileName';

type DownloadState = {
  isPending: boolean;
  error: string | null;
  errorSessionEpoch: number | null;
};

const idleState: DownloadState = {
  isPending: false,
  error: null,
  errorSessionEpoch: null,
};

type DownloadStore = {
  states: Record<number, DownloadState>;
  selections: Record<number, AdminSectionExportInclude[]>;
  select: (sectionId: number, include: AdminSectionExportInclude[]) => void;
  clearError: (sectionId: number) => void;
  claim: (sectionId: number) => boolean;
  finish: (
    sectionId: number,
    requestSessionEpoch: number,
    error: string | null,
  ) => void;
};

// This store outlives AdminCourseDetailPage, including route unmounts.
export const useAdminSectionExportDownloadStore = create<DownloadStore>(
  (set, get) => ({
    states: {},
    selections: {},
    select: (sectionId, include) =>
      set(current => ({
        selections: { ...current.selections, [sectionId]: include },
      })),
    clearError: sectionId =>
      set(current => {
        const state = current.states[sectionId];
        return state?.error
          ? {
              states: {
                ...current.states,
                [sectionId]: {
                  ...state,
                  error: null,
                  errorSessionEpoch: null,
                },
              },
            }
          : current;
      }),
    claim: sectionId => {
      if (get().states[sectionId]?.isPending) return false;
      set(current => ({
        states: {
          ...current.states,
          [sectionId]: {
            isPending: true,
            error: null,
            errorSessionEpoch: null,
          },
        },
      }));
      return true;
    },
    finish: (sectionId, requestSessionEpoch, error) => {
      const belongsToCurrentSession =
        requestSessionEpoch === useAuthStore.getState().sessionEpoch;
      set(current => ({
        states: {
          ...current.states,
          [sectionId]: {
            isPending: false,
            error: belongsToCurrentSession ? error : null,
            errorSessionEpoch:
              belongsToCurrentSession && error ? requestSessionEpoch : null,
          },
        },
      }));
    },
  }),
);

export function useAdminSectionExportDownload() {
  const toast = useToast();
  const mutation = useDownloadAdminSectionExportMutation();
  const sessionEpoch = useAuthStore(state => state.sessionEpoch);
  const states = useAdminSectionExportDownloadStore(state => state.states);
  const selections = useAdminSectionExportDownloadStore(
    state => state.selections,
  );
  const select = useAdminSectionExportDownloadStore(state => state.select);
  const clearError = useAdminSectionExportDownloadStore(
    state => state.clearError,
  );
  const claim = useAdminSectionExportDownloadStore(state => state.claim);
  const finish = useAdminSectionExportDownloadStore(state => state.finish);

  async function download(
    section: AdminOopSectionDto,
    include: AdminSectionExportInclude[],
  ) {
    const sectionId = section.id;
    if (include.length === 0 || !claim(sectionId)) return;

    const requestSessionEpoch = useAuthStore.getState().sessionEpoch;
    let errorMessage: string | null = null;
    try {
      const fileName = professorExportFileName({
        year: section.course.year,
        semester: section.course.semester,
        sectionName: section.name,
        sectionId,
      });
      const result = await mutation.mutateAsync({
        year: section.course.year,
        semester: section.course.semester,
        sectionIds: [sectionId],
        include,
        sectionNames: { [sectionId]: section.name },
        archiveRootName: fileName.slice(0, -'.zip'.length),
      });
      if (useAuthStore.getState().sessionEpoch !== requestSessionEpoch) return;
      saveDownload(result.file, fileName);
      toast({ body: '데이터 ZIP 파일을 다운로드했어요.' });
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      errorMessage =
        error instanceof ProfessorExportError
          ? error.message
          : status === 401
            ? '로그인이 만료되었습니다. 다시 로그인해 주세요.'
            : status === 403
              ? '이 분반의 데이터를 내보낼 권한이 없습니다.'
              : status === 400
                ? '내보내기 조건을 확인해 주세요.'
                : 'ZIP 파일을 다운로드하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.';
    } finally {
      finish(sectionId, requestSessionEpoch, errorMessage);
    }
  }

  return {
    clearError,
    download,
    select,
    selectionFor: (sectionId: number) =>
      allExportKeys.filter(key =>
        (selections[sectionId] ?? allExportKeys).includes(key),
      ),
    stateFor: (sectionId: number) => {
      const state = states[sectionId] ?? idleState;
      return {
        isPending: state.isPending,
        error: state.errorSessionEpoch === sessionEpoch ? state.error : null,
      };
    },
  };
}
