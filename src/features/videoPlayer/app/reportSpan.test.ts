import { it, expect } from 'vitest';
import { reportSpan } from './reportSpan';
const clips = [
  { source: 'first', id: 'a', timelineStartSeconds: 1, durationSeconds: 2 },
  { source: 'return', id: 'b', timelineStartSeconds: 4, durationSeconds: 2 },
];
it('limits each request to one half-open interval on the selected package clock', () => {
  const angle = { clips, offsetSeconds: -1 };
  expect(reportSpan(angle, 0, 8)).toMatchObject({ source: null, end: 2 });
  expect(reportSpan(angle, 2, 8)).toMatchObject({
    source: 'first',
    sourceTime: 0,
    end: 4,
  });
  expect(reportSpan(angle, 4, 8)).toMatchObject({ source: null, end: 5 });
  expect(reportSpan(angle, 5 - 1e-14, 8)).toMatchObject({
    source: 'return',
    sourceTime: 0,
    end: 7,
  });
  expect(reportSpan(angle, 7, 8)).toMatchObject({ source: null, end: 8 });
  expect(reportSpan(angle, 8, 8)).toBeUndefined();
  expect(reportSpan({ ...angle, offsetSeconds: 1.25 }, 3, 3.5)).toMatchObject({
    source: 'return',
    sourceTime: 0.25,
    end: 3.5,
  });
});
