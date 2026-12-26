import {bindDirect,presentDirect} from '../domain/nativeLinks/direct';
import { MAX_EXTRA_WRITERS } from '../../../../../types/ipc/codingPanelWindow';
import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import {
  createRef,
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type {
  CodingPanelWindowCommand,
  WriterInput,
} from '../../../../../types/ipc/codingPanelWindow';
import {
  chooseRuntimeCodeWindowFile,
  type RuntimeCodeWindowFile,
} from '../gateways/codeWindowRuntimeFileGateway';

export interface WriterSession {
  file: RuntimeCodeWindowFile;
  binding: {
    dirty: boolean;
    revision: number;
    protectedFiles: () => string[];
    saved: (file: RuntimeCodeWindowFile) => void;
  };
  token: string;
  view: string;
  revision: number;
  hidden: boolean;
  pending: boolean;
  port: React.RefObject<WriterPort | null>;
  target?: string;
}

export interface WriterPort {
  recording: () => boolean;
  receive: (
    input:
      | WriterInput
      | Extract<CodingPanelWindowCommand, { type: 'writer-reader' }>['input'],
  ) => void;
}

/** The view can close while the recording still belongs to the package.
 * Reopening attaches a new sender to the same in-memory document. */
export function useAdditionalWriter(
  revision: number,
  editable: boolean,
  documentId: string | undefined,
  path: string | null,
  warn: (message: string | null) => void,
  primary: React.RefObject<string | null>,
  occupied: React.RefObject<Set<string>>,
  choices?: import('../../../../../types/ipc/codingPanelWindow').CodingPanelWindowSyncPayload['destinations'],
) {
  const [documents, setDocuments] = useState<WriterSession[]>([]);
  const sessions = useMemo(
    () => documents.filter((s) => s.revision === revision),
    [documents, revision],
  );
  const request = useRef(0);
  const retiredSession = useRef(revision);
  const retired = useRef(new Set<string>());
  useLayoutEffect(() => {
    retired.current.clear();
  }, [sessions]);
  useLayoutEffect(() => {
    retiredSession.current = revision;
    occupied.current.clear();
    setDocuments([]);
    return () => {
      request.current++;
    };
  }, [occupied, revision]);
  useLayoutEffect(
    () => () => {
      request.current++;
    },
    [documentId, path, editable, choices?.lease],
  );
  const setPending = useCallback((token: string, pending: boolean) => {
    setDocuments((previous) =>
      previous.some((s) => s.token === token && s.pending !== pending)
        ? previous.map((s) => (s.token === token ? { ...s, pending } : s))
        : previous,
    );
  }, []);

  const open = async (
    command: Extract<CodingPanelWindowCommand, { type: 'open-writer' }>,
  ) => {
    if (!editable || !documentId || command.documentId !== documentId) return;
    const { target, resume } = command;
    if (resume) {
      // Only the requested hidden document can acquire a fresh sender. A
      // stale resume must never open a picker or rebind a different writer.
      const session = sessions.find((s) => s.view === resume);
      if (!session?.hidden) return;
      const view = crypto.randomUUID();
      setDocuments((list) =>
        list.map((s) =>
          s.view === resume && s.hidden ? { ...s, hidden: false, view } : s,
        ),
      );
      warn(null);
      return;
    }
    if (
      target &&
      (!choices ||
        choices.lease !== target.lease ||
        !choices.names.includes(target.name))
    )
      return;
    if (occupied.current.size >= MAX_EXTRA_WRITERS) return;
    if (
      target &&
      target.name !== choices?.active &&
      sessions.some((s) => s.target === target.name)
    ) {
      warn('この非表示タイムラインにはすでに記録窓があります。');
      return;
    }
    const attempt = ++request.current;
    const file = await chooseRuntimeCodeWindowFile(occupied.current.size
      ? [...(path ? [path] : []), ...occupied.current] : path ?? undefined);
    if (
      !file ||
      request.current !== attempt ||
      occupied.current.size >= MAX_EXTRA_WRITERS
    )
      return;
    if (
      file.filePath === primary.current ||
      occupied.current.has(file.filePath) ||
      (!resolveAvailableCode(file) && !file.layout.report)
    ) {
      warn(
        'コードボタンまたは Report のある別のコードウィンドウを選んでください。',
      );
      return;
    }
    occupied.current.add(file.filePath);
    const token = crypto.randomUUID();
    let pathInUse = file.filePath;
    const next: WriterSession = {
      file,
      binding: {
        dirty: false,
        revision: 0,
        protectedFiles: () =>
          [
            ...occupied.current,
            ...(primary.current ? [primary.current] : []),
          ].filter((p) => p !== pathInUse),
        saved(updated) {
          if (
            !occupied.current.has(pathInUse) ||
            retiredSession.current !== revision
          )
            return;
          occupied.current.delete(pathInUse);
          pathInUse = updated.filePath;
          occupied.current.add(pathInUse);
          setDocuments((list) =>
            list.map((item) =>
              item.token === token ? { ...item, file: updated } : item,
            ),
          );
        },
      },
      revision,
      token,
      view: crypto.randomUUID(),
      pending: false,
      hidden: false,
      port: createRef<WriterPort>(),
      target: target?.name === choices?.active ? undefined : target?.name,
    };
    setDocuments((list) => [...list, next]);
    warn(null);
  };

  function route(command: CodingPanelWindowCommand): boolean {
    if (command.type === 'open-writer') {
      void open(command);
      return true;
    }
    if (
      command.type !== 'writer-closed' &&
      command.type !== 'writer-input' &&
      command.type !== 'writer-reader'
    )
      return false;
    const session = sessions.find((s) => s.view === command.view && !s.hidden);
    if (!session || retired.current.has(command.view)) return true;
    const port = session.port.current;
    if (command.type === 'writer-reader') {
      if (editable || command.input.type !== 'linked-label')
        port?.receive(command.input);
    } else if (command.type === 'writer-closed') {
      retired.current.add(command.view);
      const pending = !!port?.recording();
      if (pending || session.binding.dirty) {
        setDocuments((list) =>
          list.map((s) =>
            s.view === command.view ? { ...s, hidden: true, pending } : s,
          ),
        );
        warn(
          !pending
            ? '追加窓に未保存の編集があります。記録窓に戻って保存してください。'
            : '追加の記録窓で記録が続いています。記録窓に戻って確定または取り消してください。',
        );
      } else {
        occupied.current.delete(session.file.filePath);
        setDocuments((list) => list.filter((s) => s.view !== command.view));
      }
    } else if (
      command.input.type === 'request-sync' ||
      (editable && command.input.documentId === session.token)
    ) {
      port?.receive(command.input);
    }
    return true;
  }
  const writers = useMemo(
    () =>
      sessions.length
        ? sessions.map(({ file, view, target, pending, hidden }) => ({
            view,
            title: file.layout.name,
            target,
            pending,
            hidden,
          }))
        : undefined,
    [sessions],
  );
  return { sessions, writers, route, setPending };
}

function resolveAvailableCode(file: RuntimeCodeWindowFile): boolean {
  const model = presentDirect(resolveRecordingLayout(file.layout),
    bindDirect(file.verifiedFamily ? file.layout : undefined,file.layout),[],{});
  return Boolean(
    model.layout?.buttons.some(
      (b) => b.type === 'action' && !model.unavailable.has(b.id),
    ),
  );
}
