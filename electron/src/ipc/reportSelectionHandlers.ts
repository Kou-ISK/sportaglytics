import { randomUUID } from 'node:crypto';
import { dialog, type WebContents, type IpcMainInvokeEvent } from 'electron';
import { getReportSender } from '../codingPanelWindow';
import { getPackageSessionForSender } from '../packageSessionRegistry';
import {
  deliverItemsToPlaylistWindow,
  snapshotPlaylistDestinations,
} from '../playlistWindow/windowManager';
import { registerHandleWithAliases } from './registerHandleWithAliases';
import { getValidatedEventSenderWindow } from './windowSenderGuards';
import { readReportPackages } from './reportPackage';
import { reportFolder } from './reportFolder';
import {
  prepareReportPlaylist,
  selectReportScenes,
  type ReportSelection,
} from './reportPlaylist';
import type { ReportDelivery } from '../../../src/types/ipc/reportPackage';

const selections = new WeakMap<
  WebContents,
  { sources: ReportSelection; current: () => boolean }
>();
const busy = new WeakSet<WebContents>();
function scope(event: IpcMainInvokeEvent) {
  const session = getPackageSessionForSender(event.sender);
  const owner = getValidatedEventSenderWindow(event);
  const view = session && owner && getReportSender(session, event);
  if (
    !session ||
    !view?.documentId ||
    !owner ||
    new URL(event.sender.getURL()).hash !== '#/coding-panel' ||
    view.window !== owner
  )
    return;
  const path = session.packagePath;
  const frame = event.senderFrame;
  return {
    session,
    owner,
    current: () =>
      getValidatedEventSenderWindow(event) === owner &&
      event.sender.mainFrame === frame &&
      getPackageSessionForSender(event.sender) === session &&
      session.packagePath === path &&
      getReportSender(session, event)?.window === owner &&
      getReportSender(session, event)?.documentId === view.documentId &&
      getReportSender(session, event)?.target === view.target &&
      new URL(event.sender.getURL()).hash === '#/coding-panel',
  };
}
export function registerReportSelectionHandlers() {
  registerHandleWithAliases(
    'report:choose-packages',
    [],
    async (event, ...args) => {
      const owner = getValidatedEventSenderWindow(event);
      const context = scope(event);
      const folder = args.length === 1 && args[0] === 'folder';
      if (
        !owner ||
        (args.length && !folder) ||
        new URL(event.sender.getURL()).hash !== '#/coding-panel'
      )
        throw Error('Invalid report request');
      const selection = await dialog.showOpenDialog(owner, {
        title: folder
          ? '直下の全試合を読み取り専用で参照（最大16件・ドットで始まる名前を除く）'
          : 'Report 用の試合を選択（読み取り専用）',
        properties: folder
          ? ['openDirectory']
          : process.platform === 'darwin'
            ? ['openFile', 'openDirectory', 'multiSelections']
            : ['openDirectory', 'multiSelections'],
      });
      if (selection.canceled) return [];
      try {
        const selected: ReportSelection = new Map();
        const result = await readReportPackages(
          folder
            ? await reportFolder(selection.filePaths)
            : selection.filePaths,
          async (title, clock) => {
            const { response } = await dialog.showMessageBox(owner, {
              type: 'question',
              message: 'Report で分割映像を撮影日時で参照しますか？',
              detail: [
                title,
                '元のオフセットは解釈できません。QuickTime コンテンツ作成日時を使用します。各カメラの時計が合い、先頭映像の開始がタイムラインの0秒の場合だけ選択してください。',
                '0秒 = ' + clock.zeroUTC + '（UTC）',
                ...clock.intervals,
              ].join('\n'),
              buttons: ['集計のみ', '日時で配置して参照'],
              defaultId: 0,
              cancelId: 0,
            });
            return response === 1;
          },
          (pkg, root, verify) => {
            if (!context) return;
            pkg.selectionKey = randomUUID();
            selected.set(pkg.selectionKey, { pkg, root, verify });
          },
        );
        if (context) {
          if (!context.current()) throw Error();
          selections.set(event.sender, {
            sources: selected,
            current: context.current,
          });
        }
        return result;
      } catch {
        throw Error('Invalid report package selection');
      }
    },
  );

  registerHandleWithAliases('report:end-selection', [], (event, key) => {
    if (!getValidatedEventSenderWindow(event) || typeof key !== 'string')
      return;
    if (selections.get(event.sender)?.sources.has(key))
      selections.delete(event.sender);
  });
  registerHandleWithAliases(
    'report:send-selection',
    [],
    async (event, ...args): Promise<ReportDelivery> => {
      const sender = event.sender;
      if (args.length !== 1 || busy.has(sender)) return 'unavailable';
      busy.add(sender);
      try {
        const context = scope(event);
        const selected = selections.get(sender);
        if (!context || !selected?.current()) return 'unavailable';
        const current = () =>
          selections.get(sender) === selected &&
          selected.current() &&
          context.current();
        const destinationCurrent = snapshotPlaylistDestinations(
          context.session,
        );
        const groups = selectReportScenes(selected.sources, args[0]);
        const plan = await prepareReportPlaylist(groups);
        if (!current() || !destinationCurrent()) return 'unavailable';
        const { response } = await dialog.showMessageBox(context.owner, {
          type: 'question',
          buttons: ['キャンセル', '参照として追加'],
          defaultId: 0,
          cancelId: 0,
          message:
            'プレイリストに ' + plan.items.length + ' 件を追加しますか？',
          detail:
            'プレイリストの保存時に映像へのローカルパス、ラベル、ノートも含まれます。元の試合には書き込みません。' +
            (plan.singleAngleScenes
              ? '\n複数アングルのうち ' +
                plan.singleAngleScenes +
                ' 件は選択した1映像のみ追加します。'
              : '') +
            (plan.items.some(item=>item.parallelViews)
              ? '\n全視点の場面は参照形式で保存します。通常の再生・書き出しには先頭2映像を使用します。'
              : '') +
            (plan.expandedScenes
              ? '\n' + plan.expandedScenes + ' 場面は全アングルを順番に追加します。分割素材はファイルごとに分け、各項目に元のラベルとノートを含めます。'
              : '') +
            (plan.shifted
              ? '\n分割映像の ' +
                plan.shifted +
                ' 件は、確認した撮影日時に基づき各ファイルの先頭を0秒にして保存します。'
              : ''),
        });
        if (response !== 1) return 'cancelled';
        if (!current() || !destinationCurrent()) return 'unavailable';
        await plan.verify();
        if (!current() || !destinationCurrent()) return 'unavailable';
        return (await deliverItemsToPlaylistWindow(
          plan.items,
          context.session.mainWindow,
          async () => {
            await plan.verify();
            return current();
          },
        ))
          ? 'sent'
          : 'unavailable';
      } catch {
        return 'unavailable';
      } finally {
        busy.delete(sender);
      }
    },
  );
}
