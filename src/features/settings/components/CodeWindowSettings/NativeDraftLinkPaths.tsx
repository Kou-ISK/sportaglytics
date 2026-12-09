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

export function NativeDraftLinkPaths({ layout }: { layout: CodeWindowLayout }) {
  if (!layout.nativeDraft?.links.length) return null;
  // A pasted duplicate has a new local ID and cannot replace the archived endpoint.
  const buttons = new Map(layout.buttons.map((button) => [button.id, button]));
  return (
    <g pointerEvents="none" aria-label="取り込んだリンクの向き">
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
      {layout.nativeDraft.links.map((link) => {
        const from = buttons.get(`native-ref-${link.from}`);
        const to = buttons.get(`native-ref-${link.to}`);
        if (
          link.unresolved ||
          from?.nativeOrigin?.ref !== link.from ||
          to?.nativeOrigin?.ref !== link.to
        )
          return null;
        return (
          <path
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
            <title>{`原本のリンク #${link.ref}: ${from.name} → ${to.name}（種別 ${link.kind}）`}</title>
          </path>
        );
      })}
    </g>
  );
}
