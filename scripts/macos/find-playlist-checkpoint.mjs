// The private descriptor may also contain unrelated diagnostic messages.
export function findPlaylistCheckpoint(output) {
  for (const line of String(output ?? '').split(/\r?\n/).reverse()) {
    const match = /^FAIL find-playlist (dialog|focus|note-ready|arm|menu|click|route|delivery|note|evidence) click=(yes|unfocused|no|unknown) load=(unknown|armed|delaying|loading|committed|failed) delay_ms=(unknown|\d{1,5})$/.exec(line);
    if (match) return `find-playlist ${match[1]} click=${match[2]} load=${match[3]} delay_ms=${match[4]}`;
  }
  return null;
}
