import { bindDirect, sameRecordingInputs } from '../components/Controls/domain/nativeLinks/direct';
import { timelineCountRequest } from '../../../shared/codeWindowScript/openOutput';
import { namedKey, validNamedQueries, type NamedCount } from '../../../shared/timeline/namedCounts';
import { reportCommands } from '../components/Controls/domain/statisticalPush';
import {sendCodingPanelWindowCommand} from '../components/Controls/gateways/codingPanelWindowGateway';
import {useReportPackages} from './useReportPackages';
import { ReportFilterCard } from './ReportFilterCard';
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import type { CodeWindowLayout } from '../../../types/settings/coreTypes';
import type { ReportCard } from '../../../types/settings/codeWindowReport';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import {
  sendTimelineWindowCommand,
  subscribeTimelineWindowSync,
} from './gateways/timelineWindowGateway';
import { resolveRecordingLayout } from '../components/Controls/domain/nativeRecordingEdges';
import { collectInstanceCounts } from '../components/Controls/domain/instanceCounts';
import { collectReportMetrics } from '../components/Controls/domain/reportMetrics';
import { ReportSliceCard } from './ReportSliceCard';
import { collectReportSlices } from '../components/Controls/domain/reportSlices';
import { ReportFormulaEditor } from './ReportFormulaEditor';
import { ReportMetricCard } from './ReportMetricCard';
import { InstanceCountReport } from './InstanceCountReport';
import { ReportRateCard } from './ReportRateCard';

export function CodeWindowReportPane({
  observerSource,
  layout,
  onChange,
  editable: ownerReady,
  statistical,
  ownerId,
  onDetached,
}: {
  observerSource?: CodeWindowLayout;
  layout: CodeWindowLayout;
  onChange: (layout: CodeWindowLayout) => void;
  editable: boolean;
  statistical?: import('../../../types/ipc/codingPanelWindow').CodingPanelWindowSyncPayload['statisticalPush'];
  ownerId?:string;
  onDetached?: (active:boolean)=>void;
}): ReactElement {
  const [owner, setSource] = useState<TimelineWindowSyncPayload>();
  const scripted = useMemo(() => resolveRecordingLayout(layout, [], undefined, [], [],
    layout.nativeDraft?.links.length
      ? bindDirect(observerSource, layout) ?? false
      : !!observerSource && sameRecordingInputs(observerSource, layout)), [layout, observerSource]);
  const remote=useReportPackages(scripted);
  const detached=!!remote.source;
  useEffect(()=>{
    onDetached?.(detached);
    return ()=>onDetached?.(false);
  },[onDetached,detached]);
  const source=remote.source??owner;
  const editable=!!remote.source||ownerReady;
  const [editing, setEditing] = useState<{ id: string; documentId: string; timeline?: string; source: string; view?: import('../../../types/settings/reportChartView').ReportChartView }>();
  const [edit, setEdit] = useState(false);
  useEffect(() => {
    const stop = subscribeTimelineWindowSync(setSource);
    sendTimelineWindowCommand({ type: 'report-subscribe', active: true });
    return () => {
      stop();
      sendTimelineWindowCommand({ type: 'report-subscribe', active: false });
    };
  }, []);

  // Depend on the request values, never the changing playback payload.
  const openNames = owner?.openReport?.names;
  const requestKey = useMemo(() => {
    const selected = new Map<string, NamedCount>();
    for (const {range} of scripted.slices?.values() ?? []) {
      if (range.kind !== 'named' && range.kind !== 'filteredAll') continue;
      const request = timelineCountRequest(range, openNames);
      if (request) selected.set(namedKey(request), request);
    }
    const queries = [...selected.values()];
    return queries.length && validNamedQueries(queries) ? JSON.stringify(queries) : '';
  }, [scripted, openNames]);
  const reportId = !detached && editable ? owner?.documentId : undefined;
  useEffect(() => {
    if (!requestKey || !reportId) return;
    const send = (queries: NamedCount[]) => sendTimelineWindowCommand({
      type:'report-count-queries', documentId:reportId, queries,
    });
    send(JSON.parse(requestKey));
    return () => send([]);
  }, [requestKey, reportId]);

  const counts = useMemo(() =>
    source && editable && source.persistence?.kind !== 'load-error'
      ? collectInstanceCounts(scripted, source.timeline, {
          team1Name: source.teamNames[0] ?? '',
          team2Name: source.teamNames[1] ?? '',
        }, true, source.rows)
      : [], [scripted, source, editable]);
  const metrics = useMemo(() =>
    source && editable && source.persistence?.kind !== 'load-error'
      ? collectReportMetrics(scripted, source.timeline, false, source.rows)
      : [], [scripted, source, editable]);
  const slices = useMemo(() =>
    source && editable && source.persistence?.kind !== 'load-error'
      ? collectReportSlices(scripted, source.timeline, detached ? undefined : source.openReport)
      : [], [scripted, source, editable, detached]);
  // Timeline availability and permission to author the window are separate.
  const readOnly = !!remote.source || Boolean(layout.nativeDraft?.isReadOnly);
  const cards = layout.report?.cards ?? [];
  const change = (next: ReportCard[]) =>
    onChange({ ...layout, report: { cards: next } });
  return (
    <Stack sx={{ overflow: 'auto', p: 1.5 }} spacing={1}>
      {remote.controls}
      {ownerId && editable && !detached && !edit && !editing && source && !source.persistence &&
        !source.reportSources && statistical && reportCommands(layout).map(({id,op})=>{
          const action = statistical.find(item => item.id === id && item.window === op.window &&
            item.name === op.name && item.down === op.down);
          const send = (target: string, ticket?: string) => (
            <Button key={target} disabled={!ticket} onClick={() => {
              if (ticket) sendCodingPanelWindowCommand({type:'statistical-push', documentId:ownerId, ticket});
            }}>{target} · {op.name} · {op.down ? 'DOWN' : 'UP'}{ticket ? '' : '（対象・状態を確認）'}</Button>
          );
          return <Stack key={id}>
            {action?.choices ? action.choices.map(choice =>
              send(op.window + ' · 窓番号 ' + choice.badge, choice.ticket)
            ) : send(op.window ?? ('前面の記録窓 · ' + (action?.destination ?? '未選択')), action?.ticket)}
          </Stack>;
        })}
      <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
        {source?.reportSources ? (
          <TextField
            select
            size="small"
            label="対象タイムライン"
            value={source.frontTimelineName ?? ''}
            disabled={!editable || !source.reportSources.switchable}
            onChange={(e) =>
              sendTimelineWindowCommand({
                type: 'report-switch-source',
                documentId: source.documentId,
                name: e.target.value,
              })
            }
          >
            {source.reportSources.names.map((name) => (
              <MenuItem value={name} key={name}>
                {name}
              </MenuItem>
            ))}
          </TextField>
        ) : (
          <Typography>
            対象タイムライン ·{' '}
            {source && editable
              ? source.frontTimelineName || '表示中のタイムライン'
              : '未接続'}
          </Typography>
        )}
        <Button disabled={readOnly} onClick={() => setEdit(!edit)}>
          {edit ? '割当を閉じる' : '割当を編集'}
        </Button>
        {!readOnly && edit && (
          <Button
            disabled={cards.length >= 64}
            onClick={() =>
              change([
                ...cards,
                {
                  id: crypto.randomUUID(),
                  title: '成功率',
                  width: 1,
                  definition: {
                    row: '',
                    population: 'row',
                    eligible: [],
                    success: [],
                  },
                },
              ])
            }
          >
            集計を追加
          </Button>
        )}
      </Stack>
      {!source || !editable || source.persistence?.kind === 'load-error' ? (
        <Alert severity="info">試合のタイムラインを開いてください。</Alert>
      ) : (
        <Box
          key={JSON.stringify([source.documentId, source.frontTimelineName])}
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))' },
            gap: 1,
          }}
        >
          {cards.map((card, i) => (
            <ReportRateCard
              key={card.id}
              card={card}
              edit={!readOnly && edit}
              source={source}
              update={(c) =>
                change(cards.map((old) => (old.id === c.id ? c : old)))
              }
              earlier={
                i > 0
                  ? () => {
                      const next = [...cards];
                      [next[i - 1], next[i]] = [next[i], next[i - 1]];
                      change(next);
                    }
                  : undefined
              }
              remove={() => change(cards.filter((c) => c.id !== card.id))}
            />
          ))}
          {Array.from(scripted.filters ?? [], ([id,filter]) => (
            <ReportFilterCard key={JSON.stringify([layout.id,id,filter])} buttonId={id} filter={filter} source={source}/>
          ))}
          {Array.from(scripted.rowNames ?? [], ([id, position]) => (
            <Stack component="section" key={id} aria-label={layout.buttons.find(b=>b.id===id)?.name || '行名'}>
              <Typography>{layout.buttons.find(b=>b.id===id)?.name} · {position} 行目</Typography>
              <Typography component="output">{source.rows[position-1]?.name ?? '該当行なし'}</Typography>
            </Stack>
          ))}
          {counts.map(result => (
            <InstanceCountReport key={'count:' + result.buttonId} result={result} source={source} />
          ))}
          {metrics.map(result => (
            <ReportMetricCard
              key={'metric:' + result.buttonId}
              result={result}
              source={source}
              onEdit={readOnly || !scripted.metrics?.has(result.buttonId) ? undefined : () => {
                const text = layout.buttons.find(b => b.id === result.buttonId)?.scriptSource;
                if (text) setEditing({
                  id: result.buttonId,
                  documentId: source.documentId,
                  timeline: source.frontTimelineName,
                  source: text,
                  view: result.chartView,
                });
              }}
            />
          ))}
          {!readOnly && editing && (
            <ReportFormulaEditor
              initial={editing}
              layout={layout}
              source={source}
              onClose={() => setEditing(undefined)}
              onApply={next => {
                onChange(next);
                setEditing(undefined);
              }}
            />
          )}
          {slices.map(result => (
            <ReportSliceCard key={'slice:' + result.filter.buttonId} result={result} source={source} />
          ))}
          {!scripted.rowNames?.size && !scripted.filters?.size && !cards.length && !counts.length && !metrics.length && !slices.length && (
            <Typography>このコードウィンドウには集計がありません。</Typography>
          )}
        </Box>
      )}
    </Stack>
  );
}
