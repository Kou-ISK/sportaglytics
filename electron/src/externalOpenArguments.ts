import { extname } from 'node:path';

const packageExtensions = new Set(['.stpkg', '.scpkg', '.scvideo']);
const documentExtensions = new Set([
  ...packageExtensions,
  '.stpl',
  '.stcw',
  '.cwcode2sc',
  '.stad',
  '.json',
]);

export const isExternalPackagePath = (filePath: string): boolean => {
  const extension = extname(filePath).toLowerCase();
  return !extension || packageExtensions.has(extension);
};

export const getExternalOpenArguments = (args: readonly string[]): string[] =>
  args.filter(
    (arg) =>
      !arg.startsWith('-') &&
      documentExtensions.has(extname(arg).toLowerCase()),
  );
