import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.moodsync.xai',
  appName: 'MoodSync X AI',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    // Backend runs on http (LAN / local) inside the app build
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
