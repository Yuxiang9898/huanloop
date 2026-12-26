import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.huanloop.weekly',
  appName: '回环',
  webDir: 'dist',
  ios: {
    contentInset: 'never',
    backgroundColor: '#f0f0e6',
    allowsLinkPreview: false,
  },
}

export default config
