import { channel } from 'node:diagnostics_channel';

// Observe only the driver's own connection to this app's Node inspector.
// Never probe a port, open a second debugger, touch a socket or log addresses.
const drivers = new WeakMap();
export function matchDriver(sockets, port) {
  if (!Number.isInteger(port) || port <= 0 || port > 65535) return;
  const candidates = [...sockets].filter(
    (socket) =>
      socket.remoteAddress === '127.0.0.1' && socket.remotePort === port,
  );
  return candidates.length === 1 ? candidates[0] : undefined;
}

export async function launchObserved(electron, options) {
  const clients = channel('net.client.socket');
  const sockets = new Set();
  const add = ({ socket }) => sockets.add(socket);
  clients.subscribe(add);
  let app;
  try {
    app = await electron.launch(options);
  } finally {
    clients.unsubscribe(add);
  }
  drivers.set(app, sockets);
  return app;
}

// Playwright also opens a browser transport. Report the second loopback
// connection only if the two can be distinguished. It is never proof of
// delivery or OS exit. Do not read endpoint files or initiate connections.
export function observePeer(sockets, inspector, mark, start) {
  if (!inspector) return;
  const peers = [...sockets].filter(
    (socket) => socket !== inspector && socket.remoteAddress === '127.0.0.1' &&
      Number.isInteger(socket.remotePort) && socket.remotePort > 0 &&
      socket.remotePort !== inspector.remotePort,
  );
  if (peers.length !== 1) return;
  const [peer] = peers;
  // A close before observation has no trustworthy relative timestamp.
  if (peer.destroyed || peer.readyState !== 'open') return;
  let closed = false;
  const note = () => {
    closed = true;
    mark('CLOCK signed-driver peer-closed ms=' + Math.round(performance.now() - start));
  };
  peer.once('close', note);
  return {
    state: () => closed ? 'closed' : 'pending',
    stop: () => peer.off('close', note),
  };
}

export function observeDriver(app, mark, port) {
  const sockets = drivers.get(app) ?? [];
  const socket = matchDriver(sockets, port);
  const start = performance.now();
  const peer = observePeer(sockets, socket, mark, start);
  const report = () =>
    mark(
      'CLOCK signed-driver disconnected ms=' +
        Math.round(performance.now() - start),
    );
  socket?.once('close', report);
  const state = () =>
    !socket ? 'unknown' : socket.readyState === 'closed' ? 'closed' : 'pending';
  const stop = () => {
    socket?.off('close', report);
    peer?.stop();
    drivers.delete(app);
    return state();
  };
  return Object.assign(stop, { state, peer: peer?.state });
}
