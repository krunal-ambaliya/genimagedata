import React, { useState, useEffect, useRef } from 'react';
import {
  Layers,
  Plus,
  Play,
  Pause,
  StopCircle,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  FileText,
  Upload,
  FolderOpen,
  FolderPlus,
  Trash2,
  Edit3,
  ExternalLink,
  CloudUpload,
  Database,
  Download,
  Check,
  X,
  ChevronRight,
  Eye,
  Sliders,
  Sparkles,
  Clock,
  Image as ImageIcon
} from 'lucide-react';
import { api } from '../services/api';
import ProductDetailModal from '../components/ProductDetailModal';
import ConfirmModal from '../components/ConfirmModal';

function resolveBatchItemImage(item, product) {
  const p = product || item?.product_data;
  // 1. If it has a real Cloudinary URL
  if (p?.image && p.image.includes('cloudinary.com')) {
    return p.image;
  }
  if (item?.cloudinary_url && item.cloudinary_url.includes('cloudinary.com')) {
    return item.cloudinary_url;
  }
  // 2. Use the local batch image preview URL
  if (item?.preview_url) {
    return item.preview_url;
  }
  if (p?.local_preview_url) {
    return p.local_preview_url;
  }
  // 3. Fallback if valid remote URL
  if (p?.image && !p.image.includes('your-cdn.com')) {
    return p.image;
  }
  return '';
}

export default function BatchManagerPage({
  batches,
  activeBatchId,
  onSelectBatch,
  onRefreshBatches,
  showNotification,
}) {
  const [selectedBatch, setSelectedBatch] = useState(null);
  const [loadingBatch, setLoadingBatch] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState('process'); // 'process' | 'review'

  // Batch Creator state
  const [isCreating, setIsCreating] = useState(false);
  const [newBatchName, setNewBatchName] = useState('');
  const [sourceType, setSourceType] = useState('local_folder'); // 'local_folder' | 'uploaded_files'
  const [folderPathInput, setFolderPathInput] = useState('');
  const [stagedFiles, setStagedFiles] = useState([]); // for local folder scan or browser files
  const [scanningFolder, setScanningFolder] = useState(false);
  const [startingId, setStartingId] = useState(0);
  const [batchLimit, setBatchLimit] = useState(0);
  const [forceReanalyze, setForceReanalyze] = useState(false);
  const [autoCloudinary, setAutoCloudinary] = useState(false);
  const [autoDb, setAutoDb] = useState(false);
  const [creatingLoading, setCreatingLoading] = useState(false);

  // Execution streaming state
  const [isRunning, setIsRunning] = useState(false);
  const [streamLogs, setStreamLogs] = useState([]);
  const abortControllerRef = useRef(null);
  const logsEndRef = useRef(null);
  const folderInputRef = useRef(null);

  // Product Review & Edit state
  const [selectedItemIds, setSelectedItemIds] = useState(new Set());
  const [editingProduct, setEditingProduct] = useState(null);

  // Confirmation Modals
  const [confirmCommitOpen, setConfirmCommitOpen] = useState(false);
  const [verificationReport, setVerificationReport] = useState(null);
  const [verifyingCommit, setVerifyingCommit] = useState(false);
  const [committingDb, setCommittingDb] = useState(false);

  const [confirmCloudinaryOpen, setConfirmCloudinaryOpen] = useState(false);
  const [uploadingCloudinary, setUploadingCloudinary] = useState(false);

  // Load active batch details
  const loadBatchDetails = async (bId) => {
    if (!bId) return;
    setLoadingBatch(true);
    try {
      const data = await api.getBatch(bId);
      setSelectedBatch(data.batch);
      setSelectedItemIds(new Set());
    } catch (err) {
      showNotification('error', `Failed to load batch: ${err.message}`);
    } finally {
      setLoadingBatch(false);
    }
  };

  useEffect(() => {
    if (activeBatchId) {
      loadBatchDetails(activeBatchId);
    } else if (batches.length > 0 && !selectedBatch) {
      loadBatchDetails(batches[0].id);
    }
  }, [activeBatchId, batches]);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [streamLogs]);

  // Load next safe ID when opening creator
  const handleOpenCreator = async () => {
    try {
      const data = await api.getNextId();
      setStartingId(data.next_id);
      setNewBatchName(`Batch #${data.next_id} — ${new Date().toLocaleDateString()}`);
    } catch (_) {
      setStartingId(0);
      setNewBatchName(`Batch ${new Date().toLocaleDateString()}`);
    }
    setStagedFiles([]);
    setIsCreating(true);
  };

  // Local folder scan
  const handleScanFolder = async () => {
    if (!folderPathInput.trim()) {
      showNotification('error', 'Please enter a valid folder path on your computer.');
      return;
    }
    setScanningFolder(true);
    try {
      const res = await api.scanLocalFolder(folderPathInput);
      setStagedFiles(res.images || []);
      showNotification('success', `Found ${res.images_count} images in ${res.folder_path}`);
    } catch (err) {
      showNotification('error', err.message);
      setStagedFiles([]);
    } finally {
      setScanningFolder(false);
    }
  };

  // Browser folder picker
  const handleBrowserFolderUpload = (e) => {
    const files = Array.from(e.target.files || []).filter((f) =>
      /\.(jpe?g|png|webp)$/i.test(f.name)
    );
    if (files.length === 0) {
      showNotification('error', 'No valid watch image files found in chosen folder.');
      return;
    }
    setStagedFiles(files);
    showNotification('success', `Selected ${files.length} images from folder.`);
  };

  // Remove staged image before creation
  const handleRemoveStagedFile = (index) => {
    setStagedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  // Create Batch
  const handleCreateBatchSubmit = async (e) => {
    e.preventDefault();
    if (stagedFiles.length === 0) {
      showNotification('error', 'Please select or scan watch images for this batch.');
      return;
    }

    setCreatingLoading(true);
    try {
      const payload = {
        name: newBatchName.trim() || 'Untitled Batch',
        source_type: sourceType,
        folder_path: sourceType === 'local_folder' ? folderPathInput : null,
        filenames: sourceType === 'local_folder' ? stagedFiles.map((f) => f.name) : null,
        config: {
          starting_id: parseInt(startingId) || 0,
          limit: parseInt(batchLimit) || 0,
          force: forceReanalyze,
          auto_cloudinary: autoCloudinary,
          auto_db: autoDb,
          delay: 1.0,
        },
      };

      const res = await api.createBatch(payload);
      const created = res.batch;

      // If browser files were staged, upload them to the isolated batch storage
      if (sourceType === 'uploaded_files' && stagedFiles.length > 0) {
        showNotification('info', `Uploading ${stagedFiles.length} files to batch isolated storage...`);
        await api.uploadBatchFiles(created.id, stagedFiles);
      }

      showNotification('success', `Batch "${created.name}" created successfully!`);
      setIsCreating(false);
      onRefreshBatches();
      onSelectBatch(created.id);
      loadBatchDetails(created.id);
    } catch (err) {
      showNotification('error', `Creation failed: ${err.message}`);
    } finally {
      setCreatingLoading(false);
    }
  };

  // Start / Resume Batch Stream
  const handleStartBatch = async () => {
    if (!selectedBatch) return;

    setIsRunning(true);
    setStreamLogs((prev) => [...prev, { type: 'info', text: `▶️ Starting batch execution for ${selectedBatch.name}...` }]);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch(`/api/batches/${selectedBatch.id}/start`, {
        method: 'POST',
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`Batch stream error: ${response.statusText}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n\n');
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const event = JSON.parse(line.slice(6));
              handleBatchStreamEvent(event);
            } catch (pErr) {
              console.error('Error parsing SSE event:', pErr);
            }
          }
        }
      }

      loadBatchDetails(selectedBatch.id);
      onRefreshBatches();
    } catch (err) {
      if (err.name === 'AbortError') {
        setStreamLogs((prev) => [...prev, { type: 'warning', text: '⏹️ Stream aborted by client.' }]);
      } else {
        showNotification('error', err.message);
      }
    } finally {
      setIsRunning(false);
      abortControllerRef.current = null;
    }
  };

  const handleBatchStreamEvent = (event) => {
    if (event.type === 'batch_start') {
      setStreamLogs((prev) => [...prev, { type: 'info', text: `🚀 Batch started (${event.total} images)` }]);
    } else if (event.type === 'item_start') {
      setStreamLogs((prev) => [
        ...prev,
        { type: 'info', text: `[${event.index}/${event.total}] Analyzing ${event.filename}...` },
      ]);
      // Update item in local state
      setSelectedBatch((prev) => {
        if (!prev) return prev;
        const nextImages = prev.images.map((img) =>
          img.id === event.item_id ? { ...img, status: 'processing' } : img
        );
        return { ...prev, images: nextImages, status: 'running' };
      });
    } else if (event.type === 'item_success') {
      setStreamLogs((prev) => [
        ...prev,
        {
          type: 'success',
          text: `[${event.index}/${event.total}] ✓ ${event.filename} -> ${event.product_name} (#${event.product_id})`,
          cloudinary: !!event.cloudinary_url,
          db_saved: event.db_saved,
        },
      ]);
      setSelectedBatch((prev) => {
        if (!prev) return prev;
        const nextImages = prev.images.map((img) =>
          img.id === event.item_id
            ? {
                ...img,
                status: event.status,
                product_name: event.product_name,
                brand: event.brand,
                cloudinary_url: event.cloudinary_url,
                db_saved: event.db_saved,
              }
            : img
        );
        const comp = nextImages.filter((m) => ['completed', 'uploaded', 'saved', 'needs_review'].includes(m.status)).length;
        return { ...prev, images: nextImages, completed: comp };
      });
    } else if (event.type === 'item_error') {
      setStreamLogs((prev) => [
        ...prev,
        { type: 'error', text: `[${event.index}/${event.total}] ✗ Failed ${event.filename}: ${event.error}` },
      ]);
      setSelectedBatch((prev) => {
        if (!prev) return prev;
        const nextImages = prev.images.map((img) =>
          img.id === event.item_id ? { ...img, status: 'failed', error: event.error } : img
        );
        return { ...prev, images: nextImages };
      });
    } else if (event.type === 'batch_paused') {
      setStreamLogs((prev) => [...prev, { type: 'warning', text: '⏸️ Batch execution paused by user.' }]);
      setIsRunning(false);
      loadBatchDetails(selectedBatch?.id);
    } else if (event.type === 'batch_cancelled') {
      setStreamLogs((prev) => [...prev, { type: 'error', text: '⏹️ Batch execution cancelled by user.' }]);
      setIsRunning(false);
      loadBatchDetails(selectedBatch?.id);
    } else if (event.type === 'batch_complete') {
      setStreamLogs((prev) => [
        ...prev,
        {
          type: 'complete',
          text: `🎉 Batch Completed: ${event.completed} succeeded, ${event.failed} failed of ${event.total} total.`,
        },
      ]);
      setIsRunning(false);
      loadBatchDetails(selectedBatch?.id);
    }
  };

  // Pause
  const handlePauseBatch = async () => {
    if (!selectedBatch) return;
    try {
      await api.pauseBatch(selectedBatch.id);
      showNotification('info', 'Pause requested. Will halt after current image finishes.');
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  // Cancel
  const handleCancelBatch = async () => {
    if (!selectedBatch) return;
    try {
      await api.cancelBatch(selectedBatch.id);
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      setIsRunning(false);
      showNotification('info', 'Batch cancelled.');
      loadBatchDetails(selectedBatch.id);
      onRefreshBatches();
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  // Retry Failed
  const handleRetryFailed = async () => {
    if (!selectedBatch) return;
    try {
      await api.retryBatchFailed(selectedBatch.id);
      showNotification('success', 'Reset failed items back to pending.');
      loadBatchDetails(selectedBatch.id);
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  // Delete Batch
  const handleDeleteBatch = async (bId) => {
    if (!window.confirm('Are you sure you want to delete this batch and its staged files?')) return;
    try {
      await api.deleteBatch(bId);
      showNotification('info', 'Batch deleted.');
      onRefreshBatches();
      if (selectedBatch?.id === bId) {
        setSelectedBatch(null);
      }
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  // Selection for Review / Actions
  const handleToggleSelectAll = () => {
    if (!selectedBatch) return;
    const completedItems = selectedBatch.images.filter((img) => img.product_data);
    if (selectedItemIds.size === completedItems.length) {
      setSelectedItemIds(new Set());
    } else {
      setSelectedItemIds(new Set(completedItems.map((img) => img.id)));
    }
  };

  const handleToggleSelectItem = (id) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Open DB commit confirmation with pre-commit dry run check
  const handleOpenDbCommitModal = async () => {
    if (!selectedBatch) return;
    const idsToCommit = selectedItemIds.size > 0 ? Array.from(selectedItemIds) : null;

    setVerifyingCommit(true);
    try {
      const report = await api.verifyBatchCommit(selectedBatch.id, idsToCommit);
      setVerificationReport(report);
      setConfirmCommitOpen(true);
    } catch (err) {
      showNotification('error', `Pre-commit check failed: ${err.message}`);
    } finally {
      setVerifyingCommit(false);
    }
  };

  const handleExecuteDbCommit = async () => {
    if (!selectedBatch) return;
    setCommittingDb(true);
    const idsToCommit = selectedItemIds.size > 0 ? Array.from(selectedItemIds) : null;
    try {
      const res = await api.commitBatchToDb(selectedBatch.id, idsToCommit);
      showNotification('success', res.message);
      setConfirmCommitOpen(false);
      loadBatchDetails(selectedBatch.id);
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setCommittingDb(false);
    }
  };

  // Cloudinary upload confirmation
  const handleOpenCloudinaryModal = () => {
    setConfirmCloudinaryOpen(true);
  };

  const handleExecuteCloudinaryUpload = async () => {
    if (!selectedBatch) return;
    setUploadingCloudinary(true);
    const idsToUpload = selectedItemIds.size > 0 ? Array.from(selectedItemIds) : null;
    try {
      const res = await api.commitBatchCloudinary(selectedBatch.id, idsToUpload);
      showNotification('success', res.message);
      setConfirmCloudinaryOpen(false);
      loadBatchDetails(selectedBatch.id);
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setUploadingCloudinary(false);
    }
  };

  // Export batch
  const handleExport = (format) => {
    if (!selectedBatch) return;
    window.open(`/api/batches/${selectedBatch.id}/export?format=${format}`, '_blank');
  };

  // Calculate stats for current batch
  const totalImages = selectedBatch?.images?.length || 0;
  const completedImages = selectedBatch?.images?.filter((m) =>
    ['completed', 'uploaded', 'saved', 'needs_review'].includes(m.status)
  ).length || 0;
  const failedImages = selectedBatch?.images?.filter((m) => m.status === 'failed').length || 0;
  const pendingImages = selectedBatch?.images?.filter((m) => ['pending', 'processing'].includes(m.status)).length || 0;
  const progressPercent = totalImages > 0 ? Math.round((completedImages / totalImages) * 100) : 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Top Batch Navigation Bar: Selector & Actions */}
      <div
        className="studio-card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '1rem',
          padding: '0.85rem 1.25rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600, fontSize: '0.9rem' }}>
            <Layers size={18} style={{ color: 'var(--accent-gold)' }} />
            <span>Active Batch:</span>
          </div>

          {/* Batch Selector Dropdown */}
          <select
            value={selectedBatch?.id || ''}
            onChange={(e) => {
              onSelectBatch(e.target.value);
              loadBatchDetails(e.target.value);
            }}
            style={{ width: 'auto', minWidth: 260, fontWeight: 500 }}
          >
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name} ({b.completed}/{b.total} done) &bull; {b.status}
              </option>
            ))}
          </select>

          {selectedBatch && (
            <span className={`status-pill status-${selectedBatch.status}`}>
              {selectedBatch.status}
            </span>
          )}
        </div>

        {/* Right Action Buttons */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
          <button onClick={handleOpenCreator} className="btn-primary btn-sm">
            <Plus size={14} />
            <span>Create Batch</span>
          </button>

          {selectedBatch && (
            <button
              onClick={() => handleDeleteBatch(selectedBatch.id)}
              className="btn-ghost btn-sm"
              title="Delete this batch"
              style={{ color: '#fb7185' }}
            >
              <Trash2 size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Main Batch Execution & Review Dashboard */}
      {selectedBatch ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Batch Header Summary Card */}
          <div className="studio-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <h2 className="heading-font" style={{ fontSize: '1.3rem', margin: 0, color: '#ffffff' }}>
                    {selectedBatch.name}
                  </h2>
                  <span className="badge badge-gray" style={{ fontFamily: 'monospace' }}>
                    {selectedBatch.id}
                  </span>
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-dim)', marginTop: '0.2rem' }}>
                  Source: {selectedBatch.source_type === 'local_folder' ? `Local Folder (${selectedBatch.folder_path || 'custom'})` : 'Browser Folder Upload'}
                  &bull; Starting Product ID: #{selectedBatch.config?.starting_id}
                </div>
              </div>

              {/* Execution Controls */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                {!isRunning ? (
                  <button
                    onClick={handleStartBatch}
                    disabled={totalImages === 0 || completedImages === totalImages}
                    className="btn-primary"
                    style={{ padding: '0.6rem 1.4rem' }}
                  >
                    <Play size={16} />
                    <span>{completedImages > 0 && completedImages < totalImages ? 'Resume Batch' : 'Start Processing'}</span>
                  </button>
                ) : (
                  <>
                    <button
                      onClick={handlePauseBatch}
                      className="btn-warning"
                      style={{ padding: '0.6rem 1.25rem' }}
                    >
                      <Pause size={16} />
                      <span>Pause Batch</span>
                    </button>
                    <button
                      onClick={handleCancelBatch}
                      className="btn-danger"
                      style={{ padding: '0.6rem 1.25rem' }}
                    >
                      <StopCircle size={16} />
                      <span>Cancel Batch</span>
                    </button>
                  </>
                )}

                {failedImages > 0 && !isRunning && (
                  <button
                    onClick={handleRetryFailed}
                    className="btn-secondary"
                    title="Retry all failed images"
                  >
                    <RotateCcw size={15} />
                    <span>Retry ({failedImages}) Failed</span>
                  </button>
                )}
              </div>
            </div>

            {/* Progress Bar & Real-time Metrics */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', marginBottom: '0.4rem' }}>
                <div style={{ display: 'flex', gap: '1.25rem' }}>
                  <span><strong>{completedImages}</strong> of <strong>{totalImages}</strong> completed</span>
                  {failedImages > 0 && <span style={{ color: '#fb7185' }}>{failedImages} failed</span>}
                  {pendingImages > 0 && <span style={{ color: 'var(--text-dim)' }}>{pendingImages} pending</span>}
                </div>
                <span style={{ fontWeight: 700, color: 'var(--accent-gold)' }}>{progressPercent}%</span>
              </div>
              <div style={{ height: 8, background: '#090a10', borderRadius: 999, overflow: 'hidden', border: '1px solid var(--border-color)' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${progressPercent}%`,
                    background: 'linear-gradient(90deg, #d4a353, #e5b869, #38bdf8)',
                    transition: 'width 0.3s ease',
                  }}
                />
              </div>
            </div>

            {/* Sub-Tabs: Pipeline Process vs Review & Commit */}
            <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-color)', marginTop: '1.25rem', paddingTop: '0.5rem' }}>
              <button
                onClick={() => setActiveSubTab('process')}
                className="btn-ghost"
                style={{
                  borderBottom: activeSubTab === 'process' ? '2px solid var(--accent-gold)' : '2px solid transparent',
                  borderRadius: 0,
                  color: activeSubTab === 'process' ? '#ffffff' : 'var(--text-muted)',
                  fontWeight: activeSubTab === 'process' ? 600 : 500,
                  padding: '0.5rem 1rem',
                }}
              >
                Pipeline Images ({totalImages})
              </button>
              <button
                onClick={() => setActiveSubTab('review')}
                className="btn-ghost"
                style={{
                  borderBottom: activeSubTab === 'review' ? '2px solid var(--accent-gold)' : '2px solid transparent',
                  borderRadius: 0,
                  color: activeSubTab === 'review' ? '#ffffff' : 'var(--text-muted)',
                  fontWeight: activeSubTab === 'review' ? 600 : 500,
                  padding: '0.5rem 1rem',
                }}
              >
                Product Review & Commit ({completedImages})
              </button>
            </div>
          </div>

          {/* VIEW 1: Pipeline Process (Table of images & Live Log) */}
          {activeSubTab === 'process' && (
            <div style={{ display: 'grid', gridTemplateColumns: streamLogs.length > 0 ? '1fr 380px' : '1fr', gap: '1.25rem' }}>
              {/* Image Pipeline Items Table */}
              <div className="studio-card" style={{ padding: 0, overflow: 'hidden' }}>
                <div style={{ padding: '0.85rem 1.25rem', borderBottom: '1px solid var(--border-color)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>
                    Staged Batch Items ({selectedBatch.images?.length || 0})
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                    Only selected images will be processed
                  </div>
                </div>

                <div style={{ maxHeight: 520, overflowY: 'auto' }}>
                  <table className="studio-table">
                    <thead>
                      <tr>
                        <th style={{ width: 45 }}>#</th>
                        <th style={{ width: 55 }}>Preview</th>
                        <th>Filename</th>
                        <th>Assigned ID</th>
                        <th>Generated Name</th>
                        <th>Status</th>
                        <th style={{ textAlign: 'right' }}>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedBatch.images?.map((item) => (
                        <tr key={item.id}>
                          <td style={{ color: 'var(--text-dim)', fontSize: '0.75rem' }}>{item.id}</td>
                          <td>
                            <div
                              style={{
                                width: 36,
                                height: 36,
                                borderRadius: 4,
                                background: '#08090d',
                                overflow: 'hidden',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <img
                                src={resolveBatchItemImage(item, item.product_data)}
                                alt={item.name}
                                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                                onError={(e) => {
                                  if (item.preview_url && e.currentTarget.src !== window.location.origin + item.preview_url) {
                                    e.currentTarget.src = item.preview_url;
                                  } else {
                                    e.currentTarget.style.display = 'none';
                                  }
                                }}
                              />
                            </div>
                          </td>
                          <td style={{ fontWeight: 500, fontFamily: 'monospace', fontSize: '0.8rem' }}>
                            {item.name}
                          </td>
                          <td style={{ fontFamily: 'monospace', color: 'var(--accent-gold)' }}>
                            #{item.product_id}
                          </td>
                          <td style={{ maxWidth: 200, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {item.product_name || (
                              <span style={{ color: 'var(--text-dim)', fontStyle: 'italic' }}>Pending AI...</span>
                            )}
                          </td>
                          <td>
                            <span className={`status-pill status-${item.status}`}>
                              {item.status}
                            </span>
                            {item.error && (
                              <div style={{ fontSize: '0.7rem', color: '#fb7185', marginTop: '0.2rem', maxWidth: 180 }}>
                                {item.error}
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                              {item.product_data && (
                                <button
                                  onClick={() => setEditingProduct({
                                    ...item.product_data,
                                    local_preview_url: item.product_data.local_preview_url || item.preview_url,
                                    source_image: item.product_data.source_image || item.name,
                                  })}
                                  className="btn-ghost btn-sm"
                                  title="Review & edit specifications"
                                >
                                  <Edit3 size={13} />
                                </button>
                              )}
                              {['pending', 'failed', 'cancelled'].includes(item.status) && !isRunning && (
                                <button
                                  onClick={async () => {
                                    try {
                                      await api.removeBatchItem(selectedBatch.id, item.id);
                                      loadBatchDetails(selectedBatch.id);
                                    } catch (err) {
                                      showNotification('error', err.message);
                                    }
                                  }}
                                  className="btn-ghost btn-sm"
                                  title="Remove from batch"
                                  style={{ color: '#fb7185' }}
                                >
                                  <X size={14} />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Real-time Stream Output Logs */}
              {streamLogs.length > 0 && (
                <div className="studio-card" style={{ padding: '1rem', display: 'flex', flexDirection: 'column', height: 580 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <div style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <FileText size={15} style={{ color: 'var(--accent-gold)' }} />
                      Live Event Stream
                    </div>
                    <span className="badge badge-gray">{streamLogs.length} events</span>
                  </div>

                  <div
                    style={{
                      flex: 1,
                      overflowY: 'auto',
                      background: '#07080c',
                      border: '1px solid var(--border-color)',
                      borderRadius: 6,
                      padding: '0.75rem',
                      fontFamily: 'monospace',
                      fontSize: '0.76rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.35rem',
                    }}
                  >
                    {streamLogs.map((log, idx) => (
                      <div
                        key={idx}
                        style={{
                          color:
                            log.type === 'error'
                              ? '#fb7185'
                              : log.type === 'complete'
                              ? '#34d399'
                              : log.type === 'success'
                              ? '#e2e8f0'
                              : 'var(--text-muted)',
                          lineHeight: 1.4,
                        }}
                      >
                        {log.text}
                      </div>
                    ))}
                    <div ref={logsEndRef} />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* VIEW 2: Product Review & Commit Table */}
          {activeSubTab === 'review' && (
            <div className="studio-card" style={{ padding: 0 }}>
              {/* Action Toolbar */}
              <div
                style={{
                  padding: '1rem 1.25rem',
                  borderBottom: '1px solid var(--border-color)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.75rem',
                  background: '#10131d',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <button onClick={handleToggleSelectAll} className="btn-secondary btn-sm">
                    {selectedItemIds.size === selectedBatch.images.filter((m) => m.product_data).length && selectedItemIds.size > 0
                      ? 'Deselect All'
                      : 'Select All Analyzed'}
                  </button>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    {selectedItemIds.size} of {completedImages} items selected
                  </span>
                </div>

                {/* Batch Commit Buttons */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                  <button
                    onClick={handleOpenCloudinaryModal}
                    disabled={completedImages === 0}
                    className="btn-secondary btn-sm"
                  >
                    <CloudUpload size={14} style={{ color: 'var(--accent-cyan)' }} />
                    <span>Upload to Cloudinary ({selectedItemIds.size || completedImages})</span>
                  </button>

                  <button
                    onClick={handleOpenDbCommitModal}
                    disabled={completedImages === 0}
                    className="btn-primary btn-sm"
                  >
                    <Database size={14} />
                    <span>Save to Neon DB ({selectedItemIds.size || completedImages})</span>
                  </button>

                  <div style={{ borderLeft: '1px solid var(--border-color)', height: 20, margin: '0 0.25rem' }} />

                  <button onClick={() => handleExport('json')} className="btn-ghost btn-sm" title="Export as JSON">
                    <Download size={14} /> JSON
                  </button>
                  <button onClick={() => handleExport('csv')} className="btn-ghost btn-sm" title="Export as CSV">
                    <Download size={14} /> CSV
                  </button>
                </div>
              </div>

              {/* Review Products Table */}
              <div style={{ maxHeight: 600, overflowY: 'auto' }}>
                <table className="studio-table">
                  <thead>
                    <tr>
                      <th style={{ width: 35 }}>
                        <input
                          type="checkbox"
                          checked={selectedItemIds.size === selectedBatch.images.filter((m) => m.product_data).length && selectedItemIds.size > 0}
                          onChange={handleToggleSelectAll}
                        />
                      </th>
                      <th style={{ width: 60 }}>Thumbnail</th>
                      <th>Product Name</th>
                      <th>Brand</th>
                      <th>Gender</th>
                      <th>Price</th>
                      <th>Sizes</th>
                      <th>Status</th>
                      <th style={{ textAlign: 'right' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedBatch.images?.filter((m) => m.product_data).map((item) => {
                      const p = item.product_data;
                      const isSelected = selectedItemIds.has(item.id);
                      const thumbSrc = resolveBatchItemImage(item, p);
                      return (
                        <tr key={item.id} style={{ background: isSelected ? 'rgba(229, 184, 105, 0.04)' : undefined }}>
                          <td>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleSelectItem(item.id)}
                            />
                          </td>
                          <td>
                            <div
                              style={{
                                width: 42,
                                height: 42,
                                borderRadius: 6,
                                background: '#090a10',
                                overflow: 'hidden',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              {thumbSrc ? (
                                <img
                                  src={thumbSrc}
                                  alt={p.name}
                                  style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                                  onError={(e) => {
                                    if (item.preview_url && e.currentTarget.src !== window.location.origin + item.preview_url) {
                                      e.currentTarget.src = item.preview_url;
                                    } else {
                                      e.currentTarget.style.display = 'none';
                                    }
                                  }}
                                />
                              ) : (
                                <Clock size={16} style={{ color: 'var(--text-dim)' }} />
                              )}
                            </div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: '#ffffff' }}>{p.name}</div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', fontFamily: 'monospace' }}>
                              #{p.id} &bull; {p.slug}
                            </div>
                          </td>
                          <td>{p.brand}</td>
                          <td>
                            <span className="badge badge-gray" style={{ fontSize: '0.68rem' }}>{p.gender}</span>
                          </td>
                          <td style={{ fontWeight: 600 }}>{p.price}</td>
                          <td style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {Array.isArray(p.sizes) ? p.sizes.join(', ') : 'N/A'}
                          </td>
                          <td>
                            <span className={`status-pill status-${item.status}`}>
                              {item.status}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              onClick={() => setEditingProduct({
                                ...p,
                                local_preview_url: p.local_preview_url || item.preview_url,
                                source_image: p.source_image || item.name,
                              })}
                              className="btn-secondary btn-sm"
                            >
                              <Edit3 size={12} />
                              <span>Edit Specs</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Empty State */
        <div className="studio-card" style={{ padding: '3rem 2rem', textAlign: 'center', color: 'var(--text-dim)' }}>
          <Layers size={40} style={{ color: 'var(--accent-gold)', marginBottom: '0.75rem' }} />
          <h3 className="heading-font" style={{ fontSize: '1.15rem', color: '#ffffff', margin: 0 }}>
            No Batch Selected
          </h3>
          <p style={{ fontSize: '0.86rem', maxWidth: 400, margin: '0.4rem auto 1.25rem' }}>
            Choose an existing batch from the dropdown above or create a new batch to start scanning watch folders.
          </p>
          <button onClick={handleOpenCreator} className="btn-primary">
            <Plus size={16} />
            <span>Create New Batch</span>
          </button>
        </div>
      )}

      {/* =========================================================================
          BATCH CREATOR MODAL
         ========================================================================= */}
      {isCreating && (
        <div className="modal-overlay" onClick={() => setIsCreating(false)}>
          <div
            className="modal-content modal-content-lg"
            onClick={(e) => e.stopPropagation()}
            style={{ maxHeight: '90vh' }}
          >
            <div className="modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <FolderPlus size={20} style={{ color: 'var(--accent-gold)' }} />
                <h3 className="heading-font" style={{ fontSize: '1.1rem', margin: 0 }}>
                  Create New Watch Batch
                </h3>
              </div>
              <button onClick={() => setIsCreating(false)} className="btn-ghost" style={{ padding: 4 }}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleCreateBatchSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
                {/* 1. Batch Name */}
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                    Batch Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={newBatchName}
                    onChange={(e) => setNewBatchName(e.target.value)}
                    placeholder="e.g. Winter Luxury Dress Watches"
                  />
                </div>

                {/* 2. Source Selection Mode */}
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                    Folder Source Selection Mode
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                    <div
                      onClick={() => {
                        setSourceType('local_folder');
                        setStagedFiles([]);
                      }}
                      style={{
                        padding: '0.85rem',
                        borderRadius: 8,
                        border: `1px solid ${sourceType === 'local_folder' ? 'var(--accent-gold)' : 'var(--border-color)'}`,
                        background: sourceType === 'local_folder' ? 'rgba(229, 184, 105, 0.08)' : '#0d0f17',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#ffffff' }}>Local Folder Path</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', marginTop: '0.2rem' }}>
                        Scan an absolute folder path on your computer disk
                      </div>
                    </div>

                    <div
                      onClick={() => {
                        setSourceType('uploaded_files');
                        setStagedFiles([]);
                      }}
                      style={{
                        padding: '0.85rem',
                        borderRadius: 8,
                        border: `1px solid ${sourceType === 'uploaded_files' ? 'var(--accent-gold)' : 'var(--border-color)'}`,
                        background: sourceType === 'uploaded_files' ? 'rgba(229, 184, 105, 0.08)' : '#0d0f17',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#ffffff' }}>Browser Folder Selection</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', marginTop: '0.2rem' }}>
                        Pick a folder directly from your browser file picker
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. Folder Input or Picker */}
                {sourceType === 'local_folder' ? (
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                      Local Folder Path on Disk
                    </label>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <input
                        type="text"
                        value={folderPathInput}
                        onChange={(e) => setFolderPathInput(e.target.value)}
                        placeholder="e.g. D:\all\websites\work\genimagedata\images or C:\Watches\Batch1"
                      />
                      <button
                        type="button"
                        onClick={handleScanFolder}
                        disabled={scanningFolder || !folderPathInput.trim()}
                        className="btn-secondary"
                        style={{ flexShrink: 0 }}
                      >
                        {scanningFolder ? 'Scanning...' : 'Scan Folder'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                      Select Folder from Browser
                    </label>
                    <input
                      ref={folderInputRef}
                      type="file"
                      webkitdirectory=""
                      directory=""
                      multiple
                      onChange={handleBrowserFolderUpload}
                      style={{ display: 'none' }}
                    />
                    <button
                      type="button"
                      onClick={() => folderInputRef.current?.click()}
                      className="btn-secondary"
                      style={{ width: '100%', padding: '0.75rem', justifyContent: 'center' }}
                    >
                      <FolderOpen size={16} />
                      <span>Choose Folder from Browser</span>
                    </button>
                  </div>
                )}

                {/* Staged Images Preview Count & List */}
                {stagedFiles.length > 0 && (
                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                      <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#34d399' }}>
                        ✓ {stagedFiles.length} Images Selected (Only these will be processed)
                      </span>
                    </div>

                    <div style={{ maxHeight: 160, overflowY: 'auto', border: '1px solid var(--border-color)', borderRadius: 6 }}>
                      <table className="studio-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Filename</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {stagedFiles.map((file, idx) => (
                            <tr key={idx}>
                              <td style={{ color: 'var(--text-dim)', fontSize: '0.75rem' }}>{idx + 1}</td>
                              <td style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{file.name}</td>
                              <td>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveStagedFile(idx)}
                                  className="btn-ghost btn-sm"
                                  style={{ color: '#fb7185', padding: '0.2rem 0.4rem' }}
                                >
                                  Remove
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Configuration Options */}
                <div style={{ background: '#0a0c12', border: '1px solid var(--border-color)', borderRadius: 8, padding: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--accent-gold)' }}>
                    Batch Execution Parameters
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                        Starting Product ID
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={startingId}
                        onChange={(e) => setStartingId(e.target.value)}
                      />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>
                        Processing Limit (0 = all images)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={batchLimit}
                        onChange={(e) => setBatchLimit(e.target.value)}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
                    <input
                      type="checkbox"
                      id="forceReanalyze"
                      checked={forceReanalyze}
                      onChange={(e) => setForceReanalyze(e.target.checked)}
                      style={{ width: 16, height: 16 }}
                    />
                    <label htmlFor="forceReanalyze" style={{ fontSize: '0.82rem', cursor: 'pointer' }}>
                      Force re-analysis (bypass existing Gemini cache)
                    </label>
                  </div>

                  {/* Safety Warnings for Cloudinary & DB */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.5rem', borderTop: '1px solid var(--border-color)', paddingTop: '0.75rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <input
                        type="checkbox"
                        id="autoCloudinary"
                        checked={autoCloudinary}
                        onChange={(e) => setAutoCloudinary(e.target.checked)}
                        style={{ width: 16, height: 16 }}
                      />
                      <label htmlFor="autoCloudinary" style={{ fontSize: '0.82rem', cursor: 'pointer', fontWeight: 600 }}>
                        Auto-upload to Cloudinary (Disabled by default)
                      </label>
                    </div>
                    {autoCloudinary && (
                      <div className="alert-warning" style={{ fontSize: '0.75rem', padding: '0.45rem 0.75rem' }}>
                        <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                        <span>Warning: Enabling auto-upload will upload each image to Cloudinary during AI scanning.</span>
                      </div>
                    )}

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <input
                        type="checkbox"
                        id="autoDb"
                        checked={autoDb}
                        onChange={(e) => setAutoDb(e.target.checked)}
                        style={{ width: 16, height: 16 }}
                      />
                      <label htmlFor="autoDb" style={{ fontSize: '0.82rem', cursor: 'pointer', fontWeight: 600 }}>
                        Auto-save to Neon DB (Disabled by default)
                      </label>
                    </div>
                    {autoDb && (
                      <div className="alert-warning" style={{ fontSize: '0.75rem', padding: '0.45rem 0.75rem' }}>
                        <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                        <span>Warning: Enabling auto-save will immediately write records to your live Neon database.</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" onClick={() => setIsCreating(false)} className="btn-secondary">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingLoading || stagedFiles.length === 0}
                  className="btn-primary"
                  style={{ minWidth: 140 }}
                >
                  {creatingLoading ? 'Creating...' : `Create Batch (${stagedFiles.length} Images)`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Detail / Edit Modal */}
      {editingProduct && (
        <ProductDetailModal
          isOpen={!!editingProduct}
          product={editingProduct}
          onSave={async (updated) => {
            if (!selectedBatch) return;
            await api.updateBatchItem(selectedBatch.id, updated.id, updated);
            showNotification('success', `Specifications updated for ${updated.name}`);
            loadBatchDetails(selectedBatch.id);
          }}
          onClose={() => setEditingProduct(null)}
        />
      )}

      {/* Confirmation Modal for Neon Database Commit */}
      <ConfirmModal
        isOpen={confirmCommitOpen}
        title="Confirm Neon Database Commit"
        message="Review the dry-run conflict check below. Are you ready to commit these products to the live Neon products table?"
        report={verificationReport}
        confirmText="Commit to Database"
        isLoading={committingDb}
        onConfirm={handleExecuteDbCommit}
        onClose={() => setConfirmCommitOpen(false)}
      />

      {/* Confirmation Modal for Cloudinary Upload */}
      <ConfirmModal
        isOpen={confirmCloudinaryOpen}
        title="Confirm Cloudinary CDN Upload"
        message={`Are you sure you want to upload ${selectedItemIds.size || completedImages} images to Cloudinary in folder "timect/admin/products"?`}
        confirmText="Upload Images"
        isLoading={uploadingCloudinary}
        onConfirm={handleExecuteCloudinaryUpload}
        onClose={() => setConfirmCloudinaryOpen(false)}
      />
    </div>
  );
}
