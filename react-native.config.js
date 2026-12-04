// Health Connect je v APK 0.4.2 dočasně vypnutý (viz src/lib/health.android.ts) – nelinkovat jeho nativní část.
module.exports = {
  dependencies: {
    'react-native-health-connect': { platforms: { android: null } },
  },
};
