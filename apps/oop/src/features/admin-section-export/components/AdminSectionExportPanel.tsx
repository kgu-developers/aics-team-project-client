import type {
  AdminOopSectionDto,
  AdminSectionExportInclude,
} from '@aics/api-client';
import {
  Button,
  Card,
  CheckboxInput,
  CheckboxList,
  CheckboxListItem,
  Heading,
  Text,
  useToast,
} from '@aics/design-system';
import { isAxiosError } from 'axios';
import { useRef, useState } from 'react';

import { formatAdminSectionLabel } from '~/shared/lib/formatAdminSectionLabel';
import { saveDownload } from '~/shared/lib/saveDownload';

import { semesterLabel } from '~/features/admin-course/model/courseLabels';
import { useDownloadAdminSectionExportMutation } from '~/features/admin-section-export/queries';

import * as styles from './AdminSectionExportPanel.css';

const exportGroups: {
  label: string;
  items: {
    key: AdminSectionExportInclude;
    label: string;
    description?: string;
  }[];
}[] = [
  {
    label: '팀·수강',
    items: [
      { key: 'team', label: '팀 구성' },
      { key: 'students', label: '수강생' },
      { key: 'presurvey', label: '사전 정보' },
    ],
  },
  {
    label: '프로젝트',
    items: [
      { key: 'proposal', label: '제안서' },
      { key: 'topic', label: '주제' },
      { key: 'midReport', label: '중간 보고서' },
    ],
  },
  {
    label: '제출·소통',
    items: [
      { key: 'submission', label: '제출물' },
      { key: 'meeting', label: '회의록' },
      {
        key: 'message',
        label: '메시지',
        description: '팀 쪽지와 제안서·중간보고서 피드백·답변',
      },
      { key: 'announcement', label: '공지' },
    ],
  },
  {
    label: '평가·성적',
    items: [
      { key: 'presentationEvaluation', label: '발표 평가' },
      { key: 'peerEvaluation', label: '상호 평가' },
      { key: 'grade', label: '성적' },
    ],
  },
  {
    label: '운영',
    items: [
      { key: 'milestone', label: '진행 일정' },
      { key: 'requiredArtifact', label: '필수 산출물 설정' },
      { key: 'auditLog', label: '감사 로그' },
    ],
  },
];

const allKeys = exportGroups.flatMap(group =>
  group.items.map(item => item.key),
);

export default function AdminSectionExportPanel({
  section,
}: {
  section: AdminOopSectionDto;
}) {
  const toast = useToast();
  const downloadMutation = useDownloadAdminSectionExportMutation();
  const downloadInFlight = useRef(false);
  const [selectedKeys, setSelectedKeys] =
    useState<AdminSectionExportInclude[]>(allKeys);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const allSelected = selectedKeys.length === allKeys.length;
  const selectedSet = new Set(selectedKeys);

  function selectKeys(keys: AdminSectionExportInclude[], checked: boolean) {
    setDownloadError(null);
    setSelectedKeys(current => {
      const next = new Set(current);
      keys.forEach(key => (checked ? next.add(key) : next.delete(key)));
      return allKeys.filter(key => next.has(key));
    });
  }

  function updateGroup(
    groupKeys: AdminSectionExportInclude[],
    values: string[],
  ) {
    setDownloadError(null);
    setSelectedKeys(current => {
      const next = new Set(current.filter(key => !groupKeys.includes(key)));
      groupKeys
        .filter(key => values.includes(key))
        .forEach(key => next.add(key));
      return allKeys.filter(key => next.has(key));
    });
  }

  async function download() {
    if (downloadInFlight.current || selectedKeys.length === 0) return;
    downloadInFlight.current = true;
    setDownloadError(null);
    try {
      const result = await downloadMutation.mutateAsync({
        year: section.course.year,
        semester: section.course.semester,
        sectionIds: [section.id],
        include: selectedKeys,
      });
      saveDownload(result.file, result.fileName);
      toast({ body: '데이터 ZIP 파일을 다운로드했어요.' });
    } catch (error) {
      const status = isAxiosError(error) ? error.response?.status : undefined;
      setDownloadError(
        status === 401
          ? '로그인이 만료되었습니다. 다시 로그인해 주세요.'
          : status === 403
            ? '이 분반의 데이터를 내보낼 권한이 없습니다.'
            : status === 400
              ? '내보내기 조건을 확인해 주세요.'
              : 'ZIP 파일을 다운로드하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.',
      );
    } finally {
      downloadInFlight.current = false;
    }
  }

  return (
    <section aria-labelledby='section-export-title' className={styles.panel}>
      <div className={styles.heading}>
        <Heading id='section-export-title' level={2}>
          데이터 내보내기
        </Heading>
        <Text color='secondary'>
          상위 항목을 선택하면 포함된 항목이 모두 선택됩니다. 필요한 항목만
          빼거나 더할 수 있습니다.
        </Text>
      </div>

      <Card padding={4}>
        <div className={styles.context}>
          <Text weight='medium'>{formatAdminSectionLabel(section)}</Text>
          <Text color='secondary'>
            {section.course.year}년 {semesterLabel(section.course.semester)}
          </Text>
        </div>
      </Card>

      <div className={styles.header}>
        <div className={styles.heading}>
          <Heading level={3}>내보낼 항목</Heading>
          <Text color='secondary' type='supporting'>
            전체 16개 중 {selectedKeys.length}개 선택
          </Text>
        </div>
        <CheckboxInput
          isDisabled={downloadMutation.isPending}
          label='전체 선택'
          onChange={checked => selectKeys(allKeys, checked)}
          value={
            allSelected
              ? true
              : selectedKeys.length === 0
                ? false
                : 'indeterminate'
          }
        />
      </div>

      <div className={styles.contentLayout}>
        <div className={styles.itemGrid}>
          {exportGroups.map(group => {
            const groupKeys = group.items.map(item => item.key);
            const selectedCount = groupKeys.filter(key =>
              selectedSet.has(key),
            ).length;
            return (
              <Card key={group.label} padding={4}>
                <div className={styles.groupHeader}>
                  <CheckboxInput
                    isDisabled={downloadMutation.isPending}
                    label={group.label}
                    onChange={checked => selectKeys(groupKeys, checked)}
                    value={
                      selectedCount === groupKeys.length
                        ? true
                        : selectedCount === 0
                          ? false
                          : 'indeterminate'
                    }
                  />
                  <Text color='secondary' type='supporting'>
                    {selectedCount}/{groupKeys.length}
                  </Text>
                </div>
                <CheckboxList
                  isLabelHidden
                  label={group.label}
                  onChange={values => updateGroup(groupKeys, values)}
                  value={selectedKeys.filter(key => groupKeys.includes(key))}
                >
                  {group.items.map(item => (
                    <CheckboxListItem
                      key={item.key}
                      description={item.description}
                      isDisabled={downloadMutation.isPending}
                      label={item.label}
                      value={item.key}
                    />
                  ))}
                </CheckboxList>
              </Card>
            );
          })}
        </div>

        <aside aria-label='선택한 데이터'>
          <Card padding={4}>
            <div className={styles.summary}>
              <Heading level={3}>
                선택한 데이터 · {selectedKeys.length}개
              </Heading>
              <Text color='secondary' type='supporting'>
                ZIP에 포함할 항목만 표시됩니다.
              </Text>
              {exportGroups.map(group => {
                const selectedItems = group.items.filter(item =>
                  selectedSet.has(item.key),
                );
                return selectedItems.length > 0 ? (
                  <div key={group.label} className={styles.summaryGroup}>
                    <Text weight='medium'>
                      {group.label} · {selectedItems.length}개
                    </Text>
                    <ul className={styles.summaryItems}>
                      {selectedItems.map(item => (
                        <li key={item.key}>{item.label}</li>
                      ))}
                    </ul>
                  </div>
                ) : null;
              })}
              {selectedKeys.length === 0 ? (
                <Text color='secondary'>내보낼 항목을 선택해 주세요.</Text>
              ) : null}
              {downloadError ? (
                <div role='alert' className={styles.downloadError}>
                  {downloadError}
                </div>
              ) : null}
              <Button
                isDisabled={
                  selectedKeys.length === 0 || downloadMutation.isPending
                }
                isLoading={downloadMutation.isPending}
                label={`${selectedKeys.length}개 항목 ZIP 다운로드`}
                onClick={download}
                variant='primary'
              />
            </div>
          </Card>
        </aside>
      </div>

      <div className={styles.actions}>
        <Text color='secondary' type='supporting'>
          날짜 기준 선택은 지원하지 않습니다. 항목마다 조회 시점이 조금 다를 수
          있습니다.
        </Text>
      </div>
    </section>
  );
}
