import { isReservedVariable } from './stateReferences';
const assignment = /^(\$[A-Za-z][A-Za-z0-9_]*)[ \t]*=[ \t]*(.+)$/;
export function binding(
  line: string,
): { name: string; value: string } | undefined {
  const match = assignment.exec(line);
  if (match && !isReservedVariable(match[1]))
    return { name: match[1], value: match[2] };
}
