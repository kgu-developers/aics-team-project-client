import type {
  AdminSectionExportDownload,
  AdminSectionExportInput,
} from './types';
import { apiClient } from '../client';
import { ENDPOINTS } from '../constants/endpoints';

function downloadFileName(contentDisposition: unknown, fallback: string) {
  if (typeof contentDisposition !== 'string') return fallback;

  const encoded = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      return fallback;
    }
  }

  return contentDisposition.match(/filename="?([^";]+)"?/i)?.[1] ?? fallback;
}

export async function downloadAdminSectionExport({
  year,
  semester,
  sectionIds,
  include,
}: AdminSectionExportInput): Promise<AdminSectionExportDownload> {
  // The server treats an omitted or empty list as "all". Never turn an empty
  // selection in the UI into a full export by accident.
  if (sectionIds.length === 0 || include.length === 0) {
    throw new Error('분반과 내보낼 항목을 선택해 주세요.');
  }

  const params = new URLSearchParams({ year: String(year), semester });
  sectionIds.forEach(sectionId =>
    params.append('sectionIds', String(sectionId)),
  );
  include.forEach(key => params.append('include', key));

  const response = await apiClient.get<ArrayBuffer>(
    `${ENDPOINTS.ADMIN.SECTION_EXPORTS}?${params.toString()}`,
    { responseType: 'arraybuffer' },
  );
  const bytes = new Uint8Array(response.data);
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    throw new Error('유효하지 않은 ZIP 응답입니다.');
  }
  const fallbackName = `${year}-${semester}_분반-${sectionIds.join('-')}_데이터.zip`;

  return {
    file: new Blob([response.data], { type: 'application/zip' }),
    fileName: downloadFileName(
      response.headers['content-disposition'],
      fallbackName,
    ),
  };
}
