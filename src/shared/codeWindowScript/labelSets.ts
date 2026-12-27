import { binding } from './literalBinding';
import type { InstanceCount } from './instanceCount';

// LABEL bindings in Run Timer & Count Instances are data. Only a complete
// intersection scoped to one row may supply the same count and movie.
export function boundLabelRow(
  declarations: readonly string[],
  expression: string,
): InstanceCount | undefined {
  if (!declarations.length || declarations.length > 16) return;
  const values = new Map<string, string>();
  const seen = new Set<string>();
  for (const line of declarations) {
    const variable = binding(line);
    if (!variable || seen.has(variable.name.toUpperCase())) return;
    const label = /^label\s+"([^"\\\x00-\x1f]+)"$/i.exec(variable.value)?.[1];
    if (!label?.trim() || label.length > 4096) return;
    seen.add(variable.name.toUpperCase());
    values.set(variable.name, label);
  }
  const selection =
    /^(\$\w+(?:\s+and\s+\$\w+)*)\s+where\s+row\s*=\s*"([^"\\\x00-\x1f]+)"$/i.exec(
      expression,
    );
  if (!selection || !selection[2].trim() || selection[2].length > 4096) return;
  const labels: string[] = [];
  for (const key of selection[1].split(/\s+and\s+/i)) {
    const value = values.get(key);
    if (!value || labels.includes(value)) return;
    labels.push(value);
    values.delete(key);
  }
  if (values.size) return;
  const [left, right, ...more] = labels;
  return {
    kind: 'row',
    row: selection[2],
    labels: right
      ? { left, operator: 'and', right, ...(more.length ? { more } : {}) }
      : { left },
  };
}
