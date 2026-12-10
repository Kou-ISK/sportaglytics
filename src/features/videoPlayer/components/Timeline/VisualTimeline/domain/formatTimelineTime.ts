export const formatTimelineTime = (seconds: number): string => {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  const text = Number.isInteger(seconds)
    ? String(Math.floor(secs)).padStart(2, '0')
    : secs.toFixed(1).padStart(4, '0');
  return `${mins}:${text}`;
};
