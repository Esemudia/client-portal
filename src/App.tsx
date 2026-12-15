import { useState, useEffect, useRef } from 'react';
import {
  fetchMatters,
  fetchDocuments,
  fetchInvoices,
  getClient,
  fetchEvents,
  fetchCommunications,
  markCommunicationAsRead,
  changeClientPassword,
} from './api';
import { getSession, clearSession } from './auth';
import Login from './Login';
import CalendarView from './components/CalendarView';
import ClientVerificationView from './components/ClientVerificationView';
import { downloadInvoicePdf, type ExportInvoiceData } from './utils/invoiceExport';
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
  const [updates, setUpdates] = useState<any[]>([]);
  const [clientInfo, setClientInfo] = useState<any>(null);
  const [selectedMatter, setSelectedMatter] = useState<any>(null);
  const [viewingInvoice, setViewingInvoice] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Updates & Notifications State
  const [notifOpen, setNotifOpen] = useState(false);
  const [updatesFilter, setUpdatesFilter] = useState<'all' | 'unread' | 'matter' | 'general'>('all');
  const [updatesMatterFilter, setUpdatesMatterFilter] = useState<string>('all');
  const [liveAlert, setLiveAlert] = useState<{ title: string; body: string } | null>(null);
  const knownUpdateIdsRef = useRef<Set<string>>(new Set());
  const hasLoadedUpdatesRef = useRef<boolean>(false);

  // Password Update Modal State (Settings -> Security)
  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  // Prevent background page scroll bleed when mobile drawer or modals are open
  useEffect(() => {
    const locked = mobileMenuOpen || Boolean(viewingInvoice) || isPasswordModalOpen;
    if (typeof document !== 'undefined') {
      document.body.style.overflow = locked ? 'hidden' : '';
    }
    return () => {
      if (typeof document !== 'undefined') {
        document.body.style.overflow = '';
      }
    };
  }, [mobileMenuOpen, viewingInvoice, isPasswordModalOpen]);

  useEffect(() => {
    async function loadDashboardData() {
      try {
        const clientId = session?.clientId;
        const clientEmail = session?.email;

        const [mattersData, docsData, invoicesData, clientData, eventsData, commsData] = await Promise.all([
          fetchMatters(),
          fetchDocuments(),
          fetchInvoices(),
          clientId ? getClient(clientId) : Promise.resolve(null),
          fetchEvents(),
          fetchCommunications({
            clientId: clientId || undefined,
            email: clientEmail || undefined,
          }).catch(() => [])
        ]);

        setClientInfo(clientData);
        const isArchivedMatter = (m: any) =>
          String(m?.status || '').trim().toLowerCase() === 'archived';
        const allClientMatters = (mattersData || []).filter(
          (m: any) => String(m.clientId) === String(clientId)
        );
        const archivedMatterIds = new Set(
          allClientMatters.filter(isArchivedMatter).map((m: any) => String(m._id))
        );
        const clientMatters = allClientMatters.filter((m: any) => !isArchivedMatter(m));
        setMatters(clientMatters || []);

        const clientMatterIds = clientMatters.map((m: any) => String(m._id));
        const clientDocs = (docsData || []).filter((d: any) => {
          const mid = d.matterId ? String(d.matterId) : '';
          if (mid && archivedMatterIds.has(mid)) return false;
          return String(d.clientId) === String(clientId) || (mid && clientMatterIds.includes(mid));
        });
        setDocuments(clientDocs || []);

        const clientInvoices = (invoicesData || []).filter((inv: any) =>
          String(inv.clientId) === String(clientId)
        );
        setInvoices(clientInvoices);

        const clientEvents = (eventsData || []).filter((ev: any) => {
          const mid = ev.matterId ? String(ev.matterId) : '';
          if (mid && archivedMatterIds.has(mid)) return false;
          return String(ev.clientId) === String(clientId) || (mid && clientMatterIds.includes(mid));
        }).sort((a: any, b: any) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());
        setEvents(clientEvents);

        const clientUpdates = (Array.isArray(commsData) ? commsData : [])
          .filter((msg: any) => {
            const matchesClient = clientId && String(msg.clientId) === String(clientId);
            const matchesEmail =
              clientEmail &&
              (String(msg.to || '').toLowerCase() === clientEmail.toLowerCase() ||
                (Array.isArray(msg.cc) && msg.cc.some((c: string) => String(c).toLowerCase() === clientEmail.toLowerCase())));
            const matchesMatter = msg.matterId && clientMatterIds.includes(String(msg.matterId));
            return matchesClient || matchesEmail || matchesMatter;
          })
          .sort((a: any, b: any) => new Date(b.sentAt || b.createdAt || 0).getTime() - new Date(a.sentAt || a.createdAt || 0).getTime());

        setUpdates(clientUpdates);
        clientUpdates.forEach((u: any) => {
          if (u._id || u.id) knownUpdateIdsRef.current.add(String(u._id || u.id));
        });
        hasLoadedUpdatesRef.current = true;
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

  // Poll for new firm / matter updates every 30 seconds so clients receive live alerts
  useEffect(() => {
    if (!session) return;
    const interval = setInterval(async () => {
      try {
        const comms = await fetchCommunications({
          clientId: session.clientId || undefined,
          email: session.email || undefined,
        }).catch(() => []);
        if (!Array.isArray(comms)) return;
        const sorted = [...comms].sort(
          (a: any, b: any) => new Date(b.sentAt || b.createdAt || 0).getTime() - new Date(a.sentAt || a.createdAt || 0).getTime(),
        );
        if (hasLoadedUpdatesRef.current) {
          const newest = sorted.find((u: any) => {
            const uid = String(u._id || u.id || '');
            return uid && !knownUpdateIdsRef.current.has(uid);
          });
          if (newest) {
            setLiveAlert({
              title: newest.subject || 'New Update from Stalwart Law Consult',
              body: (newest.body || newest.message || '').slice(0, 120),
            });
            setTimeout(() => setLiveAlert(null), 8000);
          }
        }
        sorted.forEach((u: any) => {
          if (u._id || u.id) knownUpdateIdsRef.current.add(String(u._id || u.id));
        });
        setUpdates(sorted);
      } catch {
        // silent poll
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [session]);

  const handleSignOut = () => {
    clearSession();
    setSession(null);
  };

  // Shared Invoice Balance Helpers (identical on Dashboard & Billing/Invoices)
  const getInvoicePaid = (inv: any): number => {
    const total = Number(inv?.amount) || 0;
    const paid = Number(inv?.amountPaid) || 0;
    if (inv?.status === 'paid' && paid === 0 && total > 0) return total;
    return Math.min(total, Math.max(0, paid));
  };

  const getInvoiceOutstanding = (inv: any): number => {
    if (inv?.status === 'paid') return 0;
    const total = Number(inv?.amount) || 0;
    const paid = getInvoicePaid(inv);
    if (inv?.outstandingBalance !== undefined && inv?.outstandingBalance !== null) {
      return Math.max(0, Number(inv.outstandingBalance));
    }
    return Math.max(0, Number((total - paid).toFixed(2)));
  };

  const totalInvoicedAmount = invoices.reduce((sum, inv) => sum + (Number(inv.amount) || 0), 0);
  const totalPaidAmount = invoices.reduce((sum, inv) => sum + getInvoicePaid(inv), 0);
  const totalOutstandingBalance = invoices.reduce((sum, inv) => sum + getInvoiceOutstanding(inv), 0);
  const openBalanceInvoices = invoices.filter(inv => getInvoiceOutstanding(inv) > 0);

  const getMatterSuitNumber = (m: any): string =>
    String(m?.suitNumber || m?.court?.suitNumber || m?.court?.caseNumber || '').trim();

  const getUpdateMatterDisplay = (msg: any) => {
    const linked = msg?.matterId
      ? matters.find(
          (m: any) =>
            String(m._id) === String(msg.matterId) ||
            (m.matterNumber && String(m.matterNumber) === String(msg.matterId)),
        )
      : null;
    const suitNo = getMatterSuitNumber(linked) || String(msg?.suitNumber || '').trim();
    const baseTitle =
      msg?.matterTitle ||
      (linked
        ? `${linked.matterNumber ? `[${linked.matterNumber}] ` : ''}${linked.title || ''}`.trim()
        : '');
    const titleHasSuitNo = Boolean(suitNo && baseTitle.toLowerCase().includes(suitNo.toLowerCase()));
    return { linked, suitNo, baseTitle, showSeparateSuitNo: Boolean(suitNo && !titleHasSuitNo) };
  };

  // Color-coded Matter / Case Status styling (supports both light cards & dark hero banner)
  const getMatterStatusStyle = (rawStatus?: string, onDark = false) => {
    const normalized = String(rawStatus || 'active').trim().toLowerCase().replace(/[\s-]+/g, '_');
    const label = String(rawStatus || 'Active')
      .replace(/_/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

    if (['active', 'open', 'ongoing', 'in_progress', 'hearing'].includes(normalized)) {
      return onDark
        ? { label, bg: 'rgba(34, 197, 94, 0.22)', border: '#4ade80', color: '#86efac', dot: '#22c55e' }
        : { label, bg: 'rgba(22, 163, 74, 0.12)', border: 'rgba(22, 163, 74, 0.45)', color: '#15803d', dot: '#16a34a' };
    }
    if (['pending', 'awaiting', 'needs_action', 'under_review', 'review', 'filing'].includes(normalized)) {
      return onDark
        ? { label, bg: 'rgba(245, 158, 11, 0.22)', border: '#fbbf24', color: '#fde68a', dot: '#f59e0b' }
        : { label, bg: 'rgba(245, 158, 11, 0.13)', border: 'rgba(217, 119, 6, 0.45)', color: '#b45309', dot: '#f59e0b' };
    }
    if (['on_hold', 'stayed', 'adjourned', 'paused', 'suspended'].includes(normalized)) {
      return onDark
        ? { label, bg: 'rgba(249, 115, 22, 0.22)', border: '#fb923c', color: '#fed7aa', dot: '#f97316' }
        : { label, bg: 'rgba(249, 115, 22, 0.12)', border: 'rgba(234, 88, 12, 0.45)', color: '#c2410c', dot: '#f97316' };
    }
    if (['completed', 'concluded', 'settled', 'resolved', 'won', 'finished'].includes(normalized) || normalized.includes('judgement') || normalized.includes('judgment')) {
      return onDark
        ? { label, bg: 'rgba(14, 165, 233, 0.22)', border: '#38bdf8', color: '#bae6fd', dot: '#0ea5e9' }
        : { label, bg: 'rgba(14, 165, 233, 0.12)', border: 'rgba(2, 132, 199, 0.45)', color: '#0369a1', dot: '#0284c7' };
    }
    if (['archived'].includes(normalized)) {
      return onDark
        ? { label, bg: 'rgba(167, 139, 250, 0.22)', border: '#a78bfa', color: '#ddd6fe', dot: '#8b5cf6' }
        : { label, bg: 'rgba(139, 92, 246, 0.12)', border: 'rgba(124, 58, 237, 0.4)', color: '#6d28d9', dot: '#7c3aed' };
    }
    if (['urgent', 'overdue', 'lost', 'dismissed', 'rejected', 'cancelled', 'canceled'].includes(normalized)) {
      return onDark
        ? { label, bg: 'rgba(239, 68, 68, 0.22)', border: '#f87171', color: '#fecaca', dot: '#ef4444' }
        : { label, bg: 'rgba(239, 68, 68, 0.12)', border: 'rgba(220, 38, 38, 0.45)', color: '#b91c1c', dot: '#ef4444' };
    }
    if (['closed', 'inactive', 'withdrawn'].includes(normalized)) {
      return onDark
        ? { label, bg: 'rgba(148, 163, 184, 0.22)', border: '#94a3b8', color: '#e2e8f0', dot: '#94a3b8' }
        : { label, bg: 'rgba(100, 116, 139, 0.14)', border: 'rgba(100, 116, 139, 0.4)', color: '#475569', dot: '#64748b' };
    }
    return onDark
      ? { label, bg: 'rgba(213, 170, 109, 0.2)', border: '#D5AA6D', color: '#f3dec0', dot: '#D5AA6D' }
      : { label, bg: 'rgba(213, 170, 109, 0.16)', border: 'rgba(184, 140, 75, 0.45)', color: '#926d35', dot: '#b88c4b' };
  };

  const buildExportInvoiceData = (inv: any): ExportInvoiceData => {
    const linkedMatter = inv?.caseId
      ? matters.find(m => String(m._id) === String(inv.caseId))
      : null;
    const resolvedClientName =
      clientInfo?.companyName ||
      `${clientInfo?.firstName || ''} ${clientInfo?.lastName || ''}`.trim() ||
      session?.name ||
      'Valued Client';
    return {
      invoiceNumber: inv?.invoiceNumber || `INV-${String(inv?._id || '').slice(-6).toUpperCase()}`,
      description: inv?.description || 'Legal Services Rendered',
      status: inv?.status || 'unpaid',
      amount: Number(inv?.amount) || 0,
      amountPaid: getInvoicePaid(inv),
      outstandingBalance: getInvoiceOutstanding(inv),
      issuedDate: inv?.issuedDate || inv?.createdAt,
      dueDate: inv?.dueDate || inv?.createdAt,
      createdAt: inv?.createdAt,
      payments: Array.isArray(inv?.payments) ? inv.payments : [],
      clientName: resolvedClientName,
      clientEmail: clientInfo?.email || session?.email,
      clientNumber: clientInfo?.clientNumber,
      matterTitle: linkedMatter
        ? `${linkedMatter.matterNumber ? `[${linkedMatter.matterNumber}] ` : ''}${linkedMatter.title || ''}`.trim()
        : undefined,
      logoUrl: logo,
    };
  };

  const handleDownloadInvoice = async (inv: any) => {
    await downloadInvoicePdf(buildExportInvoiceData(inv));
  };

  const unreadUpdates = updates.filter((u: any) => u.isRead === false);
  const upcomingAlerts = events.filter((ev: any) => {
    const t = new Date(ev.startDate).getTime();
    const now = Date.now();
    return t >= now - 86400000 && t <= now + 7 * 86400000;
  });
  const totalAlertCount =
    unreadUpdates.length +
    upcomingAlerts.length +
    (totalOutstandingBalance > 0 ? 1 : 0);

  const handleMarkUpdateRead = async (msg: any) => {
    const id = msg?._id || msg?.id;
    if (!id || msg.isRead === true) return;
    setUpdates(prev => prev.map(u => ((u._id || u.id) === id ? { ...u, isRead: true } : u)));
    try {
      await markCommunicationAsRead(id);
    } catch {
      // ignore network error
    }
  };

  const handleMarkAllUpdatesRead = async () => {
    const targets = updates.filter(u => u.isRead === false);
    if (targets.length === 0) return;
    setUpdates(prev => prev.map(u => ({ ...u, isRead: true })));
    await Promise.all(
      targets.map(u => markCommunicationAsRead(u._id || u.id).catch(() => null)),
    );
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

  const navigation = ['Overview', 'Updates', 'My Matters', 'Invoices', 'Calendar', 'Settings'];

  const handleTabChange = (item: string) => {
    setActiveTab(item);
    setSelectedMatter(null);
    setMobileMenuOpen(false);
    setNotifOpen(false);
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  return (
    <div className="portal-layout">
      {/* Mobile Sticky Header Bar (< 1024px) */}
      <div className="mobile-topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}>
          <div
            className="brand-logo"
            style={{
              width: '34px',
              height: '34px',
              background: 'transparent',
              boxShadow: 'none',
              padding: '2px',
            }}
          >
            <img src={logo} alt="StalwartLC" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ color: 'var(--accent-primary)', fontFamily: 'var(--font-serif)', fontWeight: 700, fontSize: '1.05rem', lineHeight: 1.1 }}>
              StalwartLC
            </div>
            <div style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.7)' }} className="truncate">
              {selectedMatter ? 'Case Details' : activeTab}
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button
            type="button"
            className="notif-bell-btn mobile"
            aria-label="Notifications and alerts"
            onClick={() => setNotifOpen(v => !v)}
          >
            <span>🔔</span>
            {totalAlertCount > 0 && <span className="notif-badge">{totalAlertCount}</span>}
          </button>
          <button
            type="button"
            className="mobile-menu-btn"
            aria-label="Toggle navigation menu"
            onClick={() => setMobileMenuOpen(v => !v)}
          >
            {mobileMenuOpen ? '✕' : '☰'}
          </button>
        </div>
      </div>

      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar Navigation */}
      <aside className={`portal-sidebar glass-panel ${mobileMenuOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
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
          <button
            type="button"
            className="sidebar-close-btn"
            aria-label="Close navigation menu"
            onClick={() => setMobileMenuOpen(false)}
          >
            ✕
          </button>
        </div>

        <nav className="sidebar-nav">
          <ul>
            {navigation.map((item) => (
              <li key={item}>
                <button
                  className={`nav-btn ${activeTab === item ? 'active' : ''}`}
                  onClick={() => handleTabChange(item)}
                >
                  <span>{item}</span>
                  {item === 'Updates' && unreadUpdates.length > 0 && (
                    <span className="nav-unread-pill">{unreadUpdates.length}</span>
                  )}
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
            <h2 className="title-medium">{selectedMatter ? 'Case Details' : activeTab === 'Updates' ? 'Messages & Matter Updates' : activeTab}</h2>
          </div>

          <div className="header-actions" style={{ alignItems: 'center' }}>
            {totalOutstandingBalance > 0 && (
              <button
                type="button"
                onClick={() => handleTabChange('Invoices')}
                className="status-badge"
                style={{
                  cursor: 'pointer',
                  backgroundColor: 'rgba(239, 68, 68, 0.08)',
                  borderColor: 'rgba(239, 68, 68, 0.4)',
                  color: '#ef4444',
                }}
                title="View Billing & Outstanding Balance"
              >
                Outstanding: ₦{totalOutstandingBalance.toLocaleString()}
              </button>
            )}
            <button
              type="button"
              className="notif-bell-btn desktop-only-bell"
              aria-label="Notifications and alerts"
              onClick={() => setNotifOpen(v => !v)}
              title="Notifications & Alerts"
            >
              <span>🔔</span>
              {totalAlertCount > 0 && <span className="notif-badge">{totalAlertCount}</span>}
            </button>
          </div>
        </header>

        {/* Notifications & Alerts Popover */}
        {notifOpen && (
          <>
            <div
              style={{ position: 'fixed', inset: 0, zIndex: 55 }}
              onClick={() => setNotifOpen(false)}
            />
            <div className="notif-dropdown animate-fade-in">
              <div style={{ padding: '0.95rem 1rem', borderBottom: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                    Notifications &amp; Alerts ({totalAlertCount})
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Matter updates, firm messages, deadlines &amp; billing alerts
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  style={{ background: 'none', border: 'none', fontSize: '1.1rem', cursor: 'pointer', color: 'var(--text-muted)' }}
                >
                  ✕
                </button>
              </div>

              {totalAlertCount === 0 ? (
                <div style={{ padding: '2rem 1rem', textAlign: 'center', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  You&apos;re all caught up — no unread alerts right now.
                </div>
              ) : (
                <div>
                  {unreadUpdates.map((u: any) => (
                    <div
                      key={u._id || u.id}
                      className="notif-item unread"
                      onClick={() => {
                        handleMarkUpdateRead(u);
                        setNotifOpen(false);
                        const linkedMatter = u.matterId
                          ? matters.find(m => String(m._id) === String(u.matterId))
                          : null;
                        if (linkedMatter) {
                          setActiveTab('My Matters');
                          setSelectedMatter(linkedMatter);
                        } else {
                          handleTabChange('Updates');
                        }
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.2rem' }}>
                        <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--accent-hover)', textTransform: 'uppercase' }}>
                          📨 {u.matterTitle ? 'Matter Update' : 'Firm Message'}
                        </span>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                          {new Date(u.sentAt || u.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                        {u.subject || 'New Update from Administration'}
                      </div>
                      {(() => {
                        const meta = getUpdateMatterDisplay(u);
                        if (!meta.baseTitle && !meta.suitNo) return null;
                        return (
                          <div style={{ fontSize: '0.73rem', color: 'var(--accent-hover)', fontWeight: 600, marginTop: '0.15rem' }}>
                            ⚖️ {meta.baseTitle}
                            {meta.showSeparateSuitNo ? ` • Suit No: ${meta.suitNo}` : ''}
                          </div>
                        );
                      })()}
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }} className="truncate">
                        {u.body || u.message}
                      </div>
                    </div>
                  ))}

                  {totalOutstandingBalance > 0 && (
                    <div
                      className="notif-item"
                      onClick={() => handleTabChange('Invoices')}
                    >
                      <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#ef4444', textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                        💳 Billing Balance Alert
                      </div>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                        Outstanding Balance: ₦{totalOutstandingBalance.toLocaleString()}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                        {openBalanceInvoices.length} open {openBalanceInvoices.length === 1 ? 'invoice' : 'invoices'} awaiting settlement.
                      </div>
                    </div>
                  )}

                  {upcomingAlerts.map((ev: any) => (
                    <div
                      key={ev._id}
                      className="notif-item"
                      onClick={() => handleTabChange('Calendar')}
                    >
                      <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#3b82f6', textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                        📅 Upcoming Date
                      </div>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem', color: 'var(--text-primary)' }}>
                        {ev.title}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                        {new Date(ev.startDate).toLocaleDateString()} {ev.location ? `• ${ev.location}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ padding: '0.75rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-primary)' }}>
                <button
                  type="button"
                  onClick={() => handleTabChange('Updates')}
                  style={{ background: 'none', border: 'none', color: 'var(--accent-hover)', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer' }}
                >
                  View All Updates →
                </button>
                {unreadUpdates.length > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllUpdatesRead}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: '0.78rem', cursor: 'pointer', textDecoration: 'underline' }}
                  >
                    Mark all read
                  </button>
                )}
              </div>
            </div>
          </>
        )}

        {/* Live New-Message Toast Alert */}
        {liveAlert && (
          <div
            className="live-toast-alert animate-fade-in"
            onClick={() => {
              setLiveAlert(null);
              handleTabChange('Updates');
            }}
          >
            <span style={{ fontSize: '1.25rem' }}>🔔</span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: '0.72rem', color: 'var(--accent-primary)', fontWeight: 700, textTransform: 'uppercase' }}>
                New Update Received
              </div>
              <div style={{ fontWeight: 600, fontSize: '0.9rem', marginTop: '0.15rem' }}>{liveAlert.title}</div>
              {liveAlert.body && (
                <div style={{ fontSize: '0.78rem', color: 'rgba(255,255,255,0.75)', marginTop: '0.2rem' }}>
                  {liveAlert.body}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setLiveAlert(null);
              }}
              style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.65)', cursor: 'pointer', fontSize: '1rem' }}
            >
              ✕
            </button>
          </div>
        )}

        <div className="portal-content animate-fade-in" style={{ animationDelay: '100ms' }}>
          {activeTab === 'Overview' && !selectedMatter && (
            <div>
              {/* Unread Messages / Matter Updates Alert Banner */}
              {unreadUpdates.length > 0 && (
                <div className="alert-banner update-alert">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
                    <span style={{ fontSize: '1.4rem' }}>🔔</span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                        You have {unreadUpdates.length} unread {unreadUpdates.length === 1 ? 'update' : 'updates'} from Stalwart Law Consult
                      </div>
                      <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        Latest: <strong>{unreadUpdates[0].subject || 'Official Update'}</strong>
                        {(() => {
                          const meta = getUpdateMatterDisplay(unreadUpdates[0]);
                          if (!meta.baseTitle && !meta.suitNo) return null;
                          return ` (${meta.baseTitle}${meta.showSeparateSuitNo ? ` • Suit No: ${meta.suitNo}` : ''})`;
                        })()}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTabChange('Updates')}
                    className="btn btn-primary"
                    style={{ padding: '0.5rem 1.1rem', fontSize: '0.82rem' }}
                  >
                    Read Updates →
                  </button>
                </div>
              )}

              <div className="grid-2">
                <div className="glass-panel">
                  <h3 className="title-small" style={{ marginBottom: '1rem' }}>Active Matters</h3>
                  <div className="matter-list">
                    {loading ? (
                      <div className="text-muted">Loading matters...</div>
                    ) : matters && matters.length > 0 ? (
                      matters.slice(0, 3).map((matter) => {
                        const st = getMatterStatusStyle(matter.status);
                        const suitNo = getMatterSuitNumber(matter);
                        return (
                          <div key={matter._id} className="matter-item" onClick={() => { setActiveTab('My Matters'); setSelectedMatter(matter); }} style={{ cursor: 'pointer' }}>
                            <div style={{ minWidth: 0 }}>
                              <span className="matter-title" style={{ display: 'block' }}>{matter.title}</span>
                              {suitNo && (
                                <span style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                                  Suit No: {suitNo}
                                </span>
                              )}
                            </div>
                            <span
                              className="matter-status"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                backgroundColor: st.bg,
                                border: `1px solid ${st.border}`,
                                color: st.color,
                                fontWeight: 600,
                                flexShrink: 0,
                              }}
                            >
                              <span style={{ width: '7px', height: '7px', borderRadius: '50%', backgroundColor: st.dot, display: 'inline-block' }} />
                              {st.label}
                            </span>
                          </div>
                        );
                      })
                    ) : (
                      <div className="text-muted">No active matters.</div>
                    )}
                  </div>
                </div>

                {/* Recent Messages & Matter Updates Card on Dashboard (2nd item, before Recent Documents) */}
                <div className="glass-panel" style={{ display: 'flex', flexDirection: 'column' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <h3 className="title-small">Recent Messages &amp; Matter Updates</h3>
                      {unreadUpdates.length > 0 && (
                        <span className="status-badge" style={{ backgroundColor: '#ef4444', color: '#fff', borderColor: '#ef4444' }}>
                          {unreadUpdates.length} New
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleTabChange('Updates')}
                      style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: '0.85rem', cursor: 'pointer', fontWeight: 600 }}
                    >
                      Open All Updates →
                    </button>
                  </div>

                  {loading ? (
                    <p className="text-muted">Loading updates...</p>
                  ) : updates.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '1.5rem 0', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                      No messages or matter updates received yet. Updates sent by Stalwart Administration will appear here.
                    </div>
                  ) : (
                    <div className="matter-list">
                      {updates.slice(0, 3).map((msg: any) => (
                        <div
                          key={msg._id || msg.id}
                          className="matter-item"
                          style={{
                            cursor: 'pointer',
                            borderLeft: msg.isRead === false ? '4px solid var(--accent-primary)' : undefined,
                            backgroundColor: msg.isRead === false ? 'rgba(213, 170, 109, 0.08)' : undefined,
                          }}
                          onClick={() => {
                            handleMarkUpdateRead(msg);
                            handleTabChange('Updates');
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                              {msg.isRead === false && (
                                <span style={{ fontSize: '0.65rem', fontWeight: 700, padding: '1px 6px', borderRadius: '4px', background: 'var(--accent-primary)', color: 'var(--text-primary)' }}>
                                  NEW
                                </span>
                              )}
                              <span className="matter-title">{msg.subject || 'Official Firm Update'}</span>
                              {(() => {
                                const meta = getUpdateMatterDisplay(msg);
                                if (!meta.baseTitle && !meta.suitNo) return null;
                                return (
                                  <>
                                    {meta.baseTitle && (
                                      <span style={{ fontSize: '0.72rem', color: 'var(--accent-hover)', fontWeight: 600 }}>
                                        • ⚖️ {meta.baseTitle}
                                      </span>
                                    )}
                                    {meta.showSeparateSuitNo && (
                                      <span
                                        style={{
                                          fontSize: '0.72rem',
                                          fontFamily: 'monospace',
                                          fontWeight: 700,
                                          padding: '0.1rem 0.45rem',
                                          borderRadius: '4px',
                                          backgroundColor: 'rgba(213, 170, 109, 0.16)',
                                          border: '1px solid rgba(213, 170, 109, 0.45)',
                                          color: 'var(--text-primary)',
                                        }}
                                      >
                                        Suit No: {meta.suitNo}
                                      </span>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                            <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginTop: '0.25rem' }} className="truncate">
                              {msg.body || msg.message}
                            </p>
                            {(msg.nextStep || msg.followUpDate) && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem', marginTop: '0.35rem', fontSize: '0.75rem' }}>
                                {msg.nextStep && (
                                  <span style={{ padding: '0.15rem 0.5rem', borderRadius: '4px', backgroundColor: 'rgba(245, 158, 11, 0.14)', border: '1px solid rgba(217, 119, 6, 0.35)', color: '#b45309', fontWeight: 600 }}>
                                    🎯 Next Step: {msg.nextStep.length > 65 ? `${msg.nextStep.slice(0, 62)}...` : msg.nextStep}
                                  </span>
                                )}
                                {msg.followUpDate && (
                                  <span style={{ padding: '0.15rem 0.5rem', borderRadius: '4px', backgroundColor: 'rgba(59, 130, 246, 0.12)', border: '1px solid rgba(59, 130, 246, 0.35)', color: '#1d4ed8', fontWeight: 600 }}>
                                    📅 Follow-Up: {new Date(msg.followUpDate).toLocaleDateString()}
                                    {msg.followUpTime ? ` • ${msg.followUpTime}` : ''}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                            {new Date(msg.sentAt || msg.createdAt).toLocaleDateString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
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

                <div className="glass-panel" style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <h3 className="title-small">Billing &amp; Outstanding Balances</h3>
                    <button onClick={() => handleTabChange('Invoices')} style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: '0.85rem', cursor: 'pointer', outline: 'none', fontWeight: 600 }}>View Invoices →</button>
                  </div>

                  {/* Exact Outstanding Balance matching Billing/Invoices */}
                  <div style={{
                    padding: '1rem 1.15rem',
                    marginBottom: '0.9rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: totalOutstandingBalance > 0 ? 'rgba(239, 68, 68, 0.06)' : 'rgba(22, 163, 74, 0.06)',
                    border: `1px solid ${totalOutstandingBalance > 0 ? 'rgba(239, 68, 68, 0.3)' : 'rgba(22, 163, 74, 0.3)'}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                  }}>
                    <div>
                      <span className="meta-label" style={{ color: totalOutstandingBalance > 0 ? '#ef4444' : '#16a34a' }}>
                        Outstanding Balance
                      </span>
                      <div style={{ fontSize: 'clamp(1.35rem, 2.8vw, 1.75rem)', fontWeight: 700, color: totalOutstandingBalance > 0 ? '#ef4444' : '#16a34a', marginTop: '0.15rem', wordBreak: 'break-word' }}>
                        ₦{totalOutstandingBalance.toLocaleString()}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      <div>Total Invoiced: <strong>₦{totalInvoicedAmount.toLocaleString()}</strong></div>
                      <div style={{ color: '#16a34a' }}>Total Paid: <strong>₦{totalPaidAmount.toLocaleString()}</strong></div>
                    </div>
                  </div>

                  {/* Itemized Outstanding Invoices (matches Billing tab) */}
                  {openBalanceInvoices.length > 0 ? (
                    <div className="matter-list" style={{ gap: '0.6rem' }}>
                      {openBalanceInvoices.slice(0, 3).map((inv) => {
                        const paid = getInvoicePaid(inv);
                        const bal = getInvoiceOutstanding(inv);
                        return (
                          <div
                            key={inv._id}
                            className="matter-item"
                            style={{ cursor: 'pointer', padding: '0.75rem 0.9rem' }}
                            onClick={() => setViewingInvoice(inv)}
                          >
                            <div style={{ minWidth: 0 }}>
                              <div className="matter-title truncate" style={{ fontSize: '0.88rem' }}>
                                {inv.description || inv.invoiceNumber}
                              </div>
                              <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                                {inv.invoiceNumber} • Due {new Date(inv.dueDate || inv.createdAt).toLocaleDateString()}
                              </div>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexShrink: 0 }}>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: '#ef4444', fontFamily: 'monospace' }}>
                                  Bal: ₦{bal.toLocaleString()}
                                </div>
                                {paid > 0 && (
                                  <div style={{ fontSize: '0.7rem', color: '#16a34a', fontFamily: 'monospace' }}>
                                    Paid: ₦{paid.toLocaleString()} / ₦{Number(inv.amount).toLocaleString()}
                                  </div>
                                )}
                              </div>
                              <button
                                type="button"
                                title="Download Invoice PDF"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDownloadInvoice(inv);
                                }}
                                className="btn btn-secondary"
                                style={{ padding: '0.35rem 0.65rem', fontSize: '0.75rem', whiteSpace: 'nowrap' }}
                              >
                                ⬇️ PDF
                              </button>
                            </div>
                          </div>
                        );
                      })}
                      {openBalanceInvoices.length > 3 && (
                        <button
                          type="button"
                          onClick={() => handleTabChange('Invoices')}
                          className="btn btn-secondary w-full"
                          style={{ padding: '0.5rem', fontSize: '0.8rem' }}
                        >
                          View all {openBalanceInvoices.length} outstanding invoices →
                        </button>
                      )}
                    </div>
                  ) : (
                    <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.85rem', color: '#16a34a', backgroundColor: 'rgba(22, 163, 74, 0.05)', borderRadius: 'var(--radius-md)' }}>
                      ✓ All invoices are settled in full.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ── UPDATES & MESSAGES TAB ── */}
          {activeTab === 'Updates' && !selectedMatter && (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div className="section-header-row" style={{ marginBottom: 0 }}>
                <div>
                  <h3 className="title-medium">Messages &amp; Matter Updates</h3>
                  <p className="text-secondary">
                    Official updates, case progress notices, and messages from Stalwart Law Consult Administration.
                  </p>
                </div>
                {unreadUpdates.length > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllUpdatesRead}
                    className="btn btn-secondary"
                    style={{ padding: '0.5rem 1rem', fontSize: '0.82rem' }}
                  >
                    ✓ Mark All as Read ({unreadUpdates.length})
                  </button>
                )}
              </div>

              {/* Filter Bar */}
              <div className="glass-panel" style={{ padding: '1rem 1.25rem', display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center', justifyContent: 'space-between' }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                  {(
                    [
                      { id: 'all', label: `All (${updates.length})` },
                      { id: 'unread', label: `Unread (${unreadUpdates.length})` },
                      { id: 'matter', label: `Matter Updates (${updates.filter(u => Boolean(u.matterId || u.matterTitle)).length})` },
                      { id: 'general', label: `General (${updates.filter(u => !u.matterId && !u.matterTitle).length})` },
                    ] as const
                  ).map(tab => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setUpdatesFilter(tab.id)}
                      className={updatesFilter === tab.id ? 'btn btn-primary' : 'btn btn-secondary'}
                      style={{ padding: '0.4rem 0.85rem', fontSize: '0.78rem' }}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {matters.length > 0 && (
                  <select
                    value={updatesMatterFilter}
                    onChange={(e) => setUpdatesMatterFilter(e.target.value)}
                    className="input-field"
                    style={{ padding: '0.45rem 0.75rem', fontSize: '0.82rem', flex: '1 1 180px', maxWidth: '100%' }}
                  >
                    <option value="all">All Matters</option>
                    {matters.map((m: any) => (
                      <option key={m._id} value={String(m._id)}>
                        {m.title}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {(() => {
                const visibleUpdates = updates.filter((u: any) => {
                  if (updatesFilter === 'unread' && u.isRead !== false) return false;
                  if (updatesFilter === 'matter' && !u.matterId && !u.matterTitle) return false;
                  if (updatesFilter === 'general' && (u.matterId || u.matterTitle)) return false;
                  if (updatesMatterFilter !== 'all' && String(u.matterId) !== updatesMatterFilter) return false;
                  return true;
                });

                if (loading) {
                  return <div className="glass-panel text-muted" style={{ textAlign: 'center', padding: '3rem' }}>Loading updates &amp; messages...</div>;
                }
                if (visibleUpdates.length === 0) {
                  return (
                    <div className="glass-panel text-muted" style={{ textAlign: 'center', padding: '3rem', borderStyle: 'dashed' }}>
                      <div style={{ fontSize: '2rem', marginBottom: '0.5rem', opacity: 0.5 }}>✉️</div>
                      <div>No updates or messages match the selected filter.</div>
                    </div>
                  );
                }

                return (
                  <div className="grid-1">
                    {visibleUpdates.map((msg: any) => {
                      const linkedMatter = msg.matterId
                        ? matters.find(m => String(m._id) === String(msg.matterId))
                        : null;
                      return (
                        <div
                          key={msg._id || msg.id}
                          className="glass-panel"
                          onClick={() => handleMarkUpdateRead(msg)}
                          style={{
                            borderLeft: msg.isRead === false ? '4px solid var(--accent-primary)' : '1px solid var(--border-subtle)',
                            backgroundColor: msg.isRead === false ? 'rgba(213, 170, 109, 0.06)' : undefined,
                            cursor: msg.isRead === false ? 'pointer' : 'default',
                          }}
                        >
                          <div className="matter-card-header" style={{ marginBottom: '0.85rem' }}>
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.25rem' }}>
                                {msg.isRead === false && (
                                  <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 7px', borderRadius: '4px', background: '#ef4444', color: '#fff' }}>
                                    NEW
                                  </span>
                                )}
                                <h4 className="title-small" style={{ margin: 0 }}>{msg.subject || 'Official Update'}</h4>
                              </div>
                              <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: '0.35rem 0.85rem' }}>
                                <span>From: <strong style={{ color: 'var(--text-primary)' }}>{msg.senderName || msg.from || 'Stalwart Administration'}</strong></span>
                                <span>{new Date(msg.sentAt || msg.createdAt).toLocaleString()}</span>
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                              {(() => {
                                const meta = getUpdateMatterDisplay(msg);
                                if (!meta.baseTitle && !meta.suitNo) return null;
                                return (
                                  <>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleMarkUpdateRead(msg);
                                        if (linkedMatter) {
                                          setActiveTab('My Matters');
                                          setSelectedMatter(linkedMatter);
                                        }
                                      }}
                                      className="status-badge"
                                      style={{
                                        cursor: linkedMatter ? 'pointer' : 'default',
                                        backgroundColor: 'var(--accent-subtle)',
                                        borderColor: 'var(--accent-primary)',
                                        color: 'var(--text-primary)',
                                        textTransform: 'none',
                                      }}
                                    >
                                      ⚖️ {meta.baseTitle || linkedMatter?.title}
                                      {meta.showSeparateSuitNo ? ` • Suit No: ${meta.suitNo}` : ''}
                                    </button>
                                  </>
                                );
                              })()}
                              {msg.emailStatus === 'sent' && (
                                <span className="status-badge" style={{ backgroundColor: 'rgba(22, 163, 74, 0.08)', borderColor: '#16a34a', color: '#16a34a', textTransform: 'none' }}>
                                  📧 Emailed
                                </span>
                              )}
                              {msg.isRead === false && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMarkUpdateRead(msg);
                                  }}
                                  className="btn btn-secondary"
                                  style={{ padding: '0.3rem 0.7rem', fontSize: '0.75rem' }}
                                >
                                  Mark Read
                                </button>
                              )}
                            </div>
                          </div>

                          <div style={{
                            fontSize: '0.92rem',
                            color: 'var(--text-primary)',
                            whiteSpace: 'pre-wrap',
                            lineHeight: 1.65,
                            padding: '1rem',
                            background: 'var(--bg-primary)',
                            borderRadius: 'var(--radius-md)',
                            border: '1px solid var(--border-subtle)',
                          }}>
                            {msg.body || msg.message}
                          </div>

                          {(msg.nextStep || msg.followUpDate) && (
                            <div style={{
                              marginTop: '0.85rem',
                              padding: '0.9rem 1rem',
                              borderRadius: 'var(--radius-md)',
                              background: 'rgba(245, 158, 11, 0.09)',
                              border: '1px solid rgba(217, 119, 6, 0.35)',
                              borderLeft: '4px solid var(--accent-primary)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.5rem',
                            }}>
                              <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#92400e' }}>
                                🎯 Action / Next Step &amp; Follow-Up
                              </div>
                              {msg.nextStep && (
                                <div style={{ fontSize: '0.9rem', color: 'var(--text-primary)', whiteSpace: 'pre-wrap', lineHeight: 1.55 }}>
                                  <strong>Next Step:</strong> {msg.nextStep}
                                </div>
                              )}
                              {msg.followUpDate && (
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.6rem', paddingTop: msg.nextStep ? '0.45rem' : 0, borderTop: msg.nextStep ? '1px dashed rgba(217, 119, 6, 0.35)' : undefined }}>
                                  <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                                    📅 Follow-Up Date: {new Date(msg.followUpDate).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })}
                                    {msg.followUpTime ? ` at ${msg.followUpTime}` : ''}
                                    {msg.followUpLocation ? ` • 📍 ${msg.followUpLocation}` : ''}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleMarkUpdateRead(msg);
                                      handleTabChange('Calendar');
                                    }}
                                    className="btn btn-secondary"
                                    style={{ padding: '0.35rem 0.8rem', fontSize: '0.76rem' }}
                                  >
                                    📅 View on Calendar →
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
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
                  {matters.map((matter) => {
                    const st = getMatterStatusStyle(matter.status);
                    const suitNo = getMatterSuitNumber(matter);
                    return (
                      <div key={matter._id} className="glass-panel matter-card" onClick={() => setSelectedMatter(matter)}>
                        <div className="matter-card-accent" style={{ backgroundColor: st.dot }} />
                        <div className="matter-card-header">
                          <div>
                            <h4 className="title-small" style={{ color: 'var(--accent-primary)', marginBottom: '0.25rem' }}>{matter.title}</h4>
                            <div style={{ fontSize: '0.85rem', fontFamily: 'monospace', color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' }}>
                              <span>{matter.matterNumber}</span>
                              {suitNo && (
                                <span style={{ padding: '0.1rem 0.5rem', borderRadius: '4px', backgroundColor: 'rgba(213, 170, 109, 0.14)', border: '1px solid rgba(213, 170, 109, 0.45)', color: 'var(--text-primary)', fontSize: '0.76rem', fontWeight: 600 }}>
                                  Suit No: {suitNo}
                                </span>
                              )}
                            </div>
                          </div>
                          <div
                            className="status-badge"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.4rem',
                              backgroundColor: st.bg,
                              borderColor: st.border,
                              color: st.color,
                              fontWeight: 700,
                            }}
                          >
                            <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: st.dot, display: 'inline-block' }} />
                            {st.label}
                          </div>
                        </div>

                        <div className="matter-card-meta">
                          <div className="meta-group">
                            <span className="meta-label">Suit Number</span>
                            <span style={{ fontSize: '0.85rem', fontFamily: 'monospace', fontWeight: suitNo ? 600 : 400, color: suitNo ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                              {suitNo || 'Not Assigned'}
                            </span>
                          </div>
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
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'My Matters' && selectedMatter && (
            <div className="animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              <div className="glass-panel matter-hero-banner">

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

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
                    <h2 className="title-medium" style={{ color: '#fff', marginBottom: '1rem' }}>{selectedMatter.title}</h2>
                    <button className="btn btn-primary" style={{ padding: '0.5rem 1.5rem', backgroundColor: 'var(--accent-primary)', color: 'var(--text-primary)' }}>Edit Matter</button>
                  </div>

                  <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                    {(() => {
                      const st = getMatterStatusStyle(selectedMatter.status || 'Active', true);
                      return (
                        <div
                          className="status-badge"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.45rem',
                            backgroundColor: st.bg,
                            borderColor: st.border,
                            color: st.color,
                            fontWeight: 700,
                          }}
                        >
                          <span style={{ width: '8px', height: '8px', borderRadius: '50%', backgroundColor: st.dot, display: 'inline-block' }} />
                          Status: {st.label.toUpperCase()}
                        </div>
                      );
                    })()}
                    {getMatterSuitNumber(selectedMatter) && (
                      <div className="status-badge" style={{ backgroundColor: 'rgba(213, 170, 109, 0.2)', borderColor: 'rgba(213, 170, 109, 0.55)', color: '#f3dec0', textTransform: 'none' }}>
                        Suit No: <span style={{ fontFamily: 'monospace', fontWeight: 700, marginLeft: '0.25rem' }}>{getMatterSuitNumber(selectedMatter)}</span>
                      </div>
                    )}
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
                        <div className="meta-label">Suit Number</div>
                        <div style={{ color: 'var(--text-primary)', fontFamily: 'monospace', fontWeight: 600 }}>
                          {getMatterSuitNumber(selectedMatter) || 'Not Assigned'}
                        </div>
                      </div>
                      <div>
                        <div className="meta-label">Opposing Party</div>
                        <div style={{ color: 'var(--text-primary)' }}>{selectedMatter.opposingParty || 'N/A'}</div>
                      </div>
                      <div>
                        <div className="meta-label">Opposing Counsel</div>
                        <div style={{ color: 'var(--text-primary)', fontWeight: 500 }}>
                          {selectedMatter.opposingCounselDetails?.name || selectedMatter.opposingCounsel || 'N/A'}
                        </div>
                        {selectedMatter.opposingCounselDetails?.firm && (
                          <div style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginTop: '0.15rem' }}>
                            {selectedMatter.opposingCounselDetails.firm}
                          </div>
                        )}
                        {(selectedMatter.opposingCounselDetails?.phone || selectedMatter.opposingCounselDetails?.email) && (
                          <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', fontFamily: 'monospace', marginTop: '0.15rem', wordBreak: 'break-word' }}>
                            {[selectedMatter.opposingCounselDetails?.phone, selectedMatter.opposingCounselDetails?.email].filter(Boolean).join(' • ')}
                          </div>
                        )}
                        {selectedMatter.opposingCounselDetails?.address && (
                          <div style={{ color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: '0.15rem' }}>
                            {selectedMatter.opposingCounselDetails.address}
                          </div>
                        )}
                      </div>
                      {(selectedMatter.courtName || selectedMatter.court?.name) && (
                        <div>
                          <div className="meta-label">Court Information</div>
                          <div style={{ color: 'var(--text-primary)' }}>{selectedMatter.courtName || selectedMatter.court?.name}</div>
                          <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem' }}>
                            {selectedMatter.court?.judge ? `Judge ${selectedMatter.court.judge}` : ''}
                            {selectedMatter.court?.judge && (selectedMatter.state || selectedMatter.court?.location) ? ' • ' : ''}
                            {selectedMatter.state || selectedMatter.court?.location || ''}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Matter Updates & Messages */}
              <div className="glass-panel">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <h3 className="title-small">Matter Updates &amp; Messages</h3>
                  <button
                    type="button"
                    onClick={() => handleTabChange('Updates')}
                    style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', fontSize: '0.85rem', cursor: 'pointer', fontWeight: 600 }}
                  >
                    All Updates →
                  </button>
                </div>
                {(() => {
                  const matterUpdates = updates.filter(u => String(u.matterId) === String(selectedMatter._id));
                  if (matterUpdates.length === 0) {
                    return (
                      <div className="text-muted" style={{ padding: '1.5rem 0', textAlign: 'center', fontSize: '0.88rem' }}>
                        No case-specific updates have been posted to this matter yet.
                      </div>
                    );
                  }
                  return (
                    <div className="matter-list">
                      {matterUpdates.map((msg: any) => (
                        <div
                          key={msg._id || msg.id}
                          className="matter-item"
                          onClick={() => handleMarkUpdateRead(msg)}
                          style={{
                            flexDirection: 'column',
                            alignItems: 'stretch',
                            gap: '0.5rem',
                            borderLeft: msg.isRead === false ? '4px solid var(--accent-primary)' : undefined,
                            backgroundColor: msg.isRead === false ? 'rgba(213, 170, 109, 0.08)' : undefined,
                            cursor: msg.isRead === false ? 'pointer' : 'default',
                          }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                              {msg.isRead === false && (
                                <span style={{ fontSize: '0.65rem', fontWeight: 700, padding: '1px 6px', borderRadius: '4px', background: '#ef4444', color: '#fff' }}>
                                  NEW
                                </span>
                              )}
                              <span className="matter-title">{msg.subject || 'Matter Update'}</span>
                            </div>
                            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                              {msg.senderName || 'Administration'} • {new Date(msg.sentAt || msg.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <div style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>
                            {msg.body || msg.message}
                          </div>
                          {(msg.nextStep || msg.followUpDate) && (
                            <div style={{
                              marginTop: '0.35rem',
                              padding: '0.7rem 0.85rem',
                              borderRadius: 'var(--radius-sm)',
                              background: 'rgba(245, 158, 11, 0.09)',
                              border: '1px solid rgba(217, 119, 6, 0.35)',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.35rem',
                            }}>
                              {msg.nextStep && (
                                <div style={{ fontSize: '0.84rem', color: 'var(--text-primary)' }}>
                                  <strong>🎯 Action / Next Step:</strong> {msg.nextStep}
                                </div>
                              )}
                              {msg.followUpDate && (
                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.8rem' }}>
                                  <span style={{ color: '#1d4ed8', fontWeight: 600 }}>
                                    📅 Follow-Up: {new Date(msg.followUpDate).toLocaleDateString(undefined, { day: '2-digit', month: 'short', year: 'numeric' })}
                                    {msg.followUpTime ? ` at ${msg.followUpTime}` : ''}
                                    {msg.followUpLocation ? ` • 📍 ${msg.followUpLocation}` : ''}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleMarkUpdateRead(msg);
                                      handleTabChange('Calendar');
                                    }}
                                    className="btn btn-secondary"
                                    style={{ padding: '0.25rem 0.65rem', fontSize: '0.74rem' }}
                                  >
                                    View Calendar →
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>

              <div className="glass-panel">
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
              <div className="section-header-row">
                <div>
                  <h3 className="title-medium">Billing &amp; Invoices</h3>
                  <p className="text-secondary">Manage your payments and review past billing histories.</p>
                </div>
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                  <div style={{ textAlign: 'right' }}>
                    <div className="meta-label">Outstanding Balance</div>
                    <div style={{ fontSize: '1.5rem', fontWeight: 600, color: totalOutstandingBalance > 0 ? '#ef4444' : '#16a34a' }}>
                      ₦{totalOutstandingBalance.toLocaleString()}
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
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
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
                        <div
                          className="meta-group invoice-card-actions"
                          style={{ marginLeft: 'auto', alignSelf: 'center', flexDirection: 'row', flexWrap: 'wrap', gap: '0.5rem' }}
                        >
                          <button
                            type="button"
                            onClick={() => setViewingInvoice(invoice)}
                            className="btn btn-secondary"
                            style={{ padding: '0.45rem 0.9rem', fontSize: '0.82rem' }}
                          >
                            📄 {invoice.status === 'paid' ? 'View Receipt' : 'View Invoice'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDownloadInvoice(invoice)}
                            className="btn btn-primary"
                            style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem' }}
                          >
                            ⬇️ {invoice.status === 'paid' ? 'Download Receipt' : 'Download Invoice'}
                          </button>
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
              <div className="section-header-row">
                <div>
                  <h3 className="title-medium">Profile &amp; Settings</h3>
                  <p className="text-secondary">Manage your organization&apos;s contact details and security preferences.</p>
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
                      <div className="settings-security-row">
                        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
                          <div style={{ fontWeight: 600 }}>Two-Factor Authentication</div>
                          <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Secure your client portal using SMS or App.</div>
                        </div>
                        <button className="btn btn-secondary" style={{ padding: '0.4rem 1rem' }}>Enable</button>
                      </div>
                      <div className="settings-security-row">
                        <div style={{ minWidth: 0, flex: '1 1 200px' }}>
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
                    <div key={doc._id} className="glass-panel matter-card doc-card-layout">
                      <div style={{
                        width: '50px', height: '50px',
                        flexShrink: 0,
                        backgroundColor: doc.name?.endsWith('.pdf') ? 'rgba(255, 107, 107, 0.1)' : 'rgba(77, 171, 247, 0.1)',
                        color: doc.name?.endsWith('.pdf') ? '#ff6b6b' : '#339af0',
                        borderRadius: 'var(--radius-sm)',
                        display: 'flex', justifyContent: 'center', alignItems: 'center',
                        fontSize: '1.15rem', fontWeight: 'bold'
                      }}>
                        {doc.name?.endsWith('.pdf') ? 'PDF' : doc.name?.endsWith('.docx') ? 'DOC' : 'TXT'}
                      </div>

                      <div style={{ flex: 1, minWidth: 0, width: '100%' }}>
                        <div className="matter-title truncate" style={{ marginBottom: '0.25rem' }}>{doc.name}</div>
                        <div className="meta-label">
                          {doc.category || 'Legal Document'} • Uploaded {new Date(doc.createdAt).toLocaleDateString()}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                          Ref: {matters.find(m => String(m._id) === String(doc.matterId))?.title || 'General Account'}
                        </div>
                      </div>

                      <div className="doc-card-action">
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

          {activeTab !== 'Overview' && activeTab !== 'Updates' && activeTab !== 'My Matters' && activeTab !== 'Invoices' && activeTab !== 'Settings' && activeTab !== 'Documents' && activeTab !== 'Calendar' && activeTab !== 'Verification' && !selectedMatter && (
            <div className="glass-panel flex-center" style={{ minHeight: '60vh', flexDirection: 'column' }}>
              <div style={{ fontSize: '3rem', opacity: 0.2 }}>🛠️</div>
              <h3 className="title-small mt-2" style={{ marginTop: '1rem' }}>{activeTab} module is under development</h3>
              <p className="text-secondary" style={{ marginTop: '0.5rem' }}>Our team is preparing this tailored experience.</p>
            </div>
          )}
        </div>
      </main>

      {isPasswordModalOpen && (
        <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)', WebkitBackdropFilter: 'blur(4px)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem', overflowY: 'auto' }}>
          <div className="glass-panel animate-fade-in" style={{ width: '100%', maxWidth: '440px', padding: 'clamp(1.25rem, 4vw, 2rem)' }}>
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

          {/* Responsive Invoice / Payment Receipt Preview & Download Modal */}
          {viewingInvoice && (() => {
            const exp = buildExportInvoiceData(viewingInvoice);
            const isPaid = exp.status.toLowerCase() === 'paid' || exp.outstandingBalance <= 0;
            return (
              <div
                className="invoice-modal-overlay"
                onClick={() => setViewingInvoice(null)}
              >
                <div
                  className="invoice-modal-shell animate-fade-in"
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Top Action Bar */}
                  <div className="invoice-modal-toolbar invoice-no-print">
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--accent-primary)', fontWeight: 700 }}>
                        {isPaid ? 'Official Payment Receipt' : 'Legal Fee Note & Invoice'}
                      </div>
                      <div style={{ fontWeight: 600, fontSize: '0.95rem', fontFamily: 'monospace' }}>
                        {exp.invoiceNumber}
                      </div>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => handleDownloadInvoice(viewingInvoice)}
                        className="btn btn-primary"
                        style={{ padding: '0.45rem 0.95rem', fontSize: '0.82rem' }}
                      >
                        ⬇️ Download PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="btn btn-secondary"
                        style={{ padding: '0.45rem 0.85rem', fontSize: '0.82rem', background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.25)' }}
                      >
                        🖨️ Print
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewingInvoice(null)}
                        className="btn btn-secondary"
                        style={{ padding: '0.45rem 0.85rem', fontSize: '0.82rem', background: 'rgba(239,68,68,0.18)', color: '#fecaca', borderColor: 'rgba(239,68,68,0.45)' }}
                      >
                        ✕ Exit Invoice
                      </button>
                    </div>
                  </div>

                  {/* Invoice Document Body */}
                  <div className="invoice-modal-body">
                    {/* Firm Letterhead */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', paddingBottom: '1.25rem', borderBottom: '2px solid #001d42', marginBottom: '1.25rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        <img src={logo} alt="Stalwart Law Consult" style={{ width: '48px', height: '48px', objectFit: 'contain' }} />
                        <div>
                          <div style={{ fontFamily: 'var(--font-serif)', fontSize: '1.25rem', fontWeight: 700, color: '#001d42', lineHeight: 1.15 }}>
                            STALWART LAW CONSULT
                          </div>
                          <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                            Barristers, Solicitors &amp; Legal Consultants
                          </div>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: '1rem', fontWeight: 700, color: '#001d42', letterSpacing: '0.04em' }}>
                          {isPaid ? 'PAYMENT RECEIPT' : 'LEGAL FEE NOTE'}
                        </div>
                        <div style={{ fontFamily: 'monospace', fontSize: '0.85rem', color: '#475569', marginTop: '0.15rem' }}>
                          {exp.invoiceNumber}
                        </div>
                        <span
                          className="status-badge"
                          style={{
                            marginTop: '0.4rem',
                            display: 'inline-block',
                            backgroundColor: isPaid ? 'rgba(22, 163, 74, 0.1)' : exp.status === 'overdue' ? 'rgba(239, 68, 68, 0.1)' : exp.status === 'partial' ? 'rgba(59, 130, 246, 0.1)' : 'rgba(213, 170, 109, 0.18)',
                            borderColor: isPaid ? '#16a34a' : exp.status === 'overdue' ? '#ef4444' : exp.status === 'partial' ? '#3b82f6' : '#b88c4b',
                            color: isPaid ? '#16a34a' : exp.status === 'overdue' ? '#ef4444' : exp.status === 'partial' ? '#2563eb' : '#926d35',
                          }}
                        >
                          {exp.status.toUpperCase()}
                        </span>
                      </div>
                    </div>

                    {/* Client & Metadata */}
                    <div className="invoice-modal-grid" style={{ marginBottom: '1.25rem', padding: '1rem', background: '#f8fafc', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                      <div>
                        <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#64748b', marginBottom: '0.3rem' }}>
                          Billed To
                        </div>
                        <div style={{ fontWeight: 700, fontSize: '0.98rem', color: '#0f172a' }}>{exp.clientName}</div>
                        {exp.clientEmail && <div style={{ fontSize: '0.82rem', color: '#475569' }}>{exp.clientEmail}</div>}
                        {exp.clientNumber && (
                          <div style={{ fontSize: '0.78rem', fontFamily: 'monospace', color: '#64748b', marginTop: '0.2rem' }}>
                            Client ID: {exp.clientNumber}
                          </div>
                        )}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.84rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
                          <span style={{ color: '#64748b' }}>Issue Date:</span>
                          <strong style={{ color: '#0f172a' }}>{new Date(exp.issuedDate || exp.createdAt || Date.now()).toLocaleDateString()}</strong>
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
                          <span style={{ color: '#64748b' }}>Due Date:</span>
                          <strong style={{ color: '#0f172a' }}>{new Date(exp.dueDate || exp.createdAt || Date.now()).toLocaleDateString()}</strong>
                        </div>
                        {exp.matterTitle && (
                          <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.75rem' }}>
                            <span style={{ color: '#64748b', flexShrink: 0 }}>Matter:</span>
                            <strong style={{ color: '#0f172a', textAlign: 'right' }}>{exp.matterTitle}</strong>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Fee Line Item & Balance Breakdown */}
                    <div style={{ border: '1px solid #e2e8f0', borderRadius: '8px', overflow: 'hidden', marginBottom: '1.25rem' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.65rem 1rem', background: '#001d42', color: '#fff', fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                        <span>Description of Legal Services</span>
                        <span>Amount</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', padding: '1rem', borderBottom: '1px solid #e2e8f0' }}>
                        <div style={{ fontSize: '0.92rem', color: '#0f172a', fontWeight: 500 }}>
                          {exp.description}
                        </div>
                        <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: '0.95rem', whiteSpace: 'nowrap', color: '#0f172a' }}>
                          ₦{exp.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                      </div>
                      <div style={{ padding: '0.85rem 1rem', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', color: '#475569' }}>
                          <span>Total Professional Fee</span>
                          <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                            ₦{exp.amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                        {exp.amountPaid > 0 && (
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', color: '#16a34a' }}>
                            <span>Less: Payments Received</span>
                            <span style={{ fontFamily: 'monospace', fontWeight: 600 }}>
                              -₦{exp.amountPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </span>
                          </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: '0.5rem', borderTop: '1px solid #cbd5e1', fontSize: '1.05rem', fontWeight: 700, color: exp.outstandingBalance > 0 ? '#dc2626' : '#16a34a' }}>
                          <span>{isPaid ? 'Balance Due (Settled)' : 'Outstanding Balance Due'}</span>
                          <span style={{ fontFamily: 'monospace' }}>
                            ₦{exp.outstandingBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Part Payment Deduction History */}
                    {exp.payments && exp.payments.length > 0 && (
                      <div style={{ marginBottom: '1.25rem' }}>
                        <div style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: '#475569', marginBottom: '0.5rem' }}>
                          Part Payment &amp; Deduction History
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                          {exp.payments.map((p, idx) => (
                            <div
                              key={idx}
                              style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', padding: '0.6rem 0.85rem', borderRadius: '6px', background: 'rgba(22, 163, 74, 0.06)', border: '1px solid rgba(22, 163, 74, 0.2)', fontSize: '0.82rem' }}
                            >
                              <div>
                                <strong style={{ color: '#0f172a' }}>{new Date(p.paidAt).toLocaleDateString()}</strong>
                                {p.method && <span style={{ color: '#475569' }}> • {p.method}</span>}
                                {p.reference && <span style={{ fontFamily: 'monospace', color: '#64748b' }}> • Ref: {p.reference}</span>}
                                {p.note && <div style={{ fontSize: '0.76rem', color: '#64748b' }}>{p.note}</div>}
                              </div>
                              <div style={{ fontFamily: 'monospace', fontWeight: 700, color: '#16a34a' }}>
                                -₦{Number(p.amount || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Remittance Instructions */}
                    <div style={{ padding: '0.9rem 1rem', borderRadius: '8px', background: '#fffbeb', border: '1px solid #f59e0b', fontSize: '0.82rem', color: '#78350f' }}>
                      <div style={{ fontWeight: 700, marginBottom: '0.25rem', color: '#92400e' }}>
                        Bank Transfer / Remittance Instructions
                      </div>
                      <div>Bank: <strong>Zenith Bank</strong> • Account Name: <strong>Stalwart Law Consult</strong></div>
                      <div>Account Number: <strong style={{ fontFamily: 'monospace' }}>1015382473</strong> • SWIFT: <strong style={{ fontFamily: 'monospace' }}>ZEIBNGLA</strong></div>
                      <div style={{ marginTop: '0.25rem', fontSize: '0.76rem' }}>
                        Please quote invoice number <strong style={{ fontFamily: 'monospace' }}>{exp.invoiceNumber}</strong> as your payment reference.
                      </div>
                    </div>

                    {/* Signature Footer */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', flexWrap: 'wrap', gap: '0.75rem', marginTop: '1.25rem', paddingTop: '0.9rem', borderTop: '1px solid #e2e8f0', fontSize: '0.8rem', color: '#64748b' }}>
                      <div>
                        <div style={{ fontStyle: 'italic' }}>Thank you for retaining Stalwart Law Consult.</div>
                        <div style={{ fontSize: '0.76rem', marginTop: '0.15rem' }}>
                          Issued By: <strong style={{ color: '#334155' }}>{exp.issuedBy || 'Stalwart Law Consult'}</strong>
                        </div>
                      </div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontFamily: 'var(--font-serif)', fontWeight: 700, color: '#001d42', fontSize: '0.92rem' }}>
                          Stalwart Law Consult
                        </div>
                        <div style={{ fontSize: '0.74rem', fontFamily: 'monospace', color: '#64748b' }}>
                          {exp.authorizedTitle || 'Accounts & Finance'}
                        </div>
                      </div>
                    </div>

                    {/* Footer Exit Button */}
                    <div className="invoice-no-print" style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid #e2e8f0', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        onClick={() => handleDownloadInvoice(viewingInvoice)}
                        className="btn btn-primary"
                        style={{ padding: '0.55rem 1.1rem', fontSize: '0.85rem' }}
                      >
                        ⬇️ Download PDF Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewingInvoice(null)}
                        className="btn btn-secondary"
                        style={{ padding: '0.55rem 1.1rem', fontSize: '0.85rem' }}
                      >
                        ✕ Exit Invoice
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
    </div>
  );
}

export default App;
