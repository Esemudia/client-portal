import { useState } from 'react';
import { clientLogin } from './api';
import { saveSession } from './auth';
import logo from './assets/logo.png';

interface LoginProps {
    onLoginSuccess: () => void;
}

export default function Login({ onLoginSuccess }: LoginProps) {
    const [email, setEmail] = useState('');
    const [clientNumber, setClientNumber] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        try {
            // Execute API Login against Clients Collection
            const res = await clientLogin({
                email: email.trim(),
                clientNumber: clientNumber.trim(),
            });

            saveSession({
                email: res.email || email,
                name: res.companyName || res.firstName || 'Client User',
                role: 'client',
                clientId: res._id || res.id,
            });

            onLoginSuccess();
        } catch (err: any) {
            setError(err.message || 'Invalid email or client number.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="portal-layout flex-center bg-[var(--bg-primary)]">
            <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: '440px', padding: '3rem' }}>
                <div className="flex-center" style={{ flexDirection: 'column', marginBottom: '2.5rem' }}>
                    <div
                        className="brand-logo"
                        style={{
                            width: '150px',
                            height: '150px',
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
                    <p className="text-secondary" style={{ marginTop: '0.25rem' }}>Secure Client Portal</p>
                </div>

                {error && (
                    <div style={{ backgroundColor: 'var(--status-danger)', color: 'white', padding: '0.75rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.5rem', fontSize: '0.9rem', textAlign: 'center' }}>
                        {error}
                    </div>
                )}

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
                            <label className="input-label" htmlFor="clientNumber">Client Number</label>
                            <a href="#" style={{ fontSize: '0.8rem', color: 'var(--accent-primary)', textDecoration: 'none' }}>Where is this?</a>
                        </div>
                        <input
                            id="clientNumber"
                            type="text"
                            className="input-field"
                            placeholder="e.g. CLI-10029"
                            value={clientNumber}
                            onChange={(e) => setClientNumber(e.target.value)}
                            required
                        />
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

                <p className="text-muted" style={{ textAlign: 'center', marginTop: '2rem', fontSize: '0.8rem' }}>
                    By logging in, you agree to our Terms of Service and Privacy Policy. Protected by 256-bit encryption.
                </p>
            </div>
        </div>
    );
}
