import React, { useState, useRef } from 'react';
import {
  X,
  Upload,
  Sparkles,
  CloudUpload,
  Database,
  CheckCircle2,
  AlertCircle,
  Eye,
  RefreshCw,
  Tag,
  Sliders,
  DollarSign
} from 'lucide-react';
import { api } from '../services/api';

export default function SingleScannerModal({
  isOpen,
  onClose,
  onProductSaved,
  showNotification,
}) {
  if (!isOpen) return null;

  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [customId, setCustomId] = useState('');
  const [price, setPrice] = useState('₹0.00');
  const [analyzing, setAnalyzing] = useState(false);
  const [uploadingCloudinary, setUploadingCloudinary] = useState(false);
  const [savingDb, setSavingDb] = useState(false);
  const [analyzedProduct, setAnalyzedProduct] = useState(null);

  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setAnalyzedProduct(null);
    }
  };

  const handleAnalyze = async () => {
    if (!selectedFile) {
      showNotification('error', 'Please choose a watch image first.');
      return;
    }

    setAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      if (customId) formData.append('custom_id', customId);
      if (price) formData.append('price', price);

      const data = await api.analyzeImage(formData);
      setAnalyzedProduct(data);
      showNotification('success', `AI Analyzed: ${data.name} (ID: ${data.id})`);
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUploadCloudinary = async () => {
    if (!analyzedProduct) return;
    setUploadingCloudinary(true);
    try {
      const filename = analyzedProduct.source_image || selectedFile?.name;
      const res = await api.uploadCloudinary(analyzedProduct.id, filename);
      setAnalyzedProduct((prev) => ({
        ...prev,
        image: res.secure_url,
        images: [res.secure_url],
      }));
      showNotification('success', 'Image successfully uploaded to Cloudinary CDN!');
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setUploadingCloudinary(false);
    }
  };

  const handleSaveToDb = async () => {
    if (!analyzedProduct) return;
    setSavingDb(true);
    try {
      await api.saveProduct(analyzedProduct);
      showNotification('success', `Product #${analyzedProduct.id} saved to Neon DB!`);
      if (onProductSaved) onProductSaved();
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setSavingDb(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content modal-content-xl"
        onClick={(e) => e.stopPropagation()}
        style={{ height: '86vh' }}
      >
        {/* Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: 'rgba(229, 184, 105, 0.15)',
                color: 'var(--accent-gold)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Sparkles size={18} />
            </div>
            <div>
              <h3 className="heading-font" style={{ fontSize: '1.05rem', margin: 0 }}>
                Single Watch AI Scanner
              </h3>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)' }}>
                Instant Gemini Vision extraction, specification preview, and manual commit
              </div>
            </div>
          </div>
          <button onClick={onClose} className="btn-ghost" style={{ padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="modal-body" style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
          {/* Left Column: Upload & Options */}
          <div style={{ width: 340, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Upload Box */}
            <div
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: '2px dashed var(--border-light)',
                borderRadius: 10,
                minHeight: 220,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                background: '#0a0c12',
                overflow: 'hidden',
                position: 'relative',
                padding: '1rem',
                textAlign: 'center',
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                style={{ display: 'none' }}
              />

              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Watch preview"
                  style={{ width: '100%', height: 210, objectFit: 'contain' }}
                />
              ) : (
                <>
                  <Upload size={32} style={{ color: 'var(--accent-gold)', marginBottom: '0.65rem' }} />
                  <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>Choose or Drop Watch Photo</div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)', marginTop: '0.2rem' }}>
                    Supports JPG, PNG, WEBP
                  </div>
                </>
              )}
            </div>

            {/* Inputs */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Custom ID (Optional)
                </label>
                <input
                  type="number"
                  placeholder="Auto safe ID"
                  value={customId}
                  onChange={(e) => setCustomId(e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Price
                </label>
                <input
                  type="text"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </div>
            </div>

            {/* Scan Button */}
            <button
              onClick={handleAnalyze}
              disabled={analyzing || !selectedFile}
              className="btn-primary"
              style={{ justifyContent: 'center', padding: '0.75rem', fontSize: '0.9rem' }}
            >
              {analyzing ? (
                <>
                  <RefreshCw size={16} className="animate-spin" />
                  Analyzing with Gemini...
                </>
              ) : (
                <>
                  <Sparkles size={16} />
                  Analyze with Gemini AI
                </>
              )}
            </button>
          </div>

          {/* Right Column: Extracted Result & Actions */}
          <div style={{ flex: 1, minWidth: 320, display: 'flex', flexDirection: 'column' }}>
            {analyzedProduct ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', height: '100%' }}>
                {/* Result Overview Header */}
                <div
                  style={{
                    background: '#111420',
                    border: '1px solid var(--border-color)',
                    borderRadius: 8,
                    padding: '1rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: '0.75rem',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span className="badge badge-gold">#{analyzedProduct.id}</span>
                      <span className="badge badge-cyan">{analyzedProduct.brand}</span>
                      <span className="badge badge-gray">{analyzedProduct.gender}</span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: '1.05rem', color: '#ffffff', marginTop: '0.35rem' }}>
                      {analyzedProduct.name}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}>
                      {analyzedProduct.subtitle}
                    </div>
                  </div>

                  {/* Actions */}
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <button
                      onClick={handleUploadCloudinary}
                      disabled={uploadingCloudinary}
                      className="btn-secondary"
                      style={{ fontSize: '0.8rem', padding: '0.5rem 0.85rem' }}
                    >
                      <CloudUpload size={15} style={{ color: 'var(--accent-cyan)' }} />
                      <span>{uploadingCloudinary ? 'Uploading...' : 'Cloudinary Upload'}</span>
                    </button>

                    <button
                      onClick={handleSaveToDb}
                      disabled={savingDb}
                      className="btn-secondary"
                      style={{ fontSize: '0.8rem', padding: '0.5rem 0.85rem', borderColor: 'rgba(16, 185, 129, 0.4)' }}
                    >
                      <Database size={15} style={{ color: 'var(--accent-emerald)' }} />
                      <span>{savingDb ? 'Saving...' : 'Save to Neon DB'}</span>
                    </button>
                  </div>
                </div>

                {/* Specifications List */}
                <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {analyzedProduct.specifications?.map((spec, sIdx) => (
                    <div
                      key={sIdx}
                      style={{
                        background: '#0a0c12',
                        border: '1px solid var(--border-color)',
                        borderRadius: 8,
                        padding: '0.85rem',
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: '0.82rem', color: 'var(--accent-gold)', marginBottom: '0.4rem' }}>
                        {spec.title}
                      </div>

                      {spec.type === 'grid' && Array.isArray(spec.items) && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.4rem' }}>
                          {spec.items.map((it, iIdx) => (
                            <div key={iIdx} style={{ fontSize: '0.78rem', background: '#121520', padding: '0.35rem 0.6rem', borderRadius: 4 }}>
                              <span style={{ color: 'var(--text-muted)' }}>{it.label}: </span>
                              <span style={{ color: '#ffffff', fontWeight: 500 }}>{it.value}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {spec.type === 'details' && Array.isArray(spec.items) && (
                        <ul style={{ margin: 0, paddingLeft: '1.2rem', fontSize: '0.78rem', color: 'var(--text-main)' }}>
                          {spec.items.map((it, iIdx) => (
                            <li key={iIdx} style={{ marginBottom: '0.2rem' }}>
                              {typeof it === 'string' ? it : `${it.label}: ${it.value}`}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div
                style={{
                  height: '100%',
                  border: '1px dashed var(--border-color)',
                  borderRadius: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'var(--text-dim)',
                  gap: '0.5rem',
                  padding: '2rem',
                }}
              >
                <Sliders size={32} />
                <div style={{ fontSize: '0.9rem', fontWeight: 500 }}>No Analysis Yet</div>
                <div style={{ fontSize: '0.78rem', textAlign: 'center', maxWidth: 300 }}>
                  Upload a watch photo and click &ldquo;Analyze with Gemini AI&rdquo; to extract rich specs.
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="modal-footer">
          <button onClick={onClose} className="btn-secondary">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
