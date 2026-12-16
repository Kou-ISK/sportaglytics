import { parseDirectXmlTimeline } from '../domain/parseSportscodeXml';
import type { PackageDatas } from '../../../../../../renderer';
import type {
  NativeSportscodeImportRequest,
  SportscodeImportRequest,
  SportscodeBundleSelection,
  SportscodeXmlSource,
} from '../../../../../../shared/timeline/sportscodeImport';

const api = (): NonNullable<Window['electronAPI']> => {
  if (!window.electronAPI)
    throw new Error('Electronアプリ内で読み込んでください。');
  return window.electronAPI;
};
export const pickSportscodeBundle = (
  selected?: string,
): Promise<SportscodeBundleSelection | null> =>
  api().selectSportscodeBundle(selected).then((bundle) => {
    if (!selected || !bundle?.xmlRevision) return bundle;
    if (!bundle.xml) throw new Error('PACKAGE_XML_BUNDLE_UNSUPPORTED');
    let document;
    try {
      document = parseDirectXmlTimeline(bundle.xml.text);
    } catch (error) {
      // Session alignment or a lossy-field warning needs the existing preview
      // and explicit confirmation. Never auto-create a project on this path.
      if (error instanceof Error && error.message === 'PACKAGE_XML_BUNDLE_UNSUPPORTED')
        return bundle;
      throw error;
    }
    return api().selectSportscodeBundle(selected, {
      revision: bundle.xmlRevision,
      document,
      sessionStart: null,
    });
  });
export const selectSportscodeXml =
  async (): Promise<SportscodeXmlSource | null> => {
    const file = await api().openFileDialog([
      {
        name: 'Sportscode XML / TLCodes / SCTimeline',
        extensions: ['xml', 'tlcodes', 'sctimeline'],
      },
    ]);
    return file ? api().readSportscodeXml(file) : null;
  };
export const createSportscodeProject = async (
  request: SportscodeImportRequest,
): Promise<PackageDatas> => api().importSportscodePackage(request);
export const createNativeSportscodeProject = async (
  request: NativeSportscodeImportRequest,
): Promise<PackageDatas> => api().importNativeSportscodePackage(request);
