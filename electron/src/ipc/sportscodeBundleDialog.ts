import { app, dialog } from 'electron';
import {
  existingSportscodeWorkingSession,
  inspectXmlBundle,
  openSportscodeWorkingPackage,
  savedNativeWorkingPackage,
} from './sportscodeWorkingPackage';
import type { BrowserWindow } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { SportscodeBundleSelection } from '../../../src/shared/timeline/sportscodeImport';
import { listSportscodeBundleFiles } from './sportscodeBundle';
import {
  listNativeSportscodePackageTimelines,
  NativeSportscodeMediaMissing,
} from './sportscodeNativeProbe';
import {
  previewNativeSportscodePackage,
  readSportscodeXmlSource,
} from './sportscodeImportService';

export const selectSportscodeBundle = async (
  window: BrowserWindow,
  selected?: string,
): Promise<SportscodeBundleSelection | null> => {
  let root = selected;
  if (!root) {
    const picked = await dialog.showOpenDialog(window, {
      title: 'Sportscodeパッケージを選択',
      properties:
        process.platform === 'darwin'
          ? ['openFile', 'openDirectory']
          : ['openDirectory'],
    });
    if (picked.canceled || !picked.filePaths[0]) return null;
    root = picked.filePaths[0];
  }
  if (/\.scvideo$/i.test(root)) {
    const { root: packageRoot, names } =
      await listNativeSportscodePackageTimelines(root);
    let selectedTimeline = names[0];
    if (names.length > 1) {
      if (selected) {
        const workingPackagePath = await existingSportscodeWorkingSession(
          app.getPath('userData'),
          packageRoot,
        );
        if (workingPackagePath)
          return {
            workingPackagePath,
            name: path.basename(root).replace(/\.scvideo$/i, ''),
            xml: null,
            videoPath: '',
            videoDisplayName: '',
          };
      }
      const pickedTimeline = await dialog.showOpenDialog(window, {
        title: '読み込むSportscodeタイムラインを選択',
        defaultPath: packageRoot,
        properties: ['openFile', 'treatPackageAsDirectory'],
        filters: [
          { name: 'Sportscodeタイムライン', extensions: ['sctimeline'] },
        ],
      });
      if (pickedTimeline.canceled || !pickedTimeline.filePaths[0]) return null;
      const selectedPath = path.resolve(pickedTimeline.filePaths[0]);
      selectedTimeline = path.basename(selectedPath);
      if (
        !names.includes(selectedTimeline) ||
        (await fs.realpath(path.dirname(selectedPath))) !== packageRoot
      )
        throw new Error(
          '選択したパッケージ直下のタイムラインを指定してください。',
        );
    }
    let preview: Awaited<ReturnType<typeof previewNativeSportscodePackage>>;
    try {
      preview = await previewNativeSportscodePackage(
        packageRoot,
        selectedTimeline,
        Boolean(selected),
      );
    } catch (error) {
      if (!(error instanceof NativeSportscodeMediaMissing)) throw error;
      const { response } = await dialog.showMessageBox(window, {
        type: 'question',
        message: 'パッケージ内の映像が見つかりません。',
        detail:
          '指定した映像1本で、新しいコピーを作れます。タイムラインが複数ある場合は、次の画面で全件を保持するか選べます。元のアングル・同期・音声設定は含みません。',
        buttons: ['キャンセル', 'タイムラインと別の映像を使う'],
        defaultId: 0,
        cancelId: 0,
      });
      if (response !== 1) return null;
      return {
        name: path.basename(root).replace(/\.scvideo$/i, ''),
        xml: {
          ...(await readSportscodeXmlSource(
            path.join(packageRoot, selectedTimeline),
          )),
          ...(names.length > 1 ? { availableTimelines: names } : {}),
        },
        videoPath: '',
        videoDisplayName: '',
      };
    }
    const {
      snapshot,
      media,
      basename,
      videoPath,
      sourceAudioMuted,
      fingerprint,
    } = preview;
    let direct = Boolean(selected && media.length);
    if (direct && (preview.clock || sourceAudioMuted)) {
      const saved = await savedNativeWorkingPackage(
        app.getPath('userData'),
        packageRoot,
        preview,
        names,
      );
      if (saved)
        return {
          workingPackagePath: saved,
          name: path.basename(root).replace(/\.scvideo$/i, ''),
          xml: null,
          videoPath: '',
          videoDisplayName: '',
        };
    }
    if (direct && sourceAudioMuted) {
      const muted = snapshot.streams.filter(s => s.sourceAudioMuted);
      const { response } = await dialog.showMessageBox(window, {
        type: 'question',
        message: 'ミュート指定のある映像をどう開きますか？',
        detail: [
          '無音の作業コピーでは、次のアングルの音声トラックを除外します。再生・書き出し時もこの音声は使えません。原本と他のアングルの音声は変更しません。',
          ...muted.map(s => s.folder + '  ' + s.name),
        ].join('\n'),
        buttons: ['キャンセル', '対象を無音にして開く', ...(preview.clock ? [] : ['元の音声で取り込む…'])],
        defaultId: 0,
        cancelId: 0,
      });
      if (response === 2 && !preview.clock) direct = false;
      else if (response !== 1) return null;
    }
    if (preview.clock) {
      const { response } = await dialog.showMessageBox(window, {
        type: 'question',
        message: '分割映像を撮影日時で配置しますか？',
        detail: [
          '元のオフセットは解釈できません。各映像の QuickTime コンテンツ作成日時を撮影開始とみなし、空白を残して作業コピーを作ります。元ファイルと場面の時刻は変更しません。',
          '各カメラの時計が合っていて、先頭映像の開始がタイムラインの0秒である場合だけ続けてください。',
          '0秒 = ' + preview.clock.zeroUTC + '（UTC）',
          ...preview.clock.intervals,
        ].join('\n'),
        buttons: ['キャンセル', '日時で配置して開く'],
        defaultId: 0,
        cancelId: 0,
      });
      if (response !== 1) return null;
    }
    const workingPackagePath = direct
      ? await openSportscodeWorkingPackage(
          app.getPath('userData'),
          packageRoot,
          preview,
          names,
          sourceAudioMuted ? 'omit-muted-tracks' : undefined,
        )
      : undefined;
    return {
      ...(workingPackagePath ? { workingPackagePath } : {}),
      name: path.basename(root).replace(/\.scvideo$/i, ''),
      videoPath,
      videoDisplayName:
        media.length === 1 ? basename : `${media.length}アングルの映像`,
      xml: null,
      native: {
        source: root,
        fingerprint,
        timelineName: path.basename(snapshot.timelinePath),
        ...(names.length > 1 ? { availableTimelines: names } : {}),
        rows: snapshot.document.rows.length,
        clips: snapshot.document.instances.length,
        ...(sourceAudioMuted
          ? {
              mutedAngleNames: media
                .filter((angle) => angle.sourceAudioMuted)
                .map((angle) => angle.name),
            }
          : {}),
        ...(sourceAudioMuted ? { sourceAudioMuted: true } : {}),
      },
    };
  }
  const bundleRoot = root;
  const { xml, movies } = await listSportscodeBundleFiles(bundleRoot);
  // Preserve the existing explicit picker for multiple or missing candidates.
  // Only a unique pair can enter the stricter direct-open inspection.
  if (selected && xml.length === 1 && movies.length === 1) {
    const preview = await inspectXmlBundle(app.getPath('userData'), root).catch(
      () => {
        throw new Error('PACKAGE_XML_BUNDLE_UNSUPPORTED');
      },
    );
    return {
      xmlRevision: preview.revision,
      name: path.basename(root).replace(/\.scpkg$/i, ''),
      xml: preview.timeline,
      videoPath: preview.videoPath,
      videoDisplayName: path.basename(preview.videoPath),
    };
  }
  const selectFile = async (
    files: string[],
    title: string,
    extensions: string[],
  ): Promise<string | null> => {
    if (files.length === 1) return files[0];
    const result = await dialog.showOpenDialog(window, {
      title,
      defaultPath: bundleRoot,
      properties: ['openFile', 'treatPackageAsDirectory'],
      filters: [{ name: title, extensions }],
    });
    if (result.canceled || !result.filePaths[0]) return null;
    const file = await fs.realpath(result.filePaths[0]);
    if (!files.includes(file))
      throw new Error('選択したパッケージ内の候補を選んでください。');
    return file;
  };
  const videoPath = movies.length
    ? await selectFile(movies, 'タイムラインに対応する連続映像を1本選択', [
        'mov',
        'mp4',
        'm4v',
        'webm',
      ])
    : '';
  if (movies.length && !videoPath) return null;
  const xmlPath = xml.length
    ? await selectFile(xml, '書き出したSportscode XMLを選択', ['xml'])
    : null;
  if (xml.length && !xmlPath) return null;
  return {
    name: path.basename(root).replace(/\.scpkg$/i, ''),
    videoPath: videoPath ?? '',
    videoDisplayName:
      videoPath && movies.length > 1
        ? `${path
            .relative(await fs.realpath(bundleRoot), videoPath)
            .split(path.sep)
            .join(
              '/',
            )}（候補${movies.length}本のうち、この1本のみ取り込みます）`
        : path.basename(videoPath ?? ''),
    xml: xmlPath ? await readSportscodeXmlSource(xmlPath) : null,
  };
};
