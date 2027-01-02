// Hudl "Create Ball Possession Percentage & Bar Chart". Bind the two
// *literal row names* and display-only palette references independently.
// These programs never introduce a recording role or cross-window signal.
import { bindPossessionDisplay } from './possessionDisplay';
import {
  binding,
  linesOf,
} from '../../../../../shared/codeWindowScript/instanceCount';
import type { ReportMetric } from '../../../../../shared/codeWindowScript/reportMetric';
import { scalar } from '../../../../../shared/codeWindowScript/reportNumbers';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../../types/settings/coreTypes';

interface Cell {
  input: string;
  threshold: number;
  on: string;
  off: string;
}

type Lookup = (id: string) => CodeWindowButton | undefined;

function bindings(lines: string[], count: number) {
  if (lines.length !== count + 1) return;
  const assignments = [];
  const seen = new Set<string>();
  for (const line of lines.slice(0, count)) {
    const part = binding(line);
    if (!part || seen.has(part.name.toLowerCase())) return;
    seen.add(part.name.toLowerCase());
    assignments.push(part);
  }
  return assignments;
}

function percentage(lines: string[], lookup: Lookup): ReportMetric | undefined {
  const vars = bindings(lines, 5);
  if (!vars) return;
  const [first, second, total, ratio, rounded] = vars;
  const row = (s: string) => {
    const id =
      /^length\s+instances\s+where\s+row\s*=\s*#(["'])([\w-]+)\1$/i.exec(
        s,
      )?.[2];
    const name = id && lookup(id)?.name;
    if (
      name &&
      name.trim() === name &&
      !/^Team[12]\s/.test(name) &&
      !/[{}\r\n]/.test(name)
    )
      return name;
  };
  const left = row(first.value),
    right = row(second.value);
  const sum = /^(\$\w+)\s*\+\s*(\$\w+)$/.exec(total.value);
  const div = /^(\$\w+)\s*\/\s*(\$\w+)$/.exec(ratio.value);
  const round = /^round\s*\(\s*(\$\w+)\s*\*\s*100\s*,\s*0\s*\)$/i.exec(
    rounded.value,
  );
  if (
    !left ||
    !right ||
    left === right ||
    sum?.[1] !== first.name ||
    sum[2] !== second.name ||
    !div ||
    ![first.name, second.name].includes(div[1]) ||
    div[2] !== total.name ||
    round?.[1] !== ratio.name ||
    /^show\s+(\$\w+)$/i.exec(lines[5])?.[1] !== rounded.name
  )
    return;
  return {
    operations: [
      ...[left, right].map((name) => ({
        kind: 'measure' as const,
        unit: 'seconds' as const,
        instanceDuration: true as const,
        query: { kind: 'row' as const, row: name },
      })),
      { kind: 'sum', left: 0, right: 1, unit: 'seconds' },
      {
        kind: 'divide',
        left: div[1] === first.name ? 0 : 1,
        right: 2,
        unit: 'ratio',
      },
      { kind: 'percent', input: 3, unit: 'percent' },
      { kind: 'round', input: 4, unit: 'percent', digits: 0 },
    ],
  };
}

function cell(
  button: CodeWindowButton,
  lookup: Lookup,
  metrics: ReadonlyMap<string, ReportMetric>,
  archivedColor?: (id: string) => string | undefined,
): Cell | undefined {
  const lines = linesOf(button.scriptSource ?? '');
  const vars = bindings(lines, 4);
  if (!vars) return;
  const [self, limit, a, b] = vars;
  const value = scalar(button.name.trim());
  const plus = /^(\$\w+)\s*\+\s*(\d{1,3})$/.exec(limit.value);
  const branch =
    /^if\s*\(\s*(\$\w+)\s*<=\s*(\$\w+)\s*,\s*button\s+color\s+#"([\w-]+)"\s*,\s*button\s+color\s+#"([\w-]+)"\s*\)$/i.exec(
      lines[4],
    );
  if (
    value === undefined ||
    value < 0 ||
    value > 100 ||
    !/^number\s*\(\s*\$this_button\s*\)$/i.test(self.value) ||
    plus?.[1] !== self.name ||
    !branch ||
    branch[1] !== limit.name ||
    ![a.name, b.name].includes(branch[2])
  )
    return;
  const ref = (s: string) => {
    const id = /^@"([\w-]+)"$/.exec(s)?.[1];
    return id && lookup(id)?.id;
  };
  const x = ref(a.value),
    y = ref(b.value);
  const color = (id: string) => {
    const target = lookup(id);
    if (archivedColor) {
      // A transparent swatch is meaningful to other count displays, but it
      // does not establish a visible on/off palette for this bar.
      const fill = target?.nativeOrigin?.appearance?.fill;
      if (fill?.a !== 1 || !archivedColor(id)) return;
      // Detached panels deliberately accept only six-digit hex. The palette
      // resolver checked opacity, uniqueness and the absence of commands.
      return '#' + [fill.r, fill.g, fill.b]
        .map(channel => Math.round(channel * 255).toString(16).padStart(2, '0'))
        .join('');
    }
    if (
      target &&
      !target.scriptSource?.trim() &&
      target.color &&
      /^#[a-f0-9]{6}$/i.test(target.color)
    )
      return target.color.toLowerCase();
  };
  const on = color(branch[3]),
    off = color(branch[4]);
  if (!x || !y || x === y || !metrics.has(x) || !metrics.has(y) || !on || !off)
    return;
  return {
    threshold: value + Number(plus[2]),
    input: branch[2] === a.name ? x : y,
    on,
    off,
  };
}

export function percentageBar(
  layout: CodeWindowLayout,
  blocked: (button: CodeWindowButton) => boolean,
  surfaces?: ReadonlySet<string>,
  archivedColor?: (id: string) => string | undefined,
  exclusive?: ReadonlySet<string>,
) {
  const metrics = new Map<string, ReportMetric>(),
    cells = new Map<string, Cell>();
  if (!layout.nativeDraft || (surfaces && archivedColor)) {
    const ids = new Map<string, CodeWindowButton | undefined>();
    const passive = (b: CodeWindowButton) =>
      (layout.nativeDraft ? surfaces?.has(b.id) : b.type === 'inactive' && !b.nativeOrigin) &&
      !b.hotkey &&
      !b.copiedRecordingKey &&
      !b.copiedShortcutEvent &&
      !blocked(b);
    for (const button of layout.buttons) {
      const id = button.scriptIdentifier;
      if (id) ids.set(id, ids.has(id) || !passive(button) ? undefined : button);
    }
    const lookup: Lookup = (id) => ids.get(id);
    const scripted = layout.buttons.filter((b) => passive(b) && b.scriptSource);
    for (const b of scripted) {
      const metric = percentage(linesOf(b.scriptSource ?? ''), lookup);
      if (metric) metrics.set(b.id, metric);
    }
    if (metrics.size)
      for (const b of scripted) {
        const bar = cell(b, lookup, metrics, layout.nativeDraft ? archivedColor : undefined);
        if (bar) cells.set(b.id, bar);
      }
  }
  const displays = bindPossessionDisplay(layout, surfaces, exclusive, metrics);
  return { metrics, cells, displays };
}
