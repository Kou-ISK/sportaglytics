// @vitest-environment node
import { it, expect, beforeEach, vi } from 'vitest';
import { registerReportSelectionHandlers } from './reportSelectionHandlers';
const m = vi.hoisted(() => {
  const owner = {};
  const handlers = new Map<
    string,
    (event: unknown, arg?: unknown) => Promise<unknown>
  >();
  return {
    owner,
    handlers,
    session: { mainWindow: {}, packagePath: 'owner.stpkg' },
    view: { window: owner, documentId: 'doc', target: 'A' },
    confirm: vi.fn(),
    send: vi.fn(),
    verify: vi.fn(),
    select: vi.fn(),
  };
});
vi.mock('electron', () => ({
  dialog: {
    showOpenDialog: async () => ({ filePaths: ['a'] }),
    showMessageBox: m.confirm,
  },
}));
vi.mock('./windowSenderGuards', () => ({
  getValidatedEventSenderWindow: () => m.owner,
}));
vi.mock('./registerHandleWithAliases', () => ({
  registerHandleWithAliases: (
    key: string,
    _: unknown,
    f: (event: unknown) => Promise<unknown>,
  ) => m.handlers.set(key, f),
}));
vi.mock('../packageSessionRegistry', () => ({
  getPackageSessionForSender: () => m.session,
}));
vi.mock('../codingPanelWindow', () => ({
  getReportSender: () => ({ ...m.view }),
}));
vi.mock('../playlistWindow/windowManager', () => ({
  deliverItemsToPlaylistWindow: m.send,
  snapshotPlaylistDestinations: () => () => true,
}));
vi.mock('./reportPackage', () => ({
  readReportPackages: async (
    _files: unknown,
    _ask: unknown,
    capture: (pkg: object) => void,
  ) => {
    const pkg = {};
    capture(pkg);
    return [pkg];
  },
}));
vi.mock('./reportPlaylist', () => ({
  selectReportScenes: m.select,
  prepareReportPlaylist: async () => ({ items: [{}], verify: m.verify }),
}));
beforeEach(() => {
  vi.clearAllMocks();
  registerReportSelectionHandlers();
  m.view.documentId = 'doc';
  m.view.target = 'A';
  m.session.packagePath = 'owner.stpkg';
  m.confirm.mockResolvedValue({ response: 1 });
  m.send.mockResolvedValue(true);
});
async function open() {
  const frame = {};
  const event = {
    sender: { getURL: () => 'file:///local#/coding-panel', mainFrame: frame },
    senderFrame: frame,
  };
  const result = (await m.handlers.get('report:choose-packages')!(event)) as [
    { selectionKey: string },
  ];
  const send = () => m.handlers.get('report:send-selection')!(event, []);
  const end = () =>
    m.handlers.get('report:end-selection')!(event, result[0].selectionKey);
  return { send, end };
}
it('delivers only from the original panel, not another panel or an ended reference', async () => {
  const { send, end } = await open();
  expect(await send()).toBe('sent');
  await end();
  expect(await send()).toBe('unavailable');
  expect(m.send).toHaveBeenCalledTimes(1);
});
it.each(['documentId', 'target'] as const)(
  'rejects a changed %s before and during confirmation',
  async (key) => {
    const before = await open();
    m.view[key] = 'change';
    expect(await before.send()).toBe('unavailable');
    expect(m.confirm).not.toHaveBeenCalled();
    const during = await open();
    m.confirm.mockImplementationOnce(() => {
      m.view[key] = 'other';
      return { response: 1 };
    });
    expect(await during.send()).toBe('unavailable');
    expect(m.send).not.toHaveBeenCalled();
  },
);
it('stops on package swap during media verification', async () => {
  const { send } = await open();
  m.verify.mockImplementationOnce(() => {
    m.session.packagePath = 'changed.stpkg';
  });
  expect(await send()).toBe('unavailable');
  expect(m.send).not.toHaveBeenCalled();
});
