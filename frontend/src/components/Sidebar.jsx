import React from 'react';
import {
  LayoutDashboard,
  Layers,
  Database,
  HardDrive,
  Settings,
  Sparkles,
  Watch,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

export default function Sidebar({ activeTab, onSelectTab, onOpenScanner, status }) {
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'batch', label: 'Batch Manager', icon: Layers },
    { id: 'catalog', label: 'Product Catalog', icon: Database },
    { id: 'library', label: 'Source Library', icon: HardDrive },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const dbConnected = status?.database?.connected;
  const geminiConfigured = status?.gemini?.configured;

  return (
    <aside className="studio-sidebar">
      {/* Brand Header */}
      <div style={{ padding: '1.25rem 1.25rem 1rem', borderBottom: '1px solid var(--border-color)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 9,
              background: 'linear-gradient(135deg, #d4a353 0%, #a8792c 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              boxShadow: '0 2px 8px rgba(212, 163, 83, 0.3)',
              color: '#090a0f',
              flexShrink: 0,
            }}
          >
            <Watch size={22} strokeWidth={2.2} />
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.98rem', letterSpacing: '-0.02em', color: '#ffffff' }}>
              Timect Studio
            </div>
            <div style={{ fontSize: '0.72rem', color: 'var(--accent-gold)', fontWeight: 600 }}>
              Catalog AI v2.0
            </div>
          </div>
        </div>
      </div>

      {/* Main Navigation */}
      <div style={{ padding: '1rem 0', flex: 1, overflowY: 'auto' }}>
        <div style={{ padding: '0 1rem 0.5rem', fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-dim)', letterSpacing: '0.06em' }}>
          Navigation
        </div>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`nav-item ${isActive ? 'active' : ''}`}
            >
              <Icon size={18} />
              <span>{item.label}</span>
            </button>
          );
        })}

        {/* Separator & Tools */}
        <div style={{ margin: '1.5rem 1rem 0.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '1rem' }}>
          <div style={{ fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--text-dim)', letterSpacing: '0.06em', marginBottom: '0.5rem' }}>
            Quick Tools
          </div>
          <button
            onClick={onOpenScanner}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem',
              padding: '0.7rem 0.9rem',
              borderRadius: 8,
              background: 'rgba(229, 184, 105, 0.08)',
              border: '1px solid rgba(229, 184, 105, 0.25)',
              color: 'var(--accent-gold)',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer',
              width: '100%',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(229, 184, 105, 0.16)';
              e.currentTarget.style.borderColor = 'var(--accent-gold)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(229, 184, 105, 0.08)';
              e.currentTarget.style.borderColor = 'rgba(229, 184, 105, 0.25)';
            }}
          >
            <Sparkles size={16} />
            <span>AI Single Scanner</span>
          </button>
        </div>
      </div>

      {/* System Status Footer */}
      <div style={{ padding: '1rem', borderTop: '1px solid var(--border-color)', background: '#090b10' }}>
        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.4rem', fontWeight: 600 }}>
          System Connectivity
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-dim)' }}>Gemini AI</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: geminiConfigured ? '#34d399' : '#f43f5e', fontWeight: 500 }}>
              {geminiConfigured ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
              {geminiConfigured ? 'Ready' : 'Missing Key'}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ color: 'var(--text-dim)' }}>Neon DB</span>
            <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', color: dbConnected ? '#34d399' : '#f43f5e', fontWeight: 500 }}>
              {dbConnected ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
              {dbConnected ? `${status?.database?.products_count || 0} items` : 'Offline'}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}
