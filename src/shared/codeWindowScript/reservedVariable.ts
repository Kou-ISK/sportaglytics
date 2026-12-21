// Parsers that receive tokenized variables omit the leading dollar sign.
// Neither spelling can shadow an authored button's identity.
export function isReservedVariable(name: string): boolean {
  return /^\$?(?:this_button|button_id)$/i.test(name);
}
