import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

export type AppMode = 'mood' | 'music';

const MODE_KEY = 'moodsync_app_mode';
const REMEMBER_KEY = 'moodsync_remember_mode';

interface ModeContextType {
  mode: AppMode | null;
  remember: boolean;
  hasChosenMode: boolean;
  setMode: (mode: AppMode, rememberChoice?: boolean) => void;
  clearMode: () => void;
  setRemember: (value: boolean) => void;
  homePath: string;
}

const ModeContext = createContext<ModeContextType | null>(null);

function readMode(): AppMode | null {
  try {
    const remember = localStorage.getItem(REMEMBER_KEY);
    if (remember === '0') return null;
    const raw = localStorage.getItem(MODE_KEY);
    if (raw === 'mood' || raw === 'music') return raw;
  } catch {
    // private mode
  }
  return null;
}

function readRemember(): boolean {
  try {
    return localStorage.getItem(REMEMBER_KEY) !== '0';
  } catch {
    return true;
  }
}

export function modeHomePath(mode: AppMode | null): string {
  return mode === 'music' ? '/music' : '/mood-sync';
}

export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<AppMode | null>(() => readMode());
  const [remember, setRememberState] = useState(() => readRemember());

  const setMode = (next: AppMode, rememberChoice = remember) => {
    setModeState(next);
    setRememberState(rememberChoice);
    try {
      localStorage.setItem(REMEMBER_KEY, rememberChoice ? '1' : '0');
      if (rememberChoice) {
        localStorage.setItem(MODE_KEY, next);
      } else {
        localStorage.removeItem(MODE_KEY);
      }
    } catch {
      // ignore
    }
  };

  const clearMode = () => {
    setModeState(null);
    try {
      localStorage.removeItem(MODE_KEY);
    } catch {
      // ignore
    }
  };

  const setRemember = (value: boolean) => {
    setRememberState(value);
    try {
      localStorage.setItem(REMEMBER_KEY, value ? '1' : '0');
      if (!value) localStorage.removeItem(MODE_KEY);
      else if (mode) localStorage.setItem(MODE_KEY, mode);
    } catch {
      // ignore
    }
  };

  const value = useMemo(
    () => ({
      mode,
      remember,
      hasChosenMode: mode !== null,
      setMode,
      clearMode,
      setRemember,
      homePath: modeHomePath(mode),
    }),
    [mode, remember],
  );

  return <ModeContext.Provider value={value}>{children}</ModeContext.Provider>;
}

export function useAppMode() {
  const ctx = useContext(ModeContext);
  if (!ctx) throw new Error('useAppMode must be used within ModeProvider');
  return ctx;
}
