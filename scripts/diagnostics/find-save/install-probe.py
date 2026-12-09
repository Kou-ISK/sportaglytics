from pathlib import Path
p=Path('src/features/playlist/media/usePlaylistMediaReferences.ts')
s=p.read_text().replace('if (requestId.current === id) accept(requested, result);', '''if (requestId.current !== id) return;
        if (requested.length === 120 && requested.some(item => !item.mediaReference)) {
          Reflect.set(window, '__syntheticResolveFind', () => {
            if (requestId.current === id) accept(requested, result);
          });
          return;
        }
        accept(requested, result);''')
p.write_text(s)
p=Path('src/features/playlist/hooks/playlist/playlistHotkeyUtils.ts')
s=p.read_text().replace("    console.log('FIND_SAVE_OBSERVATION binding'", """    const deliver = Reflect.get(window, '__syntheticResolveFind');
    if (typeof deliver === 'function') {
      Reflect.deleteProperty(window, '__syntheticResolveFind');
      deliver();
    }
    console.log('FIND_SAVE_OBSERVATION binding'""")
p.write_text(s)
p=Path('scripts/e2e-ux-review.mjs')
s=p.read_text().replace("    await matchesPlaylist.keyboard.press(primaryModifier + '+s');", """    await matchesPlaylist.waitForFunction(() => typeof window.__syntheticResolveFind === 'function');
    await matchesPlaylist.keyboard.press(primaryModifier + '+s');""")
p.write_text(s)
p=Path('src/features/playlist/hooks/playlist/usePlaylistSaveFlow.ts')
s=p.read_text()
marker='    async (shouldCloseAfterSave = false): Promise<void> => {'
assert s.count(marker) == 1
p.write_text(s.replace(marker, marker+"""
      console.log('FIND_SAVE_OBSERVATION renderer', Date.now(), items.length, renderedToken, getChangeToken(), saving.current, playlistType, playlistName === 'Find matches');"""))
