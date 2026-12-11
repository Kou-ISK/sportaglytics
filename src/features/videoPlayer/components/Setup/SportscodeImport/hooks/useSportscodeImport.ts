import { convertSportscodeNativeTimeline } from '../../../../../../shared/timeline/sportscodeNativeTimeline';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  NativeSportscodeSelection,
  SportscodeXmlSource,
  SportscodeBundleSelection,
} from '../../../../../../shared/timeline/sportscodeImport';
import type { PackageLoadResult } from '../../VideoPathSelector/types';
import {
  selectPackageDirectory,
  selectVideoFile,
} from '../../VideoPathSelector/gateway/packageGateway';
import { buildPackageLoadResult } from '../../VideoPathSelector/utils/packageCreationMappers';
import {
  createNativeSportscodeProject,
  createSportscodeProject,
  pickSportscodeBundle,
  selectSportscodeXml,
} from '../gateway/sportscodeImportGateway';
import { parseSportscodeXml } from '../domain/parseSportscodeXml';
import { parseSportscodeLegacyTimeline } from '../domain/parseSportscodeLegacyTimeline';
import type { SportscodeImportViewProps } from '../SportscodeImportView';

const importErrorMessage = (failure: unknown, fallback: string): string => {
  if (!(failure instanceof Error)) return fallback;
  // Electron prepends its IPC channel name to rejections. Keep the cause that
  // helps the user correct their input, rather than exposing that transport.
  return (
    failure.message.replace(
      /^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/,
      '',
    ) || fallback
  );
};

export const useSportscodeImport = ({
  open,
  initialBundle,
  onClose,
  onImported,
}: {
  open: boolean;
  initialBundle?: SportscodeBundleSelection | null;
  onClose: () => void;
  onImported: (value: PackageLoadResult) => void;
}): SportscodeImportViewProps => {
  const operation = useRef(false);
  const [source, setSource] = useState<SportscodeXmlSource | null>(null);
  const [native, setNative] = useState<NativeSportscodeSelection | null>(null);
  const [video, setVideo] = useState({ path: '', displayName: '' });
  const [name, setName] = useState('');
  const [offset, setOffset] = useState('0');
  const [confirmed, setConfirmed] = useState(false);
  const [retainTimelines, setRetainTimelines] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    setSource(initialBundle?.xml ?? null);
    setRetainTimelines(false);
    setNative(initialBundle?.native ?? null);
    setVideo({
      path: initialBundle?.videoPath ?? '',
      displayName: initialBundle?.videoDisplayName ?? '',
    });
    setName(initialBundle?.name ?? '');
    setOffset('0');
    setConfirmed(false);
    setBusy(false);
    setError('');
  }, [open, initialBundle]);
  const parsed = useMemo(() => {
    if (!source) return { result: null, error: '' };
    try {
      if (source.format === 'native-sctimeline') {
        return {
          result: {
            document: convertSportscodeNativeTimeline(source.text),
            sessionStart: null,
            warnings: [],
          },
          error: '',
        };
      }
      if (source.format === 'legacy-tlcodes') {
        const legacy = parseSportscodeLegacyTimeline(source.text);
        return {
          result: { ...legacy, sessionStart: null },
          error: '',
          legacyDuration: legacy.reportedDurationSeconds,
        };
      }
      if (!offset.trim()) throw new Error('秒数補正を入力してください。');
      return {
        result: parseSportscodeXml(source.text, Number(offset)),
        error: '',
      };
    } catch (failure) {
      return {
        result: null,
        error: importErrorMessage(failure, 'XMLを読み込めません。'),
      };
    }
  }, [source, offset]);
  const pickXml = useCallback(async (): Promise<void> => {
    try {
      const next = await selectSportscodeXml();
      if (!next) return;
      setSource(next);
      setNative(null);
      setRetainTimelines(false);
      setOffset('0');
      if (next.format) setVideo({ path: '', displayName: '' });
      setConfirmed(false);
      setError('');
      setName(
        next.path
          .split(/[\\/]/)
          .pop()
          ?.replace(/\.(?:xml|tlcodes|sctimeline)$/i, '') ?? 'Imported project',
      );
    } catch (failure) {
      setConfirmed(false);
      setError(importErrorMessage(failure, 'タイムラインを選択できません。'));
    }
  }, []);
  const pickVideo = useCallback(async (): Promise<void> => {
    try {
      const next = await selectVideoFile();
      if (next) {
        setVideo({
          path: next,
          displayName: next.split(/[\\/]/).pop() ?? next,
        });
        setConfirmed(false);
        setError('');
      }
    } catch (failure) {
      setError(importErrorMessage(failure, '映像を選択できません。'));
    }
  }, []);
  const pickBundle = useCallback(async (): Promise<void> => {
    if (operation.current) return;
    operation.current = true;
    setBusy(true);
    try {
      const bundle = await pickSportscodeBundle();
      if (!bundle) return;
      setSource(bundle.xml);
      setRetainTimelines(false);
      setNative(bundle.native ?? null);
      setVideo({
        path: bundle.videoPath,
        displayName: bundle.videoDisplayName,
      });
      setName(bundle.name);
      setOffset('0');
      setConfirmed(false);
      setError('');
    } catch (failure) {
      setSource(null);
      setNative(null);
      setVideo({ path: '', displayName: '' });
      setName('');
      setConfirmed(false);
      setError(importErrorMessage(failure, 'パッケージを選択できません。'));
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }, []);
  const canImport = Boolean(
    (native || (source && parsed.result)) &&
    video.path &&
    name.trim() &&
    confirmed &&
    !busy,
  );
  const importProject = useCallback(async (): Promise<void> => {
    if (
      !canImport ||
      (!native && (!source || !parsed.result)) ||
      operation.current
    )
      return;
    operation.current = true;
    setBusy(true);
    try {
      const directory = await selectPackageDirectory();
      if (!directory) return;
      setBusy(true);
      setError('');
      const result = native
        ? await createNativeSportscodeProject({
            source: native.source,
            expectedFingerprint: native.fingerprint,
            timelineName: native.timelineName,
            ...(retainTimelines && native.availableTimelines
              ? { retainTimelines: native.availableTimelines }
              : {}),
            ...(native.sourceAudioMuted && confirmed
              ? { acceptOriginalAudio: true }
              : {}),
            directory,
            packageName: name.trim(),
          })
        : source && parsed.result
          ? await createSportscodeProject({
              xmlPath: source.path,
              xmlSha256: source.sha256,
              ...(retainTimelines && source.availableTimelines
                ? { retainTimelines: source.availableTimelines }
                : {}),
              videoPath: video.path,
              directory,
              packageName: name.trim(),
              offsetSeconds: source.format ? 0 : Number(offset),
              ...(parsed.legacyDuration !== undefined
                ? { legacyTimelineDurationSeconds: parsed.legacyDuration }
                : {}),
              document: parsed.result.document,
              sessionStart: parsed.result.sessionStart,
              warnings: parsed.result.warnings,
            })
          : null;
      if (!result) return;
      onImported(buildPackageLoadResult(result));
      onClose();
    } catch (failure) {
      setError(
        importErrorMessage(failure, 'プロジェクトの作成に失敗しました。'),
      );
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }, [
    canImport,
    confirmed,
    native,
    source,
    parsed.result,
    parsed.legacyDuration,
    retainTimelines,
    video,
    name,
    offset,
    onImported,
    onClose,
  ]);
  return {
    open,
    busy,
    error: error || parsed.error,
    xmlName: source?.path.split(/[\\/]/).pop() ?? '',
    videoName: video.displayName,
    name,
    offset,
    fixedTimelineTimes: Boolean(source?.format),
    legacyDuration: parsed.legacyDuration,
    confirmed,
    preview: parsed.result,
    native,
    availableTimelines:
      native?.availableTimelines ?? source?.availableTimelines,
    canImport,
    onSelectBundle: () => void pickBundle(),
    onSelectXml: () => void pickXml(),
    onSelectVideo: () => void pickVideo(),
    onNameChange: setName,
    onOffsetChange: (value) => {
      setOffset(value);
      setConfirmed(false);
      setError('');
    },
    retainTimelines,
    onRetainTimelinesChange: (value) => {
      setRetainTimelines(value);
      setConfirmed(false);
    },
    onConfirm: setConfirmed,
    onImport: () => void importProject(),
    onClose: () => {
      if (!busy) onClose();
    },
  };
};
