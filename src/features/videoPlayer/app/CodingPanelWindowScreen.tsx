import { localStartParticipants } from '../../../types/settings/independentStarts';
import {withLabelReadouts} from '../components/Controls/domain/reportProjection';
import {clearRecovery,recoverCanvas} from '../components/Controls/gateways/codeWindowRecovery';
import { WriterActions } from './WriterActions';
import { LinkedLabelWindow } from './LinkedLabelWindow';
import { LiveNoteAction } from './LiveNoteAction';
import { useFrontTimelineFindShortcut } from '../../../hooks/useFrontTimelineFindShortcut';
import { ActiveCodeActions, LabelNavigationActions } from './ActiveCodeActions';
import {bindDirect,presentDirect} from '../components/Controls/domain/nativeLinks/direct';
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
  const [detached,setDetached]=useState(false);
  const [recovery,setRecovery]=useState<{key:string;path:string;layout:CodeWindowLayout}>();
  const [windowMode, setWindowMode] = useState<CodingPanelWindowMode>('code');
  useFrontTimelineFindShortcut(
    Boolean(payload) && (windowMode === 'code' || windowMode === 'label'),
  );
  // The owner sends structured clones even when just one label changed.
  // Mirroring each sync into draft state would commit the entire canvas twice.
  const [localDraft, setDraftLayout] = useState<CodeWindowLayout | null>(null);
  const editing = windowMode === 'edit' || windowMode === 'report';
  const draftLayout = editing ? localDraft : payload?.customLayout ?? null;
  const readOnly = Boolean(payload?.customLayout?.nativeDraft?.isReadOnly);
  const keyboardSurface = useRef<HTMLDivElement>(null);
  const layoutContainerRef = useRef<HTMLDivElement | null>(null);
  const syncedPayloadModeRef = useRef<'code' | 'label' | null>(null);
  const syncedDocumentRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!payload) return;
    const documentId = payload.codeWindowDocumentId ?? payload.codeWindowFilePath;
    const documentChanged = syncedDocumentRef.current !== documentId;
    if (documentChanged) {
      const path=payload.codeWindowFilePath;
      const snapshot=path&&payload.customLayout?recoverCanvas(path,payload.customLayout):undefined;
      setRecovery(snapshot&&path&&documentId?{key:documentId,path,layout:snapshot}:undefined);
      setDraftLayout(payload.customLayout);
      const requested = payload.codeWindowResumeMode ??
        (payload.customLayout?.report ? 'report' : payload.inferredNativeLinks?'code':payload.customLayout?.nativeDraft ? 'edit' : payload.activeMode);
      const mode = readOnly && requested === 'edit' ? 'code' : requested;
      setWindowMode(mode);
      if (payload.codeWindowDocumentId) sendCodingPanelWindowCommand({type:'document-mode', documentId:payload.codeWindowDocumentId, mode});
    } else if (windowMode !== 'edit' && windowMode !== 'report' && syncedPayloadModeRef.current !== payload.activeMode) {
      setWindowMode(payload.activeMode);
    }
    syncedPayloadModeRef.current = payload.activeMode;
    syncedDocumentRef.current = documentId;
  }, [payload, windowMode, readOnly]);

  // Display only. The recording owner independently verifies every event.
  const direct=useMemo(()=>payload?.inferredNativeLinks&&payload.customLayout
    ?bindDirect(payload.customLayout,payload.customLayout):undefined,[payload?.customLayout,payload?.inferredNativeLinks]);
  const playable = useMemo(
    () => withLabelReadouts(payload?.customLayout ?? null,presentDirect(resolveRecordingLayout(payload?.customLayout ?? null, payload?.activeCanvasButtonIds, undefined, payload?.activeCodeGuards, payload?.periodLabels,
      payload?.observerReady && windowMode==='code' && direct ? direct : payload?.observerReady || payload?.verifiedStandalone,
      !payload?.observerReady && windowMode==='code' ? direct : undefined, payload?.activeRecordings),
      windowMode==='code'?direct:undefined,payload?.activeCanvasButtonIds??[],payload?.activeRecordings??{}), windowMode==='label'?direct:undefined),
    [payload?.customLayout, payload?.activeCanvasButtonIds, payload?.activeCodeGuards, payload?.periodLabels,payload?.observerReady,payload?.verifiedStandalone,windowMode,direct,payload?.activeRecordings],
  );
  const linkedControls = useMemo(() => payload?.linkedInputBatch
    ? localStartParticipants(payload.customLayout) : undefined,
    [payload?.customLayout, payload?.linkedInputBatch]);
  const handleCustomButtonClick = useCallback(
    (button: CodeWindowButton, operation?: 'remove') => {
      sendCodingPanelWindowCommand({
        type:
          operation === 'remove'
            ? 'remove-selected-label'
            : 'custom-button-click',
        buttonId: button.id,
        ...(operation !== 'remove' && payload?.linkedInputBatch &&
          (linkedControls?.has(button.id) || playable.recordingRoutes?.has(button.id) || (button.nativeOrigin && (payload.inferredNativeLinks || payload.verifiedStandalone)))
          ? { linkedInputBatch: payload.linkedInputBatch } : {}),
        switchBatch: payload?.observerReady || payload?.inferredNativeLinks || (button.type === 'toggle' && button.scriptSource) ? payload?.activeCodeBatch : undefined,
        periodGroup: payload?.periodLabels?.some(row => row.buttonId === button.id && row.phaseCounts)
          ? button.name : undefined,
        periodTitle: payload?.periodLabels?.some(row => row.buttonId === button.id) ? button.labelValue : undefined,
        documentId: payload?.codeWindowDocumentId,
      });
    },
    [playable.recordingRoutes, linkedControls, payload?.verifiedStandalone, payload?.codeWindowDocumentId, payload?.periodLabels, payload?.linkedInputBatch, payload?.activeCodeBatch, payload?.inferredNativeLinks, payload?.observerReady],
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
    () => detached && windowMode==='report' ? [] : payload?.writerView ? workspaceKeys.filter(isCanvasTransport) : windowMode === 'code' || windowMode === 'label'
      ? workspaceKeys : workspaceKeys.filter(isCanvasTransport),
    [windowMode, workspaceKeys, payload?.writerView, detached],
  );

  const edges = useMemo(
    () => payload?.customLayout?.nativeDraft ? inspectNativeLinks(payload.customLayout).rows : [],
    [payload?.customLayout],
  );
  const activeButtons = useMemo(() => playable.layout?.buttons.filter(b => !playable.unavailable.has(b.id)), [playable]);
  const { waiting, issues: assignedIssues } = useMemo(
    () => nativeShortcutNotices(playable, workspaceKeys),
    [playable, workspaceKeys],
  );
  const { issues: keyIssues, ownsAngle } = useCodeWindowRecordingKeys(
    (windowMode === 'code' || windowMode === 'label') && payload?.documentEditable
      ? activeButtons : undefined,
    workspaceKeys,
    handleCustomButtonClick,
    windowMode === 'label',
  );

  useGlobalHotkeys(availableKeys, hotkeyHandlers, hotkeyKeyUpHandlers, 'workspace', ownsAngle);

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
      if (
        !nextMode || (readOnly && nextMode === 'edit') ||
        ((payload?.writerView || payload?.captureClock?.enabled) &&
          payload.isRecording)
      )
        return;
      if (nextMode === 'edit' || nextMode === 'report') {
        setDraftLayout(draftLayout ?? createEmptyLayout(720, 480));
      }
      if (payload?.codeWindowDocumentId) {
        sendCodingPanelWindowCommand({ type: 'document-mode', documentId: payload.codeWindowDocumentId, mode: nextMode });
      } else if (nextMode === 'code' || nextMode === 'label') {
        sendCodingPanelWindowCommand({ type: 'set-mode', mode: nextMode });
      }
      setWindowMode(nextMode);
    },
    [readOnly, draftLayout, payload?.codeWindowDocumentId, payload?.captureClock, payload?.isRecording, payload?.writerView],
  );

  const handleDraftLayoutChange = useCallback(
    (layout: CodeWindowLayout): void => {
      if (readOnly) return;
      setRecovery(undefined);
      setDraftLayout(layout);
      sendCodingPanelWindowCommand({
        type: 'layout-updated',
        documentId: payload?.codeWindowDocumentId,
        layout,
      });
    },
    [readOnly, payload?.codeWindowDocumentId],
  );

  const handleSave = useCallback(
    (event: React.MouseEvent<HTMLButtonElement>, saveAs: boolean): void => {
      if (readOnly || !draftLayout) return;
      // Restore the canvas before a native save dialog can remember the
      // button as its return target. Keep keyboard activation on the button.
      if (event.detail > 0)
        keyboardSurface.current?.focus({ preventScroll: true });
      sendCodingPanelWindowCommand({
        type: 'save-layout',
        documentId: payload?.codeWindowDocumentId,
        layout: draftLayout,
        saveAs,
        filePath:
          saveAs || payload?.writerView
            ? undefined
            : payload?.codeWindowFilePath,
      });
    },
    [
      draftLayout, readOnly,
      payload?.codeWindowFilePath,
      payload?.writerView,
      payload?.codeWindowDocumentId,
    ],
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
  const pendingRecovery = recovery && recovery.key===documentKey && recovery.path===payload.codeWindowFilePath;
  const teamContext: TeamContext = {
    team1Name: payload.teamNames[0] || '',
    team2Name: payload.teamNames[1] || '',
  };

  return (
    <Box
      ref={keyboardSurface} tabIndex={-1}
      data-linked-seek={payload.linkedSeekSequence}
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
      {payload.writerView && <Box sx={{px:1,fontSize:12}}>
        <strong>追加の記録窓「{payload.customLayout?.name}」</strong>
        {payload.isRecording && ' 記録中です。確定または取消後に編集・Reportを使えます。'}
      </Box>}
      {pendingRecovery && recovery && !detached &&
       !readOnly && !payload.isRecording && (windowMode==='edit'||windowMode==='report') &&
       <Alert severity="info">前回の未保存の編集があります。
         <Button onClick={()=>handleDraftLayoutChange(recovery.layout)}>編集を復元</Button>
         <Button onClick={()=>{if(clearRecovery(recovery.path))setRecovery(undefined);}}>復旧用コピーを破棄</Button>
       </Alert>}
      <CodingPanelWindowToolbar
        recordingView={Boolean(payload.writerView)}
        readOnly={readOnly}
        modeLocked={Boolean(payload.writerView && (payload.isRecording || !payload.documentEditable))}
        mode={windowMode}
        title={draftLayout?.name ?? payload.customLayout?.name ?? 'Code Window'}
        canSave={Boolean(!detached && !pendingRecovery && !readOnly && draftLayout && (!payload.writerView || payload.documentEditable))}
        recordingActions={windowMode === 'label' && payload.labelNavigation?.cursor ? (
          <LabelNavigationActions payload={payload} surface={keyboardSurface} />
        ) : windowMode === 'code' && (
          <>
            <WriterActions key={JSON.stringify([payload.timelineRevision, payload.codeWindowDocumentId])} payload={payload} surface={keyboardSurface} />
            <LiveNoteAction key={payload.codeWindowDocumentId} payload={payload} surface={keyboardSurface} />
            {payload.activeCodeBatch && <ActiveCodeActions payload={payload} surface={keyboardSurface} />}
          </>
        )}
        onModeChange={handleModeChange}
        onOpenReport={payload.writerView ? undefined : () =>
          sendCodingPanelWindowCommand({ type: 'open-label-report' })
        }
        onSave={(event) => handleSave(event, false)}
        onSaveAs={(event) => handleSave(event, true)}
      />
      {(windowMode==='edit'||windowMode==='report') && payload.statusMessage && <Alert severity="warning">{payload.statusMessage}</Alert>}

      {payload.customLayout?.nativeDraft && (
        <Alert severity="info" sx={{ mx: 1.5, mt: 1, py: 0 }}>
          Sportscode のコードウィンドウです。
          {payload.customLayout.nativeDraft.links.length>0 && (direct
            ? ' コードモードの連動は保存構造からの推定です。操作はタイムラインに記録されます。'
            : ' 原本の形式・接続先・保存内容を照合できないため、確認できない純正リンクは停止中です。')}
          {payload.customLayout.workingLinks && (direct ? ` 作業用リンクの変更 ${payload.customLayout.workingLinks.length} 件を適用しています。` : " 作業用リンクの変更も停止中です。")}
          {payload.customLayout.buttons.some(b=>b.nativeOrigin&&b.workingBehavior) &&
            (direct||payload.verifiedStandalone ? ' 作業用の記録設定があります。' : ' 原本を照合できないため、記録設定を変更したボタンは停止中です。')}
          {!!direct?.session.rejected && ' 連動先またはラベルの付与条件に矛盾があるボタンは停止しています。'}
          {direct && windowMode==='code' && payload.customLayout.buttons.some(
            b=>direct.controlled.has(b.id) && b.scriptSource?.trim() &&
              !direct.session.bridges.has(b.id) && playable.unavailable.has(b.id)
          ) && ' 条件が未成立、または解釈できないスクリプトの操作は停止しています。'}
          {readOnly
            ? (payload.customLayout.nativeDraft.isReadOnly === 'unreadable'
              ? '読み取り専用の設定を確認できないため、編集と保存を停止しています。'
              : '読み取り専用です。タイムラインへの記録はできます。')
            : '保存は Sportaglytics の作業文書に反映され、純正原本は保持されます。'}
          コード・ラベルモードでは、対応するボタンのキー割当をそのまま使えます。
          {payload.customLayout.nativeDraft.mergeInstancesDuringCoding === true &&
            !payload.customLayout.nativeDraft.omittedWindowFields.includes('m_mergeInstancesDuringCoding') &&
            ' 同じ行で重なる区間は記録時に結合します。'}
          {windowMode === 'code' && activeButtons?.some(({ type, nativeOrigin }) =>
            type === 'action' && nativeOrigin?.role === 'code' &&
            nativeOrigin.sourceTiming?.customLeadEnabled === false) && (
            payload.customLayout.nativeDraft.defaultLeadSeconds === undefined
              ? ' 個別の開始前時間が無効で既定秒数が不明なコードは、押した位置から次に押すまでを記録します。'
              : ` 個別指定が無効なコードには、ウィンドウ既定の開始前 ${payload.customLayout.nativeDraft.defaultLeadSeconds} 秒を適用します。`
          )}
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
      <NativeLinkEvidenceView key={'links-' + documentKey} rows={edges} session={direct?.session} profile={payload?.customLayout?.nativeDraft?.archiveProfile} />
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
      {/* Do not mount either editor until the user has chosen a draft.
          Even one new change would replace the recovery slot for this path. */}
      {pendingRecovery && editing ? null : windowMode === 'report' && draftLayout ? (
        <CodeWindowReportPane observerSource={direct?.layout ?? (payload.observerReady ? payload.customLayout ?? undefined : undefined)} statistical={payload.statisticalPush} ownerId={payload.codeWindowDocumentId} onDetached={setDetached} key={'report-' + documentKey} layout={draftLayout} onChange={handleDraftLayoutChange} editable={Boolean(payload.documentEditable)} />
      ) : windowMode === 'edit' || windowMode === 'report' ? (
        <CodingPanelWindowEditPane
          key={'edit-' + documentKey}
          verifiedLayout={direct?.layout ?? (payload.verifiedStandalone ? payload.customLayout ?? undefined : undefined)}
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
            recordingProjection={playable}
            teamContext={teamContext}
            activeRecordings={payload.activeRecordings}
            activeCanvasButtonIds={payload.activeCanvasButtonIds}
            periodLabels={payload.periodLabels}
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
