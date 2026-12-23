import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

const builder = createRequire(import.meta.resolve('electron-builder'));
const library = createRequire(builder.resolve('app-builder-lib'));
const info = {
  CFBundleDisplayName: '映像 & Report',
  CFBundleVersion: '1.2.3',
  CFBundleDocumentTypes: [{ CFBundleTypeExtensions: ['stcw', 'stpkg'] }],
  ElectronAsarIntegrity: { 'Resources/app.asar': { algorithm: 'SHA256', hash: 'sample' } },
  'com.apple.security.cs.allow-jit': true,
  LSBackgroundOnly: false,
};

for (const parent of ['app-builder-lib', '@electron/osx-sign', '@electron/universal']) {
  test(parent + ' resolves the fixed plist API for packaging', async () => {
    const from = parent === 'app-builder-lib' ? library : createRequire(library.resolve(parent));
    const api = from('plist');
    assert.equal(typeof api.parseBinary, 'function');
    const esm = await import(pathToFileURL(from.resolve('plist')).href);
    assert.equal(esm.default.parse, api.parse);
    assert.equal(esm.default.build, api.build);
    const xml = api.build(info);
    assert.deepEqual(esm.default.parse(xml), info);
    assert.deepEqual(api.parse(esm.default.build(info)), info);
    if (parent !== 'app-builder-lib') {
      // Exercise the actual consumer imports without signing or creating an app.
      await import(pathToFileURL(library.resolve(parent)).href);
    }
  });
}
