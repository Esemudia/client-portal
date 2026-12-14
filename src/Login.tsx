import { useState } from 'react';
import {
    clientLogin,
    requestClientPasswordReset,
    resetClientPassword,
} from './api';
import { saveSession } from './auth';
import logo from './assets/logo.png';

interface LoginProps {
    onLoginSuccess: () => void;
}

type AuthMode = 'login' | 'forgot' | 'reset';

export default function Login({ onLoginSuccess }: LoginProps) {
    const [mode, setMode] = useState<AuthMode>('login');
    const [email, setEmail] = useState('');
    const [credential, setCredential] = useState('');
    const [showCredential, setShowCredential] = useState(false);

    // Password Reset State
    const [resetCode, setResetCode] = useState('');
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showNewPassword, setShowNewPassword] = useState(false);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [infoMsg, setInfoMsg] = useState<string | null>(null);

    const switchMode = (nextMode: AuthMode, keepMessages = false) => {
        setMode(nextMode);
        if (!keepMessages) {
            setError(null);
            setInfoMsg(null);
        }
    };

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        setInfoMsg(null);

        try {
            const trimmedCred = credential.trim();
            const res = await clientLogin({
                email: email.trim(),
                password: trimmedCred,
                clientNumber: trimmedCred,
            });

            saveSession({
                email: res.email || email.trim(),
                name: res.companyName || `${res.firstName || ''} ${res.lastName || ''}`.trim() || 'Client User',
                role: 'client',
                clientId: res._id || res.id,
            });

            onLoginSuccess();
        } catch (err: any) {
            setError(err.message || 'Invalid email or password / client number.');
        } finally {
            setLoading(false);
        }
    };

    const handleRequestReset = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!email.trim()) {
            setError('Please enter your registered email address.');
            return;
        }
        setLoading(true);
        setError(null);
        setInfoMsg(null);

        try {
            const res = await requestClientPasswordReset(email.trim());
            setInfoMsg(
                res?.message ||
                    'If an account matches that email, a 6-digit password reset code has been sent.',
            );
            setMode('reset');
        } catch (err: any) {
            setError(err.message || 'Unable to send password reset code.');
        } finally {
            setLoading(false);
        }
    };

    const handleConfirmReset = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        setInfoMsg(null);

        if (!resetCode.trim()) {
            setError('Please enter the 6-digit verification code sent to your email.');
            return;
        }
        if (newPassword.length < 6) {
            setError('New password must be at least 6 characters long.');
            return;
        }
        if (newPassword !== confirmPassword) {
            setError('New password and confirmation do not match.');
            return;
        }

        setLoading(true);
        try {
            const res = await resetClientPassword({
                email: email.trim(),
                code: resetCode.trim(),
                newPassword,
            });
            setResetCode('');
            setNewPassword('');
            setConfirmPassword('');
            setCredential('');
            setInfoMsg(
                res?.message || 'Password reset successfully! Please sign in with your new password.',
            );
            setMode('login');
        } catch (err: any) {
            setError(err.message || 'Unable to reset password.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="portal-layout flex-center bg-[var(--bg-primary)]">
            <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: '460px', padding: '2.75rem' }}>
                <div className="flex-center" style={{ flexDirection: 'column', marginBottom: '2rem' }}>
                    <div
                        className="brand-logo"
                        style={{
                            width: '130px',
                            height: '130px',
                            marginBottom: '1rem',
                            padding: '8px',
                            background: 'var(--text-primary)',
                            borderRadius: 'var(--radius-md)',
                            boxShadow: 'var(--shadow-goldGlow)',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        <img src={logo} alt="StalwartLC Logo" />
                    </div>
                    <h2 className="title-medium" style={{ textAlign: 'center' }}>StalwartLC</h2>
                    <p className="text-secondary" style={{ marginTop: '0.25rem', textAlign: 'center' }}>
                        {mode === 'login'
                            ? 'Secure Client Portal'
                            : mode === 'forgot'
                              ? 'Reset Client Portal Password'
                              : 'Verify Code & Set New Password'}
                    </p>
                </div>

                {error && (
                    <div style={{ backgroundColor: 'var(--status-danger)', color: 'white', padding: '0.75rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.25rem', fontSize: '0.88rem', textAlign: 'center' }}>
                        {error}
                    </div>
                )}

                {infoMsg && (
                    <div style={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.45)', color: '#10b981', padding: '0.75rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.25rem', fontSize: '0.88rem', textAlign: 'center' }}>
                        {infoMsg}
                    </div>
                )}

                {/* ── MODE 1: SIGN IN ── */}
                {mode === 'login' && (
                    <form onSubmit={handleLogin}>
                        <div className="input-group">
                            <label className="input-label" htmlFor="email">Email Address</label>
                            <input
                                id="email"
                                type="email"
                                className="input-field"
                                placeholder="client@acmecorp.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                            />
                        </div>

                        <div className="input-group">
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <label className="input-label" htmlFor="credential">Password / Client Number</label>
                                <button
                                    type="button"
                                    onClick={() => switchMode('forgot')}
                                    style={{ fontSize: '0.8rem', color: 'var(--accent-primary)', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline' }}
                                >
                                    Forgot Password?
                                </button>
                            </div>
                            <div style={{ position: 'relative' }}>
                                <input
                                    id="credential"
                                    type={showCredential ? 'text' : 'password'}
                                    className="input-field"
                                    placeholder="Enter password or Client Number (e.g. SLC-CL-0010)"
                                    value={credential}
                                    onChange={(e) => setCredential(e.target.value)}
                                    style={{ paddingRight: '3.5rem' }}
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowCredential(v => !v)}
                                    style={{ position: 'absolute', right: '0.75rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.78rem' }}
                                >
                                    {showCredential ? 'Hide' : 'Show'}
                                </button>
                            </div>
                            <div className="text-muted" style={{ fontSize: '0.75rem', marginTop: '0.35rem' }}>
                                First time signing in? Use your assigned Client Number, or reset your password anytime.
                            </div>
                        </div>

                        <button
                            type="submit"
                            className="btn btn-primary w-full"
                            style={{ marginTop: '1.5rem', padding: '1rem' }}
                            disabled={loading}
                        >
                            {loading ? 'Authenticating...' : 'Sign In Securely'}
                        </button>
                    </form>
                )}

                {/* ── MODE 2: REQUEST PASSWORD RESET CODE ── */}
                {mode === 'forgot' && (
                    <form onSubmit={handleRequestReset}>
                        <p className="text-secondary" style={{ fontSize: '0.88rem', marginBottom: '1.25rem', lineHeight: 1.5 }}>
                            Enter the email address registered on your client profile. We will send you a 6-digit verification code valid for 15 minutes.
                        </p>

                        <div className="input-group">
                            <label className="input-label" htmlFor="reset-email">Registered Email Address</label>
                            <input
                                id="reset-email"
                                type="email"
                                className="input-field"
                                placeholder="client@acmecorp.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                            />
                        </div>

                        <button
                            type="submit"
                            className="btn btn-primary w-full"
                            style={{ marginTop: '1.25rem', padding: '0.95rem' }}
                            disabled={loading}
                        >
                            {loading ? 'Sending Reset Code...' : 'Send 6-Digit Reset Code'}
                        </button>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.25rem', fontSize: '0.82rem' }}>
                            <button
                                type="button"
                                onClick={() => switchMode('login')}
                                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: 0 }}
                            >
                                ← Back to Sign In
                            </button>
                            <button
                                type="button"
                                onClick={() => switchMode('reset')}
                                style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
                            >
                                Already have a code?
                            </button>
                        </div>
                    </form>
                )}

                {/* ── MODE 3: VERIFY CODE & SET NEW PASSWORD ── */}
                {mode === 'reset' && (
                    <form onSubmit={handleConfirmReset}>
                        <div className="input-group">
                            <label className="input-label" htmlFor="confirm-email">Email Address</label>
                            <input
                                id="confirm-email"
                                type="email"
                                className="input-field"
                                placeholder="client@acmecorp.com"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                required
                            />
                        </div>

                        <div className="input-group">
                            <label className="input-label" htmlFor="reset-code">6-Digit Verification Code</label>
                            <input
                                id="reset-code"
                                type="text"
                                inputMode="numeric"
                                maxLength={6}
                                className="input-field"
                                placeholder="e.g. 482910"
                                value={resetCode}
                                onChange={(e) => setResetCode(e.target.value.replace(/\s+/g, ''))}
                                style={{ letterSpacing: '0.25em', fontWeight: 600 }}
                                required
                            />
                        </div>

                        <div className="input-group">
                            <label className="input-label" htmlFor="new-password">New Password (min 6 characters)</label>
                            <div style={{ position: 'relative' }}>
                                <input
                                    id="new-password"
                                    type={showNewPassword ? 'text' : 'password'}
                                    className="input-field"
                                    placeholder="Enter new password"
                                    value={newPassword}
                                    onChange={(e) => setNewPassword(e.target.value)}
                                    minLength={6}
                                    style={{ paddingRight: '3.5rem' }}
                                    required
                                />
                                <button
                                    type="button"
                                    onClick={() => setShowNewPassword(v => !v)}
                                    style={{ position: 'absolute', right: '0.75rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', fontSize: '0.78rem' }}
                                >
                                    {showNewPassword ? 'Hide' : 'Show'}
                                </button>
                            </div>
                        </div>

                        <div className="input-group">
                            <label className="input-label" htmlFor="confirm-password">Confirm New Password</label>
                            <input
                                id="confirm-password"
                                type={showNewPassword ? 'text' : 'password'}
                                className="input-field"
                                placeholder="Re-enter new password"
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                minLength={6}
                                required
                            />
                        </div>

                        <button
                            type="submit"
                            className="btn btn-primary w-full"
                            style={{ marginTop: '1.25rem', padding: '0.95rem' }}
                            disabled={loading}
                        >
                            {loading ? 'Resetting Password...' : 'Reset Password'}
                        </button>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.25rem', fontSize: '0.82rem' }}>
                            <button
                                type="button"
                                onClick={() => switchMode('login')}
                                style={{ background: 'none', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer', padding: 0 }}
                            >
                                ← Back to Sign In
                            </button>
                            <button
                                type="button"
                                onClick={() => switchMode('forgot')}
                                style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
                            >
                                Resend Code
                            </button>
                        </div>
                    </form>
                )}

                <p className="text-muted" style={{ textAlign: 'center', marginTop: '1.75rem', fontSize: '0.8rem' }}>
                    By logging in, you agree to our Terms of Service and Privacy Policy. Protected by 256-bit encryption.
                </p>
            </div>
        </div>
    );
}
