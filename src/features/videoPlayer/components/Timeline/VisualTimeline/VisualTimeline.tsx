import React from 'react';
import { useVisualTimelineController } from './hooks/useVisualTimelineController';
import { VisualTimelineView } from './VisualTimelineView';
import type { VisualTimelineProps } from './VisualTimeline.types';
import { subscribeFindAction } from '../../../app/gateways/timelineWindowGateway';

export const VisualTimeline: React.FC<VisualTimelineProps> = (props) => {
  const view = useVisualTimelineController(props);
  React.useEffect(
    () =>
      subscribeFindAction((action) => {
        if (
          !props.documentId ||
          action.documentId !== props.documentId ||
          !props.timeline.some((item) => item.id === action.id)
        )
          return;
        view.onRevealItem(action.id);
        if (action.type === 'edit') view.onEditItem?.(action.id);
      }),
    [props.documentId, props.timeline, view.onRevealItem, view.onEditItem],
  );
  return (
    <VisualTimelineView
      {...view}
      angleSync={props.angleSync}
      totalCount={props.timeline.length}
    />
  );
};
