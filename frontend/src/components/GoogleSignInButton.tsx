import { useEffect, useRef, useState } from 'react';
import api, { getApiErrorMessage } from '../api/client';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: Record<string, unknown>) => void;
          renderButton: (parent: HTMLElement, config: Record<string, unknown>) => void;
          prompt: () => void;
        };
      };
    };
  }
}

type Props = {
  onCredential: (credential: string) => Promise<void>;
  disabled?: boolean;
};

let gsiScriptPromise: Promise<void> | null = null;

function loadGsiScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gsiScriptPromise) return gsiScriptPromise;
  gsiScriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-gsi]') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () => reject(new Error('Google script failed')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.gsi = '1';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Google script failed to load'));
    document.head.appendChild(script);
  });
  return gsiScriptPromise;
}

export default function GoogleSignInButton({ onCredential, disabled }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState('');
  const callbackRef = useRef(onCredential);
  callbackRef.current = onCredential;

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const { data } = await api.get<{ enabled?: boolean; clientId?: string | null }>(
          '/api/auth/google-status',
        );
        const clientId = (data.clientId || import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
        if (!data.enabled || !clientId) {
          if (!cancelled) setMissing(true);
          return;
        }

        await loadGsiScript();
        if (cancelled || !hostRef.current || !window.google?.accounts?.id) return;

        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response: { credential?: string }) => {
            const cred = response?.credential;
            if (!cred) return;
            try {
              setError('');
              await callbackRef.current(cred);
            } catch (err: unknown) {
              setError(getApiErrorMessage(err, 'Google sign-in failed'));
            }
          },
          auto_select: false,
          cancel_on_tap_outside: true,
        });

        hostRef.current.innerHTML = '';
        window.google.accounts.id.renderButton(hostRef.current, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'left',
          width: Math.min(hostRef.current.offsetWidth || 360, 400),
        });
        if (!cancelled) setReady(true);
      } catch {
        if (!cancelled) {
          setMissing(true);
          setError('Google Sign-In unavailable');
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (missing) {
    return (
      <p className="text-[11px] text-white/40 text-center leading-relaxed">
        Google Sign-In needs <span className="font-mono text-white/55">GOOGLE_CLIENT_ID</span> in{' '}
        <span className="font-mono text-white/55">backend/.env</span> (and matching{' '}
        <span className="font-mono text-white/55">VITE_GOOGLE_CLIENT_ID</span>).
      </p>
    );
  }

  return (
    <div className={disabled ? 'opacity-50 pointer-events-none' : undefined}>
      <div ref={hostRef} className="flex justify-center min-h-[44px]" />
      {!ready && !error ? (
        <p className="text-center text-xs text-white/40 mt-2">Loading Google…</p>
      ) : null}
      {error ? <p className="text-red-400 text-sm text-center mt-2">{error}</p> : null}
    </div>
  );
}
