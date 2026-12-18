import {
  fetchAdminPeerEvaluationTeamDetail,
  type AdminPeerEvaluationTeamSummaryDto,
} from '@aics/api-client';
import { useToast } from '@aics/design-system';
import { useMutation } from '@tanstack/react-query';

import { saveDownload } from '~/shared/lib/saveDownload';

import { createPeerEvaluationWorkbook } from '../lib/createPeerEvaluationWorkbook';

type DownloadInput = {
  formId: number;
  sectionId: string;
  sectionLabel: string;
  teams: AdminPeerEvaluationTeamSummaryDto[];
};

const BATCH_SIZE = 4;

function peerEvaluationFileName(sectionLabel: string, sectionId: string) {
  const safeLabel = sectionLabel
    .replace(/[\p{Cc}<>:"/\\|?*]/gu, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');
  return `상호평가-${safeLabel || `분반-${sectionId}`}.xlsx`;
}

export function useDownloadAdminPeerEvaluationsMutation() {
  const toast = useToast();
  return useMutation({
    mutationFn: async ({
      formId,
      sectionId,
      sectionLabel,
      teams,
    }: DownloadInput) => {
      const details = [];
      for (let index = 0; index < teams.length; index += BATCH_SIZE) {
        const batch = teams.slice(index, index + BATCH_SIZE);
        const results = await Promise.all(
          batch.map(team =>
            fetchAdminPeerEvaluationTeamDetail(sectionId, {
              formId,
              teamId: team.teamId,
            }),
          ),
        );
        for (const [offset, result] of results.entries()) {
          if (
            result.formId !== formId ||
            result.teamId !== batch[offset]?.teamId
          ) {
            throw new Error(
              '상호평가 응답의 팀 또는 양식이 일치하지 않습니다.',
            );
          }
        }
        details.push(...results);
      }
      return {
        file: await createPeerEvaluationWorkbook(details),
        fileName: peerEvaluationFileName(sectionLabel, sectionId),
      };
    },
    onError: () =>
      toast({
        body: '상호평가 결과를 다운로드하지 못했습니다. 다시 시도해 주세요.',
      }),
    onSuccess: ({ file, fileName }) => saveDownload(file, fileName),
  });
}
