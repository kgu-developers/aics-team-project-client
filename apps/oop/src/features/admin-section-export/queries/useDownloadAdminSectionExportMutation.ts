import {
  downloadAdminSectionExport,
  type AdminSectionExportInput,
} from '@aics/api-client';
import { useMutation } from '@tanstack/react-query';

export function useDownloadAdminSectionExportMutation() {
  return useMutation({
    mutationFn: (input: AdminSectionExportInput) =>
      downloadAdminSectionExport(input),
  });
}
