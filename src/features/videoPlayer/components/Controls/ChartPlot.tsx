import { Box } from '@mui/material';
import {
  stacked,
  type ReportChartView,
} from '../../../../types/settings/reportChartView';
import type { ReportMetricResult } from './domain/reportMetrics';
type Points = NonNullable<ReportMetricResult['points']>;
export const titles = {
  heatMap: 'ヒートマップ',
  bar: '横棒',
  column: '縦棒',
  stackedBar: '積み上げ横棒',
  stackedColumn: '積み上げ縦棒',
  pie: '円',
  donut: 'ドーナツ',
};

// Share scale, percentages, series order and exact colors between the
// interactive Report and the read-only working-copy canvas.
export function chartScale(
  points: Points,
  view?: ReportChartView,
  scale?: number,
) {
  const style = view?.style ?? 'bar';
  const percent = points[0].display.endsWith('%');
  const total = points.reduce((sum, p) => sum + p.value, 0);
  const shares = !percent && view && view.labels !== 'value';
  const label = (p: Points[number]) => {
    if (!shares) return p.display;
    const ratio = total
      ? Number(((100 * p.value) / total).toFixed(1)) + '%'
      : '—';
    return view.labels === 'both' ? p.display + ' · ' + ratio : ratio;
  };
  const max = percent ? 100 : Math.max(1, ...points.map((p) => p.value));
  const radial = style === 'pie' || style === 'donut';
  const height = radial ? 190 : style === 'stackedBar' ? 42 : 150;
  const extent = stacked(style) ? Math.max(scale ?? 0, total, 1) : total;
  const plotHeight = height + (style === 'stackedBar' ? 24 : 0);

  return {
    points,
    style,
    percent,
    total,
    shares,
    label,
    max,
    extent,
    radial,
    height,
    plotHeight,
  };
}
export function ChartPlot({
  plot,
  compact,
  enabled,
  onPlay,
}: {
  plot: ReturnType<typeof chartScale>;
  compact?: boolean;
  enabled?: (i: number) => boolean;
  onPlay?: (i: number) => void;
}) {
  const {
    points,
    style,
    percent,
    total,
    label,
    max,
    extent,
    radial,
    height,
    plotHeight,
  } = plot;
  if (!total || style === 'heatMap') return null;
  let accumulated = 0;
  return (
    <Box
      component="svg"
      role="img"
      aria-label={titles[style] + 'グラフ'}
      preserveAspectRatio={compact && !radial ? 'none' : undefined}
      viewBox={`0 0 300 ${plotHeight}`}
      sx={
        compact
          ? {
              width: radial ? '1.6em' : '3em',
              height: '1.5em',
              verticalAlign: 'middle',
              mr: 0.5,
              pointerEvents: 'none',
            }
          : { width: '100%', maxHeight: plotHeight }
      }
    >
      {points.map((p, i) => {
        if (!p.value) return null;
        const start = accumulated / extent;
        accumulated += p.value;
        const size = p.value / extent;
        const play =
          !compact && enabled?.(i) && onPlay ? () => onPlay(i) : undefined;
        const props = {
          fill: p.fill,
          onClick: play,
          cursor: play ? 'pointer' : 'default',
        };
        const title = <title>{p.name + ' · ' + label(p)}</title>;
        if (radial) {
          // Two arcs also cover a single nonempty series without an empty seam.
          const at = (fraction: number, r: number) => {
            const angle = 2 * Math.PI * fraction;
            return `${150 + Math.sin(angle) * r} ${95 - Math.cos(angle) * r}`;
          };
          const end = accumulated / total,
            middle = (start + end) / 2;
          const inner =
            style === 'pie'
              ? 'L150 95'
              : `L${at(end, 46)} A46 46 0 0 0 ${at(middle, 46)} A46 46 0 0 0 ${at(start, 46)}`;
          return (
            <path
              key={i}
              {...props}
              d={`M${at(start, 90)} A90 90 0 0 1 ${at(middle, 90)} A90 90 0 0 1 ${at(end, 90)} ${inner} Z`}
            >
              {title}
            </path>
          );
        }
        const width = 300 / points.length;
        if (style === 'bar') {
          const row = height / points.length;
          return (
            <rect
              key={i}
              {...props}
              x={0}
              y={(i + 0.1) * row}
              width={(300 * p.value) / max}
              height={row * 0.8}
            >
              {title}
            </rect>
          );
        }
        if (style === 'column')
          return (
            <rect
              key={i}
              {...props}
              x={(i + 0.1) * width}
              y={height * (1 - p.value / max)}
              width={width * 0.8}
              height={(height * p.value) / max}
            >
              {title}
            </rect>
          );
        return style === 'stackedBar' ? (
          <rect
            key={i}
            {...props}
            x={300 * start}
            y={0}
            width={300 * size}
            height={height}
          >
            {title}
          </rect>
        ) : (
          <rect
            key={i}
            {...props}
            x={100}
            y={height * (1 - accumulated / extent)}
            width={100}
            height={height * size}
          >
            {title}
          </rect>
        );
      })}
      {!compact && stacked(style) && (
        <g fill="currentColor" fontSize={12} pointerEvents="none">
          <path
            d={style === 'stackedBar' ? 'M0 44H300' : 'M96 0V150'}
            stroke="currentColor"
            fill="none"
          />
          {[0, ...(percent || extent % 2 === 0 ? [0.5] : []), 1].map((tick) => {
            const horizontal = style === 'stackedBar';
            const x = horizontal ? 300 * tick : 96;
            const y = horizontal ? 44 : height * (1 - tick);
            return (
              <g key={tick}>
                <line
                  x1={x}
                  y1={y}
                  x2={horizontal ? x : x - 4}
                  y2={horizontal ? y + 4 : y}
                  stroke="currentColor"
                />
                <text
                  x={horizontal ? x : x - 7}
                  y={
                    horizontal
                      ? y + 17
                      : Math.min(height - 1, Math.max(y + 4, 12))
                  }
                  textAnchor={
                    !horizontal || tick === 1
                      ? 'end'
                      : tick === 0
                        ? 'start'
                        : 'middle'
                  }
                >
                  {Number((tick * extent).toFixed(3))}
                  {percent ? '%' : ''}
                </text>
              </g>
            );
          })}
        </g>
      )}
    </Box>
  );
}
