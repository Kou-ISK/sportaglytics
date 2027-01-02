import { parseOutputPath } from '../../../../shared/codeWindowScript/outputPath';
import { possessionVisual } from './domain/possessionDisplay';
import { labelPercent } from './domain/measureLabels';
import { activationHint } from './domain/activationLabels';
import { liveCountColor } from './domain/countColorBindings';
import { nativeTimingHint } from './domain/nativeRecordingButton';
import type { ActiveCodeGuard, ButtonCount, PeriodReading } from '../../../../types/ipc/codingPanelWindow';
import { resolveRecordingLayout } from './domain/nativeRecordingEdges';
import { runtimeButtonName } from './domain/runtimeButtonName';
import { nativeCodeWindowColor } from '../../../../components/ui/composites/nativeCodeWindowAppearance';
import {
  getKeyboardPlatform,
  usesAppleKeyboard,
} from '../../../../utils/platformShortcut';
import { ChartReading } from './ChartReading';
import React, { useMemo } from 'react';
import { Box } from '@mui/material';
import {
  describeScriptBlock,
} from './domain/scriptedLayout';
import type {
  CodeWindowLayout,
  CodeWindowButton,
} from '../../../../types/settings/coreTypes';
import type { SCLabel } from '../../../../types/timeline/sportscode';
import type { TeamContext } from '../../../../utils/teamPlaceholder';
import { CodeWindowButtonSurface } from '../../../../components/ui/composites/CodeWindowButtonSurface';

type CustomCodeLayoutProps = {
  layout: CodeWindowLayout;
  linkedProjection?: ReturnType<typeof resolveRecordingLayout>;
  // A shared recording projection does not opt into linked-label preview rules.
  recordingProjection?: ReturnType<typeof resolveRecordingLayout>;
  labelMode?: boolean;
  teamContext: TeamContext;
  activeButtonIds: string[];
  instanceCounts?: ButtonCount[];
  periodLabels?: PeriodReading[];
  activeCodeGuards?: ActiveCodeGuard[];
  activeLabelButtons: Record<string, boolean>;
  isRecording: boolean;
  selectedTimelineLabels: SCLabel[];
  layoutContainerRef: React.RefObject<HTMLDivElement | null>;
  onButtonClick: (button: CodeWindowButton, operation?: 'remove') => void;
};

const hasSelectedTimelineLabel = (
  labels: SCLabel[],
  groupNames: string[],
  labelValue?: string,
): boolean => {
  if (!labelValue) return false;
  return labels.some(
    (label) =>
      label.name === labelValue &&
      groupNames.some((groupName) => (label.group ?? '') === groupName),
  );
};

const isMacLabelRemovalClick = (event: React.MouseEvent): boolean =>
  usesAppleKeyboard(getKeyboardPlatform()) &&
  event.button === 0 &&
  event.detail > 0 &&
  event.shiftKey &&
  event.altKey &&
  !event.metaKey &&
  !event.ctrlKey;

export const CustomCodeLayout = ({
  layout,
  linkedProjection,
  recordingProjection,
  labelMode,
  teamContext,
  activeButtonIds,
  instanceCounts,
  periodLabels,
  activeCodeGuards,
  activeLabelButtons,
  isRecording,
  selectedTimelineLabels,
  layoutContainerRef,
  onButtonClick,
}: CustomCodeLayoutProps) => {
  const counts = useMemo(
    () => new Map(instanceCounts?.filter((item) => item.chartValues === undefined && item.labelRateBase === undefined && item.metricOutput === undefined && item.possessionReading === undefined).map(({ buttonId, count }) => [buttonId, count])),
    [instanceCounts],
  );
  const labelRates = useMemo(
    () => new Map(instanceCounts?.map(({ buttonId, count, labelRateBase }) =>
      [buttonId, labelRateBase === undefined ? undefined : labelPercent(count, labelRateBase)])),
    [instanceCounts],
  );
  const possession = useMemo(
    () => new Map(instanceCounts?.map(({buttonId, possessionReading}) => [buttonId, possessionReading])),
    [instanceCounts],
  );
  const chartOutputs = useMemo(
    () => new Map(instanceCounts?.map(({ buttonId, chartValues }) => [buttonId, chartValues])),
    [instanceCounts],
  );
  const scalarOutputs = useMemo(
    () => new Map(instanceCounts?.map(({ buttonId, metricOutput }) => [buttonId, metricOutput])),
    [instanceCounts],
  );
  const durations = useMemo(
    () => new Map(instanceCounts?.map(({ buttonId, durationOutput }) => [buttonId, durationOutput])),
    [instanceCounts],
  );
  const colors = useMemo(
    () => new Map(instanceCounts?.map(({ buttonId, outputColor }) => [buttonId, outputColor])),
    [instanceCounts],
  );
  const scripted = useMemo(
    () => linkedProjection ?? recordingProjection ?? resolveRecordingLayout(layout, activeButtonIds, undefined, activeCodeGuards, periodLabels),
    [layout, activeButtonIds, activeCodeGuards, periodLabels, linkedProjection, recordingProjection],
  );
  return (
    <Box
      ref={layoutContainerRef}
      sx={{
        mb: 2,
        position: 'relative',
        isolation: 'isolate',
        width: layout.canvasWidth,
        height: layout.canvasHeight,
        flex: '0 0 auto',
        backgroundColor:
          nativeCodeWindowColor(layout.nativeDraft?.appearance?.fill) ??
          'transparent',
        borderRadius: 0,
        border: 'none',
      }}
    >
      {(scripted.layout ?? layout).buttons.map((button, index) => {
        const original = layout.buttons[index];
        const resolvedButtonName = runtimeButtonName(button, teamContext);
        const filterSwitch = !labelMode && button.type==='native' && scripted.actions?.switches.has(button.id);
        const filterMovie = !labelMode && button.type==='native' && scripted.actions?.movies.get(button.id);
        const isActive =
          (filterSwitch || button.type === 'action' || button.type === 'toggle') && activeButtonIds.includes(button.id);
        const isLabelSelected =
          button.type === 'label' &&
          (activeLabelButtons[button.id] ||
            hasSelectedTimelineLabel(
              selectedTimelineLabels,
              [resolvedButtonName, button.name],
              button.labelValue,
            ));

        const buttonColor =
          button.color ||
          (button.type === 'native'
            ? '#616e7b'
            : button.type === 'action'
              ? '#1976d2'
              : '#9c27b0');
        const displayText =
          button.type === 'label' && button.labelValue
            ? button.labelValue
            : resolvedButtonName;
        const passive=button.type==='inactive'||button.type==='movie';
        const paired = scripted.slices?.get(button.id)?.movie ||
          scripted.metrics?.get(button.id)?.durationAction === 'movie';
        const archivePreview = button.type === 'native' && (paired || scripted.clipPreviews?.has(button.id));
        const canReview=!!filterMovie || (archivePreview || button.type==='movie') && !labelMode && (paired || scripted.reportOnly?.has(button.id));
        const native = button.type === 'native';
        const idleSwitch = button.type === 'toggle' && (labelMode || scripted.unavailable.has(button.id));
        const blocked = !native && scripted.unavailable.has(button.id);
        const timing = original.type === 'native' ? nativeTimingHint(button) : undefined;
        const script = scripted.statuses.get(button.id);
        // A closed or ambiguous reference is unknown, not an inactive
        // branch. Keep the diagnostic but never show the authored fallback
        // as if it were the label about to be recorded.
        const disconnectedLabel = linkedProjection && scripted.unavailable.has(button.id) &&
          original.scriptSource && parseOutputPath(
            original.scriptSource, true, (original.type === 'label' && !original.nativeOrigin) || original.type === 'native',
          )?.some(line => line.type === 'rename' || line.type === 'renameGroup');
        const presentation = script?.status === 'resolved' &&
          (!blocked || linkedProjection || scripted.waiting.has(button.id)) ? script.effects.presentation : undefined;
        const displayOutput = original.type === 'native' || original.showScriptOutput
          ? presentation?.output : undefined;
        const activationRules = script?.status === 'resolved' ? script.effects.activationRules : undefined;
        const counting = script?.status === 'resolved' && script.effects.instanceCount;
        const rate = liveCountColor(scripted.metrics?.get(button.id), counts);
        const duration = script?.status === 'resolved' && script.effects.durationMetric;
        const preview = duration
          ? durations.get(button.id) ?? '未接続'
          : counting && counting.labelRate
          ? labelRates.get(button.id) ?? '未接続'
          : counting
          ? counts.get(button.id)?.toString() ?? (counting.tally && instanceCounts ? '算出不可' : '未接続')
          : scripted.output.get(button.id);
        const switchFill = filterSwitch
          ? (isActive ? scripted.passive?.toggles : scripted.passive?.idleFills)?.get(button.id)
          : undefined;
        const dial = possessionVisual(scripted.percentage?.displays.get(button.id), possession);
        const cellFill = scripted.percentage?.cells.has(button.id)
          ? colors.get(button.id)
          : undefined;
        const visual =
          script?.status === 'resolved' &&
          ((!blocked && (button.type === 'label' || script.effects.color)) || scripted.waiting.has(button.id))
            ? script.effects
            : undefined;
        return (
          <CodeWindowButtonSurface
            key={button.id}
            button={original.type === 'native' ? original : button}
            scriptLayer={button.type==='inactive'?'back':presentation?.layer}
            scriptTitleColor={button.type==='inactive'?(button.textColor??'common.white'):presentation?.titleColor}
            scriptOpacity={dial?.opacity ?? presentation?.opacity ?? visual?.opacity}
            scriptOutputColor={counting && counting.outputRule ? colors.get(button.id) : presentation?.outputColor}
            scriptFill={switchFill ?? cellFill ?? (button.type === 'inactive'
              ? buttonColor
              : rate?.fill ?? presentation?.color ?? visual?.color)}
            scriptOutput={dial ? dial.output : scripted.metricDisplays?.has(button.id)
              ? <ChartReading view={button.reportChartView} program={scripted.metrics?.get(button.id)} values={chartOutputs.get(button.id)}
                    fallback={scalarOutputs.get(button.id)}/>
              : scripted.percentage?.metrics.has(button.id)
              ? durations.get(button.id)?.replace(/%$/, '') ?? '未接続'
              : scripted.reportOnly?.get(button.id)?.displayOnly
              ? counts.get(button.id)?.toString() ?? '未接続'
              : canReview || (button.type === 'inactive' && scripted.reportOnly?.has(button.id)) ? counts.get(button.id)?.toString() : displayOutput ?? (rate ? rate.display :
              !native &&
              (!blocked || linkedProjection) &&
              (button.showScriptOutput || (original.type === 'native' && (counting || duration))) &&
              preview !== undefined
                ? preview.trim()
                  ? preview
                  : '（空）'
                : undefined)
            }
            displayText={
              dial?.title !== undefined ? dial.title :
              filterSwitch ? (isActive ? '● ' : '○ ') + displayText :
              filterMovie ? '▶ ' + filterMovie.title :
              archivePreview && canReview ? '▶ ' + displayText :
              passive ? (button.type==='movie'?(paired || scripted.reportOnly?.has(button.id)?'▶ ':'⚠ '):'')+displayText :
              disconnectedLabel || (script?.status === 'resolved' && script.effects.stateDependent &&
              scripted.unavailable.has(button.id))
                ? ''
                : original.type === 'native' && (native || blocked)
                ? original.name ||
                  (original.nativeOrigin?.appearance ? '' : '（空欄）')
                : blocked
                  ? '⚠ ' + displayText
                  : button.type === 'toggle' ? (isActive ? '● ' : '○ ') + displayText : displayText
            }
            hint={
              native || passive
                ? scripted.waiting.has(button.id)
                  ? describeScriptBlock(scripted, button.id)
                  : scripted.nativeIssues.get(button.id) ?? 'Sportscode由来（編集・名前参照用）'
                : blocked
                  ? describeScriptBlock(scripted, button.id)
                  : [displayText, timing,
                      activationRules && activationHint(activationRules, activeButtonIds),
                      preview !== undefined ? 'SHOW: ' + preview : undefined]
                      .filter(Boolean).join(' · ')
            }
            buttonColor={buttonColor}
            isActive={isActive || isLabelSelected}
            isRecording={!filterSwitch && button.type !== 'toggle' && isRecording && isActive}
            cursor={idleSwitch || (native && !canReview && !filterSwitch) || disconnectedLabel || (passive && !canReview) ? 'default' : undefined}
            onClick={
              idleSwitch || (native && !canReview && !filterSwitch) || disconnectedLabel || (passive && !canReview)
                ? undefined
                : (event) => {
                    if (
                      labelMode &&
                      !isRecording &&
                      button.type === 'label' &&
                      isMacLabelRemovalClick(event)
                    ) {
                      if (!blocked) onButtonClick(button, 'remove');
                    } else {
                      onButtonClick(button);
                    }
                  }
            }
          />
        );
      })}
    </Box>
  );
};
