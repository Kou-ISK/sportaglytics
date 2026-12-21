import { resolveRecordingLayout } from '../domain/nativeRecordingEdges';
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  token: string;
  view: string;
  revision: number;
  hidden: boolean;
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
  occupied: React.RefObject<string | null>,
  choices?: import('../../../../../types/ipc/codingPanelWindow').CodingPanelWindowSyncPayload['destinations'],
) {
  const port = useRef<WriterPort | null>(null);
  const [document, setDocument] = useState<WriterSession>();
  const [pending, setPending] = useState(false);
  const session = document?.revision === revision ? document : undefined;
  const request = useRef(0);
  useLayoutEffect(() => {
    occupied.current = null;
    setDocument(undefined);
    setPending(false);
    return () => {
      request.current++;
    };
  }, [occupied, revision]);
  useLayoutEffect(
    () => () => {
      request.current++;
    },
    [documentId, path, editable],
  );

  const open = useCallback(
    async (target?: { name: string; lease: string }) => {
      if (
        target &&
        (!choices ||
          choices.lease !== target.lease ||
          !choices.names.includes(target.name))
      )
        return;
      if (!editable || !documentId) return;
      if (session) {
        if (session.hidden) {
          warn(null);
          setDocument({ ...session, hidden: false, view: crypto.randomUUID() });
        }
        return;
      }
      const attempt = ++request.current;
      const file = await chooseRuntimeCodeWindowFile(path ?? undefined);
      if (!file || attempt !== request.current) return;
      const projected = resolveRecordingLayout(file.layout);
      if (
        file.filePath === primary.current ||
        !projected.layout?.buttons.some(
          (b) => b.type === 'action' && !projected.unavailable.has(b.id),
        )
      ) {
        warn('コードボタンのある別のコードウィンドウを選んでください。');
        return;
      }
      occupied.current = file.filePath;
      setDocument({
        file,
        revision,
        token: crypto.randomUUID(),
        view: crypto.randomUUID(),
        hidden: false,
        target: target?.name === choices?.active ? undefined : target?.name,
      });
      warn(null);
    },
    [
      documentId,
      editable,
      path,
      revision,
      session,
      warn,
      primary,
      occupied,
      choices,
    ],
  );

  function route(command: CodingPanelWindowCommand): boolean {
    if (command.type === 'open-writer') {
      if (command.documentId === documentId) void open(command.target);
      return true;
    }
    if (command.type === 'writer-reader') {
      if (
        session &&
        !session.hidden &&
        session.view === command.view &&
        (editable || command.input.type !== 'linked-label')
      )
        port.current?.receive(command.input);
      return true;
    }
    if (command.type !== 'writer-closed' && command.type !== 'writer-input')
      return false;
    if (!session || session.hidden || session.view !== command.view)
      return true;
    if (command.type === 'writer-closed') {
      if (port.current?.recording()) {
        setPending(true);
        setDocument({ ...session, hidden: true });
        warn(
          '追加の記録窓で記録が続いています。記録窓に戻って確定または取り消してください。',
        );
      } else {
        occupied.current = null;
        setDocument(undefined);
        setPending(false);
      }
    } else if (
      command.input.type === 'request-sync' ||
      (editable && command.input.documentId === session.token)
    ) {
      port.current?.receive(command.input);
    }
    return true;
  }

  const otherWriter = useMemo(
    () =>
      session && {
        view: session.view,
        title: session.file.layout.name,
        target: session.target,
        pending,
        hidden: session.hidden,
      },
    [session, pending],
  );
  return { session, otherWriter, route, port, setPending };
}
