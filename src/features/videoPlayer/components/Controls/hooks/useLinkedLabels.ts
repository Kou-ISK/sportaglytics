import { compatibleLabelPair, canSendLabelState } from '../../../../../types/settings/linkedLabelPair';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { LinkedLabelDocument } from '../../../../../types/ipc/codingPanelWindow';
import type { CodeWindowLayout } from '../../../../../types/settings/coreTypes';
import { chooseRuntimeCodeWindowFile } from '../gateways/codeWindowRuntimeFileGateway';

export function useLinkedLabels(
  writer: CodeWindowLayout | null,
  scope: string | undefined,
  revision: number,
  path: string | null,
  warn: (message: string | null) => void,
  otherOpenFiles: () => string[],
) {
  const [document, setDocument] = useState<LinkedLabelDocument>();
  const request = useRef(0);
  const current = useRef<LinkedLabelDocument | undefined>(undefined);
  const close = useCallback((token?: string) => {
    if (token && current.current?.token !== token) return;
    request.current++;
    current.current = undefined;
    setDocument(undefined);
  }, []);
  useLayoutEffect(() => {
    close();
    return () => {
      request.current++;
      current.current = undefined;
    };
  }, [writer, scope, revision, path, close]);
  const open = useCallback(async () => {
    if (!writer || !canSendLabelState(writer) || !scope || !path) return;
    const id = ++request.current;
    const other = otherOpenFiles();
    const file = await chooseRuntimeCodeWindowFile(other.length ? [path, ...other] : path);
    if (!file || id !== request.current) return;
    if (
      !compatibleLabelPair(writer,file.layout) ||
      path === file.filePath ||
      !writer.name.trim() ||
      file.layout.name === writer.name
    ) {
      warn(
        writer.nativeDraft?'異なる名前の Sportscode 由来のコードウィンドウを選択してください。':
        '別名の STCW を選択してください。リンクのないラベルだけの文書が使えます。',
      );
      return;
    }
    const next = { token: crypto.randomUUID(), layout: file.layout };
    current.current = next;
    setDocument(next);
    warn(null);
  }, [path, writer, scope, warn, otherOpenFiles]);
  return { document, current, open, close };
}
