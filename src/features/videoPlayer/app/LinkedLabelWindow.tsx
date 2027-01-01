import { bindDirect } from '../components/Controls/domain/nativeLinks/direct';
import React, { useMemo, useRef } from 'react';
import { Alert, Box, Typography } from '@mui/material';
import {
  isCanvasTransport,
  useGlobalHotkeys,
} from '../../../hooks/useGlobalHotkeys';
import type { CodingPanelWindowSyncPayload } from '../../../types/ipc/codingPanelWindow';
import type { CodeWindowButton } from '../../../types/settings/coreTypes';
import { projectLinkedLabels } from '../components/Controls/domain/linkedLabelWindow';
import { CustomCodeLayout } from '../components/Controls/CustomCodeLayout';
import { sendCodingPanelWindowCommand } from '../components/Controls/gateways/codingPanelWindowGateway';
import { useCodeWindowRecordingKeys } from './useCodeWindowRecordingKeys';

export function LinkedLabelWindow({
  payload,
}: {
  payload: CodingPanelWindowSyncPayload;
}): React.ReactElement {
  const surface = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const {
    linkedLabels,
    customLayout,
    activeCanvasButtonIds,
    activeCodeGuards,
    activeCodeBatch,
    instanceCounts,
  } = payload;
  const direct = useMemo(() => payload.inferredNativeLinks && customLayout
    ? bindDirect(customLayout, customLayout)
    : payload.verifiedStandalone && customLayout ? { standalone: customLayout } : undefined,
    [customLayout, payload.inferredNativeLinks, payload.verifiedStandalone]);
  const view = useMemo(
    () =>
      linkedLabels && customLayout
        ? projectLinkedLabels(
            customLayout,
            linkedLabels.layout,
            activeCanvasButtonIds ?? [],
            activeCodeGuards,
            instanceCounts,
            linkedLabels.reference,
            direct,
          )
        : undefined,
    [
      direct,
      linkedLabels,
      customLayout,
      activeCanvasButtonIds,
      activeCodeGuards,
      instanceCounts,
    ],
  );
  const buttons = view?.layout?.buttons.filter(
    (b) => !view.unavailable.has(b.id),
  );
  const transport = payload.hotkeys.filter(isCanvasTransport);
  const forward = (type: 'hotkey-key-down' | 'hotkey-key-up') =>
    Object.fromEntries(
      transport.map(({ id }) => [
        id,
        () => sendCodingPanelWindowCommand({ type, hotkeyId: id }),
      ]),
    );
  useGlobalHotkeys(
    transport,
    forward('hotkey-key-down'),
    forward('hotkey-key-up'),
    'workspace',
  );
  const apply = (button: CodeWindowButton) => {
    if (
      !linkedLabels ||
      !activeCodeBatch ||
      !view ||
      view.unavailable.has(button.id)
    )
      return;
    sendCodingPanelWindowCommand({
      type: 'linked-label',
      token: linkedLabels.token,
      batch: linkedLabels.batch ?? activeCodeBatch,
      buttonId: button.id,
    });
  };
  const { issues } = useCodeWindowRecordingKeys(
    activeCodeBatch ? buttons : undefined,
    payload.hotkeys.filter((key) => !key.id.startsWith('codewindow-')),
    apply,
    true,
  );
  if (!linkedLabels || !customLayout || !view)
    return <Alert severity="warning">参照先を確認できません。</Alert>;
  return (
    <Box
      tabIndex={-1}
      ref={surface}
      sx={{ p: 1, overflow: 'auto', height: '100vh' }}
      onClick={(e) => {
        if (e.detail > 0) surface.current?.focus({ preventScroll: true });
      }}
    >
      <Typography variant="subtitle2">
        {linkedLabels.layout.name}（記録窓「{customLayout.name}」）
        {linkedLabels.reference && <> 参照「{[linkedLabels.reference, ...(linkedLabels.reference.additional ?? [])].map(v=>v.name).join('、')}」</>}
        {payload.recordingTarget && <> 記録先「{payload.recordingTarget.name}」</>}
      </Typography>
      <Typography role="status" variant="body2">
        {!activeCodeBatch
          ? '参照先でコードを開始してください。'
          : buttons?.length
            ? '記録中のコードにラベルを付けます。'
            : '参照名・スクリプト・記録条件を確認してください。'}
      </Typography>
      {issues.map((issue) => (
        <Alert key={issue.id} severity="warning">
          {issue.message}
        </Alert>
      ))}
      <CustomCodeLayout
        layout={linkedLabels.layout}
        linkedProjection={view}
        activeButtonIds={[]}
        activeLabelButtons={{}}
        selectedTimelineLabels={[]}
        teamContext={{ team1Name: '', team2Name: '' }}
        isRecording={payload.isRecording}
        layoutContainerRef={canvas}
        onButtonClick={apply}
      />
    </Box>
  );
}
