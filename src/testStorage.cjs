// In-memory native storage for contract tests; never reads device credentials.
const Module = require('node:module');
const crypto = require('node:crypto');
const values = new Map();
const secureValues = new Map();
const platform = { OS: "android" };
const secureStorage = {
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 1, isAvailableAsync: async () => true,
  getItemAsync: async key => secureValues.get(key) ?? null,
  setItemAsync: async (key, value) => { secureValues.set(key, value); },
  deleteItemAsync: async key => { secureValues.delete(key); },
};
const storage = {
  getItem: async key => values.get(key) ?? null,
  setItem: async (key, value) => { values.set(key, value); },
  removeItem: async key => { values.delete(key); },
  multiGet: async keys => keys.map(key => [key, values.get(key) ?? null]),
  multiSet: async pairs => { pairs.forEach(([key, value]) => values.set(key, value)); },
  multiRemove: async keys => { keys.forEach(key => values.delete(key)); },
  getAllKeys: async () => [...values.keys()],
};
const original = Module._load;
Module._load = function(name, ...args) {
  if (name === 'expo-secure-store') return secureStorage;
  if (name === 'expo-crypto') return {
    CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
    digestStringAsync: async (_algorithm, value) => crypto.createHash('sha256').update(value).digest('hex'),
    getRandomBytesAsync: async size => new Uint8Array(size),
  };
  if (name === 'react-native') return { Platform: platform };
  if (name === '@react-native-async-storage/async-storage') return { __esModule: true, default: storage, ...storage };
  return original.call(this, name, ...args);
};
module.exports = { values, storage, secureValues, secureStorage, platform };
