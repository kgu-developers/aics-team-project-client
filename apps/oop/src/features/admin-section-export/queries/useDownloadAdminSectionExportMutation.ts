import {
  downloadAdminSectionExport,
  type AdminSectionExportInput,
} from '@aics/api-client';
import { useMutation } from '@tanstack/react-query';

import { allExportKeys } from '../model/exportOptions';

function readFile(file: Blob): Promise<ArrayBuffer> {
  if (typeof file.arrayBuffer === 'function') return file.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

export function useDownloadAdminSectionExportMutation() {
  return useMutation({
    mutationFn: async (
      input: AdminSectionExportInput & {
        sectionNames: Record<number, string>;
        archiveRootName: string;
      },
    ) => {
      const { sectionNames, archiveRootName, ...request } = input;
      const include = allExportKeys.filter(key =>
        request.include.includes(key),
      );
      const referenceInclude = include.includes('peerEvaluation')
        ? allExportKeys.filter(
            key =>
              (key === 'students' || key === 'team') && !include.includes(key),
          )
        : [];
      const serverInclude = allExportKeys.filter(
        key => include.includes(key) || referenceInclude.includes(key),
      );
      const original = await downloadAdminSectionExport({
        ...request,
        include: serverInclude,
      });
      const { createProfessorExportArchive } =
        await import('../lib/createProfessorExportArchive');
      const result = await createProfessorExportArchive(
        await readFile(original.file),
        {
          include,
          referenceInclude,
          sectionIds: request.sectionIds,
          sectionNames,
          archiveRootName,
        },
      );
      return {
        file: new Blob([new Uint8Array(result.bytes)], {
          type: 'application/zip',
        }),
      };
    },
  });
}
