import React, { useState, useEffect, useMemo } from 'react';
import {
  HardDrive,
  Search,
  Sparkles,
  Layers,
  CheckCircle2,
  Clock,
  Calendar,
  Cloud,
  Filter,
  Check,
  Plus,
  Trash2,
  RotateCcw,
  AlertCircle,
  X
} from 'lucide-react';
import { api } from '../services/api';

export default function SourceLibraryPage({
  images = [],
  loading = false,
  onOpenScannerWithImage,
  onCreateBatchWithFiles,
  onRefresh,
  showNotification,
}) {
  const [activeTab, setActiveTab] = useState('active'); // 'active' | 'trash'
  const [searchQuery, setSearchQuery] = useState('');
  const [filterCached, setFilterCached] = useState('all'); // 'all' | 'cached' | 'uncached'
  const [selectedNames, setSelectedNames] = useState(new Set());

  // Trash state
  const [trashItems, setTrashItems] = useState([]);
  const [loadingTrash, setLoadingTrash] = useState(false);
  const [selectedTrashNames, setSelectedTrashNames] = useState(new Set());
  const [lastDeletedFiles, setLastDeletedFiles] = useState([]);

  const fetchTrash = async () => {
    try {
      setLoadingTrash(true);
      const res = await api.getTrashImages();
      setTrashItems(res.trash || []);
    } catch (err) {
      console.error('Failed to fetch trash:', err);
    } finally {
      setLoadingTrash(false);
    }
  };

  useEffect(() => {
    fetchTrash();
  }, []);

  // Filter Active Images
  const filteredImages = useMemo(() => {
    return images.filter((img) => {
      const matchSearch = !searchQuery || img.name.toLowerCase().includes(searchQuery.toLowerCase());
      const matchCache =
        filterCached === 'all' ||
        (filterCached === 'cached' && img.is_cached) ||
        (filterCached === 'uncached' && !img.is_cached);
      return matchSearch && matchCache;
    });
  }, [images, searchQuery, filterCached]);

  // Filter Trash Images
  const filteredTrash = useMemo(() => {
    return trashItems.filter((item) => {
      return !searchQuery || item.name.toLowerCase().includes(searchQuery.toLowerCase());
    });
  }, [trashItems, searchQuery]);

  // Active Selection
  const handleToggleSelectAll = () => {
    if (selectedNames.size === filteredImages.length) {
      setSelectedNames(new Set());
    } else {
      setSelectedNames(new Set(filteredImages.map((img) => img.name)));
    }
  };

  const handleToggleSelect = (name) => {
    setSelectedNames((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  // Trash Selection
  const handleToggleSelectAllTrash = () => {
    if (selectedTrashNames.size === filteredTrash.length) {
      setSelectedTrashNames(new Set());
    } else {
      setSelectedTrashNames(new Set(filteredTrash.map((img) => img.name)));
    }
  };

  const handleToggleSelectTrash = (name) => {
    setSelectedTrashNames((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  };

  // Create Batch from selected
  const handleCreateBatchFromSelected = () => {
    if (selectedNames.size === 0) return;
    const filesToBatch = images.filter((img) => selectedNames.has(img.name));
    onCreateBatchWithFiles(filesToBatch);
  };

  // Delete to Trash
  const handleDeleteImages = async (filenames) => {
    if (!filenames || filenames.length === 0) return;
    try {
      const res = await api.deleteImages(filenames);
      setLastDeletedFiles(filenames);
      setSelectedNames(new Set());
      showNotification('info', `Moved ${res.deleted_count} image(s) to Trash.`);
      onRefresh();
      fetchTrash();
    } catch (err) {
      showNotification('error', `Delete failed: ${err.message}`);
    }
  };

  // Restore / Undo from Trash
  const handleRestoreImages = async (filenames) => {
    if (!filenames || filenames.length === 0) return;
    try {
      const res = await api.restoreImages(filenames);
      setSelectedTrashNames(new Set());
      setLastDeletedFiles([]);
      showNotification('success', `Restored ${res.restored_count} image(s) back to active library.`);
      onRefresh();
      fetchTrash();
    } catch (err) {
      showNotification('error', `Restore failed: ${err.message}`);
    }
  };

  // Empty Trash (Purge permanently)
  const handleEmptyTrash = async () => {
    if (!window.confirm('Are you sure you want to permanently delete all items in Trash? This cannot be undone.')) {
      return;
    }
    try {
      const res = await api.emptyTrash();
      showNotification('info', `Permanently deleted ${res.purged_count} image(s).`);
      fetchTrash();
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top Menu Tabs: Active Images vs Trash Menu */}
      <div
        className="studio-card"
        style={{
          padding: '0.75rem 1.25rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button
            onClick={() => setActiveTab('active')}
            className="btn-ghost"
            style={{
              padding: '0.5rem 1rem',
              borderRadius: 8,
              background: activeTab === 'active' ? 'rgba(229, 184, 105, 0.12)' : 'transparent',
              color: activeTab === 'active' ? 'var(--accent-gold)' : 'var(--text-muted)',
              border: `1px solid ${activeTab === 'active' ? 'rgba(229, 184, 105, 0.3)' : 'transparent'}`,
              fontWeight: 600,
              fontSize: '0.88rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <HardDrive size={16} />
            <span>Active Images</span>
            <span className="badge badge-gray" style={{ fontSize: '0.7rem' }}>
              {images.length}
            </span>
          </button>

          <button
            onClick={() => {
              setActiveTab('trash');
              fetchTrash();
            }}
            className="btn-ghost"
            style={{
              padding: '0.5rem 1rem',
              borderRadius: 8,
              background: activeTab === 'trash' ? 'rgba(244, 63, 94, 0.12)' : 'transparent',
              color: activeTab === 'trash' ? '#fb7185' : 'var(--text-muted)',
              border: `1px solid ${activeTab === 'trash' ? 'rgba(244, 63, 94, 0.3)' : 'transparent'}`,
              fontWeight: 600,
              fontSize: '0.88rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <Trash2 size={16} />
            <span>Trash / Recycle Bin</span>
            {trashItems.length > 0 && (
              <span className="badge" style={{ background: 'rgba(244, 63, 94, 0.2)', color: '#fb7185', fontSize: '0.7rem' }}>
                {trashItems.length}
              </span>
            )}
          </button>
        </div>

        {/* Quick Undo Banner if items were recently deleted */}
        {lastDeletedFiles.length > 0 && activeTab === 'active' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.8rem', color: '#fbbf24' }}>
            <span>Moved {lastDeletedFiles.length} item(s) to trash.</span>
            <button
              onClick={() => handleRestoreImages(lastDeletedFiles)}
              className="btn-warning btn-sm"
              style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem' }}
            >
              <RotateCcw size={12} /> Undo
            </button>
          </div>
        )}
      </div>

      {/* VIEW 1: ACTIVE SOURCE IMAGES */}
      {activeTab === 'active' && (
        <>
          {/* Control Header */}
          <div className="studio-card" style={{ padding: '1rem 1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              {/* Search */}
              <div style={{ position: 'relative', width: 280 }}>
                <Search size={15} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-dim)' }} />
                <input
                  type="text"
                  placeholder="Search filename..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ paddingLeft: '2rem', height: 38 }}
                />
              </div>

              {/* Cache Filter & Batch / Delete Actions */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <select
                  value={filterCached}
                  onChange={(e) => setFilterCached(e.target.value)}
                  style={{ width: 'auto', fontSize: '0.82rem', height: 38 }}
                >
                  <option value="all">All Cache States</option>
                  <option value="cached">AI Cached</option>
                  <option value="uncached">Uncached</option>
                </select>

                <button onClick={handleToggleSelectAll} className="btn-secondary btn-sm" style={{ height: 38 }}>
                  {selectedNames.size === filteredImages.length && selectedNames.size > 0 ? 'Deselect All' : 'Select All'}
                </button>

                {selectedNames.size > 0 && (
                  <>
                    <button
                      onClick={handleCreateBatchFromSelected}
                      className="btn-primary btn-sm"
                      style={{ height: 38 }}
                    >
                      <Layers size={14} />
                      <span>Create Batch ({selectedNames.size})</span>
                    </button>

                    <button
                      onClick={() => handleDeleteImages(Array.from(selectedNames))}
                      className="btn-danger btn-sm"
                      style={{ height: 38 }}
                      title="Move selected images to Trash"
                    >
                      <Trash2 size={14} />
                      <span>Delete Selected ({selectedNames.size})</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.75rem' }}>
              Showing <strong>{filteredImages.length}</strong> photos in local <code>images/</code> folder &bull; {selectedNames.size} selected
            </div>
          </div>

          {/* Images Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '1rem' }}>
            {filteredImages.map((img) => {
              const isSelected = selectedNames.has(img.name);
              return (
                <div
                  key={img.name}
                  className="studio-card"
                  style={{
                    padding: '0.65rem',
                    border: `1px solid ${isSelected ? 'var(--accent-gold)' : 'var(--border-color)'}`,
                    background: isSelected ? 'rgba(229, 184, 105, 0.04)' : '#10121b',
                    position: 'relative',
                    display: 'flex',
                    flexDirection: 'column',
                    transition: 'border-color 0.15s',
                  }}
                >
                  {/* Top Checkbox & Delete Hover Button */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleToggleSelect(img.name)}
                      style={{
                        width: 17,
                        height: 17,
                        cursor: 'pointer',
                      }}
                    />

                    <button
                      onClick={() => handleDeleteImages([img.name])}
                      className="btn-ghost"
                      style={{ padding: '0.2rem', color: '#fb7185', opacity: 0.7 }}
                      title="Move to trash (undoable)"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  {/* Thumbnail */}
                  <div
                    style={{
                      width: '100%',
                      height: 155,
                      borderRadius: 6,
                      background: '#07080b',
                      overflow: 'hidden',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      marginBottom: '0.45rem',
                    }}
                  >
                    <img
                      src={img.preview_url}
                      alt={img.name}
                      style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                      loading="lazy"
                    />
                  </div>

                  {/* Meta */}
                  <div style={{ fontFamily: 'monospace', fontSize: '0.74rem', color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: '0.2rem' }}>
                    {img.name}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.68rem', color: 'var(--text-dim)', marginBottom: '0.35rem' }}>
                    <span>{img.size_kb} KB</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      {img.is_cloudinary && (
                        <span title="Uploaded to Cloudinary CDN" style={{ color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: 2 }}>
                          <Cloud size={10} /> CDN
                        </span>
                      )}
                      {img.is_cached ? (
                        <span style={{ color: '#34d399', display: 'flex', alignItems: 'center', gap: 2 }}>
                          <CheckCircle2 size={10} /> Cached
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-muted)' }}>Raw</span>
                      )}
                    </div>
                  </div>

                  {/* Date (DD/MM/YY) and Timestamp Row */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '0.66rem',
                      paddingTop: '0.35rem',
                      borderTop: '1px solid rgba(255, 255, 255, 0.07)',
                      color: img.is_cloudinary ? 'var(--accent-gold)' : 'var(--text-muted)',
                    }}
                  >
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                      <Calendar size={11} style={{ opacity: 0.8 }} />
                      <span>{img.date_formatted}</span>
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontFamily: 'monospace' }}>
                      <Clock size={11} style={{ opacity: 0.8 }} />
                      <span>{img.time_formatted}</span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* VIEW 2: TRASH / RECYCLE BIN MENU (UNDO MENU) */}
      {activeTab === 'trash' && (
        <>
          <div className="studio-card" style={{ padding: '1rem 1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.95rem', color: '#fb7185', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Trash2 size={16} />
                  <span>Recycle Bin & Trash Menu</span>
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-dim)', marginTop: '0.2rem' }}>
                  Deleted files can be undone and restored back to <code>images/</code> anytime without losing data.
                </div>
              </div>

              {/* Trash Actions */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                {trashItems.length > 0 && (
                  <>
                    <button onClick={handleToggleSelectAllTrash} className="btn-secondary btn-sm" style={{ height: 36 }}>
                      {selectedTrashNames.size === filteredTrash.length && selectedTrashNames.size > 0 ? 'Deselect All' : 'Select All'}
                    </button>

                    <button
                      onClick={() => {
                        const targets = selectedTrashNames.size > 0 ? Array.from(selectedTrashNames) : trashItems.map((m) => m.name);
                        handleRestoreImages(targets);
                      }}
                      className="btn-primary btn-sm"
                      style={{ height: 36 }}
                    >
                      <RotateCcw size={14} />
                      <span>Undo / Restore ({selectedTrashNames.size || trashItems.length})</span>
                    </button>

                    <button
                      onClick={handleEmptyTrash}
                      className="btn-danger btn-sm"
                      style={{ height: 36 }}
                    >
                      Empty Trash
                    </button>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Trash Items Grid */}
          {filteredTrash.length > 0 ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '1rem' }}>
              {filteredTrash.map((img) => {
                const isSelected = selectedTrashNames.has(img.name);
                return (
                  <div
                    key={img.name}
                    className="studio-card"
                    style={{
                      padding: '0.65rem',
                      border: `1px solid ${isSelected ? '#fb7185' : 'var(--border-color)'}`,
                      background: isSelected ? 'rgba(244, 63, 94, 0.05)' : '#10121b',
                      position: 'relative',
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    {/* Checkbox */}
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleSelectTrash(img.name)}
                        style={{ width: 17, height: 17, cursor: 'pointer' }}
                      />

                      {/* Single Restore Button */}
                      <button
                        onClick={() => handleRestoreImages([img.name])}
                        className="btn-ghost"
                        style={{ padding: '0.2rem 0.4rem', color: '#34d399', fontSize: '0.72rem', display: 'flex', alignItems: 'center', gap: '0.2rem' }}
                        title="Restore this image"
                      >
                        <RotateCcw size={12} />
                        <span>Restore</span>
                      </button>
                    </div>

                    {/* Thumbnail */}
                    <div
                      style={{
                        width: '100%',
                        height: 155,
                        borderRadius: 6,
                        background: '#07080b',
                        overflow: 'hidden',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        marginBottom: '0.45rem',
                        opacity: 0.8,
                      }}
                    >
                      <img
                        src={img.preview_url}
                        alt={img.name}
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                        loading="lazy"
                      />
                    </div>

                    {/* Meta */}
                    <div style={{ fontFamily: 'monospace', fontSize: '0.74rem', color: '#ffffff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: '0.2rem' }}>
                      {img.name}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.68rem', color: 'var(--text-dim)', marginBottom: '0.35rem' }}>
                      <span>{img.size_kb} KB</span>
                      <span className="badge" style={{ background: 'rgba(244, 63, 94, 0.15)', color: '#fb7185', fontSize: '0.65rem' }}>
                        In Trash
                      </span>
                    </div>

                    {/* Deleted Date (DD/MM/YY) and Timestamp Row */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '0.66rem',
                        paddingTop: '0.35rem',
                        borderTop: '1px solid rgba(255, 255, 255, 0.07)',
                        color: 'var(--text-muted)',
                      }}
                    >
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                        <Calendar size={11} style={{ opacity: 0.8 }} />
                        <span>{img.date_formatted}</span>
                      </span>
                      <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontFamily: 'monospace' }}>
                        <Clock size={11} style={{ opacity: 0.8 }} />
                        <span>{img.time_formatted}</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="studio-card" style={{ padding: '3rem 2rem', textAlign: 'center', color: 'var(--text-dim)' }}>
              <Trash2 size={36} style={{ color: 'var(--text-dim)', marginBottom: '0.75rem', opacity: 0.5 }} />
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#ffffff' }}>Trash is Empty</div>
              <div style={{ fontSize: '0.8rem', marginTop: '0.25rem' }}>
                Images deleted from the Active Library will appear here and can be undone or restored anytime.
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
