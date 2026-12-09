import React, { useEffect, useState } from 'react';
import {
  checkCompileErrorVerification,
  checkProfileNameVerification,
  saveVerifiedSession,
  startHandleVerification,
  type VerificationChallenge,
  type VerifiedSession,
} from './verification';
import {
  PixelBadge,
  PixelButton,
  PixelCard,
  PixelSpinner,
  SwordSprite,
} from '../ui/pixel';

interface LoginScreenProps {
  onVerified: (session: VerifiedSession) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ onVerified }) => {
  const [handleInput, setHandleInput] = useState('');
  const [loadingChallenge, setLoadingChallenge] = useState(false);
  const [challenge, setChallenge] = useState<VerificationChallenge | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [useFallback, setUseFallback] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  // Countdown timer
  useEffect(() => {
    if (!challenge) return;
    const tick = () => {
      const left = Math.max(0, challenge.expiresAtSeconds - Math.floor(Date.now() / 1000));
      setSecondsLeft(left);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [challenge]);

  // Auto-poll user.status every 6s when waiting on CE verification
  useEffect(() => {
    if (!challenge || useFallback) return;
    const id = window.setInterval(async () => {
      try {
        const res = await checkCompileErrorVerification(challenge);
        if (res.verified) {
          const session: VerifiedSession = {
            handle: challenge.handle,
            verifiedAt: Date.now(),
            method: 'compile_error',
          };
          saveVerifiedSession(session);
          onVerified(session);
        } else if (res.expired) {
          setStatusMsg(res.reason ?? 'Challenge expired.');
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 6000);
    return () => window.clearInterval(id);
  }, [challenge, useFallback, onVerified]);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusMsg(null);
    setLoadingChallenge(true);
    try {
      const ch = await startHandleVerification(handleInput);
      setChallenge(ch);
      setStatusMsg('Challenge issued! Submit a compile-error solution within 10 minutes.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start verification.');
    } finally {
      setLoadingChallenge(false);
    }
  };

  const handleManualCheckCE = async () => {
    if (!challenge) return;
    setChecking(true);
    setError(null);
    try {
      const res = await checkCompileErrorVerification(challenge);
      if (res.verified) {
        const session: VerifiedSession = {
          handle: challenge.handle,
          verifiedAt: Date.now(),
          method: 'compile_error',
        };
        saveVerifiedSession(session);
        onVerified(session);
      } else {
        setStatusMsg(res.reason ?? 'Not found yet.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification check failed.');
    } finally {
      setChecking(false);
    }
  };

  const handleCheckName = async () => {
    if (!challenge) return;
    setChecking(true);
    setError(null);
    try {
      const res = await checkProfileNameVerification(challenge);
      if (res.verified) {
        const session: VerifiedSession = {
          handle: challenge.handle,
          verifiedAt: Date.now(),
          method: 'profile_name',
        };
        saveVerifiedSession(session);
        onVerified(session);
      } else {
        setStatusMsg(res.reason ?? 'Token not found yet.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Profile check failed.');
    } finally {
      setChecking(false);
    }
  };

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');
  const problemUrl = challenge
    ? `https://codeforces.com/problemset/problem/${challenge.problem.contestId}/${challenge.problem.index}`
    : '';

  return (
    <div className="mx-auto flex min-h-screen max-w-2xl flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center">
        <div className="mb-3 inline-flex items-center gap-3">
          <SwordSprite size={32} />
          <h1 className="font-pixel-heading text-xl text-[#5dff8f] sm:text-2xl">
            CF QUEST
          </h1>
          <SwordSprite size={32} />
        </div>
        <p className="text-sm text-[#9398b8]">
          Codeforces Progress & Consistency Tracker • M-Elo Skill Engine
        </p>
      </div>

      <PixelCard title="GUILD REGISTRATION (VERIFY HANDLE)" accent="cyan">
        {!challenge ? (
          <form onSubmit={handleStart} className="space-y-4">
            <p className="text-sm text-[#e8e6f0]">
              Enter your Codeforces handle. We will assign a random unsolved problem to
              verify ownership via a quick compile-error submission.
            </p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                type="text"
                value={handleInput}
                onChange={(e) => setHandleInput(e.target.value)}
                placeholder="e.g. tourist"
                className="flex-1 border-2 border-[#2e3354] bg-[#0d0f1a] px-3 py-2 text-sm text-[#e8e6f0] outline-none focus:border-[#4cc9f0]"
                disabled={loadingChallenge}
                autoFocus
              />
              <PixelButton
                type="submit"
                variant="primary"
                disabled={loadingChallenge || !handleInput.trim()}
              >
                {loadingChallenge ? 'Searching…' : 'Start Quest'}
              </PixelButton>
            </div>
            {loadingChallenge && <PixelSpinner label="Contacting Codeforces Guild…" />}
            {error && (
              <div className="border-2 border-[#ff5d73] bg-[#3d121b] p-3 text-xs text-[#ff5d73]">
                {error}
              </div>
            )}
          </form>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#2e3354] pb-3">
              <div>
                <span className="text-xs text-[#9398b8]">HANDLE: </span>
                <span className="font-pixel-heading text-xs text-[#5dff8f]">
                  {challenge.handle}
                </span>
                {challenge.user.rating !== undefined && (
                  <PixelBadge tone="amber" className="ml-2">
                    Rating {challenge.user.rating}
                  </PixelBadge>
                )}
              </div>
              <PixelBadge tone={secondsLeft > 60 ? 'cyan' : 'red'}>
                {mm}:{ss} LEFT
              </PixelBadge>
            </div>

            {!useFallback ? (
              <div className="space-y-3">
                <p className="text-sm text-[#e8e6f0]">
                  1. Open your assigned problem and submit any code that produces a{' '}
                  <span className="text-[#ffc857]">COMPILATION_ERROR</span> (e.g.{' '}
                  <code className="bg-[#0d0f1a] px-1 text-[#4cc9f0]">
                    int main() {'{'} syntax_error; {'}'}
                  </code>
                  ).
                </p>
                <div className="border-2 border-[#2e3354] bg-[#0d0f1a] p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="font-pixel-heading text-xs text-[#ffc857]">
                        {challenge.problem.contestId}
                        {challenge.problem.index} — {challenge.problem.name}
                      </div>
                      {challenge.problem.rating && (
                        <div className="mt-1 text-xs text-[#9398b8]">
                          Rating: {challenge.problem.rating}
                        </div>
                      )}
                    </div>
                    <a
                      href={problemUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="pixel-btn px-3 py-1.5 text-[9px]"
                      style={{
                        ['--btn-bg' as string]: '#16485e',
                        ['--btn-fg' as string]: '#4cc9f0',
                        ['--b' as string]: '#4cc9f0',
                      }}
                    >
                      Open Problem ↗
                    </a>
                  </div>
                </div>
                <p className="text-xs text-[#9398b8]">
                  Auto-polling every 6 seconds… or click Verify Now after submitting.
                </p>
                <div className="flex flex-wrap gap-2">
                  <PixelButton
                    variant="primary"
                    onClick={handleManualCheckCE}
                    disabled={checking || secondsLeft === 0}
                  >
                    {checking ? 'Checking…' : 'Verify CE Now'}
                  </PixelButton>
                  <PixelButton
                    variant="ghost"
                    onClick={() => setUseFallback(true)}
                  >
                    Use Profile Name Instead
                  </PixelButton>
                  <PixelButton
                    variant="ghost"
                    onClick={() => {
                      setChallenge(null);
                      setStatusMsg(null);
                      setError(null);
                    }}
                  >
                    Change Handle
                  </PixelButton>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-[#e8e6f0]">
                  Temporarily add this one-time code to your Codeforces{' '}
                  <span className="text-[#4cc9f0]">First Name</span> or{' '}
                  <span className="text-[#4cc9f0]">Last Name</span> in Settings → Social,
                  then click Check Profile:
                </p>
                <div className="border-2 border-[#ffc857] bg-[#0d0f1a] p-3 text-center font-pixel-heading text-sm text-[#ffc857]">
                  {challenge.fallbackToken}
                </div>
                <div className="flex flex-wrap gap-2">
                  <PixelButton
                    variant="primary"
                    onClick={handleCheckName}
                    disabled={checking}
                  >
                    {checking ? 'Checking…' : 'Check Profile Name'}
                  </PixelButton>
                  <PixelButton
                    variant="ghost"
                    onClick={() => setUseFallback(false)}
                  >
                    Back to CE Method
                  </PixelButton>
                </div>
              </div>
            )}

            {statusMsg && (
              <div className="border-2 border-[#2e3354] bg-[#0d0f1a] p-2.5 text-xs text-[#4cc9f0]">
                {statusMsg}
              </div>
            )}
            {error && (
              <div className="border-2 border-[#ff5d73] bg-[#3d121b] p-2.5 text-xs text-[#ff5d73]">
                {error}
              </div>
            )}
          </div>
        )}
      </PixelCard>

      <p className="mt-4 text-center text-xs text-[#9398b8]">
        Privacy: CF Quest only reads public Codeforces API data. Verification proves handle
        ownership locally in your browser.
      </p>
    </div>
  );
};
