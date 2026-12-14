import { useState, useEffect } from 'react';
import { fetchMatters, fetchDocuments, fetchInvoices, getClient, fetchEvents, changeClientPassword } from './api';
import { getSession, clearSession } from './auth';
import Login from './Login';
import CalendarView from './components/CalendarView';
import ClientVerificationView from './components/ClientVerificationView';
import logo from './assets/logo.png';
import './index.css';
import './App.css';

function App() {
  const [session, setSession] = useState(getSession());
  const [activeTab, setActiveTab] = useState('Overview');
  const [matters, setMatters] = useState<any[]>([]);
  const [documents, setDocuments] = useState<any[]>([]);
  const [invoices, setInvoices] = useState<any[]>([]);
  const [events, setEvents] = useState<any[]>([]);
  const [clientInfo, setClientInfo] = useState<any>(null);
  const [selectedMatter, setSelectedMatter] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  // Password Update Modal State (Settings -> Security)
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  useEffect(() => {
    async function loadDashboardData() {
      try {
        const clientId = session?.clientId;

        const [mattersData, docsData, invoicesData, clientData, eventsData] = await Promise.all([
          fetchMatters(),
          fetchDocuments(),
          fetchInvoices(),
          clientId ? getClient(clientId) : Promise.resolve(null),
          fetchEvents()
        ]);

        setClientInfo(clientData);
        const clientMatters = mattersData.filter((m: any) => String(m.clientId) === String(clientId));
        setMatters(clientMatters || []);

        const clientMatterIds = clientMatters.map((m: any) => String(m._id));
        const clientDocs = docsData.filter((d: any) =>
          String(d.clientId) === String(clientId) || clientMatterIds.includes(String(d.matterId))
        );
        setDocuments(clientDocs || []);

        const clientInvoices = (invoicesData || []).filter((inv: any) =>
          String(inv.clientId) === String(clientId)
        );
        setInvoices(clientInvoices);

        const clientEvents = (eventsData || []).filter((ev: any) =>
          String(ev.clientId) === String(clientId) || clientMatterIds.includes(String(ev.matterId))
        ).sort((a: any, b: any) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
        setEvents(clientEvents);
      } catch (err) {
        console.error("Failed to load data", err);
      } finally {
        setLoading(false);
      }
    }

    if (session) {
      loadDashboardData();
    }
  }, [session]);

  const handleSignOut = () => {
    clearSession();
    setSession(null);
  };

  const handleOpenPasswordModal = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmNewPassword('');
    setPasswordError(null);
    setIsPasswordModalOpen(true);
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);

    if (!currentPassword.trim()) {
      setPasswordError(
        clientInfo?.hasPassword
          ? 'Please enter your current password.'
          : 'Please enter your Client Number to set your password.',
      );
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters long.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }

    const clientId = session?.clientId || clientInfo?._id;
    if (!clientId) {
      setPasswordError('Unable to identify your client account.');
      return;
    }

    setPasswordSubmitting(true);
    try {
      const res = await changeClientPassword(clientId, {
        currentPassword: currentPassword.trim(),
        newPassword,
      });
      setClientInfo((prev: any) =>
        prev
          ? { ...prev, hasPassword: true, passwordUpdatedAt: res.passwordUpdatedAt || new Date().toISOString() }
          : prev,
      );
      setPasswordSuccess(res?.message || 'Password updated successfully.');
      setIsPasswordModalOpen(false);
      setTimeout(() => setPasswordSuccess(null), 5000);
    } catch (err: any) {
      setPasswordError(err.message || 'Failed to update password.');
    } finally {
      setPasswordSubmitting(false);
    }
  };

  if (!session) {
    return <Login onLoginSuccess={() => setSession(getSession())} />;
  }

  const navigation = ['Overview', 'My Matters', 'Documents', 'Invoices', 'Calendar', 'Settings'];

  const handleTabChange = (item: string) => {
    setActiveTab(item);
    setSelectedMatter(null);
  };

  return (
    <div className="portal-layout">
      {/* Sidebar Navigation */}
      <aside className="portal-sidebar glass-panel">
        <div className="sidebar-brand flex-center" style={{ gap: '0.75rem' }}>
          <div
            className="brand-logo"
            style={{
              width: '42px',
              height: '42px',
              background: 'transparent',
              boxShadow: 'none',
              padding: '2px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <img src={logo} alt="StalwartLC" />
          </div>
          <h1 className="brand-name title-small">StalwartLC</h1>
        </div>

        <nav className="sidebar-nav">
          <ul>
            {navigation.map((item) => (
              <li key={item}>
                <button
                  className={`nav-btn ${activeTab === item ? 'active' : ''}`}
                  onClick={() => handleTabChange(item)}
                >
                  {item}
                </button>
              </li>
            ))}
          </ul>
        </nav>

        <div className="sidebar-footer">
          <div className="user-profile mb-4">
            <div className="avatar" style={{ textTransform: 'uppercase' }}>{session.name ? session.name.substring(0, 2) : 'CL'}</div>
            <div className="user-info truncate pr-2">
              <p className="user-name truncate" style={{ maxWidth: '140px' }} title={session.name || 'Client'}>{session.name || 'Client'}</p>
              <p className="user-status">{session.role || 'client'}</p>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="nav-btn"
            style={{ color: 'var(--status-danger)', padding: '0.5rem 0', justifyContent: 'center' }}
          >
            Secure Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="portal-main">
        <header className="portal-header animate-fade-in">
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            {selectedMatter && (
              <button onClick={() => setSelectedMatter(null)} className="btn btn-secondary" style={{ padding: '0.4rem 0.75rem' }}>← Back</button>
            )}
            <h2 className="title-medium">{selectedMatter ? 'Case Details' : activeTab}</h2>
          </div>
        </header>

        <div className="portal-content animate-fade-in" style={{ animationDelay: '100ms' }}>
          {activeTab === 'Overview' && !selectedMatter && (
            <div className="grid-2">
              <div className="glass-panel">
                <h3 className="title-small" style={{ marginBottom: '1rem' }}>Active Matters</h3>
                <div className="matter-list">
                  {loading ? (
                    <div className="text-muted">Loading matters...</div>
                  ) : matters && matters.length > 0 ? (
                    matters.slice(0, 3).map((matter) => (
                      <div key={matter._id} className="matter-item" onClick={() => { setActiveTab('My Matters'); setSelectedMatter(matter); }} style={{ cursor: 'pointer' }}>
                        <span className="matter-title">{matter.title}</span>
                        <span className={`matter-status ${matter.status === 'Needs Action' ? 'highlight' : ''}`}>{matter.status || 'Active'}</span>
                      </div>
                    ))
                  ) : (
                    <div className="text-muted">No active matters.</div>
                  )}
                </div>
              </div>

              <div className="glass-panel">
                <h3 className="title-small" style={{ marginBottom: '1rem' }}>Recent Documents</h3>
                {loading ? (
                  <p className="text-muted">Loading vault...</p>
                ) : documents && documents.length > 0 ? (
                  <div className="matter-list" style={{ marginBottom: '1rem' }}>
                    {documents.slice(0, 3).map((doc) => (
                      <div key={doc._id} className="matter-item">
                        <span className="matter-title">{doc.name}</span>
                        <span className="matter-status">{doc.category || 'Document'}</span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-muted">No new documents in the past 7 days.</p>
                )}
                <div style={{ marginTop: 'auto', paddingTop: '1rem' }}>
                  <button onClick={() => handleTabChange('Documents')} className="btn btn-secondary w-full">Browse Vault</button>
                </div>
              </div>

              <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h3 className="title-small">Upcoming Deadlines</h3>
                  <button
                    onClick={() => handleTabChange('Calendar')}
                    style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: '0.85rem', cursor: 'pointer', outline: 'none' }}
                  >
                    View Calendar
                  </button>
                </div>
                {loading ? (
                  <p className="text-muted">Loading calendar...</p>
                ) : events && events.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    {events.slice(0, 3).map(event => (
                      <div
                        key={event._id}
                        className="event-card"
                        style={{ cursor: 'pointer', padding: '0.85rem' }}
                        onClick={() => handleTabChange('Calendar')}
                      >
                        <div className="event-date">
                          <span className="month">{new Date(event.startDate).toLocaleString('default', { month: 'short' }).toUpperCase()}</span>
                          <span className="day">{new Date(event.startDate).getDate()}</span>
                        </div>
                        <div className="event-details" style={{ flex: 1 }}>
                          <h4 style={{ color: 'var(--text-primary)', fontSize: '0.95rem', marginBottom: '0.2rem' }}>{event.title}</h4>
                          <p style={{ color: 'var(--accent-hover)', fontSize: '0.8rem', fontWeight: 500 }}>
                            {matters.find(m => String(m._id) === String(event.matterId))?.title || event.type || 'General Legal Appointment'}
                          </p>
                          {event.location && (
                            <p style={{ color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '0.2rem' }}>
                              📍 {event.location}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '1.5rem 0', color: 'var(--text-muted)' }}>
                    <div style={{ fontSize: '1.75rem', marginBottom: '0.25rem', opacity: 0.5 }}>📅</div>
                    <p style={{ fontSize: '0.85rem' }}>No upcoming deadlines scheduled.</p>
                  </div>
                )}
                {events && events.length > 0 && (
                  <div style={{ marginTop: 'auto', paddingTop: '1rem' }}>
                    <button onClick={() => handleTabChange('Calendar')} className="btn btn-secondary w-full">
                      Open Full Calendar →
                    </button>
                  </div>
                )}
              </div>

              <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                  <h3 className="title-small">Billing Summary</h3>
                  <button onClick={() => handleTabChange('Invoices')} style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: '0.85rem', cursor: 'pointer', outline: 'none' }}>View All</button>
                </div>

                <div style={{ display: 'flex', flex: 1, gap: '1rem' }}>
                  <div style={{ flex: 1, padding: '1rem', backgroundColor: 'rgba(22, 163, 74, 0.05)', borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <span className="meta-label">Total Paid</span>
                    <span style={{ fontSize: '1.5rem', fontWeight: 600, color: '#16a34a', marginTop: '0.25rem' }}>
                      ₦{invoices.filter(i => i.status === 'paid').reduce((sum, inv) => sum + (inv.amount || 0), 0).toLocaleString()}
                    </span>
                  </div>
                  <div style={{ flex: 1, padding: '1rem', backgroundColor: 'rgba(239, 68, 68, 0.05)', borderRadius: 'var(--radius-md)', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <span className="meta-label" style={{ color: '#ef4444' }}>Outstanding</span>
                    <span style={{ fontSize: '1.5rem', fontWeight: 600, color: '#ef4444', marginTop: '0.25rem' }}>
                      ₦{invoices.filter(i => i.status !== 'paid').reduce((sum, inv) => sum + (inv.amount || 0), 0).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'My Matters' && !selectedMatter && (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <div>
                  <h3 className="title-medium">Matter Portfolio</h3>
                  <p className="text-secondary">Track the progress of your active legal cases.</p>
                </div>
              </div>

              {loading ? (
                <div className="glass-panel text-muted" style={{ textAlign: 'center', padding: '3rem' }}>Loading matters...</div>
              ) : matters.length === 0 ? (
                <div className="glass-panel text-muted" style={{ textAlign: 'center', padding: '3rem', borderStyle: 'dashed' }}>
                  No active matters found for your account.
                </div>
              ) : (
                <div className="grid-1">
                  {matters.map((matter) => (
                    <div key={matter._id} className="glass-panel matter-card" onClick={() => setSelectedMatter(matter)}>
                      <div className="matter-card-accent" />
                      <div className="matter-card-header">
                        <div>
                          <h4 className="title-small" style={{ color: 'var(--accent-primary)', marginBottom: '0.25rem' }}>{matter.title}</h4>
                          <div style={{ fontSize: '0.85rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>{matter.matterNumber}</div>
                        </div>
                        <div className="status-badge">
                          {matter.status || 'Active'}
                        </div>
                      </div>

                      <div className="matter-card-meta">
                        <div className="meta-group">
                          <span className="meta-label">Matter Type</span>
                          <span style={{ fontSize: '0.85rem' }}>{matter.matterType || 'General Representation'}</span>
                        </div>
                        <div className="meta-group">
                          <span className="meta-label">Opened on</span>
                          <span style={{ fontSize: '0.85rem' }}>{new Date(matter.openedAt).toLocaleDateString()}</span>
                        </div>
                        <div className="meta-group">
                          <span className="meta-label">Key Documents</span>
                          <span style={{ fontSize: '0.85rem' }}>{documents.filter(d => String(d.matterId) === String(matter._id)).length} filed</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'My Matters' && selectedMatter && (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div className="glass-panel" style={{
                padding: '2.5rem',
                backgroundColor: 'var(--text-primary)',
                color: '#fff',
                borderRadius: 'var(--radius-md)',
                position: 'relative',
                overflow: 'hidden',
                border: 'none',
                boxShadow: 'var(--shadow-lg)'
              }}>

                {/* Decorative scale background subtle pattern */}
                <div style={{ position: 'absolute', right: '-20px', top: '-10px', fontSize: '15rem', opacity: 0.05, color: '#fff', pointerEvents: 'none' }}>
                  ⚖️
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', position: 'relative', zIndex: 2 }}>
                  <button onClick={() => setSelectedMatter(null)} style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.7)', fontSize: '0.9rem', cursor: 'pointer', marginBottom: '1.5rem', textAlign: 'left', padding: 0 }}>
                    ← Back to Matters
                  </button>

                  <div style={{ fontFamily: 'monospace', color: 'var(--accent-primary)', marginBottom: '0.5rem', letterSpacing: '0.05em', fontSize: '0.85rem' }}>
                    {selectedMatter.matterNumber || 'SLC/2026/0010'}
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <h2 className="title-medium" style={{ color: '#fff', marginBottom: '1.5rem' }}>{selectedMatter.title}</h2>
                    <button className="btn btn-primary" style={{ padding: '0.5rem 1.5rem', backgroundColor: 'var(--accent-primary)', color: 'var(--text-primary)' }}>Edit Matter</button>
                  </div>

                  <div style={{ display: 'flex', gap: '1rem' }}>
                    <div className="status-badge" style={{ backgroundColor: 'rgba(255,255,255,0.1)', borderColor: 'rgba(255,255,255,0.2)', color: '#fff' }}>
                      Status: {selectedMatter.status ? selectedMatter.status.toUpperCase() : 'COMPLETED (JUDGEMENT IN FAVOUR)'}
                    </div>
                    <div className="status-badge" style={{ backgroundColor: 'rgba(255,255,255,0.1)', borderColor: 'rgba(255,255,255,0.2)', color: '#fff', textTransform: 'none' }}>
                      Client ID: <span style={{ fontFamily: 'monospace', marginLeft: '0.25rem' }}>{selectedMatter.clientId || session.clientId}</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid-2" style={{ gap: '2rem', marginTop: '0.5rem' }}>
                <div>
                  <h4 className="title-small" style={{ marginBottom: '1rem', fontSize: '1.25rem' }}>Details</h4>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <div>
                      <div className="meta-label">Description</div>
                      <div style={{ color: 'var(--text-primary)' }}>{selectedMatter.description || 'No description provided.'}</div>
                    </div>
                    <div>
                      <div className="meta-label">Matter Type</div>
                      <div style={{ color: 'var(--text-primary)' }}>{selectedMatter.matterType || 'General'}</div>
                    </div>
                    <div>
                      <div className="meta-label">Matter Priority</div>
                      <div style={{ color: 'var(--text-primary)', textTransform: 'capitalize' }}>{selectedMatter.priority || 'Normal'}</div>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="title-small" style={{ marginBottom: '1rem', fontSize: '1.25rem' }}>Case Details</h4>
                  <div className="glass-panel" style={{ padding: '1.5rem', background: 'rgba(255, 255, 255, 0.02)' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                      <div>
                        <div className="meta-label">Opposing Party</div>
                        <div style={{ color: 'var(--text-primary)' }}>{selectedMatter.opposingParty || 'N/A'}</div>
                      </div>
                      <div>
                        <div className="meta-label">Opposing Counsel</div>
                        <div style={{ color: 'var(--text-primary)' }}>{selectedMatter.opposingCounsel || 'N/A'}</div>
                      </div>
                      {selectedMatter.court?.name && (
                        <div>
                          <div className="meta-label">Court Information</div>
                          <div style={{ color: 'var(--text-primary)' }}>{selectedMatter.court.name}</div>
                          <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>Judge {selectedMatter.court.judge || 'TBD'} • Case {selectedMatter.court.caseNumber}</div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <div className="glass-panel" style={{ padding: '2.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                  <h3 className="title-small">Filed Documents</h3>
                </div>
                <div className="matter-list">
                  {documents.filter(d => String(d.matterId) === String(selectedMatter._id)).length === 0 ? (
                    <div className="text-muted" style={{ padding: '2rem 0', textAlign: 'center' }}>No documents have been filed in this matter.</div>
                  ) : (
                    documents.filter(d => String(d.matterId) === String(selectedMatter._id)).map(doc => (
                      <div key={doc._id} className="matter-item" style={{ cursor: 'pointer' }} onClick={() => handleTabChange('Documents')}>
                        <div>
                          <span className="matter-title" style={{ display: 'block' }}>{doc.name}</span>
                          <span className="meta-label" style={{ display: 'block', marginTop: '0.25rem', opacity: 0.7 }}>Uploaded {new Date(doc.createdAt).toLocaleDateString()}</span>
                        </div>
                        <span className="matter-status">{doc.category || 'Standard'}</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'Invoices' && (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <div>
                  <h3 className="title-medium">Billing & Invoices</h3>
                  <p className="text-secondary">Manage your payments and review past billing histories.</p>
                </div>
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <div style={{ textAlign: 'right' }}>
                    <div className="meta-label">Outstanding Balance</div>
                    <div style={{ fontSize: '1.5rem', fontWeight: 600, color: 'var(--text-primary)' }}>
                      ₦{invoices
                        .filter(i => i.status !== 'paid')
                        .reduce((acc, curr) => {
                          const total = Number(curr.amount) || 0;
                          const paid = Number(curr.amountPaid) || 0;
                          const bal = curr.outstandingBalance !== undefined ? Number(curr.outstandingBalance) : Math.max(0, total - paid);
                          return acc + bal;
                        }, 0)
                        .toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>

              {loading ? (
                <div className="glass-panel text-muted" style={{ textAlign: 'center', padding: '3rem' }}>Loading billing data...</div>
              ) : invoices.length === 0 ? (
                <div className="glass-panel text-muted" style={{ textAlign: 'center', padding: '3rem', borderStyle: 'dashed' }}>
                  You have no active or past invoices on record.
                </div>
              ) : (
                <div className="grid-1">
                  {invoices.map((invoice) => (
                    <div key={invoice._id} className="glass-panel matter-card" style={{ cursor: 'default' }}>
                      <div className="matter-card-header" style={{ alignItems: 'center' }}>
                        <div>
                          <h4 className="title-small" style={{ marginBottom: '0.25rem' }}>{invoice.description || 'Legal Services Rendered'}</h4>
                          <div style={{ fontSize: '0.85rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>{invoice.invoiceNumber}</div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '1.25rem', fontWeight: 'bold' }}>
                              ₦{Number(invoice.amount).toLocaleString()}
                            </div>
                            {Number(invoice.amountPaid || 0) > 0 && invoice.status !== 'paid' && (
                              <div style={{ fontSize: '0.78rem', fontFamily: 'monospace', color: '#10b981' }}>
                                Paid: ₦{Number(invoice.amountPaid).toLocaleString()} • Bal: ₦{Math.max(0, Number(invoice.amount) - Number(invoice.amountPaid)).toLocaleString()}
                              </div>
                            )}
                          </div>
                          <div className="status-badge" style={{
                            backgroundColor: invoice.status === 'paid' ? 'rgba(22, 163, 74, 0.05)' : invoice.status === 'overdue' ? 'rgba(239, 68, 68, 0.05)' : invoice.status === 'partial' ? 'rgba(59, 130, 246, 0.08)' : 'var(--bg-primary)',
                            borderColor: invoice.status === 'paid' ? '#16a34a' : invoice.status === 'overdue' ? '#ef4444' : invoice.status === 'partial' ? '#3b82f6' : 'var(--border-strong)',
                            color: invoice.status === 'paid' ? '#16a34a' : invoice.status === 'overdue' ? '#ef4444' : invoice.status === 'partial' ? '#3b82f6' : 'var(--text-secondary)'
                          }}>
                            {invoice.status.toUpperCase()}
                          </div>
                        </div>
                      </div>

                      <div className="matter-card-meta">
                        <div className="meta-group">
                          <span className="meta-label">Issued On</span>
                          <span style={{ fontSize: '0.85rem' }}>{new Date(invoice.issuedDate || invoice.createdAt).toLocaleDateString()}</span>
                        </div>
                        <div className="meta-group">
                          <span className="meta-label">Due By</span>
                          <span style={{ fontSize: '0.85rem' }}>{new Date(invoice.dueDate || invoice.createdAt).toLocaleDateString()}</span>
                        </div>
                        <div className="meta-group" style={{ marginLeft: 'auto', alignSelf: 'center' }}>
                          {invoice.status !== 'paid' && (
                            <button className="btn btn-primary" style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}>Pay Now</button>
                          )}
                          {invoice.status === 'paid' && (
                            <button className="btn btn-secondary" style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}>Download Receipt</button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'Settings' && (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                <div>
                  <h3 className="title-medium">Profile & Settings</h3>
                  <p className="text-secondary">Manage your organization's contact details and security preferences.</p>
                </div>
                <button className="btn btn-primary">Save Changes</button>
              </div>

              <div className="grid-2" style={{ gap: '2rem' }}>
                {/* Left Column */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                  <div className="glass-panel">
                    <h4 className="title-small" style={{ marginBottom: '1.5rem' }}>General Information</h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                      <div className="input-group">
                        <label className="input-label">Company / Client Name</label>
                        <input type="text" className="input-field" defaultValue={clientInfo?.companyName || clientInfo?.firstName || session.name} disabled style={{ opacity: 0.7, cursor: 'not-allowed' }} />
                      </div>
                      <div className="input-group">
                        <label className="input-label">Client ID Number</label>
                        <input type="text" className="input-field" defaultValue={clientInfo?.clientNumber} disabled style={{ opacity: 0.7, cursor: 'not-allowed' }} />
                      </div>
                      <div className="input-group">
                        <label className="input-label">Primary Entity Type</label>
                        <select className="input-field" defaultValue={clientInfo?.type || 'individual'} disabled style={{ opacity: 0.7, cursor: 'not-allowed' }}>
                          <option value="corporate">Corporate / LLC</option>
                          <option value="individual">Individual / Sole Proprietor</option>
                          <option value="nonprofit">Non-Profit Organization</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="glass-panel">
                    <h4 className="title-small" style={{ marginBottom: '1.5rem' }}>Contact Details</h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                      <div className="input-group">
                        <label className="input-label">Email Address</label>
                        <input type="email" className="input-field" defaultValue={clientInfo?.email || session.email} disabled style={{ opacity: 0.7, cursor: 'not-allowed' }} />
                      </div>
                      <div className="input-group">
                        <label className="input-label">Phone Number</label>
                        <input type="tel" className="input-field" defaultValue={clientInfo?.phone || '+1 (555) 000-0000'} disabled style={{ opacity: 0.7, cursor: 'not-allowed' }} />
                      </div>
                      <div className="input-group">
                        <label className="input-label">Corporate Address</label>
                        <textarea className="input-field" rows={3} defaultValue={clientInfo?.address?.street
                          ? `${clientInfo.address.street}\n${clientInfo.address.city}, ${clientInfo.address.state}\n${clientInfo.address.country}`
                          : ''} disabled style={{ opacity: 0.7, cursor: 'not-allowed' }}></textarea>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
                  <div className="glass-panel">
                    <h4 className="title-small" style={{ marginBottom: '1.5rem' }}>Security & Access</h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', backgroundColor: 'rgba(255,255,255,0.02)', borderRadius: 'var(--radius-md)' }}>
                        <div>
                          <div style={{ fontWeight: 600 }}>Two-Factor Authentication</div>
                          <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Secure your client portal using SMS or App.</div>
                        </div>
                        <button className="btn btn-secondary" style={{ padding: '0.4rem 1rem' }}>Enable</button>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '1rem', backgroundColor: 'rgba(255,255,255,0.02)', borderRadius: 'var(--radius-md)' }}>
                        <div>
                          <div style={{ fontWeight: 600 }}>Password</div>
                          <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                            {clientInfo?.hasPassword
                              ? clientInfo?.passwordUpdatedAt
                                ? `Last changed ${new Date(clientInfo.passwordUpdatedAt).toLocaleDateString()}.`
                                : 'Custom password active.'
                              : 'Using initial Client Number — set a personal password.'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleOpenPasswordModal}
                          className="btn btn-secondary"
                          style={{ padding: '0.4rem 1rem' }}
                        >
                          {clientInfo?.hasPassword ? 'Update' : 'Set Password'}
                        </button>
                      </div>
                      {passwordSuccess && (
                        <div style={{ backgroundColor: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.4)', color: '#10b981', padding: '0.75rem', borderRadius: 'var(--radius-sm)', fontSize: '0.85rem' }}>
                          ✓ {passwordSuccess}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="glass-panel">
                    <h4 className="title-small" style={{ marginBottom: '1.5rem' }}>Notification Preferences</h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                      {['New Document Uploads', 'Invoice Due Reminders', 'Upcoming Court Dates', 'Case Status Updates'].map(pref => (
                        <label key={pref} style={{ display: 'flex', alignItems: 'center', gap: '1rem', cursor: 'not-allowed', opacity: 0.7 }}>
                          <input type="checkbox" defaultChecked disabled style={{ width: '1.25rem', height: '1.25rem', accentColor: 'var(--accent-primary)', cursor: 'not-allowed' }} />
                          <span>{pref}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'Documents' && !selectedMatter && (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
                <div>
                  <h3 className="title-medium">Document Vault</h3>
                  <p className="text-secondary">Securely browse and download files related to your legal matters.</p>
                </div>
                <button
                  onClick={() => setActiveTab('Verification')}
                  className="btn btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', padding: '0.5rem 1.25rem' }}
                >
                  <span>🛡️</span> Verify Document Authenticity
                </button>
              </div>

              {loading ? (
                <div className="glass-panel text-muted" style={{ textAlign: 'center', padding: '3rem' }}>Decrypting vault contents...</div>
              ) : documents.length === 0 ? (
                <div className="glass-panel text-muted" style={{ textAlign: 'center', padding: '3rem', borderStyle: 'dashed' }}>
                  Your document vault is currently empty.
                </div>
              ) : (
                <div className="grid-2">
                  {documents.map((doc) => (
                    <div key={doc._id} className="glass-panel matter-card" style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
                      <div style={{
                        width: '50px', height: '50px',
                        backgroundColor: doc.name?.endsWith('.pdf') ? 'rgba(255, 107, 107, 0.1)' : 'rgba(77, 171, 247, 0.1)',
                        color: doc.name?.endsWith('.pdf') ? '#ff6b6b' : '#339af0',
                        borderRadius: 'var(--radius-sm)',
                        display: 'flex', justifyContent: 'center', alignItems: 'center',
                        fontSize: '1.5rem', fontWeight: 'bold'
                      }}>
                        {doc.name?.endsWith('.pdf') ? 'PDF' : doc.name?.endsWith('.docx') ? 'DOC' : 'TXT'}
                      </div>

                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div className="matter-title truncate" style={{ marginBottom: '0.25rem' }}>{doc.name}</div>
                        <div className="meta-label">
                          {doc.category || 'Legal Document'} • Uploaded {new Date(doc.createdAt).toLocaleDateString()}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                          Ref: {matters.find(m => String(m._id) === String(doc.matterId))?.title || 'General Account'}
                        </div>
                      </div>

                      <div style={{ paddingLeft: '1rem', borderLeft: '1px solid var(--border-subtle)' }}>
                        <a href={doc.fileUrl || '#'} target="_blank" rel="noreferrer" download={doc.name} className="btn-secondary" style={{
                          padding: '0.4rem 1rem',
                          fontSize: '0.85rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          textDecoration: 'none',
                          borderRadius: 'var(--radius-md)',
                          border: '1px solid var(--accent-primary)',
                          color: doc.fileUrl ? 'var(--accent-primary)' : 'var(--text-muted)',
                          cursor: doc.fileUrl ? 'pointer' : 'not-allowed',
                          opacity: doc.fileUrl ? 1 : 0.5
                        }}>
                          Download
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'Calendar' && (
            <CalendarView
              events={events}
              matters={matters}
              onSelectMatter={(matter) => {
                setSelectedMatter(matter);
                setActiveTab('My Matters');
              }}
            />
          )}

          {activeTab === 'Verification' && (
            <ClientVerificationView
              clientInfo={clientInfo}
              matters={matters}
            />
          )}

          {activeTab !== 'Overview' && activeTab !== 'My Matters' && activeTab !== 'Invoices' && activeTab !== 'Settings' && activeTab !== 'Documents' && activeTab !== 'Calendar' && activeTab !== 'Verification' && !selectedMatter && (
            <div className="glass-panel flex-center" style={{ minHeight: '60vh', flexDirection: 'column' }}>
              <div style={{ fontSize: '3rem', opacity: 0.2 }}>🛠️</div>
              <h3 className="title-small mt-2" style={{ marginTop: '1rem' }}>{activeTab} module is under development</h3>
              <p className="text-secondary" style={{ marginTop: '0.5rem' }}>Our team is preparing this tailored experience.</p>
            </div>
          )}
          {isPasswordModalOpen && (
            <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
              <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: '440px', padding: '2rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                  <h3 className="title-small">
                    {clientInfo?.hasPassword ? 'Update Portal Password' : 'Set Portal Password'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsPasswordModalOpen(false)}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '1.5rem', cursor: 'pointer', lineHeight: 1 }}
                  >
                    &times;
                  </button>
                </div>

                {passwordError && (
                  <div style={{ backgroundColor: 'var(--status-danger)', color: 'white', padding: '0.75rem', borderRadius: 'var(--radius-sm)', marginBottom: '1rem', fontSize: '0.85rem' }}>
                    {passwordError}
                  </div>
                )}

                <form onSubmit={handleUpdatePassword} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <div className="input-group" style={{ marginBottom: 0 }}>
                    <label className="input-label">
                      {clientInfo?.hasPassword ? 'Current Password' : 'Client ID Number'}
                    </label>
                    <input
                      type="password"
                      className="input-field"
                      placeholder={clientInfo?.hasPassword ? 'Enter current password' : 'Enter your Client Number'}
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      required
                    />
                  </div>
                  <div className="input-group" style={{ marginBottom: 0 }}>
                    <label className="input-label">New Password (min 6 characters)</label>
                    <input
                      type="password"
                      className="input-field"
                      placeholder="Enter new password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      minLength={6}
                      required
                    />
                  </div>
                  <div className="input-group" style={{ marginBottom: 0 }}>
                    <label className="input-label">Confirm New Password</label>
                    <input
                      type="password"
                      className="input-field"
                      placeholder="Re-enter new password"
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      minLength={6}
                      required
                    />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem' }}>
                    <button
                      type="button"
                      onClick={() => setIsPasswordModalOpen(false)}
                      className="btn btn-secondary"
                      style={{ padding: '0.6rem 1.25rem' }}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={passwordSubmitting}
                      className="btn btn-primary"
                      style={{ padding: '0.6rem 1.25rem' }}
                    >
                      {passwordSubmitting ? 'Updating...' : 'Save Password'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}

export default App;
