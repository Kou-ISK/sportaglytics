// Chromium can emit the final keydown without isComposing. Track only
// the interval reported by the renderer, with no time-based suppression
// of the first application key after compositionend.
const composingKeys = new WeakSet<KeyboardEvent>();

export const isComposingKey = (event: KeyboardEvent): boolean =>
  event.isComposing || event.keyCode === 229 || composingKeys.has(event);

export function observeWorkspaceComposition() {
  let owner: EventTarget | null = null;
  const start = (event: CompositionEvent) => {
    owner = event.target;
  };
  const finish = () => {
    owner = null;
  };
  const leave = (event: FocusEvent) => {
    if (event.target === owner) finish();
  };
  const mark = (event: KeyboardEvent) => {
    if (owner) composingKeys.add(event);
  };
  window.addEventListener('compositionstart', start, true);
  window.addEventListener('compositionend', finish, true);
  window.addEventListener('blur', finish);
  window.addEventListener('focusout', leave, true);
  window.addEventListener('keydown', mark, true);
  window.addEventListener('keyup', mark, true);
  return () => {
    window.removeEventListener('compositionstart', start, true);
    window.removeEventListener('compositionend', finish, true);
    window.removeEventListener('blur', finish);
    window.removeEventListener('focusout', leave, true);
    window.removeEventListener('keydown', mark, true);
    window.removeEventListener('keyup', mark, true);
  };
}
