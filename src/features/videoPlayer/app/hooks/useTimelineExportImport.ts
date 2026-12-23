import type { TimelineCollection } from '../../../../shared/timeline/timelineCollection';
import { useEffect, useLayoutEffect, useRef } from 'react';
import type {
  TimelineData,
  TimelineRow,
} from '../../../../types/timeline/core';
import {
  readTimelineFile,
  requestTimelineExportPath,
  requestTimelineImportPath,
  subscribeTimelineExportRequest,
  subscribeTimelineImportRequest,
  writeTimelineExportFile,
} from '../gateways/timelineImportExportGateway';
import {
  buildTimelineExportPlan,
  parseTimelineImportContent,
  prepareTimelineReplacement,
} from '../utils/timelineImportExportService';
import { useNotification } from '../../../../contexts/NotificationContext';

interface UseTimelineExportImportParams {
  timeline: TimelineData[];
  rows: TimelineRow[];
  collection?: TimelineCollection;
  getDocumentId: () => string;
  canEditTimeline: () => boolean;
  setTimeline: (timeline: TimelineData[]) => void;
}

export const useTimelineExportImport = ({
  timeline,
  rows,
  collection,
  setTimeline,
  getDocumentId,
  canEditTimeline,
}: UseTimelineExportImportParams): void => {
  const { success, error: showError } = useNotification();
  const documentRef = useRef({ timeline, rows });
  const destination = useRef({
    getDocumentId,
    canEditTimeline,
    setTimeline,
    timeline,
    rows,
    collection,
  });
  const revision = useRef(0);
  const documentId = getDocumentId();
  useLayoutEffect(() => {
    destination.current = {
      getDocumentId,
      canEditTimeline,
      setTimeline,
      timeline,
      rows,
      collection,
    };
  });
  useLayoutEffect(() => {
    // Also invalidate a pending read on A → B → A, or edit → undo.
    return () => {
      revision.current++;
    };
  }, [documentId, timeline, rows, collection]);
  const successRef = useRef(success);
  const showErrorRef = useRef(showError);

  documentRef.current = { timeline, rows };

  successRef.current = success;
  showErrorRef.current = showError;

  useEffect(() => {
    const handleExport = async (format: string) => {
      const current = documentRef.current;
      if (
        !current.timeline.length &&
        !(format === 'sctimeline' && current.rows.length)
      ) {
        showErrorRef.current('エクスポートするタイムラインがありません');
        return;
      }

      try {
        const exportPlan = buildTimelineExportPlan(
          format,
          current.timeline,
          current.rows,
        );
        if (!exportPlan) {
          showErrorRef.current('未対応の形式です');
          return;
        }

        const filePath = await requestTimelineExportPath(
          exportPlan.defaultFileName,
          exportPlan.filters,
        );
        if (!filePath) {
          return;
        }

        const writeSuccess = await writeTimelineExportFile(
          filePath,
          exportPlan.content,
        );

        if (writeSuccess) {
          successRef.current(
            `タイムラインを${exportPlan.formatLabel}でエクスポートしました`,
          );
        } else {
          showErrorRef.current('ファイルの保存に失敗しました');
        }
      } catch (error: unknown) {
        console.error('Export error:', error);
        showErrorRef.current(
          `エクスポートに失敗しました: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };

    let mounted = true;
    const handleImport = async () => {
      const request = ++revision.current;
      const id = destination.current.getDocumentId();
      const stillCurrent = () => {
        if (!mounted) return false;
        if (
          request === revision.current &&
          destination.current.getDocumentId() === id &&
          destination.current.canEditTimeline()
        )
          return true;
        showErrorRef.current(
          'インポート先が変更されたか、編集できないため取り込みを中止しました。',
        );
        return false;
      };
      if (!stillCurrent()) return;
      try {
        const filePath = await requestTimelineImportPath();
        if (!filePath || !stillCurrent()) return;
        const content = await readTimelineFile(filePath);
        if (!stillCurrent()) return;
        if (!content) {
          showErrorRef.current('ファイルの読み込みに失敗しました');
          return;
        }

        const imported = parseTimelineImportContent(content);
        const target = destination.current;
        target.setTimeline(
          prepareTimelineReplacement(
            imported.timeline,
            target.rows,
            target.collection,
            target.timeline,
          ),
        );
        successRef.current(imported.message);
      } catch (error: unknown) {
        console.error('Import error:', error);
        showErrorRef.current(
          `インポートに失敗しました: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    };

    const unsubscribeExport = subscribeTimelineExportRequest(handleExport);
    const unsubscribeImport = subscribeTimelineImportRequest(handleImport);

    return () => {
      mounted = false;
      unsubscribeExport();
      unsubscribeImport();
    };
  }, []);
};
