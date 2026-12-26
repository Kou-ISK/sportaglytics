import { inspectArchiveProfile } from './archiveProfile';
import { demand } from './binaryPropertyList';
import { field, openNativeEnvelope } from './nativeArchive';
export { MAX_CODE_WINDOW_BYTES } from './nativeArchive';
import {
  compileCodeWindowTextProgram,
  evaluateCodeWindowTextProgram,
} from '../../../src/shared/codeWindowScript/textProgram';
import type {
  ScriptResult,
  ScriptTextEffects,
} from '../../../src/shared/codeWindowScript/textProgram';

export interface InspectedButton {
  key: number;
  name: string;
  identifier?: string;
  kind: number;
  hasScript: boolean;
  textPreview?: ScriptResult<ScriptTextEffects>;
}
export interface InspectedLink {
  from: number;
  to: number;
  kind: number;
  unresolved: boolean;
}
export interface NameLine {
  from: number;
  line: number;
  id: string;
  target?: number;
  matches: number;
}
export interface Inspection {
  archiveProfile?: ReturnType<typeof inspectArchiveProfile>;
  buttons: InspectedButton[];
  links: InspectedLink[];
  references: NameLine[];
  duplicateIds: string[];
}

export function inspectSportscodeWindow(data: Buffer): Inspection {
  const envelope = openNativeEnvelope(data);
  const a = envelope.inner,
    p = a.plist;
  const ids = new Map<string, number[]>(),
    keys = new Set<number>();
  const sources = new Map<number, string>();
  let budget = 0;
  const references: NameLine[] = [];
  const buttons = a.group('m_codeButtons', 2048).map((key): InspectedButton => {
    demand(!keys.has(key), 'ボタンのオブジェクトが重複しています。');
    keys.add(key);
    const b = p.dict(a.object(key));
    const name = p.text(a.deref(field(b, 'm_primaryName')), 4096);
    const identifierRef = b.get('m_identifier');
    const identifier =
      identifierRef === undefined
        ? undefined
        : p.text(a.deref(identifierRef), 4096);
    budget += name.length + (identifier?.length ?? 0);
    if (identifier) {
      const group = ids.get(identifier) ?? [];
      group.push(key);
      ids.set(identifier, group);
    }
    const scriptData = b.get('m_scriptData');
    const scriptRef =
      scriptData === undefined
        ? undefined
        : p.dict(a.deref(scriptData)).get('script_code');
    const source =
      scriptRef === undefined ? '' : p.text(a.deref(scriptRef), 1_048_576);
    budget += source.length;
    demand(budget <= 4_194_304, '文字列の合計が上限を超えています。');
    if (source.length) sources.set(key, source);
    // Observe only literal, standalone assignments, not @ output or runtime effects.
    // Iterate by line without allocating an array of every line in the source.
    let line = 0;
    for (const m of source.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)) {
      line++;
      const match =
        /^[ \t]*\$[A-Z_][A-Z0-9_]*[ \t]*=[ \t]*(?:BUTTON[ \t]+NAME[ \t]+|#[ \t]*)"([^"\r\n]+)"[ \t]*(?:\r\n|\r|\n)?$/i.exec(
          m[0],
        );
      if (match) {
        demand(references.length < 10240, '名前参照が多すぎます。');
        references.push({ from: key, line, id: match[1], matches: 0 });
      }
    }
    return {
      key,
      name,
      identifier,
      kind: p.integer(field(b, 'm_codeButtonType')),
      hasScript: source.length > 0,
    };
  });
  // Evaluate against the original name snapshot only. Preserve ambiguity and
  // do not apply a rename even when another script references its button.
  const originalNames = buttons.map(({ identifier, name }) => ({
    identifier,
    name,
  }));
  for (const button of buttons) {
    const source = sources.get(button.key);
    if (source === undefined) continue;
    const program = compileCodeWindowTextProgram(source);
    button.textPreview = program.ok
      ? evaluateCodeWindowTextProgram(program.value, originalNames, button.name)
      : program;
  }
  for (const ref of references) {
    const group = ids.get(ref.id) ?? [];
    ref.matches = group.length;
    if (group.length === 1) ref.target = group[0];
  }
  const links = a.group('m_codeButtonLinks', 10240).map((key) => {
    const link = p.dict(a.object(key));
    const from = p.uid(field(link, 'm_fromButton')),
      to = p.uid(field(link, 'm_toButton'));
    a.object(from);
    a.object(to);
    return {
      from,
      to,
      kind: p.integer(a.deref(field(link, 'm_type'))),
      unresolved: !keys.has(from) || !keys.has(to),
    };
  });
  return {
    archiveProfile: inspectArchiveProfile(envelope),
    buttons,
    links,
    references,
    duplicateIds: [...ids].filter(([, v]) => v.length > 1).map(([k]) => k),
  };
}
