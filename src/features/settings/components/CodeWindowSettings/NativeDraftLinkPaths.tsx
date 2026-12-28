import {workingEffects} from '../../../../types/settings/workingLinks';
import { inspectNativeLinks } from '../../../../shared/codeWindowScript/nativeLinkEvidence';
import type {
  CodeWindowButton,
  CodeWindowLayout,
} from '../../../../types/settings/coreTypes';
import { getButtonCenter, getButtonEdge } from './utils';

function sourceLinkPath(
  from: CodeWindowButton,
  to: CodeWindowButton,
  layout: CodeWindowLayout,
) {
  const overlap =
    from.x < to.x + to.width &&
    to.x < from.x + from.width &&
    from.y < to.y + to.height &&
    to.y < from.y + from.height;
  if (!overlap) {
    const start = getButtonEdge(from, getButtonCenter(to), 3);
    const end = getButtonEdge(to, getButtonCenter(from), 3);
    return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;
  }
  // Two different archive buttons can occupy the same rectangle.
  const top = Math.min(from.y, to.y);
  const bottom = Math.max(from.y + from.height, to.y + to.height);
  const above = top > layout.canvasHeight - bottom;
  const startY = above ? from.y : from.y + from.height;
  const endY = above ? to.y : to.y + to.height;
  const bend = above
    ? Math.max(1, top - 24)
    : Math.min(layout.canvasHeight - 1, bottom + 24);
  const startX = from.x + from.width / 3;
  const endX = to.x + (to.width * 2) / 3;
  return `M ${startX} ${startY} C ${startX} ${bend}, ${endX} ${bend}, ${endX} ${endY}`;
}

export function NativeDraftLinkPaths({ layout, selection }: { layout: CodeWindowLayout; selection?: ReadonlySet<string> }) {
  if (!layout.nativeDraft?.links.length) return null;
  const changed=new Map(layout.workingLinks?.map(l=>[l.ref,l.effect]));
  const { rows } = inspectNativeLinks(layout);
  return (
    <g pointerEvents="none" aria-label="原本に保存されたリンクの向き（動作未確認）">
      <defs>
        <marker
          id="native-source-arrow"
          markerWidth="6"
          markerHeight="6"
          refX="5"
          refY="3"
          orient="auto"
        >
          <path d="M0 0 L6 3 L0 6 Z" fill="currentColor" />
        </marker>
      </defs>
      {rows.map(({ link, from, to, issues }) => {
        if (issues.length || !from || !to) return null;
        if (selection && !selection.has(from.id) && !selection.has(to.id)) return null;
        const effect=changed.get(link.ref);
        return (
          <path
            opacity={effect==='disabled'?0.35:1}
            key={link.ref}
            d={sourceLinkPath(from, to, layout)}
            data-native-link-from={link.from}
            data-native-link-to={link.to}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="3 3"
            markerEnd="url(#native-source-arrow)"
          >
            <title>{`保存上の向き #${link.ref}: ${from.name} → ${to.name}（保存値 ${link.kind}・${effect?"作業用設定 "+workingEffects[effect]:"実行不可の可能性あり"}）`}</title>
          </path>
        );
      })}
    </g>
  );
}
