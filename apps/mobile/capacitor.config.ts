import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.cadence.app',
  appName: 'Cadence',
  webDir: 'web-dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
