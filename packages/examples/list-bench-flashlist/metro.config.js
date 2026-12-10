const path = require('path');
const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

// The benchmark's data and workload live in chat-bench (list-bench-flyck/src/bench/benchData.ts), shared with the
// flyck app. Metro watches that one folder; it has no imports, so nothing else resolves there.
const shared = path.resolve(__dirname, '../list-bench-flyck/src/bench');

/** @type {import('@react-native/metro-config').MetroConfig} */
const config = {
  watchFolders: [shared],
  resolver: {
    nodeModulesPaths: [path.resolve(__dirname, 'node_modules')],
    disableHierarchicalLookup: true,
  },
  server: { port: 8088 },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
