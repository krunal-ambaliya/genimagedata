import React, { useState } from 'react';
import { X, Save, Edit3, Image as ImageIcon, Sliders, CheckCircle2, Tag } from 'lucide-react';

export default function ProductDetailModal({
  isOpen,
  product,
  onSave,
  onClose,
  readOnly = false,
}) {
  if (!isOpen || !product) return null;

  const [formData, setFormData] = useState({
    id: product.id,
    name: product.name || '',
    brand: product.brand || 'Timect',
    gender: product.gender || 'Unisex',
    price: product.price || '₹0.00',
    title: product.title || '',
    subtitle: product.subtitle || '',
    description: product.description || '',
    status: product.status || 'published',
    tag: product.tag || '',
    code: product.code || '',
    collection: product.collection || '',
    rating: product.rating ? String(product.rating) : '4.5',
    image: product.image || product.local_preview_url || '',
    sizes: Array.isArray(product.sizes) ? product.sizes.join(', ') : '',
    specifications: product.specifications || [],
  });

  const [saving, setSaving] = useState(false);

  const isCloudinary = (url) => url && typeof url === 'string' && (url.includes('cloudinary.com') || (url.startsWith('http') && !url.includes('your-cdn.com')));
  const previewSrc = isCloudinary(formData.image)
    ? formData.image
    : (product.local_preview_url || product.preview_url || (formData.image && !formData.image.includes('your-cdn.com') ? formData.image : ''));

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSpecItemChange = (specIdx, itemIdx, fieldOrVal, maybeVal) => {
    const nextSpecs = JSON.parse(JSON.stringify(formData.specifications));
    const targetSpec = nextSpecs[specIdx];
    if (targetSpec.type === 'grid') {
      targetSpec.items[itemIdx][fieldOrVal] = maybeVal;
    } else {
      targetSpec.items[itemIdx] = fieldOrVal;
    }
    setFormData((prev) => ({ ...prev, specifications: nextSpecs }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const updated = {
        ...product,
        ...formData,
        sizes: formData.sizes
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      };
      await onSave(updated);
      onClose();
    } catch (err) {
      alert(`Save failed: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content modal-content-xl"
        onClick={(e) => e.stopPropagation()}
        style={{ height: '88vh' }}
      >
        {/* Header */}
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span className="badge badge-gold" style={{ fontFamily: 'monospace' }}>
              #{formData.id}
            </span>
            <h3 className="heading-font" style={{ fontSize: '1.1rem', margin: 0 }}>
              {readOnly ? 'Product Details' : 'Edit Product Specifications'}
            </h3>
          </div>
          <button onClick={onClose} className="btn-ghost" style={{ padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="modal-body" style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
          {/* Left Column: Image & Core Stats */}
          <div style={{ width: 280, flexShrink: 0, display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div
              style={{
                background: '#090a10',
                border: '1px solid var(--border-color)',
                borderRadius: 10,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: 280,
                position: 'relative',
              }}
            >
              {previewSrc ? (
                <img
                  src={previewSrc}
                  alt={formData.name}
                  style={{ width: '100%', height: 280, objectFit: 'contain' }}
                  onError={(e) => {
                    const fallback = product.local_preview_url || product.preview_url;
                    if (fallback && e.currentTarget.src !== window.location.origin + fallback) {
                      e.currentTarget.src = fallback;
                    }
                  }}
                />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', color: 'var(--text-dim)', gap: '0.5rem' }}>
                  <ImageIcon size={36} />
                  <span style={{ fontSize: '0.8rem' }}>No image loaded</span>
                </div>
              )}
            </div>

            <div style={{ background: '#0d0f17', border: '1px solid var(--border-color)', borderRadius: 8, padding: '0.85rem' }}>
              <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.3rem' }}>
                Image URL (Cloudinary or Local)
              </label>
              <input
                type="text"
                value={formData.image}
                disabled={readOnly}
                onChange={(e) => handleChange('image', e.target.value)}
                style={{ fontSize: '0.78rem' }}
              />
            </div>
          </div>

          {/* Right Column: Specifications Form */}
          <form onSubmit={handleSubmit} style={{ flex: 1, minWidth: 320, display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Core Fields Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.85rem' }}>
              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Product Name *
                </label>
                <input
                  type="text"
                  required
                  disabled={readOnly}
                  value={formData.name}
                  onChange={(e) => handleChange('name', e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Brand
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={formData.brand}
                  onChange={(e) => handleChange('brand', e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Gender
                </label>
                <select
                  disabled={readOnly}
                  value={formData.gender}
                  onChange={(e) => handleChange('gender', e.target.value)}
                >
                  <option value="Men">Men</option>
                  <option value="Women">Women</option>
                  <option value="Unisex">Unisex</option>
                </select>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Price
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={formData.price}
                  onChange={(e) => handleChange('price', e.target.value)}
                />
              </div>
            </div>

            {/* Title & Subtitle */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Marketing Title
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={formData.title}
                  onChange={(e) => handleChange('title', e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Subtitle / Short Spec
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={formData.subtitle}
                  onChange={(e) => handleChange('subtitle', e.target.value)}
                />
              </div>
            </div>

            {/* Sizes & Status */}
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '0.85rem' }}>
              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Sizes (comma-separated, e.g. 40 mm, 42 mm)
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={formData.sizes}
                  onChange={(e) => handleChange('sizes', e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Rating
                </label>
                <input
                  type="text"
                  disabled={readOnly}
                  value={formData.rating}
                  onChange={(e) => handleChange('rating', e.target.value)}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                  Status
                </label>
                <select
                  disabled={readOnly}
                  value={formData.status}
                  onChange={(e) => handleChange('status', e.target.value)}
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            {/* Specifications Section */}
            <div style={{ marginTop: '0.5rem' }}>
              <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--accent-gold)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Sliders size={16} />
                Detailed Specifications (Neon DB 25-col JSONB)
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {formData.specifications.map((spec, sIdx) => (
                  <div
                    key={sIdx}
                    style={{
                      background: '#0d0f17',
                      border: '1px solid var(--border-color)',
                      borderRadius: 8,
                      padding: '0.75rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                      <span style={{ fontWeight: 600, fontSize: '0.82rem', color: '#ffffff' }}>
                        {spec.title}
                      </span>
                      <span className="badge badge-gray" style={{ fontSize: '0.68rem' }}>
                        {spec.type}
                      </span>
                    </div>

                    {spec.type === 'grid' && Array.isArray(spec.items) && (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '0.4rem' }}>
                        {spec.items.map((it, iIdx) => (
                          <div key={iIdx} style={{ display: 'flex', gap: '0.35rem' }}>
                            <input
                              type="text"
                              disabled={readOnly}
                              placeholder="Label"
                              value={it.label || ''}
                              onChange={(e) => handleSpecItemChange(sIdx, iIdx, 'label', e.target.value)}
                              style={{ width: '40%', fontSize: '0.75rem', padding: '0.35rem 0.5rem' }}
                            />
                            <input
                              type="text"
                              disabled={readOnly}
                              placeholder="Value"
                              value={it.value || ''}
                              onChange={(e) => handleSpecItemChange(sIdx, iIdx, 'value', e.target.value)}
                              style={{ width: '60%', fontSize: '0.75rem', padding: '0.35rem 0.5rem' }}
                            />
                          </div>
                        ))}
                      </div>
                    )}

                    {spec.type === 'details' && Array.isArray(spec.items) && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                        {spec.items.map((it, iIdx) => (
                          <input
                            key={iIdx}
                            type="text"
                            disabled={readOnly}
                            value={typeof it === 'string' ? it : it.label || ''}
                            onChange={(e) => handleSpecItemChange(sIdx, iIdx, e.target.value)}
                            style={{ fontSize: '0.78rem', padding: '0.35rem 0.5rem' }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </form>
        </div>

        {/* Footer */}
        <div className="modal-footer">
          <button type="button" onClick={onClose} className="btn-secondary">
            Close
          </button>
          {!readOnly && (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={saving}
              className="btn-primary"
              style={{ minWidth: 120 }}
            >
              <Save size={15} />
              <span>{saving ? 'Saving...' : 'Save Specifications'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
