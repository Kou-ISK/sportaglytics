/** A pure, deliberately limited text-language core. It has no UI, scheduler,
 * timeline, filesystem or JavaScript execution capability. */
type Atom =
  | { kind: 'literal'; value: string }
  | { kind: 'variable'; name: string }
  | { kind: 'this-button' }
  | { kind: 'button-name'; id: string };

type Statement = {
  line: number;
  value: Atom[];
} & (
  | { kind: 'assign'; name: string }
  | { kind: 'rename' | 'renameGroup' | 'show' }
);

export type ScriptResult<T> =
  | { ok: true; value: T }
  | {
      ok: false;
      issue: {
        line: number;
        identifier?: string;
        code:
          | 'limit'
          | 'syntax'
          | 'unsupported'
          | 'missing-id'
          | 'ambiguous-id'
          | 'undefined-variable';
      };
    };

type Token =
  | { kind: 'string' | 'word' | 'variable'; text: string }
  | { kind: '#' | '+' | '=' };

const MAX_SOURCE = 16_384;
const MAX_LINES = 128;
const MAX_TERMS = 32;
const MAX_VALUE = 4_096;

const failure = (
  line: number,
  code: Extract<ScriptResult<never>, { ok: false }>['issue']['code'],
  identifier?: string,
): ScriptResult<never> => ({
  ok: false,
  issue: identifier === undefined ? { line, code } : { line, code, identifier },
});

const tokenize = (text: string, line: number): ScriptResult<Token[]> => {
  const tokens: Token[] = [];
  // Unknown words remain tokens so trailing unsupported syntax cannot be ignored.
  const lexer =
    /\s+|"([^"\r\n]*)"|'([^'\r\n]*)'|\$([A-Za-z0-9_]+)|([A-Za-z_]+)|([#=+])/gy;
  let from = 0;
  while (from < text.length) {
    const match = lexer.exec(text);
    if (!match) return failure(line, 'unsupported');
    from = lexer.lastIndex;
    const [, double, single, variable, word, punctuation] = match;
    if (double !== undefined || single !== undefined)
      tokens.push({ kind: 'string', text: double ?? single });
    else if (variable !== undefined)
      tokens.push({ kind: 'variable', text: variable });
    else if (word !== undefined)
      tokens.push({ kind: 'word', text: word.toLowerCase() });
    else if (punctuation === '#' || punctuation === '=' || punctuation === '+')
      tokens.push({ kind: punctuation });
    if (tokens.length > MAX_TERMS * 4 + 2) return failure(line, 'limit');
  }
  return { ok: true, value: tokens };
};

export const compileCodeWindowTextProgram = (
  source: string,
): ScriptResult<readonly Statement[]> => {
  if (source.length > MAX_SOURCE) return failure(1, 'limit');
  const lines = source.split(/\r\n|\n|\r/);
  if (lines.length > MAX_LINES) return failure(MAX_LINES + 1, 'limit');
  const statements: Statement[] = [];
  for (const [index, text] of lines.entries()) {
    const line = index + 1;
    if (text.trimStart().startsWith('//')) continue;
    const lexed = tokenize(text, line);
    if (!lexed.ok) return lexed;
    const [head, ...rest] = lexed.value;
    if (!head) continue;
    const { kind } = head;
    const name = 'text' in head ? head.text : undefined;
    const assignment = kind === 'variable' ? head.text : undefined;
    if (
      assignment === undefined &&
      !(kind === 'word' && (name === 'rename' || name === 'show'))
    )
      return failure(line, 'unsupported');
    let cursor = 0;
    const command = rest[0];
    const renameGroup =
      name === 'rename' && command?.kind === 'word' && command.text === 'group';
    if (renameGroup) cursor++;
    if (assignment?.toUpperCase() === 'THIS_BUTTON')
      return failure(line, 'unsupported');
    if (assignment !== undefined && rest[cursor++]?.kind !== '=')
      return failure(line, 'syntax');
    const value: Atom[] = [];
    while (true) {
      if (value.length >= MAX_TERMS) return failure(line, 'limit');
      const token = rest[cursor++];
      if (!token) return failure(line, 'syntax');
      if (token.kind === 'string')
        value.push({ kind: 'literal', value: token.text });
      else if (token.kind === 'variable')
        value.push(
          token.text.toUpperCase() === 'THIS_BUTTON'
            ? { kind: 'this-button' }
            : { kind: 'variable', name: token.text },
        );
      else {
        const full = token.kind === 'word' && token.text === 'button';
        if (token.kind !== '#' && !full) return failure(line, 'unsupported');
        if (full) {
          const nameToken = rest[cursor++];
          if (nameToken?.kind !== 'word' || nameToken.text !== 'name')
            return failure(line, 'unsupported');
          // Archived code windows also use BUTTON NAME #"id".
          if (rest[cursor]?.kind === '#') cursor++;
        }
        const id = rest[cursor++];
        if (id?.kind !== 'string' || !id.text) return failure(line, 'syntax');
        value.push({ kind: 'button-name', id: id.text });
      }
      if (cursor === rest.length) break;
      if (rest[cursor++]?.kind !== '+') return failure(line, 'unsupported');
    }
    if (assignment !== undefined)
      statements.push({ kind: 'assign', line, value, name: assignment });
    else if (name === 'rename' || name === 'show')
      statements.push({
        kind: renameGroup ? 'renameGroup' : name,
        line,
        value,
      });
  }
  return { ok: true, value: statements };
};

export interface ScriptButtonName {
  identifier?: string;
  name: string;
}

export interface ScriptTextEffects {
  rename?: string;
  renameGroup?: string;
  show?: string;
}

export const evaluateCodeWindowTextProgram = (
  program: readonly Statement[],
  currentWindow: readonly ScriptButtonName[],
  thisButtonName?: string,
): ScriptResult<ScriptTextEffects> => {
  const names = new Map<string, string | null>();
  for (const button of currentWindow) {
    if (!button.identifier) continue;
    names.set(
      button.identifier,
      names.has(button.identifier) ? null : button.name,
    );
  }
  const variables = new Map<string, string>();
  const effects: ScriptTextEffects = {};
  for (const statement of program) {
    let value = '';
    for (const atom of statement.value) {
      if (atom.kind === 'literal') value += atom.value;
      else if (atom.kind === 'this-button') {
        if (thisButtonName === undefined)
          return failure(statement.line, 'undefined-variable');
        value += thisButtonName;
      } else if (atom.kind === 'variable') {
        const variable = variables.get(atom.name);
        if (variable === undefined)
          return failure(statement.line, 'undefined-variable');
        value += variable;
      } else {
        const name = names.get(atom.id);
        if (name === undefined)
          return failure(statement.line, 'missing-id', atom.id);
        if (name === null)
          return failure(statement.line, 'ambiguous-id', atom.id);
        value += name;
      }
      if (value.length > MAX_VALUE) return failure(statement.line, 'limit');
    }
    if (statement.kind === 'assign') variables.set(statement.name, value);
    else effects[statement.kind] = value;
  }
  return { ok: true, value: effects };
};
