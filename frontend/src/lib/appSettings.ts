export type AudioQuality = 'auto' | 'high' | 'data-saver';

export interface AppSettings {
  checkInReminders: boolean;
  defaultMode: 'mood' | 'music' | 'ask';
  audioQuality: AudioQuality;
  showOnboardingTips: boolean;
}

const KEY = 'moodsync_app_settings';

const DEFAULTS: AppSettings = {
  checkInReminders: true,
  defaultMode: 'ask',
  audioQuality: 'auto',
  showOnboardingTips: true,
};

export function getAppSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    return { ...DEFAULTS, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveAppSettings(patch: Partial<AppSettings>): AppSettings {
  const next = { ...getAppSettings(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function dismissOnboardingTip(tipId: string) {
  try {
    const key = `moodsync_tip_${tipId}`;
    localStorage.setItem(key, '1');
  } catch {
    /* ignore */
  }
}

export function isOnboardingTipDismissed(tipId: string): boolean {
  try {
    return localStorage.getItem(`moodsync_tip_${tipId}`) === '1';
  } catch {
    return false;
  }
}
