// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import {
  readVideoMetadataPackageName,
  setVideoWindowTitle,
} from '../gateways/videoMetadataGateway';
import { useVideoMetadataSync } from './useVideoMetadataSync';

vi.mock('../gateways/videoMetadataGateway', () => ({
  readVideoMetadataPackageName: vi.fn(),
  saveVideoMetadataSyncData: vi.fn(),
  setVideoWindowTitle: vi.fn(),
}));

beforeEach(() => vi.resetAllMocks());

it('uses the package file name until metadata resolves and ignores late prior names', async () => {
  const previous = Promise.withResolvers<string | null>();
  const current = Promise.withResolvers<string | null>();
  vi.mocked(readVideoMetadataPackageName)
    .mockReturnValueOnce(previous.promise)
    .mockReturnValueOnce(current.promise);

  const { rerender } = renderHook(
    (metaDataConfigFilePath: string) =>
      useVideoMetadataSync({ metaDataConfigFilePath, syncData: undefined }),
    { initialProps: '/games/古い.stpkg/.metadata/config.json' },
  );
  expect(setVideoWindowTitle).toHaveBeenLastCalledWith('古い');
  rerender('C:\\games\\新しい.stpkg\\.metadata\\config.json');
  expect(setVideoWindowTitle).toHaveBeenLastCalledWith('新しい');
  await act(async () => previous.resolve('古いメタデータ'));
  expect(setVideoWindowTitle).toHaveBeenLastCalledWith('新しい');
  await act(async () => current.resolve('試合名'));
  expect(setVideoWindowTitle).toHaveBeenLastCalledWith('試合名');
  rerender('');
  expect(setVideoWindowTitle).toHaveBeenLastCalledWith('');
});
