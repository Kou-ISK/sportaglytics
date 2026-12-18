// Runs inside the page via Locator.evaluateAll. Each poll resolves the
// named listbox afresh. A disappearing transition is not a failed selection,
// and a cancelled transition can be replaced on the very next frame.
export async function isStableScrumMenu(nodes, ownerLabel) {
  if (nodes.length !== 1 || !ownerLabel) return false;
  const [list] = nodes;
  const paper = list.parentElement;
  const doc = list.ownerDocument;
  const view = doc.defaultView;
  if (!paper || !view) return false;

  function currentOwner() {
    const candidates = Array.from(
      doc.querySelectorAll('[role="combobox"][aria-expanded="true"]'),
    ).filter(node =>
      node.getAttribute('aria-labelledby') === ownerLabel &&
      node.getAttribute('aria-controls') === list.id);
    return candidates.length === 1 ? candidates[0] : null;
  }
  const owner = currentOwner();
  if (!owner || !list.id) return false;

  function snapshot() {
    if (
      !list.isConnected || !paper.isConnected || !owner.isConnected ||
      list.parentElement !== paper || currentOwner() !== owner ||
      doc.getElementById(list.id) !== list ||
      list.getAttribute('role') !== 'listbox' ||
      !ownerLabel.split(/\s+/).includes(list.getAttribute('aria-labelledby')) ||
      list.closest('[aria-hidden="true"],[inert]')
    ) return null;
    const geometry = [];
    for (const element of [list, paper]) {
      const { x, y, width, height } = element.getBoundingClientRect();
      const style = view.getComputedStyle(element);
      if (
        width <= 0 || height <= 0 || style.visibility !== 'visible' ||
        style.opacity !== '1' || style.pointerEvents === 'none' ||
        element.getAnimations().some(animation =>
          animation.pending || !['finished', 'idle'].includes(animation.playState))
      ) return null;
      geometry.push(x, y, width, height);
    }
    return geometry;
  }

  const first = snapshot();
  if (!first) return false;
  for (let frame = 0; frame < 2; frame++) {
    await new Promise(resolve => view.requestAnimationFrame(resolve));
    const next = snapshot();
    if (!next || next.some((value, i) => value !== first[i])) return false;
  }
  return true;
}
