import { Stack, Typography } from '@mui/material';
import type { ReactElement } from 'react';
import type { TimelineWindowSyncPayload } from '../../../types/ipc/timelineWindow';
import type { SliceResult } from '../components/Controls/domain/reportSlices';
import { ReportEvidence } from './InstanceCountReport';

export function ReportSliceCard({
  source,
  result,
}: {
  source: TimelineWindowSyncPayload;
  result: SliceResult;
}): ReactElement {
  return (
    <Stack
      component="section"
      aria-label={result.filter.name}
      spacing={1}
      sx={{
        p: 1.5,
        border: 1,
        borderColor: 'divider',
        minWidth: 0,
        overflowWrap: 'anywhere',
      }}
    >
      <Typography variant="subtitle2">{result.filter.name}</Typography>
      <Typography variant="body2">{!result.summary && '開始時刻順 · '}{result.description}</Typography>
      <Typography component="output" variant="h6">
        {result.display}
      </Typography>
      {result.issue ? (
        <Typography>{result.issue}</Typography>
      ) : result.summary ? null : (
        <ReportEvidence
          result={result.filter}
          source={source}
          limited={result.items}
        />
      )}
    </Stack>
  );
}
