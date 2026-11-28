import React, { useState, useEffect } from 'react';
import {
  Settings,
  Sparkles,
  Database,
  Cloud,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Terminal,
  ShieldCheck,
  Server,
  Key,
  Eye,
  EyeOff,
  Save,
  Check
} from 'lucide-react';
import { api, getCookie, setCookie } from '../services/api';

export default function SettingsPage({ status, onRefreshStatus, showNotification }) {
  const [testingGemini, setTestingGemini] = useState(false);
  const [geminiResult, setGeminiResult] = useState(null);

  const [testingDb, setTestingDb] = useState(false);
  const [dbResult, setDbResult] = useState(null);

  const [testingCloudinary, setTestingCloudinary] = useState(false);
  const [cloudinaryResult, setCloudinaryResult] = useState(null);

  // Gemini Key state
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [showKeyText, setShowKeyText] = useState(false);
  const [savedMaskedKey, setSavedMaskedKey] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  useEffect(() => {
    // 1. Check cookie or localStorage
    const savedInCookie = getCookie('gemini_api_key');
    if (savedInCookie) {
      setGeminiKeyInput(savedInCookie);
    }

    // 2. Query backend key status
    api.getGeminiKeyStatus().then((data) => {
      if (data.masked_key) {
        setSavedMaskedKey(data.masked_key);
      }
      // If cookie exists but backend key is not configured, sync to backend
      if (savedInCookie && !data.configured) {
        api.setGeminiKey(savedInCookie).catch(() => {});
      }
    }).catch(() => {});
  }, []);

  const handleSaveGeminiKey = async () => {
    if (!geminiKeyInput.trim()) {
      showNotification('error', 'Please enter a valid Gemini API key.');
      return;
    }

    setSavingKey(true);
    try {
      const cleanKey = geminiKeyInput.trim();
      // 1. Save in cookie & localStorage with 365-day expiry (never auto-deletes)
      setCookie('gemini_api_key', cleanKey, 365);

      // 2. Persist to backend .env and runtime
      const res = await api.setGeminiKey(cleanKey);
      setSavedMaskedKey(res.masked_key);

      showNotification('success', 'Gemini API key saved in cookies & system environment (no auto-delete).');
      if (onRefreshStatus) onRefreshStatus();
    } catch (err) {
      showNotification('error', `Failed to save key: ${err.message}`);
    } finally {
      setSavingKey(false);
    }
  };

  const handleTestGemini = async () => {
    setTestingGemini(true);
    setGeminiResult(null);
    try {
      // If user typed a key that hasn't been saved yet, save it first
      if (geminiKeyInput.trim() && geminiKeyInput.trim() !== savedMaskedKey) {
        setCookie('gemini_api_key', geminiKeyInput.trim(), 365);
        await api.setGeminiKey(geminiKeyInput.trim());
      }

      const res = await api.testGemini();
      setGeminiResult(res);
      if (res.success) {
        showNotification('success', `Gemini Test Succeeded! Model: ${res.model}`);
      } else {
        showNotification('error', `Gemini Test Failed: ${res.error || res.message}`);
      }
    } catch (err) {
      setGeminiResult({ success: false, error: err.message });
      showNotification('error', err.message);
    } finally {
      setTestingGemini(false);
    }
  };

  const handleTestDb = async () => {
    setTestingDb(true);
    setDbResult(null);
    try {
      const res = await api.testDatabase();
      setDbResult(res);
      if (res.success) {
        showNotification('success', `Neon DB Connected! Found ${res.row_count} products.`);
      } else {
        showNotification('error', `Neon DB Failed: ${res.error || res.message}`);
      }
    } catch (err) {
      setDbResult({ success: false, error: err.message });
      showNotification('error', err.message);
    } finally {
      setTestingDb(false);
    }
  };

  const handleTestCloudinary = async () => {
    setTestingCloudinary(true);
    setCloudinaryResult(null);
    try {
      const res = await api.testCloudinary();
      setCloudinaryResult(res);
      if (res.success) {
        showNotification('success', `Cloudinary Connected! Account: ${res.cloud_name}`);
      } else {
        showNotification('error', `Cloudinary Failed: ${res.error || res.message}`);
      }
    } catch (err) {
      setCloudinaryResult({ success: false, error: err.message });
      showNotification('error', err.message);
    } finally {
      setTestingCloudinary(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: 1100 }}>
      {/* Overview Card */}
      <div className="studio-card">
        <div className="studio-card-header">
          <div className="studio-card-title">
            <Server size={18} style={{ color: 'var(--accent-gold)' }} />
            System Connectivity & Environment Diagnostics
          </div>
          <button onClick={onRefreshStatus} className="btn-secondary btn-sm">
            <RefreshCw size={13} />
            <span>Refresh Status</span>
          </button>
        </div>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
          Test API credentials, inspect connected databases, and verify CDN parameters configured in your backend <code>.env</code> file.
        </p>
      </div>

      {/* Gemini API Key Configuration Card (Persists in cookies & backend) */}
      <div className="studio-card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', border: '1px solid rgba(229, 184, 105, 0.35)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div style={{ width: 32, height: 32, borderRadius: 8, background: 'rgba(229, 184, 105, 0.15)', color: 'var(--accent-gold)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Key size={18} />
            </div>
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.95rem', color: '#ffffff' }}>Google Gemini API Key</div>
              <div style={{ fontSize: '0.74rem', color: 'var(--text-dim)' }}>
                Saved in persistent browser cookies (365 days, no auto-delete) & system environment
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {savedMaskedKey && (
              <span className="badge badge-gold" style={{ fontFamily: 'monospace' }}>
                Active: {savedMaskedKey}
              </span>
            )}
            <span className={`badge ${status?.gemini?.configured ? 'badge-emerald' : 'badge-gray'}`}>
              {status?.gemini?.configured ? '✓ Key Active' : 'Key Missing'}
            </span>
          </div>
        </div>

        {/* Input & Action Buttons */}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: 1, minWidth: 280 }}>
            <input
              type={showKeyText ? 'text' : 'password'}
              placeholder="Paste your Gemini API key (e.g. AIzaSy...)"
              value={geminiKeyInput}
              onChange={(e) => setGeminiKeyInput(e.target.value)}
              style={{ paddingRight: '2.5rem', fontFamily: showKeyText ? 'monospace' : 'inherit' }}
            />
            <button
              type="button"
              onClick={() => setShowKeyText(!showKeyText)}
              className="btn-ghost"
              style={{ position: 'absolute', right: 6, top: 6, padding: '0.25rem', color: 'var(--text-muted)' }}
              title={showKeyText ? 'Hide API key' : 'Show API key'}
            >
              {showKeyText ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>

          <button
            onClick={handleSaveGeminiKey}
            disabled={savingKey || !geminiKeyInput.trim()}
            className="btn-primary"
            style={{ padding: '0.6rem 1.25rem', flexShrink: 0 }}
          >
            <Save size={15} />
            <span>{savingKey ? 'Saving...' : 'Save API Key'}</span>
          </button>

          <button
            onClick={handleTestGemini}
            disabled={testingGemini}
            className="btn-secondary"
            style={{ padding: '0.6rem 1rem', flexShrink: 0 }}
          >
            {testingGemini ? <RefreshCw size={15} className="animate-spin" /> : <Terminal size={15} />}
            <span>{testingGemini ? 'Testing...' : 'Test Key'}</span>
          </button>
        </div>

        {/* Ping result if tested */}
        {geminiResult && (
          <div style={{ background: '#0a0c12', padding: '0.65rem 0.85rem', borderRadius: 6, fontSize: '0.75rem', border: '1px solid var(--border-color)' }}>
            <div style={{ color: geminiResult.success ? '#34d399' : '#fb7185', fontWeight: 600 }}>
              {geminiResult.success ? `✓ Gemini Test Succeeded (${geminiResult.model})` : '✗ Gemini Test Failed'}
            </div>
            <div style={{ color: 'var(--text-dim)', marginTop: '0.2rem' }}>
              {geminiResult.response || geminiResult.error || geminiResult.message}
            </div>
          </div>
        )}
      </div>

      {/* 3 Diagnostic Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
        {/* Gemini Vision Card */}
        <div className="studio-card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
              <Sparkles size={18} style={{ color: 'var(--accent-gold)' }} />
              <span>Gemini AI Vision</span>
            </div>
            <span className={`badge ${status?.gemini?.configured ? 'badge-gold' : 'badge-gray'}`}>
              {status?.gemini?.configured ? 'Configured' : 'Missing Key'}
            </span>
          </div>

          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div>Active Model: <strong>{status?.gemini?.model || 'gemini-3.5-flash-lite'}</strong></div>
            <div>Structured Extraction: Pydantic &bull; <code>models.py</code></div>
          </div>

          {geminiResult && (
            <div style={{ background: '#0a0c12', padding: '0.65rem 0.85rem', borderRadius: 6, fontSize: '0.75rem', border: '1px solid var(--border-color)' }}>
              <div style={{ color: geminiResult.success ? '#34d399' : '#fb7185', fontWeight: 600 }}>
                {geminiResult.success ? '✓ Ping Successful' : '✗ Ping Failed'}
              </div>
              <div style={{ color: 'var(--text-dim)', marginTop: '0.2rem' }}>
                {geminiResult.response || geminiResult.error || geminiResult.message}
              </div>
            </div>
          )}

          <button
            onClick={handleTestGemini}
            disabled={testingGemini}
            className="btn-secondary btn-sm"
            style={{ marginTop: 'auto' }}
          >
            {testingGemini ? <RefreshCw size={13} className="animate-spin" /> : <Terminal size={13} />}
            <span>{testingGemini ? 'Testing Gemini...' : 'Run Gemini Test Ping'}</span>
          </button>
        </div>

        {/* Neon Database Card */}
        <div className="studio-card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
              <Database size={18} style={{ color: 'var(--accent-emerald)' }} />
              <span>Neon PostgreSQL</span>
            </div>
            <span className={`badge ${status?.database?.connected ? 'badge-emerald' : 'badge-gray'}`}>
              {status?.database?.connected ? 'Connected' : 'Offline'}
            </span>
          </div>

          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div>Target Table: <code>{status?.database?.table || 'products'}</code></div>
            <div>Current DB Records: <strong>{status?.database?.products_count || 0}</strong> products</div>
          </div>

          {dbResult && (
            <div style={{ background: '#0a0c12', padding: '0.65rem 0.85rem', borderRadius: 6, fontSize: '0.75rem', border: '1px solid var(--border-color)' }}>
              <div style={{ color: dbResult.success ? '#34d399' : '#fb7185', fontWeight: 600 }}>
                {dbResult.success ? '✓ Database Connected' : '✗ Connection Failed'}
              </div>
              <div style={{ color: 'var(--text-dim)', marginTop: '0.2rem' }}>
                {dbResult.success ? `Count: ${dbResult.row_count} rows` : (dbResult.error || dbResult.message)}
              </div>
            </div>
          )}

          <button
            onClick={handleTestDb}
            disabled={testingDb}
            className="btn-secondary btn-sm"
            style={{ marginTop: 'auto' }}
          >
            {testingDb ? <RefreshCw size={13} className="animate-spin" /> : <Terminal size={13} />}
            <span>{testingDb ? 'Connecting...' : 'Test DB Connection'}</span>
          </button>
        </div>

        {/* Cloudinary Card */}
        <div className="studio-card" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}>
              <Cloud size={18} style={{ color: 'var(--accent-cyan)' }} />
              <span>Cloudinary CDN</span>
            </div>
            <span className={`badge ${status?.cloudinary?.configured ? 'badge-cyan' : 'badge-gray'}`}>
              {status?.cloudinary?.configured ? 'Configured' : 'Missing'}
            </span>
          </div>

          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            <div>Cloud Name: <strong>{status?.cloudinary?.cloud_name || 'N/A'}</strong></div>
            <div>Target Folder: <code>{status?.cloudinary?.folder || 'timect/admin/products'}</code></div>
          </div>

          {cloudinaryResult && (
            <div style={{ background: '#0a0c12', padding: '0.65rem 0.85rem', borderRadius: 6, fontSize: '0.75rem', border: '1px solid var(--border-color)' }}>
              <div style={{ color: cloudinaryResult.success ? '#34d399' : '#fb7185', fontWeight: 600 }}>
                {cloudinaryResult.success ? '✓ Cloudinary Ping OK' : '✗ Ping Failed'}
              </div>
              <div style={{ color: 'var(--text-dim)', marginTop: '0.2rem' }}>
                {cloudinaryResult.status || cloudinaryResult.error || cloudinaryResult.message}
              </div>
            </div>
          )}

          <button
            onClick={handleTestCloudinary}
            disabled={testingCloudinary}
            className="btn-secondary btn-sm"
            style={{ marginTop: 'auto' }}
          >
            {testingCloudinary ? <RefreshCw size={13} className="animate-spin" /> : <Terminal size={13} />}
            <span>{testingCloudinary ? 'Testing CDN...' : 'Test Cloudinary Ping'}</span>
          </button>
        </div>
      </div>

      {/* Safety & Schema Specifications Info Card */}
      <div className="studio-card" style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
        <div className="studio-card-title">
          <ShieldCheck size={18} style={{ color: 'var(--accent-gold)' }} />
          Database & Mutation Safety Principles
        </div>
        <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: 1.5 }}>
          <ul style={{ paddingLeft: '1.25rem', margin: 0, display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
            <li>
              <strong>Zero Automatic Mutations:</strong> AI image analysis never commits records or uploads photos to Cloudinary unless explicitly requested by the user.
            </li>
            <li>
              <strong>Pre-Commit Verification:</strong> The batch manager runs a pre-check before database upsert to detect existing IDs and verify unique slugs.
            </li>
            <li>
              <strong>Safe ID Allocation:</strong> New batches automatically calculate the highest ID across Neon DB, <code>watches.json</code>, and active batches to prevent collisions with the 52 canonical products.
            </li>
            <li>
              <strong>Isolated Batch File Staging:</strong> Uploaded images are stored in isolated batch directories under <code>data/batches/</code> and never pollute the canonical catalog <code>images/</code> folder.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
