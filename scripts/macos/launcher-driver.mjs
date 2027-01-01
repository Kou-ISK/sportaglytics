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

export function observeDriver(app, mark, port) {
  const socket = matchDriver(drivers.get(app) ?? [], port);
  const start = performance.now();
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
    drivers.delete(app);
    return state();
  };
  return Object.assign(stop, { state });
}
