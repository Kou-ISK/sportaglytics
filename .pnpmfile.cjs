module.exports = {
  hooks: {
    readPackage(pkg) {
      if (pkg.name === 'got' && pkg.version === '11.8.6') {
        // The version-pinned Got patch removes the unused HTTP response cache
        // implementation. pnpm 9 needs this matching manifest correction;
        // Electron's checksum-verified file cache does not use this dependency.
        delete pkg.dependencies['cacheable-request'];
      }
      if (pkg.name === 'app-builder-lib' && pkg.version === '26.16.1') {
        // Squirrel is only loaded when that target is requested. This project
        // builds NSIS, so do not auto-install Squirrel and its legacy glob tree.
        delete pkg.peerDependencies['electron-builder-squirrel-windows'];
      }
      return pkg;
    },
  },
};
