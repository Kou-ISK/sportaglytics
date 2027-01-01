import { reportProjection } from '../components/Controls/domain/reportProjection';
import { NativeBehaviorEditor } from './NativeBehaviorEditor';
import { originalBehavior } from '../components/Controls/domain/workingBehavior';
import { bindDirect, sameRecordingInputs } from '../components/Controls/domain/nativeLinks/direct';
import { removeCanvasButtons, nativeCanvas } from '../../../types/settings/workingCanvas';
import { PaletteTransfer } from './PaletteTransfer';
import { preserveLockedPositions } from '../../../types/settings/lockedPosition';
import React, { useCallback, useId, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Box,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  MenuItem,
  TextField,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import type {
  CodeWindowButton,
  CodeWindowLayout,
  HotkeyConfig,
} from '../../../types/settings/coreTypes';
import {
  ButtonPropertiesEditor,
  CodePairInspector,
  buildAvailableActions,
  buildAvailableLabelGroups,
  buildSelectionButtonUpdates,
  FreeCanvasEditor,
} from '../../settings';
import { describeScriptBlock } from '../components/Controls/domain/scriptedLayout';
import { CodeWindowFindReplace } from './CodeWindowFindReplace';
import { CodeWindowBatchRename } from './CodeWindowBatchRename';
import { NativePairAction } from './NativePairAction';
import { NativeRecordingCopyAction } from './NativeRecordingCopyAction';
import { CODING_PANEL_WINDOW_CREATION_ACTIONS_ID } from './CodingPanelWindowToolbar';

import { editShortcutIssues } from './editShortcutIssues';
import { ShortcutIssueList } from './ShortcutIssueList';

interface CodingPanelWindowEditPaneProps {
  verifiedLayout?: CodeWindowLayout;
  workspaceKeys?: HotkeyConfig[];
  recording?: boolean;
  layout: CodeWindowLayout | null;
  onLayoutChange: (layout: CodeWindowLayout) => void;
}

export const CodingPanelWindowEditPane = ({
  layout,
  verifiedLayout,
  workspaceKeys,
  recording,
  onLayoutChange: commitLayout,
}: CodingPanelWindowEditPaneProps): React.ReactElement => {
  const onLayoutChange = useCallback((next:CodeWindowLayout) =>
    commitLayout(preserveLockedPositions(layout,next)), [commitLayout,layout]);
  const inspectorPaper = React.useRef<HTMLDivElement>(null);
  const verifiedEdits = useMemo(
    () => !recording && layout && verifiedLayout ? bindDirect(verifiedLayout,layout) : undefined,
    [layout,recording,verifiedLayout],
  );
  const canRestoreLinks = useMemo(() => {
    if (!verifiedEdits || !layout?.workingLinks ||
        !layout.buttons.some(b => b.nativeOrigin && b.workingBehavior)) return true;
    const next = { ...layout };
    delete next.workingLinks;
    return !!bindDirect(verifiedLayout, next);
  }, [layout, verifiedEdits, verifiedLayout]);
  const issues = useMemo(
    () => editShortcutIssues(layout, workspaceKeys, verifiedLayout),
    [layout, workspaceKeys, verifiedLayout],
  );
  const nativePickerId = useId();
  const inspectorTitleId = useId();
  const copyButtons = React.useRef<((ids: string[]) => boolean) | null>(null);
  const historyCommit = React.useRef<((next: CodeWindowLayout) => void) | null>(
    null,
  );
  const [selectedButtonIds, setSelectedButtonIds] = useState<string[]>([]);
  const [inspectedButtonId, setInspectedButtonId] = useState<string | null>(
    null,
  );
  const nativeButtons = useMemo(
    () => layout?.buttons.filter(({ type }) => type === 'native') ?? [],
    [layout],
  );
  const availableActions = useMemo(() => buildAvailableActions(), []);
  const availableLabelGroups = useMemo(() => buildAvailableLabelGroups(), []);

  const selectedButton = useMemo((): CodeWindowButton | null => {
    if (!layout) return null;
    const targetId = inspectedButtonId ?? selectedButtonIds[0];
    if (!targetId) return null;
    return layout.buttons.find((button) => button.id === targetId) ?? null;
  }, [inspectedButtonId, layout, selectedButtonIds]);

  const scriptPreview = useMemo(() => {
    if (
      !inspectedButtonId ||
      !layout ||
      !selectedButton ||
      (!selectedButton.nativeOrigin && !selectedButton.scriptSource?.trim())
    )
      return undefined;
    // Preview the same complete program as Code, with no live state or
    // event dispatch. Never carry the last recording into Edit.
    if (selectedButton.nativeOrigin && layout.nativeDraft?.links.length) {
      const source = verifiedLayout?.buttons.find(b => b.id === selectedButton.id);
      if (!source || source.scriptIdentifier !== selectedButton.scriptIdentifier ||
          source.scriptSource !== selectedButton.scriptSource)
        return <Alert severity="warning">原本と照合できないため、純正リンクの自動解釈は停止します。ボタンIDと式を原本の設定に戻して再照合してください。</Alert>;
    }
    if (!selectedButton.scriptSource?.trim()) return undefined;
    const projected = reportProjection(layout, verifiedLayout);
    const id = selectedButton.id;
    if (projected.passive?.programs.has(id))
      return <Alert severity="info">条件が成立したとき、対象の記録中コードに追跡 ID ごとに一度ラベルを追加します。</Alert>;
    if (projected.actions?.switches.has(id))
      return <Alert severity="info">コード画面で状態を切り替えます。このボタン自体は区間を作りません。</Alert>;
    if (projected.metricDisplays?.has(id))
      return <Alert severity="info">確定した場面の集計を表示します。このボタンでは記録しません。</Alert>;
    if (projected.filters?.has(id) && selectedButton.nativeOrigin)
      return <Alert severity="info">Report で切替条件と対象の場面を確認できます。</Alert>;
    if (selectedButton.type==='movie'||selectedButton.type==='inactive')
      return <Alert severity={projected.reportOnly?.has(selectedButton.id) || projected.slices?.get(selectedButton.id)?.movie ? 'info':'warning'}>{projected.nativeIssues.get(selectedButton.id)}</Alert>;
    if (selectedButton.type==='toggle' && !projected.unavailable.has(selectedButton.id))
      return <Alert severity="info">オンのときに指定した見出しの色を使います。</Alert>;
    if (projected.metrics?.has(selectedButton.id))
      return (
        <Alert severity="info">
          Report 専用の集計です。記録やキー操作は無効です。Report の「式を編集」で試算と映像確認ができます。
        </Alert>
      );
    if (projected.waiting.has(selectedButton.id))
      return <Alert severity="info">{describeScriptBlock(projected, selectedButton.id)}</Alert>;
    const status = projected.statuses.get(selectedButton.id);
    if (projected.unavailable.has(selectedButton.id))
      return (
        <Alert severity="warning">
          {describeScriptBlock(projected, selectedButton.id)}
        </Alert>
      );
    if (status?.status !== 'resolved') {
      const pushes = projected.recordingRoutes;
      const triggered = pushes?.size && layout.buttons.some(b => {
        const route = pushes.get(b.id);
        if (!route) return false;
        if (route.effect === 'sequence') return route.steps.some(step => step.targetId === inspectedButtonId);
        if (route.effect === 'handoff') return [...route.startIds, ...route.stopIds].includes(inspectedButtonId);
        return ('targetId' in route && route.targetId === inspectedButtonId) ||
          ('additionalTargetIds' in route && route.additionalTargetIds?.includes(inspectedButtonId));
      });
      return triggered ? <Alert severity="info">参照先コードの記録開始時にこのボタンが連動します。</Alert> : undefined;
    }
    const { rename, renameGroup, instanceCount, durationMetric, presentation, activationRules, color, opacity } = status.effects;
    const show = presentation?.output ?? status.effects.show;
    const label = projected.layout?.buttons.find(b => b.id === selectedButton.id)?.type === 'label';
    const styled = presentation || color !== undefined || opacity !== undefined;
    return (
      <Box
        aria-label="スクリプトのプレビュー"
        role="status"
        sx={{ overflowWrap: 'anywhere' }}
      >
        {rename !== undefined && (
          <Typography variant="body2">
            {label ? 'ラベル値' : 'ボタン名'}：
            {rename}
          </Typography>
        )}
        {renameGroup !== undefined && (
          <Typography variant="body2">ラベルグループ：{renameGroup}</Typography>
        )}
        {show !== undefined && (
          <Typography variant="body2">SHOW：{show}</Typography>
        )}
        {activationRules && (
          <Typography variant="body2">開始時のラベル条件 {activationRules.length} 件</Typography>
        )}
        {styled && (
          <Typography variant="body2">
            未記録時の表示
            {presentation?.layer && (presentation.layer === 'front' ? '・前面' : '・背面')}
            {(presentation?.opacity ?? opacity) !== undefined &&
              '・不透明度 ' + Math.round((presentation?.opacity ?? opacity ?? 1) * 100) + '%'}
            {(presentation?.color || presentation?.titleColor || presentation?.outputColor || color) && '・色指定あり'}
          </Typography>
        )}
        {durationMetric && (
          <Typography variant="body2">
            {durationMetric.format ? 'このコードの確定区間の合計時間' : '2行の確定区間の合計時間に占めるこのコードの割合'}を表示します。
          </Typography>
        )}
        {instanceCount && (
          <Typography variant="body2">
            {instanceCount.labelRate
              ? 'ラベルの延べ数を確定場面数で割った割合'
              : instanceCount.tally?.kind === 'occurrences'
              ? '確定した場面のラベル延べ数' : '確定した場面数'}を表示します（{instanceCount.kind === 'all'
              ? 'すべての行'
              : instanceCount.kind === 'self' ? 'このコードの行' : '行「' + instanceCount.row + '」'}）。
          </Typography>
        )}
        {!styled && !activationRules && !durationMetric && !instanceCount && rename === undefined && renameGroup === undefined && show === undefined && (
          <Typography variant="body2">
            このスクリプトは変数への代入のみです。
          </Typography>
        )}
      </Box>
    );
  }, [inspectedButtonId, layout, selectedButton, verifiedLayout]);

  const editedButtonIds = useMemo((): string[] => {
    if (!selectedButton) return [];
    if (!layout || selectedButton.type === 'native') return [selectedButton.id];
    return selectedButtonIds.includes(selectedButton.id)
      ? selectedButtonIds.filter((id) =>
          layout.buttons.some(
            (button) => button.id === id && button.type !== 'native',
          ),
        )
      : [selectedButton.id];
  }, [layout, selectedButton, selectedButtonIds]);

  const handleInspectButton = useCallback((button: CodeWindowButton): void => {
    setSelectedButtonIds((current) =>
      current.includes(button.id) ? current : [button.id],
    );
    setInspectedButtonId(button.id);
  }, []);

  const handleSelectedButtonUpdate = useCallback(
    (updatedButton: CodeWindowButton): void => {
      if (!layout || !selectedButton) return;

      // Binding ownership and its archived provenance must change atomically.
      const bindingEdited =
        selectedButton.workingShortcut !== updatedButton.workingShortcut ||
        selectedButton.hotkey !== updatedButton.hotkey ||
        selectedButton.copiedRecordingKey !== updatedButton.copiedRecordingKey ||
        selectedButton.copiedShortcutEvent !== updatedButton.copiedShortcutEvent;
      if (selectedButton.workingBehavior !== updatedButton.workingBehavior || selectedButton.workingAppearance !== updatedButton.workingAppearance || bindingEdited || selectedButton.notePrompt !== updatedButton.notePrompt) {
        const buttons = layout.buttons.map((button) =>
          button.id === selectedButton.id ? updatedButton : button,
        );
        (historyCommit.current ?? onLayoutChange)({ ...layout, buttons });
        return;
      }
      // IDs and program text belong to the one inspected button.
      const scriptEdited =
        selectedButton.scriptIdentifier !== updatedButton.scriptIdentifier ||
        selectedButton.scriptSource !== updatedButton.scriptSource ||
        selectedButton.showScriptOutput !== updatedButton.showScriptOutput;
      // Recording policy and label destinations belong only to the inspected
      // control. Do not silently discard them in a multi-selection.
      const policyEdited = (['type','groupId','labelTargetMode','recordingMode',
        'leadTimeSeconds','lagTimeSeconds','extendOnRepeat'] as const)
        .some(field=>selectedButton[field]!==updatedButton[field]);
      const targets = scriptEdited || policyEdited || selectedButton.type === 'toggle'
        ? [selectedButton.id] : editedButtonIds;
      const updates =
        targets.length > 1
          ? buildSelectionButtonUpdates(selectedButton, updatedButton)
          : updatedButton;
      const nextButtons = layout.buttons.map((button) => {
        if (!targets.includes(button.id)) return button;
        if (targets.length === 1) return updatedButton;
        const next = { ...button, ...updates };
        if (updates.x !== undefined)
          next.x = Math.max(
            0,
            Math.min(next.x, layout.canvasWidth - next.width),
          );
        if (updates.y !== undefined)
          next.y = Math.max(
            0,
            Math.min(next.y, layout.canvasHeight - next.height),
          );
        if (updates.width !== undefined)
          next.width = Math.min(
            next.width,
            Math.max(Number.EPSILON, layout.canvasWidth - next.x),
          );
        if (updates.height !== undefined)
          next.height = Math.min(
            next.height,
            Math.max(Number.EPSILON, layout.canvasHeight - next.y),
          );
        return next;
      });
      (historyCommit.current ?? onLayoutChange)({ ...layout, buttons: nextButtons });
    },
    [editedButtonIds, layout, onLayoutChange, selectedButton],
  );

  const handleDeleteSelectedButtons = useCallback((): void => {
    if (!layout || editedButtonIds.length === 0) return;
    (historyCommit.current ?? onLayoutChange)(removeCanvasButtons(layout,editedButtonIds));
    setSelectedButtonIds([]);
    setInspectedButtonId(null);
  }, [editedButtonIds, layout, onLayoutChange]);

  const handleCloseInspector = useCallback((): void => {
    setInspectedButtonId(null);
  }, []);

  function commitEdit(next: CodeWindowLayout) {
    if (!historyCommit.current) return false;
    historyCommit.current(next);
    return true;
  }

  return (
    <>
      {layout && (
        <>
          {layout.workingCanvasBaseHeight !== undefined && !nativeCanvas(layout) &&
            <Alert severity="warning">追加ボタンの名前・種類・式・リンクを確認してください。原本との照合ができないため、照合を必要とするリンクや自動ラベルを停止します。</Alert>}
          {layout.workingLinks && !recording && (
            <Alert severity={verifiedEdits?'info':'warning'} action={
              !layout.nativeDraft?.isReadOnly && <Button disabled={!canRestoreLinks} size="small" onClick={()=>{
                const next={...layout};
                delete next.workingLinks;
                commitEdit(next);
              }}>作業用リンクをすべて原本に戻す</Button>
            }>
              {!canRestoreLinks ? 'リンクを戻すと記録設定が競合します。先に該当する記録設定を原本に戻してください。' : verifiedEdits?'原本のボタンを削除するには、作業用リンクを原本に戻してください。':'原本と作業用リンクを照合できないため、純正リンクの実行を停止しています。'}
            </Alert>
          )}
          <CodeWindowBatchRename layout={layout} recording={recording} onApply={commitEdit} />
          <CodeWindowFindReplace
            layout={layout}
            recording={recording}
            onApply={commitEdit}
            inspect={(button) => {
              setSelectedButtonIds([button.id]);
              setInspectedButtonId(button.id);
            }}
          />
        </>
      )}
      {layout && (
        <ShortcutIssueList buttons={layout.buttons} issues={issues} inspect={handleInspectButton} />
      )}
      {nativeButtons.length > 0 && (
        <Box sx={{ px: 1.5, pt: 1 }}>
          <TextField
            select
            id={nativePickerId}
            fullWidth
            size="small"
            label="取り込んだボタンを選ぶ"
            value=""
            slotProps={{
              select: {
                MenuProps: { slotProps: { paper: { sx: { maxHeight: 360 } } } },
              },
            }}
            onChange={(event) => {
              const target = nativeButtons.find(
                ({ id }) => id === event.target.value,
              );
              if (target) handleInspectButton(target);
            }}
          >
            {nativeButtons.map((button, index) => (
              <MenuItem key={button.id} value={button.id}>
                <Typography
                  sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}
                >
                  {index + 1}. {button.name || '（空欄）'}
                </Typography>
              </MenuItem>
            ))}
          </TextField>
        </Box>
      )}
      <Box
        sx={{
          minWidth: 0,
          minHeight: 0,
          flex: 1,
          overflow: 'auto',
          p: 1.5,
          boxSizing: 'border-box',
        }}
      >
        {layout && (
          <FreeCanvasEditor
            key={layout.id}
            copyButtonsRef={copyButtons}
            layout={layout}
            onLayoutChange={onLayoutChange}
            selectedButtonIds={selectedButtonIds}
            onSelectButtons={setSelectedButtonIds}
            availableActions={availableActions}
            availableLabelGroups={availableLabelGroups}
            onInspectButton={handleInspectButton}
            showCreationToolbar
            externalHistoryCommitRef={historyCommit}
            creationToolbarTargetId={CODING_PANEL_WINDOW_CREATION_ACTIONS_ID}
          />
        )}
      </Box>

      <Dialog
        open={Boolean(inspectedButtonId && selectedButton)}
        aria-labelledby={inspectorTitleId}
        onClose={handleCloseInspector}
        maxWidth={false}
        onFocus={(event) => {
          // The dialog trap can restore focus to the presentation wrapper
          // after a menu closes or a focused editor unmounts. Only redirect
          // that wrapper, never a control, nested portal or another window.
          const paper = inspectorPaper.current;
          if (inspectedButtonId && selectedButton && paper &&
              event.target === paper.parentElement &&
              event.target === paper.ownerDocument.activeElement) {
            paper.focus({ preventScroll: true });
          }
        }}
        PaperProps={{
          ref: inspectorPaper,
          tabIndex: -1,
          sx: {
            width: 420,
            maxWidth: 'calc(100vw - 32px)',
            maxHeight: 'calc(100vh - 48px)',
          },
        }}
      >
        <DialogTitle
          id={inspectorTitleId + '-header'}
          sx={{
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            pr: 6,
            py: 1.25,
          }}
        >
          <Stack spacing={0} sx={{ minWidth: 0 }}>
            <Typography component="span" id={inspectorTitleId} variant="subtitle1" noWrap>
              ボタン Inspector
            </Typography>
            {editedButtonIds.length > 1 && (
              <Typography variant="caption" color="text.secondary">
                {editedButtonIds.length} 個の選択ボタンへ適用（キー・スクリプト・リンク・自動メモは個別）
              </Typography>
            )}
          </Stack>
          {layout && !recording && !layout.nativeDraft?.isReadOnly &&
            selectedButton && selectedButton.type !== 'native' && !selectedButton.nativeOrigin && (
              <Button size="small" onClick={() => {
                if (copyButtons.current?.(editedButtonIds)) handleCloseInspector();
              }}>コピー</Button>
            )}
          <IconButton
            aria-label="閉じる"
            onClick={handleCloseInspector}
            sx={{ position: 'absolute', right: 8, top: 8 }}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </DialogTitle>
        <DialogContent
          dividers
          sx={{
            p: 1,
            overflow: 'auto',
            '& > .MuiPaper-root': {
              p: 1.25,
              borderRadius: 1,
            },
            '& .MuiTabs-root': {
              minHeight: 32,
              mb: 0.5,
            },
            '& .MuiTab-root': {
              minHeight: 32,
              py: 0.5,
              fontSize: '0.75rem',
            },
            '& .MuiFormControl-root, & .MuiTextField-root': {
              mb: '8px !important',
            },
            '& .MuiInputBase-root': {
              minHeight: 34,
              fontSize: '0.82rem',
            },
            '& .MuiInputLabel-root': {
              fontSize: '0.82rem',
            },
            '& .MuiMenuItem-root': {
              minHeight: 30,
              fontSize: '0.82rem',
            },
            '& .MuiTypography-subtitle1': {
              fontSize: '0.92rem',
            },
            '& .MuiTypography-subtitle2': {
              mb: 0.5,
              fontSize: '0.8rem',
            },
            '& .MuiTypography-caption': {
              fontSize: '0.68rem',
            },
            '& .MuiDivider-root': {
              my: '10px !important',
            },
            '& .MuiChip-root': {
              height: 22,
              fontSize: '0.7rem',
            },
            '& .MuiToggleButton-root': {
              py: 0.5,
            },
            '& .MuiSlider-root': {
              py: 0.75,
            },
          }}
        >
          {layout && !recording && !layout.nativeDraft?.isReadOnly && selectedButton &&
            (selectedButton.type === 'action' || selectedButton.type === 'label') && (
            <PaletteTransfer
              key={JSON.stringify(['palette', layout.id, selectedButton.id])}
              layout={layout}
              ids={editedButtonIds}
              apply={next=>{if(commitEdit(next)) handleCloseInspector();}}
            />
          )}
          {layout && !recording && !layout.nativeDraft?.isReadOnly && selectedButton?.type==='native' &&
            <NativeBehaviorEditor
              key={JSON.stringify([layout.id,selectedButton.id,selectedButton.workingBehavior])}
              original={verifiedLayout && sameRecordingInputs(verifiedLayout,layout)
                ? originalBehavior(layout,selectedButton,verifiedEdits?.session.workingChoices) : undefined}
              current={selectedButton.workingBehavior}
              apply={value=>{
                const next={...layout,buttons:layout.buttons.map(b=>{
                  if(b!==selectedButton)return b;
                  const nextButton={...b};
                  if(value)nextButton.workingBehavior=value;
                  else delete nextButton.workingBehavior;
                  return nextButton;
                })};
                if((value || verifiedEdits) && layout.nativeDraft?.links.length && !bindDirect(verifiedLayout,next))return false;
                return commitEdit(next);
              }}
            />}
          {layout && !recording && selectedButton?.type === 'native' && (
            <NativePairAction
              key={JSON.stringify(['pair', layout.id, selectedButton.id])}
              layout={layout}
              source={selectedButton}
              workspaceKeys={workspaceKeys}
              onCreate={(next, id) => {
                if (!commitEdit(next)) return;
                setSelectedButtonIds([id]);
                setInspectedButtonId(null);
              }}
            />
          )}
          {layout && selectedButton?.type === 'native' && (
            <NativeRecordingCopyAction
              key={JSON.stringify(['copy', layout.id, selectedButton.id])}
              layout={layout}
              source={selectedButton}
              onCreate={(nextLayout, id) => {
                if (!historyCommit.current) return;
                historyCommit.current(nextLayout);
                setSelectedButtonIds([id]);
                // The confirmation button unmounts here. Close rather than
                // switching inspectors and leaving focus in the modal.
                setInspectedButtonId(null);
              }}
            />
          )}
          {layout && selectedButton && inspectedButtonId && (
            <CodePairInspector
              key={JSON.stringify(['pair', layout.id, inspectedButtonId])}
              layout={layout}
              button={selectedButton}
              onInspect={target => {setSelectedButtonIds([target.id]); setInspectedButtonId(target.id);}}
              commit={recording ? undefined : commitEdit}
              workingChoices={verifiedEdits?.session.workingChoices}
              commitWorking={verifiedEdits ? next=>!!bindDirect(verifiedLayout,next) && commitEdit(next):undefined}
            />
          )}
          <ButtonPropertiesEditor
            button={selectedButton}
            linked={layout?.buttonLinks?.some(link => link.fromButtonId === selectedButton?.id || link.toButtonId === selectedButton?.id)}
            shortcutIssue={selectedButton ? issues.get(selectedButton.id) : undefined}
            onUpdate={handleSelectedButtonUpdate}
            onDelete={handleDeleteSelectedButtons}
            availableActions={availableActions}
            availableLabelGroups={availableLabelGroups}
            scriptPreview={scriptPreview}
            canvasWidth={layout?.canvasWidth}
            canvasHeight={layout?.canvasHeight}
          />
        </DialogContent>
      </Dialog>
    </>
  );
};
