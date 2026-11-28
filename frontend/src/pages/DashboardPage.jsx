import React from 'react';
import {
  Layers,
  Database,
  HardDrive,
  Sparkles,
  Cloud,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Plus,
  Play,
  Clock,
  Check,
  X,
  ExternalLink
} from 'lucide-react';

export default function DashboardPage({
  status,
  batches = [],
  products = [],
  onNavigate,
  onOpenScanner,
  onCreateBatch,
  onOpenBatch,
  onInspectProduct,
}) {
  const geminiOk = status?.gemini?.configured;
  const dbOk = status?.database?.connected;
  const cdnOk = status?.cloudinary?.configured;

  const totalProducts = status?.database?.products_count || products.length || 0;
  const totalImages = status?.local?.images_count || 0;
  const totalBatches = batches.length;
  const completedBatches = batches.filter((b) => b.status === 'completed').length;

  const recentBatches = batches.slice(0, 5);
  const recentProducts = products.slice(-6).reverse();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Welcome Banner & Quick Actions */}
      <div
        className="studio-card"
        style={{
          background: 'linear-gradient(135deg, #131622 0%, #171b2b 100%)',
          borderColor: 'rgba(229, 184, 105, 0.25)',
          padding: '1.5rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
              <span className="badge badge-gold">Catalog Studio v2.0</span>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Neon PostgreSQL + Cloudinary</span>
            </div>
            <h2 className="heading-font" style={{ fontSize: '1.45rem', fontWeight: 700, margin: 0, color: '#ffffff' }}>
              Watch Catalog Automation Overview
            </h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)', margin: '0.35rem 0 0', maxWidth: 640 }}>
              Batch process watch photos with Gemini Vision, review extracted technical specifications, and safely commit records with duplicate prevention.
            </p>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button onClick={onCreateBatch} className="btn-primary" style={{ padding: '0.65rem 1.25rem' }}>
              <Plus size={16} />
              <span>New Batch</span>
            </button>
            <button onClick={onOpenScanner} className="btn-secondary" style={{ padding: '0.65rem 1.15rem' }}>
              <Sparkles size={16} style={{ color: 'var(--accent-gold)' }} />
              <span>AI Single Scanner</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4 Stat Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1rem' }}>
        {/* Products in DB */}
        <div className="stat-widget" onClick={() => onNavigate('catalog')} style={{ cursor: 'pointer' }}>
          <div className="stat-icon-wrapper" style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#34d399' }}>
            <Database size={22} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Neon Database</div>
            <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#ffffff', lineHeight: 1.2 }}>
              {totalProducts}
            </div>
            <div style={{ fontSize: '0.72rem', color: dbOk ? '#34d399' : '#fb7185', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              {dbOk ? <Check size={12} /> : <X size={12} />}
              {dbOk ? 'Connected & Synchronized' : 'Database Offline'}
            </div>
          </div>
        </div>

        {/* Source Images */}
        <div className="stat-widget" onClick={() => onNavigate('library')} style={{ cursor: 'pointer' }}>
          <div className="stat-icon-wrapper" style={{ background: 'rgba(56, 189, 248, 0.12)', color: '#38bdf8' }}>
            <HardDrive size={22} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Source Library</div>
            <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#ffffff', lineHeight: 1.2 }}>
              {totalImages}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
              Local photos in repository
            </div>
          </div>
        </div>

        {/* Batch Runs */}
        <div className="stat-widget" onClick={() => onNavigate('batch')} style={{ cursor: 'pointer' }}>
          <div className="stat-icon-wrapper" style={{ background: 'rgba(229, 184, 105, 0.12)', color: 'var(--accent-gold)' }}>
            <Layers size={22} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>Batch Jobs</div>
            <div style={{ fontSize: '1.45rem', fontWeight: 700, color: '#ffffff', lineHeight: 1.2 }}>
              {totalBatches}
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--accent-gold)' }}>
              {completedBatches} completed batches
            </div>
          </div>
        </div>

        {/* AI & Cloudinary Health */}
        <div className="stat-widget" onClick={() => onNavigate('settings')} style={{ cursor: 'pointer' }}>
          <div className="stat-icon-wrapper" style={{ background: 'rgba(168, 85, 247, 0.12)', color: '#c084fc' }}>
            <Cloud size={22} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600 }}>CDN & AI Status</div>
            <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#ffffff', lineHeight: 1.3 }}>
              {status?.gemini?.model || 'Gemini 3.5'}
            </div>
            <div style={{ fontSize: '0.72rem', color: cdnOk ? '#38bdf8' : '#fbbf24' }}>
              Cloudinary: {cdnOk ? 'Configured' : 'Missing Keys'}
            </div>
          </div>
        </div>
      </div>

      {/* Main Grid: Recent Batches & Recent Products */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: '1.5rem' }}>
        {/* Left: Recent Batches */}
        <div className="studio-card">
          <div className="studio-card-header">
            <div className="studio-card-title">
              <Layers size={18} style={{ color: 'var(--accent-gold)' }} />
              Recent Batch Jobs
            </div>
            <button onClick={() => onNavigate('batch')} className="btn-ghost btn-sm">
              View All <ArrowRight size={13} />
            </button>
          </div>

          {recentBatches.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {recentBatches.map((b) => {
                const total = b.total || 0;
                const completed = b.completed || 0;
                const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

                return (
                  <div
                    key={b.id}
                    onClick={() => onOpenBatch(b.id)}
                    style={{
                      background: '#0e1018',
                      border: '1px solid var(--border-color)',
                      borderRadius: 8,
                      padding: '0.75rem 1rem',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--border-light)')}
                    onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--border-color)')}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                      <div style={{ fontWeight: 600, fontSize: '0.88rem', color: '#ffffff' }}>
                        {b.name}
                      </div>
                      <span className={`status-pill status-${b.status}`}>
                        {b.status}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.74rem', color: 'var(--text-dim)', marginBottom: '0.4rem' }}>
                      <span>{completed} of {total} images processed</span>
                      <span style={{ fontWeight: 600, color: 'var(--accent-gold)' }}>{percent}%</span>
                    </div>

                    {/* Mini progress bar */}
                    <div style={{ height: 4, background: '#1c1f2e', borderRadius: 999, overflow: 'hidden' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${percent}%`,
                          background: 'linear-gradient(90deg, #d4a353, #38bdf8)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-dim)' }}>
              <Layers size={32} style={{ marginBottom: '0.5rem', opacity: 0.5 }} />
              <div style={{ fontSize: '0.85rem' }}>No batch jobs created yet.</div>
              <button
                onClick={onCreateBatch}
                className="btn-primary btn-sm"
                style={{ marginTop: '0.75rem' }}
              >
                Create First Batch
              </button>
            </div>
          )}
        </div>

        {/* Right: Recent Product Additions */}
        <div className="studio-card">
          <div className="studio-card-header">
            <div className="studio-card-title">
              <Database size={18} style={{ color: 'var(--accent-emerald)' }} />
              Latest Catalog Products
            </div>
            <button onClick={() => onNavigate('catalog')} className="btn-ghost btn-sm">
              Open Catalog <ArrowRight size={13} />
            </button>
          </div>

          {recentProducts.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              {recentProducts.map((p) => (
                <div
                  key={p.id}
                  onClick={() => onInspectProduct(p)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.85rem',
                    background: '#0e1018',
                    border: '1px solid var(--border-color)',
                    borderRadius: 8,
                    padding: '0.55rem 0.75rem',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.borderColor = 'var(--border-light)')}
                  onMouseLeave={(e) => (e.currentTarget.style.borderColor = 'var(--border-color)')}
                >
                  {/* Thumbnail */}
                  <div
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: 6,
                      background: '#07080c',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {p.image ? (
                      <img src={p.image} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                    ) : (
                      <Clock size={16} style={{ color: 'var(--text-dim)' }} />
                    )}
                  </div>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <span style={{ fontSize: '0.7rem', color: 'var(--accent-gold)', fontWeight: 600 }}>#{p.id}</span>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{p.brand}</span>
                    </div>
                    <div style={{ fontWeight: 600, fontSize: '0.84rem', color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {p.name}
                    </div>
                  </div>

                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 600, color: '#f1f5f9' }}>{p.price || '₹0.00'}</div>
                    <span className="badge badge-gray" style={{ fontSize: '0.66rem' }}>{p.gender || 'Unisex'}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ padding: '2rem 1rem', textAlign: 'center', color: 'var(--text-dim)' }}>
              <Database size={32} style={{ marginBottom: '0.5rem', opacity: 0.5 }} />
              <div style={{ fontSize: '0.85rem' }}>No products loaded in catalog yet.</div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
