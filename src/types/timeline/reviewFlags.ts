// Names are snapshots on the instance. Changing preferences must not rewrite
// old timelines or attach their marks to an unrelated new shortcut.
export function isFlagName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 96 &&
    value.trim() === value &&
    !/\p{Cc}/u.test(value)
  );
}

export function isFlagList(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.every(isFlagName) &&
    new Set(value).size === value.length
  );
}
