import React from 'react';
import {
  Sparkles,
  Database,
  Cloud,
  Layers,
  Plus,
  RefreshCw
} from 'lucide-react';

export default function TopHeader({
  activeTab,
  status,
  statusLoading,
  onRefreshStatus,
  onCreateBatch,
}) {
  const getTabTitle = () => {
    switch (activeTab) {
      case 'dashboard':
        return 'Executive Dashboard';
      case 'batch':
        return 'Batch Manager & Pipeline';
      case 'catalog':
        return 'Product Inventory Catalog';
      case 'library':
        return 'Source Image Library';
      case 'settings':
        return 'System Settings & Connectivity';
      default:
        return 'Studio';
    }
  };

  const geminiConfigured = status?.gemini?.configured;
  const dbConnected = status?.database?.connected;
  const cloudinaryConfigured = status?.cloudinary?.configured;

  return (
    <header
      style={{
        background: '#0d0f17',
        borderBottom: '1px solid var(--border-color)',
        padding: '0.85rem 2rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '1rem',
        position: 'sticky',
        top: 0,
        zIndex: 20,
      }}
    >
      {/* Title & Path */}
      <div>
        <h1 className="heading-font" style={{ fontSize: '1.2rem', fontWeight: 700, margin: 0, color: '#ffffff' }}>
          {getTabTitle()}
        </h1>
        <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '0.15rem' }}>
          Timect Watch Automation &bull; Neon DB &bull; Cloudinary CDN &bull; Gemini Vision AI
        </div>
      </div>

      {/* Right Service Pills & Actions */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        {/* Service Pills */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {/* Gemini */}
          <div
            title={`Gemini Vision (${status?.gemini?.model || 'default'})`}
            className={`badge ${geminiConfigured ? 'badge-gold' : 'badge-gray'}`}
            style={{ cursor: 'default' }}
          >
            <Sparkles size={12} />
            <span>AI: {geminiConfigured ? 'Connected' : 'Missing'}</span>
          </div>

          {/* Neon DB */}
          <div
            title={`Neon PostgreSQL (${status?.database?.products_count || 0} products)`}
            className={`badge ${dbConnected ? 'badge-emerald' : 'badge-gray'}`}
            style={{ cursor: 'default' }}
          >
            <Database size={12} />
            <span>Neon DB: {dbConnected ? `${status?.database?.products_count} records` : 'Offline'}</span>
          </div>

          {/* Cloudinary */}
          <div
            title={`Cloudinary (${status?.cloudinary?.cloud_name || 'not configured'})`}
            className={`badge ${cloudinaryConfigured ? 'badge-cyan' : 'badge-gray'}`}
            style={{ cursor: 'default' }}
          >
            <Cloud size={12} />
            <span>CDN: {cloudinaryConfigured ? status?.cloudinary?.cloud_name : 'Off'}</span>
          </div>
        </div>

        {/* Refresh Status button */}
        <button
          onClick={onRefreshStatus}
          disabled={statusLoading}
          className="btn-ghost"
          title="Refresh system connection status"
          style={{ padding: '0.45rem', borderRadius: 6 }}
        >
          <RefreshCw size={15} className={statusLoading ? 'animate-spin' : ''} />
        </button>

        {/* New Batch Action */}
        {onCreateBatch && (
          <button
            onClick={onCreateBatch}
            className="btn-primary"
            style={{ padding: '0.5rem 1rem', fontSize: '0.85rem' }}
          >
            <Plus size={15} />
            <span>New Batch</span>
          </button>
        )}
      </div>
    </header>
  );
}
