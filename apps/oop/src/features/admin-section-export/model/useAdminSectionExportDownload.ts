import type {
  AdminOopSectionDto,
  AdminSectionExportInclude,
} from '@aics/api-client';
import { useToast } from '@aics/design-system';
import { isAxiosError } from 'axios';
import { useRef, useState } from 'react';

import { saveDownload } from '~/shared/lib/saveDownload';

import { allExportKeys } from '~/features/admin-section-export/model/exportOptions';
import { useDownloadAdminSectionExportMutation } from '~/features/admin-section-export/queries';

type DownloadState = { isPending: boolean; error: string | null };

const idleState: DownloadState = { isPending: false, error: null };

export function useAdminSectionExportDownload() {
  const toast = useToast();
  const mutation = useDownloadAdminSectionExportMutation();
  const inFlight = useRef(new Set<number>());
  const [states, setStates] = useState<Record<number, DownloadState>>({});
  const [selections, setSelections] = useState<
    Record<number, AdminSectionExportInclude[]>
  >({});

  function select(sectionId: number, include: AdminSectionExportInclude[]) {
    setSelections(current => ({ ...current, [sectionId]: include }));
  }

  function clearError(sectionId: number) {
    setStates(current => {
      const state = current[sectionId];
      return state?.error
        ? { ...current, [sectionId]: { ...state, error: null } }
        : current;
    });
  }

  async function download(
    section: AdminOopSectionDto,
    include: AdminSectionExportInclude[],
  ) {
    const sectionId = section.id;
    if (include.length === 0 || inFlight.current.has(sectionId)) return;

    // Claim the section before any await or re-render, including after tab remounts.
    inFlight.current.add(sectionId);
    setStates(current => ({
      ...current,
      [sectionId]: { isPending: true, error: null },
    }));
    try {
      const result = await mutation.mutateAsync({
        year: section.course.year,
        semester: section.course.semester,
        sectionIds: [sectionId],
        include,
      });
      saveDownload(result.file, result.fileName);
      toast({ body: '데이터 ZIP 파일을 다운로드했어요.' });
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      const message =
        status === 401
          ? '로그인이 만료되었습니다. 다시 로그인해 주세요.'
          : status === 403
            ? '이 분반의 데이터를 내보낼 권한이 없습니다.'
            : status === 400
              ? '내보내기 조건을 확인해 주세요.'
              : 'ZIP 파일을 다운로드하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.';
      setStates(current => ({
        ...current,
        [sectionId]: { isPending: false, error: message },
      }));
    } finally {
      inFlight.current.delete(sectionId);
      setStates(current => ({
        ...current,
        [sectionId]: {
          isPending: false,
          error: current[sectionId]?.error ?? null,
        },
      }));
    }
  }

  return {
    clearError,
    download,
    select,
    selectionFor: (sectionId: number) => selections[sectionId] ?? allExportKeys,
    stateFor: (sectionId: number) => states[sectionId] ?? idleState,
  };
}
