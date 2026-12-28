import { possessionExpression } from '../../../../../shared/codeWindowScript/possessionDisplay';
import {
  combine,
  shift,
} from '../../../../../shared/codeWindowScript/reportNumbers';
import type { ReportMetric } from '../../../../../shared/codeWindowScript/reportMetric';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { isNativeButtonBitmap } from '../../../../../types/settings/nativeBitmap';
import { archivedReportControls } from './archivedReportControls';
import { fixedCodeNames } from './nativeProgram';

type Title = { kind: 'title'; input: string; complement: boolean };
type Display =
  | Title
  | { kind: 'output'; input: string; complement: boolean }
  | { kind: 'image'; input: string; center: number; complement: boolean };

// Prove a local acyclic chain in dependency order, independently of stacking
// order. No @ value becomes a generic signal, a key, or an activation source.
export function bindPossessionDisplay(
  layout: CodeWindowLayout,
  surfaces: ReadonlySet<string> | undefined,
  exclusive: ReadonlySet<string> | undefined,
  metrics: Map<string, ReportMetric>,
) {
  const displays = new Map<string, Display>();
  if (!surfaces?.size || exclusive?.size !== 2) return displays;
  const accepts = archivedReportControls(layout);
  if (!accepts) return displays;
  const name = fixedCodeNames(layout, (b) => exclusive.has(b.id));
  const nodes = layout.buttons.flatMap((b) => {
    if (!surfaces.has(b.id) || !accepts(b, 0, 2) || !b.scriptSource) return [];
    const expr = possessionExpression(b.scriptSource);
    return expr ? [{ b, expr }] : [];
  });
  const ids = new Map(layout.buttons.map((b) => [b.scriptIdentifier, b.id]));
  const resolved = (key: string) => displays.get(ids.get(key) ?? '');
  for (const { b, expr } of nodes) {
    if (expr.kind !== 'rows' || !b.scriptIdentifier) continue;
    const x = name('button-name', expr.first, 1);
    const y = name('button-name', expr.second, 2);
    if (!x.ok || !y.ok || x.value === y.value) continue;
    metrics.set(b.id, {
      operations: [
        ...[x.value, y.value].map((row) => ({
          kind: 'measure' as const,
          unit: 'seconds' as const,
          instanceDuration: true as const,
          query: { kind: 'row' as const, row },
        })),
        { kind: 'sum', left: 0, right: 1, unit: 'seconds' },
        { kind: 'divide', left: 0, right: 2, unit: 'ratio' },
        { kind: 'percent', input: 3, unit: 'percent' },
      ],
    });
    displays.set(b.id, { kind: 'title', input: b.id, complement: false });
  }
  for (const { b, expr } of nodes) {
    if (expr.kind !== 'remaining') continue;
    const source = resolved(expr.source);
    if (source?.kind === 'title' && !source.complement)
      displays.set(b.id, {
        kind: 'title',
        input: source.input,
        complement: true,
      });
  }
  for (const { b, expr } of nodes) {
    if (expr.kind !== 'share' || !b.scriptIdentifier) continue;
    const x = resolved(expr.first),
      y = resolved(expr.second);
    if (
      x?.kind === 'title' &&
      y?.kind === 'title' &&
      x.input === y.input &&
      x.complement !== y.complement
    )
      // The two inputs are proven complements, so their sum is exactly 100.
      displays.set(b.id, {
        kind: 'output',
        input: x.input,
        complement: x.complement,
      });
  }
  for (const { b, expr } of nodes) {
    if (
      expr.kind !== 'image' ||
      !isNativeButtonBitmap(b.nativeOrigin?.appearance?.image) ||
      !/^[1-9]\d?$/.test(b.name)
    )
      continue;
    const share = resolved(expr.source);
    if (share?.kind === 'output')
      displays.set(b.id, {
        kind: 'image',
        input: share.input,
        complement: share.complement,
        center: Number(b.name),
      });
  }
  return displays;
}

export function possessionVisual(
  display: Display | undefined,
  readings: ReadonlyMap<string, number | undefined>,
) {
  if (!display) return;
  const raw = readings.get(display.input);
  const n =
    raw !== undefined && display.complement ? combine(100, -raw, 'sum') : raw;
  if (display.kind === 'image') {
    return {
      opacity:
        n !== undefined && n >= display.center - 0.5 && n < display.center + 0.5
          ? 1
          : 0,
    };
  }
  if (n === undefined)
    return {
      title: display.kind === 'title' ? '—' : undefined,
      output: '算出不可',
    };
  const output = String(Number(n.toFixed(6)));
  return {
    output,
    title:
      display.kind === 'title'
        ? String(shift(Math.round(shift(n, 1)), -1)) + '%'
        : undefined,
  };
}
