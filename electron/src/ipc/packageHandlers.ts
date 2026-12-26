import { reportFolder } from './reportFolder';
import {readReportPackages} from './reportPackage';
import { app, dialog } from 'electron';
import { openXmlWorkingPackage } from './sportscodeWorkingPackage';
import path from 'node:path';
import { selectSportscodeBundle } from './sportscodeBundleDialog';
import { registerPackageOpenHandlers } from './packageOpenHandlers';
import { readMediaFrameWindow } from './mediaFrameService';
import { readMediaTimeline } from './mediaTimelineSource';
import { createPackage } from './packageCreationService';
import { applyClipTimeline } from './packageClipTimelineService';
import {
  isNonEmptyString,
  isPackageAnglePayloadArray,
  isPlainObject,
} from './ipcPayloadGuards';
import { registerHandleWithAliases } from './registerHandleWithAliases';
import { getValidatedEventSenderWindow } from './windowSenderGuards';
import {
  importSportscodePackage,
  importNativeSportscodePackage,
  isNativeSportscodeImportRequest,
  isSportscodeImportRequest,
  readSportscodeXmlSource,
} from './sportscodeImportService';

let isRegistered = false;

export const registerPackageHandlers = (): void => {
  if (isRegistered) {
    return;
  }
  isRegistered = true;
  registerPackageOpenHandlers();
  registerHandleWithAliases('report:choose-packages',[],async(event,...args)=>{
    const owner=getValidatedEventSenderWindow(event);
    const folder = args.length === 1 && args[0] === 'folder';
    if(!owner||(args.length && !folder)||new URL(event.sender.getURL()).hash!=='#/coding-panel') throw Error('Invalid report request');
    const selection=await dialog.showOpenDialog(owner,{
      title:folder ? '直下の全試合を読み取り専用で参照（最大16件・ドットで始まる名前を除く）' : 'Report 用の試合を選択（読み取り専用）',
      properties:folder ? ['openDirectory'] : process.platform==='darwin'?['openFile','openDirectory','multiSelections']:['openDirectory','multiSelections'],
    });
    if(selection.canceled)return [];
    try{
      return await readReportPackages(folder ? await reportFolder(selection.filePaths) : selection.filePaths, async (title, clock) => {
        const {response} = await dialog.showMessageBox(owner, {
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
      });
    }
    catch{throw Error('Invalid report package selection');}
  });

  registerHandleWithAliases(
    'sportscode:select-bundle',
    [],
    async (event, selected: unknown, direct?: unknown) => {
      const owner = getValidatedEventSenderWindow(event);
      if (!owner) throw new Error('Invalid Sportscode package sender');
      if (
        selected !== undefined &&
        (!isNonEmptyString(selected) ||
          selected.length > 32768 ||
          selected.includes('\0') ||
          !path.isAbsolute(selected) ||
          !/\.(?:scpkg|scvideo)$/i.test(selected))
      )
        throw new Error('Invalid Sportscode package selection');
      if (direct !== undefined) {
        if (!selected || !/\.scpkg$/i.test(selected) || !isPlainObject(direct) ||
            typeof direct.revision !== 'string' || direct.sessionStart !== null)
          throw new Error('Invalid XML working copy selection');
        // The validated import service checks the document. All paths, offsets
        // and the revision are derived again by the main process.
        const workingPackagePath = await openXmlWorkingPackage(
          app.getPath('userData'), selected, { revision: direct.revision, document: direct.document, sessionStart: null },
        );
        return { workingPackagePath, name: path.basename(selected), xml: null,
          videoPath: '', videoDisplayName: '' };
      }
      return selectSportscodeBundle(owner, selected);
    },
  );
  registerHandleWithAliases(
    'sportscode:read-xml',
    [],
    async (event, source: unknown) => {
      if (!getValidatedEventSenderWindow(event) || !isNonEmptyString(source))
        throw new Error('Invalid Sportscode XML sender or source');
      return readSportscodeXmlSource(source);
    },
  );
  registerHandleWithAliases(
    'sportscode:import-package',
    [],
    async (event, request: unknown) => {
      if (
        !getValidatedEventSenderWindow(event) ||
        !isSportscodeImportRequest(request)
      )
        throw new Error('Invalid Sportscode import sender or payload');
      return importSportscodePackage(request);
    },
  );

  registerHandleWithAliases(
    'sportscode:import-native-package',
    [],
    async (event, request: unknown) => {
      if (
        !getValidatedEventSenderWindow(event) ||
        !isNativeSportscodeImportRequest(request)
      )
        throw new Error('Invalid native Sportscode import sender or payload');
      return importNativeSportscodePackage(request);
    },
  );

  registerHandleWithAliases(
    'media:frame-window',
    [],
    async (event, source: unknown, time: unknown) => {
      if (!getValidatedEventSenderWindow(event))
        throw new Error('Invalid frame sender');
      if (
        typeof source !== 'string' ||
        source.length > 32768 ||
        typeof time !== 'number'
      )
        throw new Error('Invalid frame payload');
      return readMediaFrameWindow(source, time);
    },
  );

  registerHandleWithAliases(
    'media:resolve-timelines',
    [],
    async (event, sources: unknown) => {
      if (!getValidatedEventSenderWindow(event))
        throw new Error('Invalid media timeline sender');
      if (
        !Array.isArray(sources) ||
        sources.length > 8 ||
        !sources.every(
          (source) =>
            typeof source === 'string' &&
            source.length > 0 &&
            source.length <= 32768,
        )
      )
        throw new Error('Invalid media timeline payload');
      return Promise.all(
        sources.map((source) => readMediaTimeline(source, true)),
      );
    },
  );

  registerHandleWithAliases(
    'package:create',
    ['create-package'],
    async (
      event,
      directoryName: unknown,
      packageName: unknown,
      angles: unknown,
      metaDataConfig: unknown,
    ) => {
      if (!getValidatedEventSenderWindow(event)) {
        throw new Error('Invalid package create sender');
      }
      if (
        !isNonEmptyString(directoryName) ||
        !isNonEmptyString(packageName) ||
        !isPackageAnglePayloadArray(angles) ||
        !isPlainObject(metaDataConfig)
      ) {
        throw new Error('Invalid package create payload');
      }

      return createPackage(directoryName, packageName, angles, metaDataConfig);
    },
  );

  registerHandleWithAliases(
    'package:apply-clip-timeline',
    [],
    async (
      event,
      configPath: unknown,
      placements: unknown,
      angleOffsets: unknown,
    ) => {
      if (!getValidatedEventSenderWindow(event)) {
        throw new Error('Invalid clip timeline sender');
      }
      if (
        !isNonEmptyString(configPath) ||
        !Array.isArray(placements) ||
        placements.length === 0 ||
        placements.length > 128 ||
        !placements.every(
          (placement) =>
            isPlainObject(placement) &&
            isNonEmptyString(placement.clipId) &&
            typeof placement.timelineStartSeconds === 'number' &&
            Number.isFinite(placement.timelineStartSeconds) &&
            placement.timelineStartSeconds >= 0 &&
            placement.timelineStartSeconds <= 86_400 &&
            (placement.durationSeconds === undefined ||
              (typeof placement.durationSeconds === 'number' &&
                Number.isFinite(placement.durationSeconds) &&
                placement.durationSeconds > 0 &&
                placement.durationSeconds <= 86_400 &&
                placement.timelineStartSeconds + placement.durationSeconds <=
                  86_400)),
        )
      ) {
        throw new Error('Invalid clip timeline payload');
      }

      if (
        angleOffsets !== undefined &&
        (!Array.isArray(angleOffsets) ||
          angleOffsets.length < 1 ||
          angleOffsets.length > 8 ||
          angleOffsets[0] !== 0 ||
          !angleOffsets.every(
            (value) =>
              typeof value === 'number' &&
              Number.isFinite(value) &&
              Math.abs(value) <= 86_400,
          ))
      )
        throw new Error('Invalid angle offsets');
      return applyClipTimeline(configPath, placements, angleOffsets);
    },
  );
};
