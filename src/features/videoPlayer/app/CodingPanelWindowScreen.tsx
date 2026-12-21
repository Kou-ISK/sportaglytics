import { canSendLabelState } from '../../../types/settings/linkedLabelPair';
import { LinkedLabelWindow } from './LinkedLabelWindow';
import { LiveNoteAction } from './LiveNoteAction';
import { useFrontTimelineFindShortcut } from '../../../hooks/useFrontTimelineFindShortcut';
import { ActiveCodeActions, LabelNavigationActions } from './ActiveCodeActions';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import { NativeLinkEvidenceView } from './NativeLinkEvidenceView';
import { inspectNativeLinks } from '../../../shared/codeWindowScript/nativeLinkEvidence';
import { CodeWindowReportPane } from './CodeWindowReportPane';
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert, Box, Button } from '@mui/material';
import type { CodingPanelWindowSyncPayload } from '../../../types/ipc/codingPanelWindow';
import type {
  ActionDefinition,
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../types/settings/coreTypes';
import { EnhancedCodePanelView } from '../components/Controls/EnhancedCodePanelView';
import { resolveActionLabelGroups } from '../shared/actionLabelGroups';
import {
  sendCodingPanelWindowCommand,
  subscribeCodingPanelWindowSync,
} from '../components/Controls/gateways/codingPanelWindowGateway';
import type { TeamContext } from '../../../utils/teamPlaceholder';
import { nativeShortcutNotices } from './codeWindowKeyBindings';
import { useCodeWindowRecordingKeys } from './useCodeWindowRecordingKeys';
import { isCanvasTransport, useGlobalHotkeys } from '../../../hooks/useGlobalHotkeys';
import { CodingPanelWindowEditPane } from './CodingPanelWindowEditPane';
import {
  CodingPanelWindowToolbar,
  type CodingPanelWindowMode,
} from './CodingPanelWindowToolbar';

const createEmptyLayout = (
  canvasWidth: number,
  canvasHeight: number,
): CodeWindowLayout => ({
  id: 'runtime-code-window',
  name: 'Code Window',
  canvasWidth,
  canvasHeight,
  buttons: [],
  buttonLinks: [],
});

export const CodingPanelWindowScreen = (): React.ReactElement => {
  const [payload, setPayload] = useState<CodingPanelWindowSyncPayload | null>(
    null,
  );
  useEffect(() => {
    const unsubscribe = subscribeCodingPanelWindowSync(setPayload);
    sendCodingPanelWindowCommand({ type: 'request-sync' });
    return unsubscribe;
  }, []);

  if (payload?.linkedView) return <LinkedLabelWindow payload={payload} />;
  return <WriterScreen payload={payload} />;
};

function WriterScreen({ payload }: {payload: CodingPanelWindowSyncPayload | null}): React.ReactElement {
  const [windowMode, setWindowMode] = useState<CodingPanelWindowMode>('code');
  useFrontTimelineFindShortcut(
    Boolean(payload) && (windowMode === 'code' || windowMode === 'label'),
  );
  const [draftLayout, setDraftLayout] = useState<CodeWindowLayout | null>(null);
  const keyboardSurface = useRef<HTMLDivElement>(null);
  const layoutContainerRef = useRef<HTMLDivElement | null>(null);
  const syncedPayloadModeRef = useRef<'code' | 'label' | null>(null);
  const syncedDocumentRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!payload) return;
    const documentId = payload.codeWindowDocumentId ?? payload.codeWindowFilePath;
    const documentChanged = syncedDocumentRef.current !== documentId;
    if (documentChanged || (windowMode !== 'edit' && windowMode !== 'report')) {
      setDraftLayout(payload.customLayout);
    }
    if (documentChanged) {
      const mode = payload.codeWindowResumeMode ??
        (payload.customLayout?.report ? 'report' : payload.customLayout?.nativeDraft ? 'edit' : payload.activeMode);
      setWindowMode(mode);
      if (payload.codeWindowDocumentId) sendCodingPanelWindowCommand({type:'document-mode', documentId:payload.codeWindowDocumentId, mode});
    } else if (windowMode !== 'edit' && windowMode !== 'report' && syncedPayloadModeRef.current !== payload.activeMode) {
      setWindowMode(payload.activeMode);
    }
    syncedPayloadModeRef.current = payload.activeMode;
    syncedDocumentRef.current = documentId;
  }, [payload, windowMode]);

  const handleCustomButtonClick = useCallback(
    (button: CodeWindowButton, operation?: 'remove') => {
      sendCodingPanelWindowCommand({
        type:
          operation === 'remove'
            ? 'remove-selected-label'
            : 'custom-button-click',
        buttonId: button.id,
        documentId: payload?.codeWindowDocumentId,
      });
    },
    [payload?.codeWindowDocumentId],
  );

  const handleActionClick = useCallback(
    (teamName: string, action: ActionDefinition) => {
      sendCodingPanelWindowCommand({
        type: 'action-click',
        teamName,
        actionName: action.action,
      });
    },
    [],
  );

  const handleLabelSelect = useCallback(
    (actionName: string, groupName: string, option: string) => {
      sendCodingPanelWindowCommand({
        type: 'label-select',
        actionName,
        groupName,
        option,
      });
    },
    [],
  );

  const getActionLabels = useCallback(
    (action: ActionDefinition) => resolveActionLabelGroups(action),
    [],
  );

  const hotkeyHandlers = useMemo(() => {
    const handlers: Record<string, () => void> = {};
    payload?.hotkeys.forEach((hotkey) => {
      handlers[hotkey.id] = () =>
        sendCodingPanelWindowCommand({
          type: 'hotkey-key-down',
          hotkeyId: hotkey.id,
        });
    });
    return handlers;
  }, [payload?.hotkeys]);

  const hotkeyKeyUpHandlers = useMemo(() => {
    const handlers: Record<string, () => void> = {};
    payload?.hotkeys.forEach((hotkey) => {
      handlers[hotkey.id] = () =>
        sendCodingPanelWindowCommand({
          type: 'hotkey-key-up',
          hotkeyId: hotkey.id,
        });
    });
    return handlers;
  }, [payload?.hotkeys]);

  const workspaceKeys = useMemo(() => payload?.hotkeys.filter(key => !key.id.startsWith('codewindow-')) ?? [], [payload?.hotkeys]);
  const availableKeys = useMemo(
    () => payload?.writerView ? workspaceKeys.filter(isCanvasTransport) : windowMode === 'code' || windowMode === 'label'
      ? workspaceKeys : workspaceKeys.filter(isCanvasTransport),
    [windowMode, workspaceKeys, payload?.writerView],
  );
  useGlobalHotkeys(availableKeys, hotkeyHandlers, hotkeyKeyUpHandlers, 'workspace');

  const edges = useMemo(
    () => payload?.customLayout?.nativeDraft ? inspectNativeLinks(payload.customLayout).rows : [],
    [payload?.customLayout],
  );
  const playable = useMemo(
    () => resolveRecordingLayout(payload?.customLayout ?? null, payload?.activeCanvasButtonIds, undefined, payload?.activeCodeGuards),
    [payload?.customLayout, payload?.activeCanvasButtonIds, payload?.activeCodeGuards],
  );
  const activeButtons = useMemo(() => playable.layout?.buttons.filter(b => !playable.unavailable.has(b.id)), [playable]);
  const { waiting, issues: assignedIssues } = useMemo(
    () => nativeShortcutNotices(playable, workspaceKeys),
    [playable, workspaceKeys],
  );
  const keyIssues = useCodeWindowRecordingKeys(
    (windowMode === 'code' || windowMode === 'label') && payload?.documentEditable
      ? activeButtons : undefined,
    workspaceKeys,
    handleCustomButtonClick,
    windowMode === 'label',
  );

  const shortcutIssues = windowMode === 'edit' || windowMode === 'report' ? [] : [...assignedIssues, ...keyIssues];

  const handleModeChange = useCallback(
    (
      event: React.MouseEvent<HTMLElement>,
      nextMode: CodingPanelWindowMode | null,
    ): void => {
      // MUI reports null when the already-selected mode is clicked. A
      // pointer still needs to return Space to the canvas. Keep keyboard
      // activation on the button for users navigating with Tab.
      if (event.detail > 0) keyboardSurface.current?.focus({ preventScroll: true });
      if (!nextMode || (payload?.captureClock?.enabled && payload.isRecording)) return;
      if (nextMode === 'edit' || nextMode === 'report') {
        setDraftLayout(
          (current) =>
            current ?? payload?.customLayout ?? createEmptyLayout(720, 480),
        );
      }
      if (payload?.codeWindowDocumentId) {
        sendCodingPanelWindowCommand({ type: 'document-mode', documentId: payload.codeWindowDocumentId, mode: nextMode });
      } else if (nextMode === 'code' || nextMode === 'label') {
        sendCodingPanelWindowCommand({ type: 'set-mode', mode: nextMode });
      }
      setWindowMode(nextMode);
    },
    [payload?.customLayout, payload?.codeWindowDocumentId, payload?.captureClock, payload?.isRecording],
  );

  const handleDraftLayoutChange = useCallback(
    (layout: CodeWindowLayout): void => {
      setDraftLayout(layout);
      sendCodingPanelWindowCommand({
        type: 'layout-updated',
        layout,
      });
    },
    [],
  );

  const handleSave = useCallback(
    (saveAs: boolean): void => {
      if (!draftLayout) return;
      sendCodingPanelWindowCommand({
        type: 'save-layout',
        layout: draftLayout,
        saveAs,
        filePath: saveAs ? undefined : payload?.codeWindowFilePath,
      });
    },
    [draftLayout, payload?.codeWindowFilePath],
  );

  if (!payload) {
    return (
      <Box sx={{ p: 2 }}>
        <Alert severity="info">
          メインウィンドウのコードパネル状態を待機しています。
        </Alert>
      </Box>
    );
  }

  // Sibling subtrees must not share a React key. A document change drops
  // pending edits and diagnostics, even when the files share layout IDs.
  const documentKey = payload.codeWindowDocumentId ?? payload.codeWindowFilePath ?? '';
  const teamContext: TeamContext = {
    team1Name: payload.teamNames[0] || '',
    team2Name: payload.teamNames[1] || '',
  };

  return (
    <Box
      ref={keyboardSurface} tabIndex={-1}
      onClick={(event) => {
        // After a pointer dismisses a diagnostic, Space belongs to playback
        // again. Leave keyboard navigation, editors and open details alone.
        if (event.detail === 0 || (windowMode !== 'code' && windowMode !== 'label')) return;
        if (event.target instanceof Element &&
            event.target.closest('details[data-code-diagnostic][open] > summary'))
          keyboardSurface.current?.focus({ preventScroll: true });
      }}
      sx={{
        height: '100vh',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
      }}
    >
      {payload.writerView ? (
        <Box sx={{ display:'flex', gap:1, alignItems:'center', px:1, flexWrap:'wrap' }}>
          <strong>追加の記録窓「{payload.customLayout?.name}」</strong>
          <LiveNoteAction key={payload.codeWindowDocumentId} payload={payload} surface={keyboardSurface} />
          {payload.activeCodeBatch && <ActiveCodeActions payload={payload} surface={keyboardSurface} />}
          <Box role="status" sx={{fontSize:12}}>この窓のキーとラベルはこの窓の記録に適用します。記録中に閉じても区間は継続します。</Box>
        </Box>
      ) : <CodingPanelWindowToolbar
        mode={windowMode}
        title={draftLayout?.name ?? payload.customLayout?.name ?? 'Code Window'}
        canSave={Boolean(draftLayout)}
        recordingActions={windowMode === 'label' && payload.labelNavigation?.cursor ? (
          <LabelNavigationActions payload={payload} surface={keyboardSurface} />
        ) : windowMode === 'code' && (
          <>
            {payload.customLayout && canSendLabelState(payload.customLayout) && payload.codeWindowFilePath && payload.codeWindowDocumentId && (
              <Button size="small" sx={{whiteSpace:'nowrap', flexShrink:0}}
                disabled={!payload.documentEditable}
                onClick={() => {
                  if (!payload.codeWindowDocumentId) return;
                  keyboardSurface.current?.focus({preventScroll:true});
                  sendCodingPanelWindowCommand({type:'open-linked-labels', documentId:payload.codeWindowDocumentId});
                }}>連動ラベルを開く</Button>
            )}
            {payload.codeWindowDocumentId && (
              <Button size="small" sx={{whiteSpace:'nowrap', flexShrink:0}}
                disabled={!payload.documentEditable}
                onClick={() => {
                  if (!payload.codeWindowDocumentId) return;
                  keyboardSurface.current?.focus({preventScroll:true});
                  sendCodingPanelWindowCommand({type:'open-writer', documentId:payload.codeWindowDocumentId});
                }}>{payload.otherWriter ? '記録窓に戻る' + (payload.otherWriter.pending ? '（記録中）' : '') : '記録窓を追加'}</Button>
            )}
            <LiveNoteAction key={payload.codeWindowDocumentId} payload={payload} surface={keyboardSurface} />
            {payload.activeCodeBatch && <ActiveCodeActions payload={payload} surface={keyboardSurface} />}
          </>
        )}
        onModeChange={handleModeChange}
        onOpenReport={() =>
          sendCodingPanelWindowCommand({ type: 'open-label-report' })
        }
        onSave={() => handleSave(false)}
        onSaveAs={() => handleSave(true)}
      />}

      {payload.customLayout?.nativeDraft && (
        <Alert severity="info" sx={{ mx: 1.5, mt: 1, py: 0 }}>
          Sportscode のコードウィンドウです。保存は Sportaglytics の作業文書に反映され、純正原本は保持されます。コード・ラベルモードでは、対応するボタンのキー割当をそのまま使えます。
          {payload.customLayout.nativeDraft.links.length > 0 &&
            ` リンク ${payload.customLayout.nativeDraft.links.length} 件は参照情報として保存しています。`}
        </Alert>
      )}
      {windowMode === 'code' && payload.captureClock && (
        <Box sx={{ mx: 1.5 }}>
          <Button
            aria-pressed={payload.captureClock.enabled}
            disabled={payload.isRecording}
            onClick={() => {
              if (!payload.captureClock || !payload.codeWindowDocumentId) return;
              sendCodingPanelWindowCommand({
                type: 'capture-clock', sessionId: payload.captureClock.sessionId,
                documentId: payload.codeWindowDocumentId, enabled: !payload.captureClock.enabled,
              });
              keyboardSurface.current?.focus({ preventScroll: true });
            }}
          >
            Capture（収録時刻で記録）
          </Button>
          <span role="status" aria-label="記録の基準時刻">
            {payload.captureClock.enabled
              ? payload.captureClock.ready ? '収録時刻で記録中' : '収録時刻を確認中・入力停止'
              : '再生位置で記録'}
          </span>
        </Box>
      )}
      <NativeLinkEvidenceView key={'links-' + documentKey} rows={edges} />
      {(windowMode === 'code' || windowMode === 'label') && waiting.length > 0 && (
        <details data-code-diagnostic key="waiting" style={{ marginInline: 12 }}>
          <summary>記録条件待ちのキー割当（{waiting.length}件）</summary>
          参照先のコードが指定の記録条件を満たすと使えます。
          <ul>{waiting.map(({ id, message }) => <li key={id}>{message}</li>)}</ul>
        </details>
      )}
      {shortcutIssues.length > 0 && (
        <details data-code-diagnostic style={{ marginInline: 12 }}>
          <summary>使用できないキー割当（{shortcutIssues.length}件）</summary>
          <ul>{shortcutIssues.map(({ id, message }) => <li key={id}>{message}</li>)}</ul>
        </details>
      )}
      {windowMode === 'report' && draftLayout ? (
        <CodeWindowReportPane key={'report-' + documentKey} layout={draftLayout} onChange={handleDraftLayoutChange} editable={Boolean(payload.documentEditable)} />
      ) : windowMode === 'edit' || windowMode === 'report' ? (
        <CodingPanelWindowEditPane
          key={'edit-' + documentKey}
          recording={payload.isRecording}
          workspaceKeys={workspaceKeys}
          layout={draftLayout}
          onLayoutChange={handleDraftLayoutChange}
        />
      ) : (
        <Box onClick={event => {
          if (event.detail > 0 && event.target instanceof Element && event.target.closest('[data-code-window-button]'))
            keyboardSurface.current?.focus({preventScroll:true});
        }} sx={{ minHeight: 0, flex: 1, p: 1.5, boxSizing: 'border-box' }}>
          <EnhancedCodePanelView
            instanceCounts={payload.instanceCounts}
            documentEditable={payload.documentEditable}
            activeMode={windowMode}
            customLayout={payload.customLayout}
            teamContext={teamContext}
            activeRecordings={payload.activeRecordings}
            activeCanvasButtonIds={payload.activeCanvasButtonIds}
            activeCodeGuards={payload.activeCodeGuards}
            primaryAction={payload.primaryAction}
            activeLabelButtons={payload.activeLabelButtons}
            isRecording={payload.isRecording}
            layoutContainerRef={layoutContainerRef}
            teamNames={payload.teamNames}
            firstTeamName={payload.firstTeamName}
            activeActions={payload.activeActions}
            getActionLabels={getActionLabels}
            labelSelections={payload.labelSelections}
            selectedTimelineLabels={payload.selectedTimelineLabels}
            statusMessage={payload.statusMessage}
            handleLabelSelect={handleLabelSelect}
            handleCustomButtonClick={handleCustomButtonClick}
            handleActionClick={handleActionClick}
          />
        </Box>
      )}
    </Box>
  );
}
