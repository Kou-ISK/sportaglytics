import { playlistSourceTitle } from '../domain/playlistSourceTitle';
import DragIndicator from '@mui/icons-material/DragIndicator';
import React, { useMemo, useRef, useState } from 'react';
import { Box, Button, Paper, Stack, Typography } from '@mui/material';
import { alpha, useTheme } from '@mui/material/styles';
import type { PlaylistItem, PlaylistRow } from '../../../types/playlist/core';

import { OrganizerRowControls, RowNameEditor } from './OrganizerRowControls';
import type { OrganizerActions } from './OrganizerRowControls';

export interface PlaylistOrganizerViewProps {
  actions?: OrganizerActions;
  items: PlaylistItem[];
  rows: PlaylistRow[];
  currentIndex: number;
  selectedItemIds: Set<string>;
  onSelectItem: (
    id: string,
    modifiers: { additive: boolean; range: boolean },
  ) => void;
  onPlayItem: (id: string) => void;
}

const formatDuration = (item: PlaylistItem): string =>
  `${Math.max(0, item.endTime - item.startTime).toFixed(1)}s`;

export const PlaylistOrganizerView = ({
  items,
  rows,
  currentIndex,
  selectedItemIds,
  onSelectItem,
  onPlayItem,
  actions,
}: PlaylistOrganizerViewProps): React.ReactElement => {
  const theme = useTheme();
  const [adding, setAdding] = useState(false);
  const drag = useRef<{ rowId: string } | { clips: string[] } | null>(null);
  const [insertion, setInsertion] = useState<{ id: string; after: boolean } | null>(null);
  const endDrag = () => { drag.current = null; setInsertion(null); };
  const afterMiddle = (event: React.DragEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return event.clientY >= rect.top + rect.height / 2;
  };
  const displayRows = useMemo<PlaylistRow[]>(
    () =>
      rows.length > 0
        ? [...rows].sort((left, right) => left.order - right.order)
        : [
            {
              id: 'organizer-default-row',
              name: 'クリップ',
              enabled: true,
              order: 0,
            },
          ],
    [rows],
  );
  const itemsByRow = useMemo(() => {
    const result = new Map<string, PlaylistItem[]>();
    displayRows.forEach((row) => result.set(row.id, []));
    items.forEach((item) => {
      const rowId =
        item.rowId && result.has(item.rowId) ? item.rowId : displayRows[0]?.id;
      if (!rowId) return;
      result.get(rowId)?.push(item);
    });
    result.forEach((rowItems) =>
      rowItems.sort(
        (left, right) => (left.rowOrder ?? 0) - (right.rowOrder ?? 0),
      ),
    );
    return result;
  }, [displayRows, items]);

  return (
    <Paper
      component="section"
      elevation={0}
      data-testid="playlist-organizer"
      aria-label="Organizer workspace"
      sx={{ height: '100%', overflow: 'auto', containerType: 'inline-size', bgcolor: 'background.paper' }}
    >
      <Box sx={{
        // Include the longest lane in the containing block of each sticky row name.
        width: 'max-content', minWidth: '100%',
        '--organizer-label-width': 'clamp(146px, 41cqi, 220px)',
      }}>
        <Box
          sx={{
            display: 'flex',
            position: 'sticky',
            top: 0,
            zIndex: 5,
            bgcolor: 'background.paper',
            borderBottom: 1,
            borderColor: 'divider',
            height: 28,
          }}
        >
          <Box sx={{
            position: 'sticky', left: 0, zIndex: 1, bgcolor: 'background.paper',
            flex: '0 0 var(--organizer-label-width)', boxSizing: 'border-box',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', px: 1,
          }}>
            <Typography variant="caption" noWrap color="text.secondary">行 / クリップ</Typography>
            {actions && <Button size="small" onClick={() => setAdding(true)}>行を追加</Button>}
          </Box>
          <Typography variant="caption" color="text.secondary" title="番号は全体の再生順"
            sx={{ px: 1, alignSelf: 'center' }}>
            再生順 · 時間
          </Typography>
          {adding && actions && <RowNameEditor initial="" title="行を追加" onCommit={actions.add} onClose={() => setAdding(false)} />}
        </Box>
        {displayRows.map((row, index) => {
          const rowItems = itemsByRow.get(row.id) ?? [];
          return (
            <Box
              key={row.id}
              onDragOver={(event) => {
                if (!actions || !drag.current) return;
                event.preventDefault();
                if ('rowId' in drag.current && drag.current.rowId !== row.id) {
                  const after = afterMiddle(event);
                  setInsertion((previous) => previous?.id === row.id && previous.after === after ? previous : { id: row.id, after });
                } else setInsertion(null);
              }}
              onDragLeave={(event) => {
                if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
                  setInsertion((previous) => previous?.id === row.id ? null : previous);
                }
              }}
              onDrop={(event) => {
                if (!actions || !drag.current) return;
                event.preventDefault();
                if ('rowId' in drag.current) actions.placeRow(drag.current.rowId, row.id, afterMiddle(event));
                else actions.moveClips(drag.current.clips, row.id);
                endDrag();
              }}
              data-testid={`organizer-row-${row.id}`}
              sx={{
                display: 'flex',
                minHeight: 36,
                position: 'relative',
                ...(insertion?.id === row.id && { '&::after': {
                  content: '""', pointerEvents: 'none', position: 'absolute',
                  left: 0, right: 0, [insertion.after ? 'bottom' : 'top']: 0,
                  borderTop: 2, borderColor: 'primary.main', zIndex: 4,
                } }),
                borderBottom: 1,
                borderColor: 'divider',
                bgcolor: row.enabled ? 'background.paper' : 'action.hover',
              }}
            >
              <Box
                sx={{
                  position: 'sticky',
                  left: 0,
                  zIndex: 3,
                  boxSizing: 'border-box',
                  flex: '0 0 var(--organizer-label-width)', minWidth: 0,
                  px: 1,
                  py: 0.25,
                  bgcolor: 'background.paper',
                  borderRight: 1,
                  borderColor: 'divider',
                }}
              >
                <Stack direction="row" spacing={0.75} alignItems="center">
                  <Box
                    component="span"
                    role="img"
                    aria-label={row.enabled ? '行の状態: 有効' : '行の状態: 無効'}
                    title={row.enabled ? '行の状態: 有効' : '行の状態: 無効'}
                    sx={{
                      flexShrink: 0,
                      width: 4,
                      height: 22,
                      borderRadius: 1,
                      bgcolor: row.enabled ? (row.color ?? theme.palette.primary.main) : 'transparent',
                      border: row.enabled ? undefined : '1px dashed',
                      borderColor: row.color ?? 'text.secondary',
                    }}
                  />
                  {actions && <Box component="span" draggable
                    data-testid={`organizer-grip-${row.id}`} title="ドラッグで行を並べ替え"
                    onDragStart={(event) => {
                      drag.current = { rowId: row.id };
                      event.dataTransfer.effectAllowed = 'move';
                      event.dataTransfer.setData('application/x-sportag-playlist-row', row.id);
                    }}
                    onDragEnd={endDrag}
                    sx={{ display: 'inline-flex', alignItems: 'center', minHeight: 28, cursor: 'grab', color: 'text.secondary' }}>
                    <DragIndicator fontSize="small" />
                  </Box>}
                  <Box sx={{ minWidth: 0, flex: 1 }}>
                    <Typography
                      variant="body2" title={row.name}
                      noWrap
                      sx={{ fontWeight: 600, opacity: row.enabled ? 1 : 0.55 }}
                    >
                      {row.name}
                    </Typography>
                  </Box>
                  <Typography variant="caption" color="text.secondary" title={rowItems.length + ' クリップ'}>{rowItems.length}</Typography>
                  {actions && <OrganizerRowControls row={row} index={index} rowCount={displayRows.length}
                    items={rowItems} selection={selectedItemIds} actions={actions} />}
                </Stack>
              </Box>
              <Box
                sx={{
                  display: 'flex',
                  gap: 0.375,
                  p: 0.375,
                  minWidth: 0,
                  flex: 1,
                  alignItems: 'stretch',
                }}
              >
                {rowItems.map((item) => {
                  const itemIndex = items.findIndex(
                    (entry) => entry.id === item.id,
                  );
                  const selected = selectedItemIds.has(item.id);
                  const playing = currentIndex === itemIndex;
                  return (
                    <Box
                      key={item.id}
                      draggable={Boolean(actions)}
                      onDragStart={(event) => {
                        drag.current = { clips: selected ? [...selectedItemIds] : [item.id] };
                        event.dataTransfer.effectAllowed = 'move';
                        event.dataTransfer.setData('application/x-sportag-playlist-items', 'move');
                      }}
                      onDragEnd={endDrag}
                      data-testid={`organizer-clip-${item.id}`}
                      role="button"
                      tabIndex={0}
                      onClick={(event) =>
                        onSelectItem(item.id, {
                          additive: event.metaKey || event.ctrlKey,
                          range: event.shiftKey,
                        })
                      }
                      onDoubleClick={() => onPlayItem(item.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onSelectItem(item.id, {
                            additive: false,
                            range: false,
                          });
                        }
                      }}
                      sx={{
                        flex: '0 0 auto', maxWidth: 'clamp(120px, calc(100cqi - var(--organizer-label-width) - 8px), 240px)', minWidth: 100, display: 'flex',
                        alignItems: 'center', gap: 0.75, minHeight: 28,
                        px: 1,
                        py: 0,
                        cursor: 'pointer',
                        borderRadius: 1,
                        border: 1,
                        borderColor:
                          selected || playing ? 'primary.main' : 'divider',
                        bgcolor: selected
                          ? 'action.selected'
                          : 'background.default',
                        borderLeftWidth: playing ? 3 : 1,
                        '&:hover': {
                          bgcolor: alpha(theme.palette.primary.main, 0.08),
                        },
                      }}
                    >
                      <Typography
                        variant="caption"
                        color="text.secondary"
                        sx={{ fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap', flexShrink: 0 }}
                      >
                        {itemIndex + 1} · {formatDuration(item)}
                      </Typography>
                      <Typography
                        variant="body2" title={playlistSourceTitle(item)}
                        noWrap
                        sx={{ fontWeight: selected || playing ? 600 : 400 }}
                      >
                        {playlistSourceTitle(item)}
                      </Typography>
                      {item.annotation ? (
                        <Typography variant="caption" color="info.main" noWrap sx={{ flexShrink: 0 }}>
                          ● 注釈
                        </Typography>
                      ) : null}
                    </Box>
                  );
                })}
                {rowItems.length === 0 ? (
                  <Box
                    data-testid={`organizer-empty-row-${row.id}`}
                    sx={{
                      flex: 1,
                      minHeight: 28,
                      border: '1px dashed',
                      borderColor: 'divider',
                      display: 'flex',
                      alignItems: 'center',
                      px: 1,
                    }}
                  >
                    <Typography variant="caption" color="text.secondary">
                      この行にはクリップがありません
                    </Typography>
                  </Box>
                ) : null}
              </Box>
            </Box>
          );
        })}
        {items.length === 0 ? (
          <Typography color="text.secondary" sx={{ p: 3 }}>
            プレイリストが空です。タイムラインからクリップを追加してください。
          </Typography>
        ) : null}
      </Box>
    </Paper>
  );
};
