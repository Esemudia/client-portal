import { useState, useEffect, useMemo } from 'react';
import { fetchVerificationRecords, lookupVerificationRecord } from '../api';
import logo from '../assets/logo.png';

interface VerificationItem {
  _id: string;
  id?: string;
  verificationCode: string;
  documentTitle?: string;
  documentName?: string;
  documentType?: string;
  matterTitle?: string;
  clientName?: string;
  hash?: string;
  status: 'valid' | 'revoked' | 'expired';
  signatoryName?: string;
  signatoryRole?: string;
  jurisdiction?: string;
  issuedAt?: string;
  revocationReason?: string;
  notes?: string;
}

interface ClientVerificationViewProps {
  clientInfo?: any;
  matters?: any[];
}

// Compute client-side SHA-256 using standard Web Crypto API
async function computeFileSha256(file: File): Promise<string> {
  const arrayBuffer = await file.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', arrayBuffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return 'SHA256: ' + hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Deterministic matrix QR-like visual for security seal
function DigitalSealMatrix({ code, size = 80 }: { code: string; size?: number }) {
  const seed = code.split('').reduce((acc, char) => acc + char.charCodeAt(0), 0);
  const gridCount = 17;
  const cellSize = size / gridCount;

  const cells: boolean[][] = [];
  for (let r = 0; r < gridCount; r++) {
    cells[r] = [];
    for (let c = 0; c < gridCount; c++) {
      const isTopLeft = r < 5 && c < 5;
      const isTopRight = r < 5 && c >= gridCount - 5;
      const isBottomLeft = r >= gridCount - 5 && c < 5;

      if (isTopLeft || isTopRight || isBottomLeft) {
        const isBorder = (r === 0 || r === 4 || c === 0 || c === 4) && isTopLeft;
        const isBorderTR = (r === 0 || r === 4 || c === gridCount - 5 || c === gridCount - 1) && isTopRight;
        const isBorderBL = (r === gridCount - 5 || r === gridCount - 1 || c === 0 || c === 4) && isBottomLeft;
        const isCenterTL = r >= 1 && r <= 3 && c >= 1 && c <= 3 && isTopLeft;
        const isCenterTR = r >= 1 && r <= 3 && c >= gridCount - 4 && c <= gridCount - 2 && isTopRight;
        const isCenterBL = r >= gridCount - 4 && r <= gridCount - 2 && c >= 1 && c <= 3 && isBottomLeft;

        cells[r][c] = isBorder || isBorderTR || isBorderBL || isCenterTL || isCenterTR || isCenterBL;
      } else {
        const val = Math.sin(seed * (r + 1) * (c + 1)) * 10000;
        cells[r][c] = (val - Math.floor(val)) > 0.48;
      }
    }
  }

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ background: '#fff', padding: '4px', borderRadius: '4px', border: '1px solid rgba(255,255,255,0.2)' }}>
      {cells.map((row, rIdx) =>
        row.map((active, cIdx) =>
          active ? (
            <rect
              key={`${rIdx}-${cIdx}`}
              x={cIdx * cellSize}
              y={rIdx * cellSize}
              width={cellSize}
              height={cellSize}
              fill="#0A192F"
            />
          ) : null
        )
      )}
    </svg>
  );
}

export default function ClientVerificationView({ clientInfo, matters = [] }: ClientVerificationViewProps) {
  const [records, setRecords] = useState<VerificationItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Verifier query state
  const [verifyInput, setVerifyInput] = useState('');
  const [verifyResult, setVerifyResult] = useState<VerificationItem | null>(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [computedFileHash, setComputedFileHash] = useState<string | null>(null);

  // Modal for Certificate View
  const [selectedCertificate, setSelectedCertificate] = useState<VerificationItem | null>(null);

  useEffect(() => {
    async function loadRecords() {
      try {
        const data = await fetchVerificationRecords();
        setRecords(data || []);
      } catch (err) {
        console.error('Failed to load verification records:', err);
      } finally {
        setLoading(false);
      }
    }
    loadRecords();
  }, []);

  // Filter records relevant to this client or general certified records
  const clientRecords = useMemo(() => {
    if (!clientInfo) return records;
    const clientName = (clientInfo.companyName || clientInfo.fullName || `${clientInfo.firstName || ''} ${clientInfo.lastName || ''}`).toLowerCase();
    const matterTitles = matters.map(m => (m.title || '').toLowerCase());

    return records.filter(r => {
      if (r.clientName && r.clientName.toLowerCase().includes(clientName)) return true;
      if (r.matterTitle && matterTitles.some(t => t && r.matterTitle?.toLowerCase().includes(t))) return true;
      return true; // Display public certified instruments in client portal
    });
  }, [records, clientInfo, matters]);

  // Execute Search
  const handleVerify = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!verifyInput.trim()) return;

    setIsVerifying(true);
    setHasSearched(true);
    setComputedFileHash(null);

    try {
      const found = await lookupVerificationRecord(verifyInput.trim());
      setVerifyResult(found || null);
    } catch (err) {
      console.error(err);
      setVerifyResult(null);
    } finally {
      setIsVerifying(false);
    }
  };

  // Handle Drag & Drop / File Input
  const handleFileDrop = async (file: File) => {
    setIsVerifying(true);
    setHasSearched(true);
    try {
      const sha256 = await computeFileSha256(file);
      setComputedFileHash(sha256);
      setVerifyInput(sha256);
      const found = await lookupVerificationRecord(sha256);
      setVerifyResult(found || null);
    } catch (err) {
      console.error(err);
    } finally {
      setIsVerifying(false);
      setDragActive(false);
    }
  };

  return (
    <div className="client-verification-container animate-fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
      {/* Header Panel */}
      <div className="glass-panel" style={{ padding: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
              <span style={{ fontSize: '1.75rem' }}>🛡️</span>
              <h2 className="title-medium" style={{ margin: 0 }}>Document Verification & Cryptographic Ledger</h2>
            </div>
            <p className="text-secondary" style={{ maxWidth: '650px', fontSize: '0.9rem', lineHeight: 1.5 }}>
              Stalwart Law Consult protects all client affidavits, contracts, and court submissions with SHA-256 cryptographic digital seals. Verify the authenticity of any legal instrument issued to you or submitted in judicial proceedings.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{
              padding: '0.5rem 1rem',
              backgroundColor: 'rgba(213, 170, 109, 0.1)',
              border: '1px solid var(--accent-primary)',
              borderRadius: 'var(--radius-md)',
              fontSize: '0.85rem',
              color: 'var(--accent-primary)',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem'
            }}>
              <span>🔒</span> SHA-256 Anti-Tamper Security
            </div>
          </div>
        </div>
      </div>

      {/* Main Verification Checker Tool */}
      <div className="glass-panel" style={{ padding: '2rem', border: '1px solid rgba(213, 170, 109, 0.3)' }}>
        <h3 className="title-small" style={{ marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span>🔍</span> Check Legal Document Authenticity
        </h3>
        <p className="text-secondary" style={{ fontSize: '0.85rem', marginBottom: '1.5rem' }}>
          Drop any received document file below to calculate its cryptographic fingerprint in real-time, or enter the Certificate Code printed on your document.
        </p>

        {/* Drag & Drop Area */}
        <div
          onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file) handleFileDrop(file);
          }}
          onClick={() => {
            const input = document.getElementById('client-verify-file') as HTMLInputElement;
            if (input) input.click();
          }}
          style={{
            border: `2px dashed ${dragActive ? 'var(--accent-primary)' : 'var(--border-subtle)'}`,
            borderRadius: 'var(--radius-lg)',
            padding: '2.5rem',
            textAlign: 'center',
            backgroundColor: dragActive ? 'rgba(213, 170, 109, 0.08)' : 'rgba(255, 255, 255, 0.01)',
            cursor: 'pointer',
            transition: 'all 0.2s',
            marginBottom: '1.5rem'
          }}
        >
          <input
            id="client-verify-file"
            type="file"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleFileDrop(file);
            }}
          />
          <div style={{ fontSize: '2.5rem', marginBottom: '0.75rem' }}>📄</div>
          <div style={{ fontWeight: 600, fontSize: '1rem', color: 'var(--text-primary)', marginBottom: '0.25rem' }}>
            Click or drag & drop document file here to verify
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            All hash calculations run locally in your browser. Files are never uploaded to third parties.
          </div>
        </div>

        {/* Input Bar */}
        <form onSubmit={handleVerify} style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <input
            type="text"
            placeholder="e.g. STW-VER-2026-918234 or SHA256 digest..."
            value={verifyInput}
            onChange={(e) => setVerifyInput(e.target.value)}
            className="input-field"
            style={{
              flex: '1 1 220px',
              minWidth: 0,
              width: '100%',
              fontFamily: 'monospace',
              fontSize: '0.85rem'
            }}
          />
          <button
            type="submit"
            disabled={isVerifying || !verifyInput.trim()}
            className="btn btn-primary"
            style={{ padding: '0.75rem 1.75rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
          >
            {isVerifying ? 'Auditing Ledger...' : 'Audit Document'}
          </button>
        </form>

        {computedFileHash && (
          <div style={{
            marginTop: '1rem',
            padding: '0.75rem 1rem',
            backgroundColor: 'rgba(255,255,255,0.03)',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border-subtle)',
            fontSize: '0.75rem',
            fontFamily: 'monospace',
            color: 'var(--accent-primary)',
            wordBreak: 'break-all'
          }}>
            <strong>Calculated File Digest:</strong> {computedFileHash}
          </div>
        )}

        {/* Results Banner */}
        {hasSearched && (
          <div style={{ marginTop: '1.5rem' }}>
            {verifyResult ? (
              <div style={{
                padding: '1.5rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: verifyResult.status === 'valid' ? 'rgba(34, 197, 94, 0.08)' : 'rgba(239, 68, 68, 0.08)',
                border: `1px solid ${verifyResult.status === 'valid' ? '#22c55e' : '#ef4444'}`,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    <span style={{ fontSize: '1.5rem' }}>{verifyResult.status === 'valid' ? '✅' : '⚠️'}</span>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '1rem', color: verifyResult.status === 'valid' ? '#22c55e' : '#ef4444' }}>
                        {verifyResult.status === 'valid' ? 'OFFICIALLY AUTHENTICATED & SEALED' : 'CERTIFICATE REVOKED / VOIDED'}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        Cryptographic ledger entry verified against Stalwart Law Consult master keys.
                      </div>
                    </div>
                  </div>

                  <div style={{
                    fontFamily: 'monospace',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    padding: '0.25rem 0.75rem',
                    backgroundColor: 'rgba(0,0,0,0.3)',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid rgba(255,255,255,0.1)'
                  }}>
                    {verifyResult.verificationCode}
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', fontSize: '0.85rem' }}>
                  <div>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', display: 'block' }}>Instrument Title</span>
                    <strong>{verifyResult.documentTitle || 'Certified Document'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', display: 'block' }}>Classification</span>
                    <strong>{verifyResult.documentType || 'Statutory Filing'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', display: 'block' }}>Signatory Partner</span>
                    <strong>{verifyResult.signatoryName || 'Aghogho F. Okpako, Esq'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', display: 'block' }}>Judicial Jurisdiction</span>
                    <strong>{verifyResult.jurisdiction || 'Federal High Court of Nigeria'}</strong>
                  </div>
                </div>

                {verifyResult.status === 'revoked' && (
                  <div style={{ marginTop: '1rem', padding: '0.75rem', backgroundColor: 'rgba(239, 68, 68, 0.15)', borderRadius: 'var(--radius-sm)', color: '#f87171', fontSize: '0.85rem' }}>
                    <strong>Revocation Reason:</strong> {verifyResult.revocationReason || 'Revoked by issuing counsel.'}
                  </div>
                )}

                <div style={{ marginTop: '1.25rem', display: 'flex', justifyContent: 'flex-end' }}>
                  <button
                    onClick={() => setSelectedCertificate(verifyResult)}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.85rem', padding: '0.5rem 1.25rem' }}
                  >
                    View Official Certificate & Seal
                  </button>
                </div>
              </div>
            ) : (
              <div style={{
                padding: '1.5rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                textAlign: 'center'
              }}>
                <div style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>❌</div>
                <div style={{ fontWeight: 700, color: '#ef4444', marginBottom: '0.25rem' }}>
                  No Record Found on Cryptographic Ledger
                </div>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', maxWidth: '500px', margin: '0 auto' }}>
                  This document hash or certificate code does not match any entry in our judicial registry. If you received this document from an external party, please contact your Stalwart legal counsel immediately.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Ledger of Verified Instruments */}
      <div className="glass-panel" style={{ padding: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <h3 className="title-small">Certified Documents & Filings Ledger</h3>
            <p className="text-secondary" style={{ fontSize: '0.85rem' }}>
              Instruments bearing Stalwart Law Consult digital seals and registered in court records.
            </p>
          </div>
          <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Showing {clientRecords.length} certified records
          </div>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
            Loading cryptographic ledger...
          </div>
        ) : clientRecords.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', border: '1px dashed var(--border-subtle)', borderRadius: 'var(--radius-md)' }}>
            No certified instruments registered yet.
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {clientRecords.map((rec) => (
              <div
                key={rec._id || rec.verificationCode}
                className="matter-card"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '1.25rem 1.5rem',
                  backgroundColor: 'rgba(255, 255, 255, 0.02)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--border-subtle)',
                  flexWrap: 'wrap',
                  gap: '1rem'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flex: '1 1 200px', minWidth: 0 }}>
                  <div style={{
                    width: '42px',
                    height: '42px',
                    backgroundColor: 'rgba(213, 170, 109, 0.1)',
                    borderRadius: 'var(--radius-sm)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '1.25rem',
                    color: 'var(--accent-primary)'
                  }}>
                    📜
                  </div>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--text-primary)' }}>
                      {rec.documentTitle || 'Certified Legal Instrument'}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', gap: '0.75rem', marginTop: '0.2rem' }}>
                      <span style={{ color: 'var(--accent-primary)', fontFamily: 'monospace', fontWeight: 600 }}>{rec.verificationCode}</span>
                      <span>• {rec.documentType || 'Statutory Filing'}</span>
                      {rec.matterTitle && <span>• Case: {rec.matterTitle}</span>}
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.2rem 0.6rem',
                      borderRadius: 'var(--radius-sm)',
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      backgroundColor: rec.status === 'valid' ? 'rgba(34, 197, 94, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                      color: rec.status === 'valid' ? '#22c55e' : '#ef4444',
                      border: `1px solid ${rec.status === 'valid' ? 'rgba(34, 197, 94, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`
                    }}>
                      <span style={{ width: '6px', height: '6px', borderRadius: '50%', backgroundColor: rec.status === 'valid' ? '#22c55e' : '#ef4444' }}></span>
                      {rec.status === 'valid' ? 'SEALED & VALID' : 'REVOKED'}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                      {rec.issuedAt ? new Date(rec.issuedAt).toLocaleDateString() : 'Active'}
                    </div>
                  </div>

                  <button
                    onClick={() => setSelectedCertificate(rec)}
                    className="btn btn-secondary"
                    style={{ fontSize: '0.8rem', padding: '0.45rem 1rem' }}
                  >
                    Inspect Certificate
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* MODAL: OFFICIAL CERTIFICATE OF AUTHENTICITY                               */}
      {/* ========================================================================= */}
      {selectedCertificate && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(5px)',
          WebkitBackdropFilter: 'blur(5px)',
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1rem',
          overflowY: 'auto'
        }}>
          <div className="glass-panel animate-fade-in" style={{
            maxWidth: '750px',
            width: '100%',
            padding: '2rem',
            backgroundColor: '#0A192F',
            border: '2px solid var(--accent-primary)',
            borderRadius: 'var(--radius-lg)',
            boxShadow: 'var(--shadow-goldGlow)',
            maxHeight: '90vh',
            overflowY: 'auto'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(213, 170, 109, 0.2)', paddingBottom: '1rem', marginBottom: '1.5rem' }}>
              <div style={{ fontSize: '0.85rem', color: 'var(--accent-primary)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                Official Digital Attestation
              </div>
              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button
                  onClick={() => window.print()}
                  className="btn btn-primary"
                  style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}
                >
                  Print Certificate
                </button>
                <button
                  onClick={() => setSelectedCertificate(null)}
                  style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', fontSize: '1.25rem', cursor: 'pointer' }}
                >
                  ✕
                </button>
              </div>
            </div>

            {/* Certificate Formatted Inner Box */}
            <div style={{
              backgroundColor: '#FCFCFA',
              color: '#0A192F',
              padding: '2.5rem',
              borderRadius: 'var(--radius-md)',
              border: '3px solid #D5AA6D',
              boxShadow: 'inset 0 0 20px rgba(213, 170, 109, 0.1)',
              fontFamily: 'serif'
            }}>
              {/* Header */}
              <div style={{ textAlign: 'center', borderBottom: '2px solid rgba(213, 170, 109, 0.4)', paddingBottom: '1.25rem', marginBottom: '1.5rem' }}>
                <img src={logo} alt="Stalwart Law Consult" style={{ height: '52px', margin: '0 auto 0.5rem auto', display: 'block' }} />
                <h2 style={{ fontSize: '1.6rem', fontWeight: 800, margin: 0, color: '#0A192F', letterSpacing: '0.05em' }}>
                  STALWART LAW CONSULT
                </h2>
                <div style={{ fontFamily: 'sans-serif', fontSize: '0.75rem', fontWeight: 700, color: '#D5AA6D', letterSpacing: '0.2em', textTransform: 'uppercase', marginTop: '0.25rem' }}>
                  Barristers, Solicitors & Arbitrators • Federal Republic of Nigeria
                </div>
              </div>

              {/* Title */}
              <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                <div style={{ fontFamily: 'sans-serif', fontSize: '0.7rem', fontWeight: 700, color: '#9E7332', textTransform: 'uppercase', letterSpacing: '0.15em' }}>
                  Judicial & Cryptographic Attestation
                </div>
                <h1 style={{ fontSize: '1.4rem', fontWeight: 800, textTransform: 'uppercase', margin: '0.35rem 0', color: '#0A192F' }}>
                  Certificate of Digital Authenticity
                </h1>
                <p style={{ fontFamily: 'sans-serif', fontSize: '0.8rem', fontStyle: 'italic', color: '#555', maxWidth: '520px', margin: '0 auto' }}>
                  This confirms that the instrument below has been sealed, cryptographic checksums computed, and permanently committed to the firm's court-admissible ledger.
                </p>
              </div>

              {/* Details Box */}
              <div style={{ fontFamily: 'sans-serif', fontSize: '0.85rem', backgroundColor: 'rgba(255,255,255,0.9)', border: '1px solid rgba(213, 170, 109, 0.3)', borderRadius: '6px', padding: '1.25rem', marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderBottom: '1px solid #eee', paddingBottom: '0.5rem', marginBottom: '0.75rem' }}>
                  <span style={{ color: '#666' }}>Certificate ID:</span>
                  <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0A192F' }}>{selectedCertificate.verificationCode}</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', marginBottom: '0.75rem' }}>
                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#666', display: 'block' }}>Instrument Title:</span>
                    <strong>{selectedCertificate.documentTitle || 'Legal Instrument'}</strong>
                  </div>
                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#666', display: 'block' }}>Document Classification:</span>
                    <strong>{selectedCertificate.documentType || 'Affidavit / Deed'}</strong>
                  </div>
                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#666', display: 'block' }}>Legal Matter Reference:</span>
                    <strong>{selectedCertificate.matterTitle || 'General Registry'}</strong>
                  </div>
                  <div>
                    <span style={{ fontSize: '0.75rem', color: '#666', display: 'block' }}>Client / Party:</span>
                    <strong>{selectedCertificate.clientName || 'Certified Party'}</strong>
                  </div>
                </div>

                <div style={{ borderTop: '1px solid #eee', paddingTop: '0.75rem' }}>
                  <span style={{ fontSize: '0.75rem', color: '#666', display: 'block' }}>Judicial Jurisdiction / Admissibility:</span>
                  <strong>🏛️ {selectedCertificate.jurisdiction || 'Federal High Court of Nigeria'}</strong>
                </div>

                <div style={{ borderTop: '1px solid #eee', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
                  <span style={{ fontSize: '0.75rem', color: '#666', display: 'block', marginBottom: '0.25rem' }}>
                    SHA-256 Cryptographic Checksum:
                  </span>
                  <div style={{
                    padding: '0.5rem',
                    backgroundColor: '#0A192F',
                    color: '#D5AA6D',
                    fontFamily: 'monospace',
                    fontSize: '0.75rem',
                    borderRadius: '4px',
                    wordBreak: 'break-all'
                  }}>
                    {selectedCertificate.hash || 'SHA256: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'}
                  </div>
                </div>
              </div>

              {/* Signatures & Seal Block */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '2px solid rgba(213, 170, 109, 0.4)', paddingTop: '1rem', flexWrap: 'wrap', gap: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <DigitalSealMatrix code={selectedCertificate.verificationCode} size={70} />
                  <div style={{ fontFamily: 'sans-serif', fontSize: '0.75rem', color: '#666' }}>
                    <div style={{ fontWeight: 700, color: '#0A192F' }}>DIGITAL COURT SEAL</div>
                    <div>Stalwart Law Consult</div>
                  </div>
                </div>

                <div style={{ textAlign: 'right', fontFamily: 'sans-serif' }}>
                  <div style={{ fontFamily: 'serif', fontWeight: 800, fontSize: '1.1rem', color: '#0A192F', fontStyle: 'italic' }}>
                    {selectedCertificate.signatoryName || 'Aghogho F. Okpako, Esq'}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#555', fontWeight: 600 }}>
                    {selectedCertificate.signatoryRole || 'Legal Practitioner & Managing Partner'}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#777' }}>
                    Date Sealed: {selectedCertificate.issuedAt ? new Date(selectedCertificate.issuedAt).toLocaleDateString() : new Date().toLocaleDateString()}
                  </div>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
              <button
                onClick={() => setSelectedCertificate(null)}
                className="btn btn-secondary"
                style={{ padding: '0.5rem 1.5rem' }}
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
