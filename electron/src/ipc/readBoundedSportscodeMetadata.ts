import fs from 'node:fs/promises';

export const readBoundedSportscodeMetadata = async (
  file: string,
  limit: number,
) => {
  const checked = await fs.lstat(file);
  if (!checked.isFile() || checked.isSymbolicLink() || checked.size > limit)
    throw new Error('Sportscodeのメタデータを安全に読み込めません。');
  const handle = await fs.open(file, 'r');
  try {
    const opened = await handle.stat();
    // Node 22.12 on Windows can return no device ID for lstat while fstat
    // has the volume ID. A nonzero matching inode, kind, size and mtime
    // remain mandatory in that case. See the Windows 2025 stat fixture.
    const deviceMatches =
      opened.dev === checked.dev ||
      (process.platform === 'win32' &&
        checked.dev === 0 &&
        opened.dev !== 0 &&
        checked.ino !== 0);
    if (
      !opened.isFile() ||
      opened.size !== checked.size ||
      !deviceMatches ||
      opened.ino !== checked.ino ||
      opened.mtimeMs !== checked.mtimeMs
    )
      throw new Error('Sportscodeのメタデータが変更されました。');
    const data = Buffer.alloc(opened.size + 1);
    let read = 0;
    while (read < data.length) {
      const { bytesRead } = await handle.read(
        data,
        read,
        data.length - read,
        read,
      );
      if (bytesRead === 0) break;
      read += bytesRead;
    }
    if (
      read !== opened.size ||
      (await handle.stat()).mtimeMs !== opened.mtimeMs
    )
      throw new Error('Sportscodeのメタデータが変更されました。');
    return data.subarray(0, read);
  } finally {
    await handle.close();
  }
};
