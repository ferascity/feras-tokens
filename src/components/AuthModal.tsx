import {
  useLoginWithEmail,
  useLoginWithOAuth,
  usePrivy,
} from '@privy-io/react-auth';
import { AlertCircle, ArrowRight, Lock, Mail, Wallet, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';

interface AuthModalProps {
  open: boolean;
  onClose: () => void;
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

export function AuthModal({ open, onClose }: AuthModalProps) {
  const { authenticated, login: privyLogin } = usePrivy();
  const { initOAuth, loading: oauthLoading } = useLoginWithOAuth({
    onComplete: () => onClose(),
  });
  const { sendCode, loginWithCode, state: emailState } = useLoginWithEmail({
    onComplete: () => onClose(),
  });

  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'initial' | 'otp'>('initial');
  const [error, setError] = useState<string | null>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (authenticated && open) onClose();
  }, [authenticated, open, onClose]);

  useEffect(() => {
    if (!open) {
      setStep('initial');
      setCode('');
      setError(null);
    }
  }, [open]);

  useEffect(() => {
    if (open && step === 'otp') {
      window.setTimeout(() => codeInputRef.current?.focus(), 60);
    }
  }, [open, step]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isSending = emailState.status === 'sending-code';
  const isSubmitting = emailState.status === 'submitting-code';
  const busy = oauthLoading || isSending || isSubmitting;

  const handleGoogle = async () => {
    if (busy) return;
    setError(null);
    try {
      await initOAuth({ provider: 'google' });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not start Google sign-in.');
    }
  };

  const handleWallet = () => {
    if (busy) return;
    setError(null);
    onClose();
    privyLogin({
      loginMethods: ['wallet'],
      walletChainType: 'solana-only',
    });
  };

  const handleSendCode = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmed = email.trim();
    if (!trimmed || !trimmed.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }
    setError(null);
    try {
      await sendCode({ email: trimmed });
      setStep('otp');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send verification code.');
    }
  };

  const handleVerifyCode = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const cleaned = code.trim();
    if (cleaned.length < 6) {
      setError('Enter the 6-digit code sent to your email.');
      return;
    }
    setError(null);
    try {
      await loginWithCode({ code: cleaned });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid or expired code.');
    }
  };

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-label="Sign in to Feras Tokens">
      <div className="modal-backdrop" onClick={onClose} />
      <div className="modal-card auth-card">
        <button type="button" className="icon-pill auth-close" onClick={onClose} aria-label="Close">
          <X size={15} />
        </button>

        {step === 'initial' ? (
          <>
            <div className="auth-head">
              <span className="micro-label">Instant Solana Wallet · Powered by Privy</span>
              <h3>Enter the Arena</h3>
              <p>Sign in with Google or Email for 1-click silent Jupiter Strikes, or connect your Solana wallet.</p>
            </div>

            <div className="auth-providers">
              <button
                type="button"
                className="auth-provider-btn"
                onClick={() => void handleGoogle()}
                disabled={busy}
              >
                <GoogleIcon />
                <span>Google</span>
              </button>

              <button
                type="button"
                className="auth-provider-btn"
                onClick={handleWallet}
                disabled={busy}
              >
                <Wallet size={20} />
                <span>Solana Wallet</span>
              </button>
            </div>

            <div className="auth-divider">
              <span>Or continue with email</span>
            </div>

            <form className="auth-email-form" onSubmit={(e) => void handleSendCode(e)}>
              <Mail size={15} className="auth-input-icon" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="email"
                disabled={busy}
              />
              <button type="submit" className="auth-submit-btn" disabled={busy || !email.trim()} aria-label="Send code">
                <ArrowRight size={15} />
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="auth-head">
              <span className="micro-label">Email Verification</span>
              <h3>Check your inbox</h3>
              <p>
                Enter the 6-digit code sent to <strong>{email.trim()}</strong>
              </p>
            </div>

            <form className="auth-email-form" onSubmit={(e) => void handleVerifyCode(e)}>
              <Lock size={15} className="auth-input-icon" />
              <input
                ref={codeInputRef}
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder="6-digit code"
                className="mono"
                autoComplete="one-time-code"
                disabled={busy}
              />
              <button type="submit" className="auth-submit-btn" disabled={busy || code.trim().length < 6} aria-label="Verify">
                <ArrowRight size={15} />
              </button>
            </form>

            <div className="auth-otp-links">
              <button type="button" onClick={() => { setStep('initial'); setCode(''); setError(null); }} disabled={busy}>
                Change email
              </button>
              <button type="button" onClick={() => void handleSendCode({ preventDefault: () => {} } as FormEvent)} disabled={busy}>
                Resend code
              </button>
            </div>
          </>
        )}

        {error ? (
          <div className="inline-alert error" role="alert">
            <AlertCircle size={14} />
            <span>{error}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
