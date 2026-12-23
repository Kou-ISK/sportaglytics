// The Capture clock may temporarily suspend input even with an active
// producer. Observe the synthetic sequence in its actual floating window,
// without moving focus, retrying an input or changing any timing bounds.
export async function observeCapturePush(controls, description, run) {
  const probe = await controls.page.evaluateHandle(() => {
    const events = [];
    const start = performance.now();
    const sample = type => {
      if (events.length >= 64) return;
      const status = document.querySelector('[role="status"][aria-label="記録の基準時刻"]');
      const buttons = [...document.querySelectorAll('[data-code-window-button]')];
      const event = {
        type, ms: Math.round(performance.now() - start), focused: document.hasFocus(),
        ready: status?.textContent === '収録時刻で記録中',
        active: buttons.flatMap((node, i) => node.dataset.codeWindowRecording === 'true' ? [i] : []),
      };
      events.push(event);
      return event;
    };
    const receive = input => {
      if (!input.isTrusted) return;
      const event = sample(input.type);
      if (!event || input.type !== 'keydown') return;
      event.repeat = input.repeat;
      event.composing = input.isComposing;
      event.editable = Boolean(input.target?.closest?.('input,textarea,[contenteditable="true"]'));
      setTimeout(() => { event.prevented = input.defaultPrevented; }, 0);
    };
    const observer = new MutationObserver(() => sample('recording'));
    observer.observe(document.body, { attributes: true, subtree: true, attributeFilter: ['data-code-window-recording'] });
    const types = ['click','keydown','keyup','blur','focus'];
    for (const type of types) window.addEventListener(type, receive, true);
    sample('start');
    return () => {
      observer.disconnect();
      for (const type of types) window.removeEventListener(type, receive, true);
      sample('finish');
      return events;
    };
  });
  try {
    return await run();
  } finally {
    const events = await probe.evaluate(finish => finish()).catch(() => null);
    console.log('Capture ' + description + ' input and recording transitions:', JSON.stringify(events));
    await probe.dispose().catch(() => {});
  }
}
