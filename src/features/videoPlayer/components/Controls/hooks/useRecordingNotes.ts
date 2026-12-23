import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type {
  CodeNoteRequest,
  PendingLiveNote,
} from '../../../../../types/ipc/codingPanelWindow';
import type {
  ActiveRecordingSession,
  useActiveRecordings,
} from './useActiveRecordings';
import type { EnhancedCodePanelProps } from '../EnhancedCodePanel.types';

type Entry = CodeNoteRequest & { commit?: (text: string) => boolean };
type Options = Pick<
  ReturnType<typeof useActiveRecordings>,
  'activeRecordingsRef' | 'setActiveRecordings'
> &
  Pick<EnhancedCodePanelProps, 'bindRecordingNote'> & {
    scope?: string;
    revision: number;
    setWarning: (message: string | null) => void;
  };

// Only the package owner knows the final ID (especially when recording merges).
// Renderers receive an opaque one-use ticket, never a writable timeline ID.
export function useRecordingNotes({
  scope,
  revision,
  activeRecordingsRef,
  setActiveRecordings,
  bindRecordingNote,
  setWarning,
}: Options) {
  const queue = useRef<Entry[]>([]);
  const [prompt, show] = useState<CodeNoteRequest>();
  const publish = useCallback((entries: Entry[]) => {
    queue.current = entries;
    const first = entries[0];
    show((current) =>
      current?.id === first?.id
        ? current
        : first && { id: first.id, name: first.name, when: first.when },
    );
  }, []);
  useLayoutEffect(() => {
    publish([]);
  }, [scope, revision, publish]);

  const onOpen = useCallback(
    (name: string, session: ActiveRecordingSession) => {
      if (!session.liveNote || !scope || session.source?.scope !== scope)
        return;
      if (session.notePrompt !== 'activation') return;
      publish([
        ...queue.current,
        { name, id: session.liveNote.id, when: 'activation' },
      ]);
    },
    [publish, scope],
  );

  const onClose = useCallback(
    (name: string, session: ActiveRecordingSession, instance?: string) => {
      if (!session.liveNote || !scope || session.source?.scope !== scope)
        return;
      const id = session.liveNote.id;
      const queued = queue.current.some((entry) => entry.id === id);
      if (!queued && session.notePrompt !== 'deactivation') return;
      const commit = instance ? bindRecordingNote?.(instance, name) : undefined;
      if (queued) {
        // A fixed interval can finish while the operator is composing. Keep
        // the editor and draft alive, transferring only the owner-side target.
        publish(
          commit
            ? queue.current.map((e) => (e.id === id ? { ...e, commit } : e))
            : queue.current.filter((e) => e.id !== id),
        );
      } else if (commit) {
        publish([...queue.current, { id, commit, name, when: 'deactivation' }]);
      }
    },
    [publish, scope, bindRecordingNote],
  );

  const answer = useCallback(
    (note: PendingLiveNote) => {
      const [entry, ...rest] = queue.current;
      if (!entry || entry.id !== note.id) return;
      publish(rest);
      if (!note.text.trim()) return;
      if (entry.commit) {
        if (!entry.commit(note.text))
          setWarning(
            'メモの対象が変更されたため追記できませんでした。タイムラインを確認してください。',
          );
        return;
      }
      const active = activeRecordingsRef.current;
      const current = active[entry.name];
      if (current?.liveNote?.id !== entry.id || current.source?.scope !== scope)
        return;
      setActiveRecordings({
        ...active,
        [entry.name]: {
          ...current,
          liveNote: { id: entry.id, text: note.text },
        },
      });
    },
    [activeRecordingsRef, publish, scope, setActiveRecordings, setWarning],
  );
  return { prompt, onOpen, onClose, answer };
}
