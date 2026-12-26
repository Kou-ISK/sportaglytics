import type {
  TimelineWindowOpenOptions,
  TimelineFindAction,
  TimelineFindMessage,
  TimelineWindowCommand,
  TimelineWindowClockPayload,
  TimelineWindowSyncPayload,
} from '../../../../types/ipc/timelineWindow';

const getApi = () => window.electronAPI?.timelineWindow;

export const openTimelineWindow = async (
  options?: TimelineWindowOpenOptions,
): Promise<void> => {
  await getApi()?.openWindow(options);
};

export const closeTimelineWindow = async (): Promise<void> => {
  await getApi()?.closeWindow();
};

export const syncTimelineWindow = (
  payload: TimelineWindowSyncPayload,
): void => {
  getApi()?.syncToWindow(payload);
};

export const syncTimelineWindowClock = (
  payload: TimelineWindowClockPayload,
): void => {
  getApi()?.syncClockToWindow(payload);
};

export const sendTimelineWindowCommand = (
  command: TimelineWindowCommand,
): void => {
  getApi()?.sendCommand(command);
};

export const subscribeTimelineWindowSync = (
  callback: (payload: TimelineWindowSyncPayload) => void,
): (() => void) => getApi()?.onSync(callback) ?? (() => undefined);

export const subscribeTimelineWindowClock = (
  callback: (payload: TimelineWindowClockPayload) => void,
): (() => void) => getApi()?.onClock(callback) ?? (() => undefined);

export const subscribeTimelineWindowCommand = (
  callback: (command: TimelineWindowCommand) => void,
): (() => void) => getApi()?.onCommand(callback) ?? (() => undefined);

export const subscribeTimelineWindowVisibility = (
  callback: (isOpen: boolean) => void,
): (() => void) => getApi()?.onVisibilityChange(callback) ?? (() => undefined);

export const closeFindWindow = (): void => window.close();

export const subscribeFindAction = (
  callback: (action: TimelineFindAction) => void,
) => getApi()?.onFindAction?.(callback) ?? (() => {});
export const sendFindAction = (action: TimelineFindMessage) =>
  getApi()?.findAction?.(action);
