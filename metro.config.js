const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const existingBlockList = config.resolver.blockList;
const privateLocalFiles = [
  /(?:^|[\\/])\.env\.staging\.test\.local$/,
  /(?:^|[\\/])staging-integration\.cjs$/,
];

config.resolver.blockList = [
  ...(Array.isArray(existingBlockList) ? existingBlockList : [existingBlockList]),
  ...privateLocalFiles,
];

module.exports = config;
