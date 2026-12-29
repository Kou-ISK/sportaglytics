import assert from 'node:assert/strict';

// Creating a BrowserWindow during an inspector evaluation can destroy the
// pending reply. Keep the receipt alive before dispatching on Main's next turn.
// Only observe readiness after dispatch. Never repeat the open-file event.
export async function openFileOnce(desktop, file, observe) {
  const receipt = await desktop.evaluateHandle(({ app }, path) => {
    const state = { emitted: false, prevented: false, failed: false };
    setImmediate(() => {
      try {
        state.emitted = app.emit(
          'open-file',
          { preventDefault() { state.prevented = true; } },
          path,
        );
      } catch {
        state.failed = true;
      }
    });
    return state;
  }, file);
  try {
    const result = await observe();
    assert.deepEqual(await receipt.jsonValue(), {
      emitted: true,
      prevented: true,
      failed: false,
    });
    return result;
  } finally {
    await receipt.dispose();
  }
}
