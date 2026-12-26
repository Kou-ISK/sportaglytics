// macOS gives each independent capture the same six-minute step limit.
// With no explicit selection the installed Windows / local run still exercises
// the entire sequence on one timeline. Never accept a typo as an empty run.
const names = ['references', 'writers', 'settings'];
const args = process.argv.slice(2).filter(arg => arg.startsWith('--state-suite'));
if (args.length) {
  if (args.length !== 1 || !names.some(name => args[0] === '--state-suite=' + name) ||
      !['--native-recording-fields', '--state-text', '--capture-clock']
        .every(option => process.argv.includes(option))) {
    throw new Error('Expected one valid state suite with native fields, state text and Capture clock');
  }
}
export const suites = Object.freeze(Object.fromEntries(names.map(name =>
  [name, !args.length || args[0] === '--state-suite=' + name],
)));
