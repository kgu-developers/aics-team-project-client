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
} from '@aics/design-system';

import { formatAdminSectionLabel } from '~/shared/lib/formatAdminSectionLabel';

import { semesterLabel } from '~/features/admin-course/model/courseLabels';
import {
  allExportKeys,
  exportGroups,
} from '~/features/admin-section-export/model/exportOptions';

import * as styles from './AdminSectionExportPanel.css';

export default function AdminSectionExportPanel({
  section,
  selectedKeys,
  isDownloading,
  downloadError,
  onClearError,
  onDownload,
  onSelectionChange,
}: {
  section: AdminOopSectionDto;
  selectedKeys: AdminSectionExportInclude[];
  isDownloading: boolean;
  downloadError: string | null;
  onClearError: () => void;
  onDownload: (include: AdminSectionExportInclude[]) => void;
  onSelectionChange: (include: AdminSectionExportInclude[]) => void;
}) {
  const allSelected = selectedKeys.length === allExportKeys.length;
  const selectedSet = new Set(selectedKeys);

  function selectKeys(keys: AdminSectionExportInclude[], checked: boolean) {
    onClearError();
    const next = new Set(selectedKeys);
    keys.forEach(key => (checked ? next.add(key) : next.delete(key)));
    onSelectionChange(allExportKeys.filter(key => next.has(key)));
  }

  function updateGroup(
    groupKeys: AdminSectionExportInclude[],
    values: string[],
  ) {
    onClearError();
    const next = new Set(selectedKeys.filter(key => !groupKeys.includes(key)));
    groupKeys.filter(key => values.includes(key)).forEach(key => next.add(key));
    onSelectionChange(allExportKeys.filter(key => next.has(key)));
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
            전체 {allExportKeys.length}개 중 {selectedKeys.length}개 선택
          </Text>
        </div>
        <CheckboxInput
          isDisabled={isDownloading}
          label='전체 선택'
          onChange={checked => selectKeys(allExportKeys, checked)}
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
                    isDisabled={isDownloading}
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
                  value={selectedKeys.filter(key =>
                    groupKeys.some(groupKey => groupKey === key),
                  )}
                >
                  {group.items.map(item => (
                    <CheckboxListItem
                      key={item.key}
                      description={item.description}
                      isDisabled={isDownloading}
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
                분반별 엑셀을 선택 항목당 한 시트로 정리합니다. 파일은 서버가
                선택 항목에 제공한 것만 포함하며, 항목에 따라 제출 원본이 없을
                수 있습니다.
              </Text>
              {selectedSet.has('peerEvaluation') ? (
                <Text color='secondary' type='supporting'>
                  익명 평가는 학생 간 익명입니다. 담당 교수자용 파일에는 평가자
                  이름·학번과 서술 답변이 포함되므로 학생에게 공유하지 마세요.
                  이름 연결에 필요한 수강생·팀 자료는 함께 조회하며, 선택하지
                  않은 명단 시트는 파일에 넣지 않습니다.
                </Text>
              ) : null}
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
            </div>
          </Card>
        </aside>
      </div>

      <div className={styles.actions}>
        {downloadError ? (
          <div role='alert' className={styles.downloadError}>
            {downloadError}
          </div>
        ) : null}
        <Button
          isDisabled={selectedKeys.length === 0 || isDownloading}
          isLoading={isDownloading}
          label={`${selectedKeys.length}개 항목 ZIP 다운로드`}
          onClick={() => onDownload(selectedKeys)}
          variant='primary'
        />
      </div>
    </section>
  );
}
