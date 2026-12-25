import type {
  AdminSectionExportDownload,
  AdminSectionExportInput,
} from './types';
import { apiClient } from '../client';
import { ENDPOINTS } from '../constants/endpoints';

// The server allows 30 minutes for the async ZIP response after initial request handling.
// Leave five more minutes for that work and for a server timeout to reach the client.
const EXPORT_REQUEST_TIMEOUT_MS = 35 * 60 * 1000;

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

function hasCompleteZipDirectory(bytes: Uint8Array) {
  if (bytes.length < 22) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const firstPossibleEnd = Math.max(0, bytes.length - 22 - 0xffff);

  function validDirectory(
    start: number,
    size: number,
    count: number,
    end: number,
  ) {
    if (
      ![start, size, count].every(Number.isSafeInteger) ||
      start < 0 ||
      size < 0 ||
      count < 1 ||
      start + size !== end ||
      count > size / 46
    )
      return false;
    if (count > 0 && view.getUint32(0, true) !== 0x04034b50) return false;

    let position = start;
    for (let entry = 0; entry < count; entry += 1) {
      if (position + 46 > end || view.getUint32(position, true) !== 0x02014b50)
        return false;
      position +=
        46 +
        view.getUint16(position + 28, true) +
        view.getUint16(position + 30, true) +
        view.getUint16(position + 32, true);
      if (position > end) return false;
    }
    return position === end;
  }

  for (let end = bytes.length - 22; end >= firstPossibleEnd; end -= 1) {
    if (
      view.getUint32(end, true) !== 0x06054b50 ||
      end + 22 + view.getUint16(end + 20, true) !== bytes.length ||
      view.getUint16(end + 4, true) !== 0 ||
      view.getUint16(end + 6, true) !== 0 ||
      view.getUint16(end + 8, true) !== view.getUint16(end + 10, true)
    )
      continue;

    const count = view.getUint16(end + 10, true);
    const size = view.getUint32(end + 12, true);
    const start = view.getUint32(end + 16, true);
    if (count !== 0xffff && size !== 0xffffffff && start !== 0xffffffff) {
      if (validDirectory(start, size, count, end)) return true;
      continue;
    }

    // Large archives have a ZIP64 directory and locator before the usual end record.
    const locator = end - 20;
    if (
      locator < 0 ||
      view.getUint32(locator, true) !== 0x07064b50 ||
      view.getUint32(locator + 16, true) !== 1
    )
      continue;
    const zip64End = Number(view.getBigUint64(locator + 8, true));
    if (
      !Number.isSafeInteger(zip64End) ||
      zip64End < 0 ||
      zip64End + 56 > locator ||
      view.getUint32(zip64End, true) !== 0x06064b50 ||
      zip64End + 12 + Number(view.getBigUint64(zip64End + 4, true)) !== locator
    )
      continue;
    if (
      validDirectory(
        Number(view.getBigUint64(zip64End + 48, true)),
        Number(view.getBigUint64(zip64End + 40, true)),
        Number(view.getBigUint64(zip64End + 32, true)),
        zip64End,
      )
    )
      return true;
  }
  return false;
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

  const controller = new AbortController();
  const timeoutId = setTimeout(
    () => controller.abort(),
    EXPORT_REQUEST_TIMEOUT_MS,
  );
  try {
    const response = await apiClient.get<ArrayBuffer>(
      `${ENDPOINTS.ADMIN.SECTION_EXPORTS}?${params.toString()}`,
      {
        responseType: 'arraybuffer',
        signal: controller.signal,
      },
    );
    const bytes = new Uint8Array(response.data);
    if (!hasCompleteZipDirectory(bytes)) {
      throw new Error(
        'ZIP 파일이 완전히 전송되지 않았습니다. 다시 시도해 주세요.',
      );
    }
    const fallbackName = `${year}-${semester}_분반-${sectionIds.join('-')}_데이터.zip`;

    return {
      file: new Blob([response.data], { type: 'application/zip' }),
      fileName: downloadFileName(
        response.headers['content-disposition'],
        fallbackName,
      ),
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
