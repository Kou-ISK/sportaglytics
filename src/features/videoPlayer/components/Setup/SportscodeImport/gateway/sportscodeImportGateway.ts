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
  api().selectSportscodeBundle(selected);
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
