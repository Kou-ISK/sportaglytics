import { isWithinPackageJsonSizeLimit } from '../packageJsonLimits';

const appleProlog =
  /^\s*(?:<\?xml version="1\.0" encoding="UTF-8"\?>\s*)?(?:<!DOCTYPE plist PUBLIC "-\/\/Apple\/\/DTD PLIST 1\.0\/\/EN" "http:\/\/www\.apple\.com\/DTDs\/PropertyList-1\.0\.dtd">\s*)?/;

/** Remove the literal Apple header without resolving it or allowing any other declaration. */
export const stripSportscodeLegacyTimelineProlog = (input: string): string => {
  if (!isWithinPackageJsonSizeLimit(input))
    throw new Error(
      '旧Sportscodeタイムラインを読み込めません（ファイルサイズ）。',
    );
  const body = input.replace(appleProlog, '');
  if (/<\s*[!?]/.test(body))
    throw new Error(
      '旧Sportscodeタイムラインを読み込めません（未対応のXML宣言）。',
    );
  if (!/^<plist\s+version="1\.0"\s*>[\s\S]*<\/plist>\s*$/.test(body))
    throw new Error(
      '旧Sportscodeタイムラインを読み込めません（XML plist形式）。',
    );
  return body;
};
