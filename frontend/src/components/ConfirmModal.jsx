import React from 'react';
import { AlertTriangle, AlertCircle, CheckCircle2, X } from 'lucide-react';

export default function ConfirmModal({
  isOpen,
  title,
  message,
  report, // Optional verification report { will_insert, will_update, conflicts, ready }
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isDanger = false,
  isLoading = false,
  onConfirm,
  onClose,
}) {
  if (!isOpen) return null;

  const hasConflicts = report && report.conflicts && report.conflicts.length > 0;
  const willInsert = report?.will_insert || [];
  const willUpdate = report?.will_update || [];

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content modal-content-lg"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 680 }}
      >
        {/* Modal Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: isDanger ? 'rgba(244, 63, 94, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                color: isDanger ? '#fb7185' : '#fbbf24',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {isDanger ? <AlertCircle size={18} /> : <AlertTriangle size={18} />}
            </div>
            <h3 className="heading-font" style={{ fontSize: '1.05rem', margin: 0 }}>
              {title}
            </h3>
          </div>
          <button onClick={onClose} className="btn-ghost" style={{ padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <p style={{ fontSize: '0.9rem', color: 'var(--text-main)', lineHeight: 1.5, margin: 0 }}>
            {message}
          </p>

          {/* Verification Report Display if available */}
          {report && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {/* Conflicts Warning */}
              {hasConflicts && (
                <div className="alert-danger">
                  <AlertCircle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div>
                    <div style={{ fontWeight: 600, marginBottom: '0.25rem' }}>
                      Potential Slug or ID Conflicts Detected:
                    </div>
                    <ul style={{ paddingLeft: '1.2rem', margin: 0, fontSize: '0.8rem' }}>
                      {report.conflicts.map((c, i) => (
                        <li key={i}>{c.reason}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Action Breakdown Summary */}
              <div
                style={{
                  background: '#0a0c12',
                  border: '1px solid var(--border-color)',
                  borderRadius: 8,
                  padding: '0.85rem 1rem',
                  fontSize: '0.82rem',
                }}
              >
                <div style={{ fontWeight: 600, color: 'var(--text-muted)', marginBottom: '0.5rem' }}>
                  Action Summary Breakdown:
                </div>
                <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#34d399' }}>
                    <CheckCircle2 size={15} />
                    <span><strong>{willInsert.length}</strong> New Product Inserts</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#fbbf24' }}>
                    <AlertTriangle size={15} />
                    <span><strong>{willUpdate.length}</strong> Existing Overwrites/Updates</span>
                  </div>
                </div>
              </div>

              {/* List of affected product IDs */}
              {(willInsert.length > 0 || willUpdate.length > 0) && (
                <div style={{ maxHeight: 180, overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: 6 }}>
                  <table className="studio-table">
                    <thead>
                      <tr>
                        <th>Action</th>
                        <th>ID</th>
                        <th>Product Name</th>
                        <th>Slug</th>
                      </tr>
                    </thead>
                    <tbody>
                      {willInsert.map((item, idx) => (
                        <tr key={`ins-${idx}`}>
                          <td><span className="badge badge-emerald" style={{ fontSize: '0.68rem' }}>INSERT</span></td>
                          <td style={{ fontFamily: 'monospace' }}>#{item.product_id}</td>
                          <td>{item.name}</td>
                          <td style={{ color: 'var(--text-dim)', fontSize: '0.78rem' }}>{item.slug}</td>
                        </tr>
                      ))}
                      {willUpdate.map((item, idx) => (
                        <tr key={`upd-${idx}`}>
                          <td><span className="badge badge-gold" style={{ fontSize: '0.68rem' }}>UPDATE</span></td>
                          <td style={{ fontFamily: 'monospace' }}>#{item.product_id}</td>
                          <td>{item.name}</td>
                          <td style={{ color: 'var(--text-dim)', fontSize: '0.78rem' }}>{item.slug}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="modal-footer">
          <button onClick={onClose} disabled={isLoading} className="btn-secondary">
            {cancelText}
          </button>
          <button
            onClick={onConfirm}
            disabled={isLoading || hasConflicts}
            className={isDanger ? 'btn-danger' : 'btn-primary'}
            style={{ minWidth: 100 }}
          >
            {isLoading ? 'Processing...' : confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
