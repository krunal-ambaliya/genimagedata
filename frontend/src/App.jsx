import React, { useState, useEffect, useRef } from 'react';
import {
  Sparkles,
  Upload,
  CloudUpload,
  Database,
  Eye,
  RefreshCw,
  Search,
  CheckCircle2,
  AlertCircle,
  FileText,
  Sliders,
  Tag,
  ArrowRight,
  ExternalLink,
  Download,
  FolderOpen,
  Image as ImageIcon,
  Check,
  X,
  ChevronRight,
  Layers,
  Play,
  StopCircle,
  FolderPlus,
  HardDrive
} from 'lucide-react';

export default function App() {
  const [activeTab, setActiveTab] = useState('scanner'); // 'scanner' | 'batch' | 'catalog' | 'library'
  const [status, setStatus] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);

  // Single Scanner state
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [currentProduct, setCurrentProduct] = useState(null);
  const [uploadingCloudinary, setUploadingCloudinary] = useState(false);
  const [savingDb, setSavingDb] = useState(false);
  const [notification, setNotification] = useState(null);

  // Batch Folder state
  const [folderSelectionMode, setFolderSelectionMode] = useState('browser'); // 'browser' | 'local_path'
  const [localFolderPath, setLocalFolderPath] = useState('D:\\all\\websites\\work\\genimagedata\\images');
  const [scannedImages, setScannedImages] = useState([]);
  const [scanningFolder, setScanningFolder] = useState(false);
  const [batchLimit, setBatchLimit] = useState(0);
  const [autoCloudinary, setAutoCloudinary] = useState(true);
  const [autoDb, setAutoDb] = useState(true);
  const [forceReanalyze, setForceReanalyze] = useState(false);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState({ current: 0, total: 0, percent: 0 });
  const [batchLogs, setBatchLogs] = useState([]);
  const [batchSummary, setBatchSummary] = useState(null);

  // Catalog state
  const [products, setProducts] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGender, setFilterGender] = useState('all');
  const [selectedModalProduct, setSelectedModalProduct] = useState(null);

  // Library state
  const [localImages, setLocalImages] = useState([]);
  const [libraryLoading, setLibraryLoading] = useState(false);

  const fileInputRef = useRef(null);
  const folderInputRef = useRef(null);
  const logsEndRef = useRef(null);
  const abortControllerRef = useRef(null);

  const fetchStatus = async () => {
    try {
      setStatusLoading(true);
      const res = await fetch('/api/status');
      if (res.ok) {
        const data = await res.json();
        setStatus(data);
      }
    } catch (err) {
      console.error('Failed to fetch status:', err);
    } finally {
      setStatusLoading(false);
    }
  };

  const fetchProducts = async () => {
    try {
      setCatalogLoading(true);
      const res = await fetch('/api/products');
      if (res.ok) {
        const data = await res.json();
        setProducts(data.products || []);
      }
    } catch (err) {
      console.error('Failed to fetch products:', err);
    } finally {
      setCatalogLoading(false);
    }
  };

  const fetchLocalImages = async () => {
    try {
      setLibraryLoading(true);
      const res = await fetch('/api/images');
      if (res.ok) {
        const data = await res.json();
        setLocalImages(data || []);
      }
    } catch (err) {
      console.error('Failed to fetch local images:', err);
    } finally {
      setLibraryLoading(false);
    }
  };

  useEffect(() => {
    fetchStatus();
    fetchProducts();
    fetchLocalImages();
  }, []);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [batchLogs]);

  const showNotification = (type, message) => {
    setNotification({ type, message });
    setTimeout(() => setNotification(null), 5000);
  };

  // -------------------------------------------------------------
  // Single Scanner Functions
  // -------------------------------------------------------------
  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setSelectedFile(file);
      setPreviewUrl(URL.createObjectURL(file));
      setCurrentProduct(null);
    }
  };

  const handleAnalyzeUpload = async () => {
    if (!selectedFile) return;
    setAnalyzing(true);
    try {
      const formData = new FormData();
      formData.append('file', selectedFile);

      const res = await fetch('/api/analyze-image', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || 'Analysis failed');
      }

      const data = await res.json();
      setCurrentProduct(data);
      showNotification('success', `Analyzed successfully: ${data.name}`);
      fetchStatus();
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeExisting = async (filename) => {
    setActiveTab('scanner');
    setPreviewUrl(`/images-static/${filename}`);
    setSelectedFile(null);
    setAnalyzing(true);
    try {
      const res = await fetch(`/api/analyze-existing/${encodeURIComponent(filename)}`, {
        method: 'POST',
      });
      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.detail || 'Analysis failed');
      }
      const data = await res.json();
      setCurrentProduct(data);
      showNotification('success', `Analyzed successfully: ${data.name}`);
      fetchStatus();
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleUploadCloudinary = async () => {
    if (!currentProduct) return;
    setUploadingCloudinary(true);
    try {
      const filename = currentProduct.source_image || selectedFile?.name;
      const res = await fetch('/api/cloudinary/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: currentProduct.id,
          image_filename: filename,
          prefix: 'timect',
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Cloudinary upload failed');
      }

      const data = await res.json();
      setCurrentProduct((prev) => ({
        ...prev,
        image: data.secure_url,
        images: [data.secure_url],
      }));
      showNotification('success', 'Image uploaded to Cloudinary successfully!');
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setUploadingCloudinary(false);
    }
  };

  const handleSaveToDb = async () => {
    if (!currentProduct) return;
    setSavingDb(true);
    try {
      const res = await fetch('/api/db/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ product: currentProduct }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Database save failed');
      }

      const data = await res.json();
      showNotification('success', `Saved ID ${data.id} to Neon Database!`);
      fetchStatus();
      fetchProducts();
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setSavingDb(false);
    }
  };

  // -------------------------------------------------------------
  // Batch Folder Selection & Streaming Functions
  // -------------------------------------------------------------
  const handleBrowserFolderUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;

    setScanningFolder(true);
    try {
      const formData = new FormData();
      for (const file of files) {
        formData.append('files', file);
      }

      const res = await fetch('/api/batch/upload-folder', {
        method: 'POST',
        body: formData,
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Folder upload failed');
      }

      const data = await res.json();
      setScannedImages(data.files || []);
      showNotification('success', `Uploaded ${data.uploaded_count} images from selected folder!`);
      fetchStatus();
      fetchLocalImages();
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setScanningFolder(false);
    }
  };

  const handleScanLocalFolder = async () => {
    if (!localFolderPath.trim()) return;
    setScanningFolder(true);
    try {
      const res = await fetch('/api/batch/scan-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder_path: localFolderPath }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || 'Folder scan failed');
      }

      const data = await res.json();
      setScannedImages(data.images || []);
      showNotification('success', `Found ${data.images_count} images in ${data.folder_path}`);
    } catch (err) {
      showNotification('error', err.message);
      setScannedImages([]);
    } finally {
      setScanningFolder(false);
    }
  };

  const handleStartBatch = async () => {
    if (!scannedImages || scannedImages.length === 0) {
      showNotification('error', 'Please select or scan a folder first.');
      return;
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setBatchRunning(true);
    setBatchLogs([]);
    setBatchSummary(null);
    setBatchProgress({ current: 0, total: 0, percent: 0 });

    try {
      const folderToUse = folderSelectionMode === 'local_path' ? localFolderPath : null;
      const filenamesToProcess = scannedImages.map((img) => img.name);

      const response = await fetch('/api/batch/process-stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          folder_path: folderToUse,
          filenames: filenamesToProcess,
          limit: parseInt(batchLimit) || 0,
          force: forceReanalyze,
          auto_cloudinary: autoCloudinary,
          auto_db: autoDb,
          delay: 1.0,
        }),
      });

      if (!response.ok) {
        const err = await response.json();
        throw new Error(err.detail || 'Batch stream request failed');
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
              handleBatchEvent(event);
            } catch (pErr) {
              console.error('Error parsing event:', pErr, line);
            }
          }
        }
      }

      fetchStatus();
      fetchProducts();
      showNotification('success', 'Batch generation finished successfully!');
    } catch (err) {
      if (err.name === 'AbortError') {
        setBatchLogs((prev) => [
          ...prev,
          { type: 'error', text: '⏹️ Batch generation cancelled by user.' },
        ]);
        showNotification('info', 'Batch generation cancelled.');
      } else {
        showNotification('error', err.message);
      }
    } finally {
      setBatchRunning(false);
      abortControllerRef.current = null;
    }
  };

  const handleCancelBatch = async () => {
    try {
      await fetch('/api/batch/cancel', { method: 'POST' });
    } catch (e) {
      console.warn('Batch cancel notification failed:', e);
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setBatchRunning(false);
    fetchStatus();
    fetchProducts();
  };

  const handleBatchEvent = (event) => {
    if (event.type === 'start') {
      setBatchProgress({ current: 0, total: event.total, percent: 0 });
      setBatchLogs((prev) => [
        ...prev,
        { type: 'info', text: `Started batch for ${event.total} images from ${event.folder}` },
      ]);
    } else if (event.type === 'item_start') {
      setBatchProgress((prev) => ({
        ...prev,
        current: event.index,
        percent: Math.round(((event.index - 1) / event.total) * 100),
      }));
    } else if (event.type === 'item_success') {
      setBatchProgress((prev) => ({
        ...prev,
        current: event.index,
        percent: Math.round((event.index / event.total) * 100),
      }));
      setBatchLogs((prev) => [
        ...prev,
        {
          type: 'success',
          text: `[${event.index}/${event.total}] ${event.filename} -> ${event.product_name} (ID: ${event.product_id})`,
          cloudinary: event.cloudinary_url,
          db_saved: event.db_saved,
        },
      ]);
    } else if (event.type === 'item_error') {
      setBatchLogs((prev) => [
        ...prev,
        { type: 'error', text: `[${event.index}/${event.total}] Failed ${event.filename}: ${event.error}` },
      ]);
    } else if (event.type === 'cancelled') {
      setBatchRunning(false);
      setBatchLogs((prev) => [
        ...prev,
        {
          type: 'error',
          text: `⏹️ Batch Cancelled: ${event.message} (${event.index}/${event.total} processed)`,
        },
      ]);
    } else if (event.type === 'complete') {
      setBatchSummary(event);
      setBatchProgress((prev) => ({ ...prev, percent: 100 }));
      setBatchLogs((prev) => [
        ...prev,
        {
          type: 'complete',
          text: `🎉 Batch Completed: ${event.success} succeeded, ${event.failed} failed out of ${event.total} total.`,
        },
      ]);
    }
  };

  const filteredProducts = products.filter((p) => {
    const q = searchQuery.toLowerCase();
    const matchQuery =
      !q ||
      p.name?.toLowerCase().includes(q) ||
      p.brand?.toLowerCase().includes(q) ||
      p.title?.toLowerCase().includes(q) ||
      p.subtitle?.toLowerCase().includes(q) ||
      String(p.id).includes(q);

    const matchGender =
      filterGender === 'all' ||
      p.gender?.toLowerCase() === filterGender.toLowerCase();

    return matchQuery && matchGender;
  });

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Top Header & Status Bar */}
      <header
        style={{
          background: 'rgba(18, 20, 28, 0.95)',
          borderBottom: '1px solid var(--border-color)',
          padding: '0.85rem 1.5rem',
          position: 'sticky',
          top: 0,
          zIndex: 40,
          backdropFilter: 'blur(10px)',
        }}
      >
        <div
          style={{
            maxWidth: 1400,
            margin: '0 auto',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem',
          }}
        >
          {/* Logo & Brand */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #d4a353, #e5b869)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#090a0f',
                fontWeight: 800,
                fontSize: '1.2rem',
              }}
            >
              ⌚
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h1 className="heading-font" style={{ fontSize: '1.25rem', fontWeight: 700 }}>
                  Timect Catalog AI
                </h1>
                <span className="badge badge-gold">Automation Studio</span>
              </div>
              <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Multimodal Image Vision • Neon DB • Cloudinary CDN
              </p>
            </div>
          </div>

          {/* Connection Badges */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <div className={`badge ${status?.gemini?.configured ? 'badge-emerald' : 'badge-gold'}`}>
              <Sparkles size={13} />
              <span>Gemini: {status?.gemini?.configured ? status.gemini.model : 'Missing Key'}</span>
            </div>

            <div className={`badge ${status?.database?.connected ? 'badge-emerald' : 'badge-rose'}`}>
              <Database size={13} />
              <span>Neon DB: {status?.database?.connected ? `${status.database.products_count} watches` : 'Disconnected'}</span>
            </div>

            <div className={`badge ${status?.cloudinary?.configured ? 'badge-cyan' : 'badge-gray'}`}>
              <CloudUpload size={13} />
              <span>Cloudinary: {status?.cloudinary?.configured ? status.cloudinary.cloud_name : 'Off'}</span>
            </div>

            <button
              onClick={() => {
                fetchStatus();
                fetchProducts();
                fetchLocalImages();
              }}
              className="btn-secondary"
              style={{ padding: '0.35rem 0.65rem', fontSize: '0.8rem' }}
              title="Refresh status"
            >
              <RefreshCw size={13} className={statusLoading ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>

        {/* Tab Navigation */}
        <div style={{ maxWidth: 1400, margin: '0.85rem auto 0 auto', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button
            onClick={() => setActiveTab('scanner')}
            style={{
              padding: '0.5rem 1.1rem',
              borderRadius: '8px 8px 0 0',
              border: 'none',
              background: activeTab === 'scanner' ? 'var(--bg-card)' : 'transparent',
              color: activeTab === 'scanner' ? 'var(--accent-gold)' : 'var(--text-muted)',
              fontWeight: 600,
              fontSize: '0.9rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              borderBottom: activeTab === 'scanner' ? '2px solid var(--accent-gold)' : '2px solid transparent',
            }}
          >
            <Sparkles size={16} />
            AI Single Scanner
          </button>

          <button
            onClick={() => setActiveTab('batch')}
            style={{
              padding: '0.5rem 1.1rem',
              borderRadius: '8px 8px 0 0',
              border: 'none',
              background: activeTab === 'batch' ? 'var(--bg-card)' : 'transparent',
              color: activeTab === 'batch' ? 'var(--accent-gold)' : 'var(--text-muted)',
              fontWeight: 600,
              fontSize: '0.9rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              borderBottom: activeTab === 'batch' ? '2px solid var(--accent-gold)' : '2px solid transparent',
            }}
          >
            <Layers size={16} />
            Batch Folder Generator
          </button>

          <button
            onClick={() => setActiveTab('catalog')}
            style={{
              padding: '0.5rem 1.1rem',
              borderRadius: '8px 8px 0 0',
              border: 'none',
              background: activeTab === 'catalog' ? 'var(--bg-card)' : 'transparent',
              color: activeTab === 'catalog' ? 'var(--accent-gold)' : 'var(--text-muted)',
              fontWeight: 600,
              fontSize: '0.9rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              borderBottom: activeTab === 'catalog' ? '2px solid var(--accent-gold)' : '2px solid transparent',
            }}
          >
            <Database size={16} />
            Database Catalog ({products.length})
          </button>

          <button
            onClick={() => setActiveTab('library')}
            style={{
              padding: '0.5rem 1.1rem',
              borderRadius: '8px 8px 0 0',
              border: 'none',
              background: activeTab === 'library' ? 'var(--bg-card)' : 'transparent',
              color: activeTab === 'library' ? 'var(--accent-gold)' : 'var(--text-muted)',
              fontWeight: 600,
              fontSize: '0.9rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              borderBottom: activeTab === 'library' ? '2px solid var(--accent-gold)' : '2px solid transparent',
            }}
          >
            <FolderOpen size={16} />
            Source Library ({localImages.length})
          </button>
        </div>
      </header>

      {/* Notification Toast */}
      {notification && (
        <div
          style={{
            position: 'fixed',
            bottom: '24px',
            right: '24px',
            zIndex: 50,
            padding: '0.9rem 1.3rem',
            borderRadius: 10,
            background: notification.type === 'success' ? '#064e3b' : '#881337',
            color: '#fff',
            border: `1px solid ${notification.type === 'success' ? '#059669' : '#e11d48'}`,
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            boxShadow: '0 10px 25px -5px rgba(0,0,0,0.5)',
            fontSize: '0.9rem',
          }}
        >
          {notification.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Main Content */}
      <main style={{ maxWidth: 1400, margin: '1.5rem auto', padding: '0 1.5rem', flex: 1, width: '100%' }}>
        {/* ============================================================ */}
        {/* TAB 1: SINGLE AI SCANNER                                     */}
        {/* ============================================================ */}
        {activeTab === 'scanner' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(320px, 420px) 1fr', gap: '1.5rem', alignItems: 'start' }}>
            {/* Upload & Image Selector */}
            <div className="card" style={{ padding: '1.5rem' }}>
              <h2 className="heading-font" style={{ fontSize: '1.1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <ImageIcon size={18} style={{ color: 'var(--accent-gold)' }} />
                1. Select Watch Photo
              </h2>

              <div
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: '2px dashed var(--border-light)',
                  borderRadius: 12,
                  padding: '1.5rem',
                  textAlign: 'center',
                  cursor: 'pointer',
                  background: 'rgba(255, 255, 255, 0.02)',
                  position: 'relative',
                  overflow: 'hidden',
                }}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept="image/jpeg,image/png,image/webp"
                  style={{ display: 'none' }}
                />

                {previewUrl ? (
                  <div>
                    <img
                      src={previewUrl}
                      alt="Preview"
                      style={{
                        width: '100%',
                        maxHeight: 280,
                        objectFit: 'contain',
                        borderRadius: 8,
                        background: '#07080b',
                      }}
                    />
                    <div style={{ marginTop: '0.75rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      Click to change image
                    </div>
                  </div>
                ) : (
                  <div style={{ padding: '2rem 1rem' }}>
                    <Upload size={36} style={{ color: 'var(--accent-gold)', margin: '0 auto 0.75rem auto' }} />
                    <p style={{ fontWeight: 600, fontSize: '0.95rem' }}>Drop single watch photo here</p>
                    <p style={{ fontSize: '0.8rem', color: 'var(--text-dim)', marginTop: '0.25rem' }}>
                      Or click to browse
                    </p>
                  </div>
                )}
              </div>

              <div style={{ marginTop: '1.25rem' }}>
                <button
                  onClick={handleAnalyzeUpload}
                  disabled={!selectedFile || analyzing}
                  className="btn-primary"
                  style={{ width: '100%', justifyContent: 'center', padding: '0.8rem', opacity: !selectedFile || analyzing ? 0.6 : 1 }}
                >
                  <Sparkles size={18} className={analyzing ? 'animate-spin' : ''} />
                  {analyzing ? 'Analyzing with Gemini Vision...' : '✨ Analyze Watch with AI'}
                </button>
              </div>

              <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--border-color)' }}>
                <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginBottom: '0.75rem' }}>
                  Or pick from source library ({localImages.length} images):
                </p>
                <div style={{ display: 'flex', gap: '0.4rem', overflowX: 'auto', paddingBottom: '0.5rem' }}>
                  {localImages.slice(0, 6).map((img) => (
                    <img
                      key={img.name}
                      src={img.preview_url}
                      alt={img.name}
                      onClick={() => handleAnalyzeExisting(img.name)}
                      title={`Analyze ${img.name}`}
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 8,
                        objectFit: 'cover',
                        cursor: 'pointer',
                        border: '1px solid var(--border-color)',
                        flexShrink: 0,
                      }}
                    />
                  ))}
                  {localImages.length > 6 && (
                    <button onClick={() => setActiveTab('library')} className="btn-secondary" style={{ padding: '0 0.75rem', fontSize: '0.75rem' }}>
                      +{localImages.length - 6} more
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Catalog Editor */}
            <div className="card" style={{ padding: '1.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <h2 className="heading-font" style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Sliders size={20} style={{ color: 'var(--accent-gold)' }} />
                    2. Product Specifications & Data
                  </h2>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    {currentProduct ? 'Review and adjust specifications before saving' : 'Upload and analyze a watch photo to view extracted specifications'}
                  </p>
                </div>

                {currentProduct && (
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <span className="badge badge-emerald">ID #{currentProduct.id}</span>
                    <span className="badge badge-gold">{currentProduct.status || 'published'}</span>
                  </div>
                )}
              </div>

              {!currentProduct ? (
                <div style={{ textAlign: 'center', padding: '4rem 2rem', color: 'var(--text-dim)' }}>
                  <Sparkles size={48} style={{ margin: '0 auto 1rem auto', opacity: 0.3 }} />
                  <p style={{ fontSize: '1rem', fontWeight: 500 }}>No watch analyzed yet</p>
                  <p style={{ fontSize: '0.85rem', marginTop: '0.25rem' }}>Select an image on the left and click "Analyze Watch with AI"</p>
                </div>
              ) : (
                <div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginBottom: '1.25rem' }}>
                    <div>
                      <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Product Name</label>
                      <input type="text" value={currentProduct.name || ''} onChange={(e) => setCurrentProduct({ ...currentProduct, name: e.target.value })} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Brand</label>
                      <input type="text" value={currentProduct.brand || ''} onChange={(e) => setCurrentProduct({ ...currentProduct, brand: e.target.value })} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Retail Price</label>
                      <input type="text" value={currentProduct.price || '₹0.00'} onChange={(e) => setCurrentProduct({ ...currentProduct, price: e.target.value })} style={{ color: 'var(--accent-gold)', fontWeight: 700 }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Gender</label>
                      <select value={currentProduct.gender || 'Unisex'} onChange={(e) => setCurrentProduct({ ...currentProduct, gender: e.target.value })}>
                        <option value="Men">Men</option>
                        <option value="Women">Women</option>
                        <option value="Unisex">Unisex</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Case Size</label>
                      <input type="text" value={currentProduct.sizes?.[0] || '40 mm'} onChange={(e) => setCurrentProduct({ ...currentProduct, sizes: [e.target.value] })} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Movement Tag</label>
                      <input type="text" value={currentProduct.tag || 'Quartz'} onChange={(e) => setCurrentProduct({ ...currentProduct, tag: e.target.value })} />
                    </div>
                  </div>

                  <div style={{ marginBottom: '1.25rem' }}>
                    <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.25rem' }}>Description</label>
                    <textarea rows={3} value={currentProduct.description || ''} onChange={(e) => setCurrentProduct({ ...currentProduct, description: e.target.value })} />
                  </div>

                  <div style={{ marginBottom: '1.5rem' }}>
                    <h3 className="heading-font" style={{ fontSize: '0.95rem', marginBottom: '0.75rem', color: 'var(--accent-gold)' }}>Technical Specifications</h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {currentProduct.specifications?.map((spec, sIdx) => (
                        <div key={sIdx} style={{ background: '#0c0e15', border: '1px solid var(--border-color)', borderRadius: 8, padding: '0.75rem 1rem' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                            <span style={{ fontWeight: 700, fontSize: '0.85rem' }}>{spec.title}</span>
                            <span className="badge badge-gray" style={{ fontSize: '0.7rem' }}>{spec.type}</span>
                          </div>
                          {spec.type === 'details' && spec.items && (
                            <ul style={{ listStyle: 'none', paddingLeft: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                              {spec.items.map((item, iIdx) => (
                                <li key={iIdx}>• {typeof item === 'string' ? item : `${item.label}: ${item.value}`}</li>
                              ))}
                            </ul>
                          )}
                          {spec.type === 'grid' && spec.items && (
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.5rem', fontSize: '0.8rem' }}>
                              {spec.items.map((item, iIdx) => (
                                <div key={iIdx} style={{ background: 'rgba(255,255,255,0.02)', padding: '0.35rem 0.6rem', borderRadius: 6 }}>
                                  <span style={{ color: 'var(--text-dim)', display: 'block', fontSize: '0.7rem' }}>{item.label}</span>
                                  <span>{item.value}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {spec.type === 'text' && <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{spec.content}</p>}
                        </div>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                    <button onClick={handleUploadCloudinary} disabled={uploadingCloudinary} className="btn-cyan">
                      <CloudUpload size={16} className={uploadingCloudinary ? 'animate-spin' : ''} />
                      {uploadingCloudinary ? 'Uploading to Cloudinary...' : '☁️ Upload to Cloudinary'}
                    </button>
                    <button onClick={handleSaveToDb} disabled={savingDb} className="btn-emerald">
                      <Database size={16} className={savingDb ? 'animate-spin' : ''} />
                      {savingDb ? 'Saving to Neon DB...' : '💾 Save to Neon Database'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 2: BATCH FOLDER GENERATOR                                */}
        {/* ============================================================ */}
        {activeTab === 'batch' && (
          <div>
            <div className="card" style={{ padding: '1.75rem', marginBottom: '1.5rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                <div>
                  <h2 className="heading-font" style={{ fontSize: '1.3rem', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <Layers size={22} style={{ color: 'var(--accent-gold)' }} />
                    Batch Folder Image Upload & Generation
                  </h2>
                  <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                    Select an image folder to automatically generate specifications with Gemini AI, upload to Cloudinary, and save to Neon DB.
                  </p>
                </div>

                {/* Selection Mode Toggle */}
                <div style={{ display: 'flex', background: 'var(--bg-primary)', padding: '0.25rem', borderRadius: 8, border: '1px solid var(--border-color)' }}>
                  <button
                    onClick={() => setFolderSelectionMode('browser')}
                    style={{
                      padding: '0.45rem 0.9rem',
                      borderRadius: 6,
                      border: 'none',
                      background: folderSelectionMode === 'browser' ? 'var(--accent-gold)' : 'transparent',
                      color: folderSelectionMode === 'browser' ? '#090a0f' : 'var(--text-muted)',
                      fontWeight: 600,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                    }}
                  >
                    <FolderPlus size={14} />
                    Choose Folder from PC
                  </button>
                  <button
                    onClick={() => setFolderSelectionMode('local_path')}
                    style={{
                      padding: '0.45rem 0.9rem',
                      borderRadius: 6,
                      border: 'none',
                      background: folderSelectionMode === 'local_path' ? 'var(--accent-gold)' : 'transparent',
                      color: folderSelectionMode === 'local_path' ? '#090a0f' : 'var(--text-muted)',
                      fontWeight: 600,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                    }}
                  >
                    <HardDrive size={14} />
                    Enter Folder Path
                  </button>
                </div>
              </div>

              {/* Folder Selector Input Block */}
              <div style={{ background: '#0c0e15', padding: '1.25rem', borderRadius: 10, border: '1px solid var(--border-color)', marginBottom: '1.5rem' }}>
                {folderSelectionMode === 'browser' ? (
                  <div>
                    <input
                      type="file"
                      ref={folderInputRef}
                      onChange={handleBrowserFolderUpload}
                      webkitdirectory=""
                      directory=""
                      multiple
                      style={{ display: 'none' }}
                    />
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
                      <div>
                        <span style={{ fontWeight: 600, fontSize: '0.95rem', display: 'block', marginBottom: '0.25rem' }}>
                          Select any folder from your computer
                        </span>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          Click the button to pick a folder containing watch photos (e.g. JPG, PNG, WEBP).
                        </span>
                      </div>
                      <button
                        onClick={() => folderInputRef.current?.click()}
                        disabled={scanningFolder || batchRunning}
                        className="btn-primary"
                        style={{ padding: '0.7rem 1.4rem' }}
                      >
                        <FolderOpen size={16} />
                        {scanningFolder ? 'Loading Folder...' : 'Browse Folder'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--text-muted)', display: 'block', marginBottom: '0.4rem' }}>
                      Local Folder Path on Disk
                    </label>
                    <div style={{ display: 'flex', gap: '0.65rem' }}>
                      <input
                        type="text"
                        value={localFolderPath}
                        onChange={(e) => setLocalFolderPath(e.target.value)}
                        placeholder="e.g. D:\all\websites\work\genimagedata\images"
                        style={{ fontFamily: 'var(--mono)', fontSize: '0.85rem' }}
                      />
                      <button
                        onClick={handleScanLocalFolder}
                        disabled={scanningFolder || batchRunning}
                        className="btn-secondary"
                        style={{ whiteSpace: 'nowrap', padding: '0 1.2rem' }}
                      >
                        <Search size={15} />
                        {scanningFolder ? 'Scanning...' : 'Scan Folder'}
                      </button>
                    </div>
                  </div>
                )}

                {/* Scanned Images Counter / Preview */}
                {scannedImages.length > 0 ? (
                  <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border-color)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.65rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <CheckCircle2 size={16} style={{ color: 'var(--accent-emerald)' }} />
                        <span style={{ fontSize: '0.85rem', fontWeight: 600 }}>
                          Ready to process ONLY the {scannedImages.length} selected images:
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <span className="badge badge-gold">{scannedImages.length} files selected</span>
                        <button
                          onClick={() => setScannedImages([])}
                          className="btn-secondary"
                          style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem' }}
                        >
                          Clear
                        </button>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '0.5rem', overflowX: 'auto', paddingBottom: '0.5rem' }}>
                      {scannedImages.map((img, i) => (
                        <div key={i} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 64 }}>
                          <div style={{ width: 64, height: 64, borderRadius: 6, background: '#07080b', border: '1px solid var(--border-color)', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {img.preview_url ? (
                              <img src={img.preview_url} alt={img.name} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'cover' }} />
                            ) : (
                              <ImageIcon size={20} style={{ color: 'var(--text-dim)' }} />
                            )}
                          </div>
                          <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', maxWidth: 64, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 2 }} title={img.name}>
                            {img.name}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div style={{ marginTop: '0.75rem', fontSize: '0.8rem', color: 'var(--text-dim)' }}>
                    ⚠️ No folder selected yet. Click "Browse Folder" or "Scan Folder" to pick your images.
                  </div>
                )}
              </div>

              {/* Batch Settings & Options */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem', marginBottom: '1.5rem' }}>
                <div style={{ background: '#0c0e15', padding: '0.85rem 1rem', borderRadius: 8, border: '1px solid var(--border-color)' }}>
                  <label style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 600, display: 'block', marginBottom: '0.35rem' }}>
                    Batch Limit (0 = All Images)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={batchLimit}
                    onChange={(e) => setBatchLimit(e.target.value)}
                    placeholder="0"
                    disabled={batchRunning}
                  />
                </div>

                <div style={{ background: '#0c0e15', padding: '0.85rem 1rem', borderRadius: 8, border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <input
                    type="checkbox"
                    id="autoCloudinary"
                    checked={autoCloudinary}
                    onChange={(e) => setAutoCloudinary(e.target.checked)}
                    disabled={batchRunning}
                    style={{ width: 18, height: 18, cursor: 'pointer' }}
                  />
                  <label htmlFor="autoCloudinary" style={{ fontSize: '0.85rem', cursor: 'pointer', fontWeight: 500 }}>
                    ☁️ Auto-upload to Cloudinary
                  </label>
                </div>

                <div style={{ background: '#0c0e15', padding: '0.85rem 1rem', borderRadius: 8, border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <input
                    type="checkbox"
                    id="autoDb"
                    checked={autoDb}
                    onChange={(e) => setAutoDb(e.target.checked)}
                    disabled={batchRunning}
                    style={{ width: 18, height: 18, cursor: 'pointer' }}
                  />
                  <label htmlFor="autoDb" style={{ fontSize: '0.85rem', cursor: 'pointer', fontWeight: 500 }}>
                    💾 Auto-save to Neon Database
                  </label>
                </div>

                <div style={{ background: '#0c0e15', padding: '0.85rem 1rem', borderRadius: 8, border: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <input
                    type="checkbox"
                    id="forceReanalyze"
                    checked={forceReanalyze}
                    onChange={(e) => setForceReanalyze(e.target.checked)}
                    disabled={batchRunning}
                    style={{ width: 18, height: 18, cursor: 'pointer' }}
                  />
                  <label htmlFor="forceReanalyze" style={{ fontSize: '0.85rem', cursor: 'pointer', fontWeight: 500 }}>
                    🔄 Force re-analyze (ignore cache)
                  </label>
                </div>
              </div>

              {/* Start Batch Button & Cancel Button */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                <button
                  onClick={handleStartBatch}
                  disabled={batchRunning || scannedImages.length === 0}
                  className="btn-primary"
                  style={{
                    padding: '0.85rem 2rem',
                    fontSize: '1rem',
                    opacity: batchRunning || scannedImages.length === 0 ? 0.6 : 1,
                    cursor: batchRunning || scannedImages.length === 0 ? 'not-allowed' : 'pointer',
                  }}
                >
                  {batchRunning ? (
                    <>
                      <RefreshCw size={18} className="animate-spin" />
                      Running Batch Pipeline...
                    </>
                  ) : (
                    <>
                      <Play size={18} />
                      {scannedImages.length > 0
                        ? `🚀 Run Batch (${scannedImages.length} Selected Images)`
                        : '🚀 Select a Folder First'}
                    </>
                  )}
                </button>

                {batchRunning && (
                  <button
                    onClick={handleCancelBatch}
                    style={{
                      background: 'rgba(239, 68, 68, 0.15)',
                      border: '1px solid #ef4444',
                      color: '#f87171',
                      padding: '0.85rem 1.6rem',
                      borderRadius: 8,
                      fontSize: '0.95rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      transition: 'all 0.2s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = '#ef4444';
                      e.currentTarget.style.color = '#ffffff';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'rgba(239, 68, 68, 0.15)';
                      e.currentTarget.style.color = '#f87171';
                    }}
                  >
                    <StopCircle size={18} />
                    Cancel Process
                  </button>
                )}

                {batchRunning && (
                  <span style={{ fontSize: '0.85rem', color: 'var(--accent-gold)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    Processing images via Gemini AI (rate-limited for safety)...
                  </span>
                )}
              </div>

              {/* Live Progress Bar */}
              {batchProgress.total > 0 && (
                <div style={{ marginTop: '1.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', marginBottom: '0.4rem' }}>
                    <span style={{ fontWeight: 600 }}>
                      Progress: {batchProgress.current} / {batchProgress.total} images processed
                    </span>
                    <span style={{ fontWeight: 700, color: 'var(--accent-gold)' }}>{batchProgress.percent}%</span>
                  </div>
                  <div style={{ height: 10, background: '#0c0e15', borderRadius: 9999, overflow: 'hidden', border: '1px solid var(--border-color)' }}>
                    <div
                      style={{
                        height: '100%',
                        width: `${batchProgress.percent}%`,
                        background: 'linear-gradient(90deg, #d4a353, #e5b869, #38bdf8)',
                        transition: 'width 0.3s ease',
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Live Streaming Logs & Results */}
            {batchLogs.length > 0 && (
              <div className="card" style={{ padding: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <h3 className="heading-font" style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem', margin: 0 }}>
                    <FileText size={16} style={{ color: 'var(--accent-gold)' }} />
                    Live Generation Output Stream
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                    {batchRunning && (
                      <button
                        onClick={handleCancelBatch}
                        style={{
                          background: 'rgba(239, 68, 68, 0.15)',
                          border: '1px solid #ef4444',
                          color: '#f87171',
                          padding: '0.35rem 0.75rem',
                          borderRadius: 6,
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                        }}
                      >
                        <StopCircle size={14} /> Stop / Cancel
                      </button>
                    )}
                    <span className="badge badge-gray">{batchLogs.length} events</span>
                  </div>
                </div>

                <div
                  style={{
                    maxHeight: 380,
                    overflowY: 'auto',
                    background: '#07080b',
                    padding: '1rem',
                    borderRadius: 8,
                    fontFamily: 'var(--mono)',
                    fontSize: '0.8rem',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.45rem',
                  }}
                >
                  {batchLogs.map((log, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.65rem',
                        color:
                          log.type === 'error'
                            ? '#f43f5e'
                            : log.type === 'complete'
                            ? '#34d399'
                            : log.type === 'success'
                            ? '#e2e8f0'
                            : 'var(--text-muted)',
                      }}
                    >
                      {log.type === 'success' && <Check size={14} style={{ color: '#10b981', flexShrink: 0 }} />}
                      {log.type === 'error' && <X size={14} style={{ color: '#f43f5e', flexShrink: 0 }} />}
                      {log.type === 'info' && <ChevronRight size={14} style={{ color: 'var(--accent-gold)', flexShrink: 0 }} />}
                      <span>{log.text}</span>
                      {log.cloudinary && <span className="badge badge-cyan" style={{ fontSize: '0.65rem' }}>Cloudinary CDN</span>}
                      {log.db_saved && <span className="badge badge-emerald" style={{ fontSize: '0.65rem' }}>DB Saved</span>}
                    </div>
                  ))}
                  <div ref={logsEndRef} />
                </div>
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 3: DATABASE CATALOG EXPLORER                             */}
        {/* ============================================================ */}
        {activeTab === 'catalog' && (
          <div>
            <div
              className="card"
              style={{
                padding: '1rem 1.5rem',
                marginBottom: '1.5rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '1rem',
              }}
            >
              <div style={{ position: 'relative', minWidth: 280, flex: 1 }}>
                <Search size={16} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--text-dim)' }} />
                <input
                  type="text"
                  placeholder="Search watches by name, brand, ID, movement..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{ paddingLeft: '2.4rem' }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.4rem' }}>
                {['all', 'Men', 'Women', 'Unisex'].map((g) => (
                  <button
                    key={g}
                    onClick={() => setFilterGender(g)}
                    style={{
                      padding: '0.4rem 0.85rem',
                      borderRadius: 8,
                      border: '1px solid var(--border-color)',
                      background: filterGender === g ? 'var(--accent-gold)' : 'var(--bg-surface)',
                      color: filterGender === g ? '#090a0f' : 'var(--text-muted)',
                      fontWeight: 600,
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                    }}
                  >
                    {g === 'all' ? 'All Genders' : g}
                  </button>
                ))}
              </div>

              <button onClick={fetchProducts} className="btn-secondary" style={{ padding: '0.5rem 0.9rem' }}>
                <RefreshCw size={14} className={catalogLoading ? 'animate-spin' : ''} />
                Refresh
              </button>
            </div>

            {catalogLoading ? (
              <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-dim)' }}>
                <RefreshCw size={36} className="animate-spin" style={{ margin: '0 auto 1rem auto' }} />
                <p>Loading database products...</p>
              </div>
            ) : filteredProducts.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '4rem', color: 'var(--text-dim)' }}>
                <p>No products match your filter.</p>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.25rem' }}>
                {filteredProducts.map((watch) => (
                  <div
                    key={watch.id}
                    className="card"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      overflow: 'hidden',
                      cursor: 'pointer',
                    }}
                    onClick={() => setSelectedModalProduct(watch)}
                  >
                    <div
                      style={{
                        height: 220,
                        background: '#07080b',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                        position: 'relative',
                      }}
                    >
                      {watch.image ? (
                        <img
                          src={watch.image}
                          alt={watch.name}
                          style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }}
                          loading="lazy"
                        />
                      ) : (
                        <div style={{ color: 'var(--text-dim)', fontSize: '0.8rem' }}>No Image</div>
                      )}
                      <div style={{ position: 'absolute', top: 10, left: 10 }}>
                        <span className="badge badge-gold">#{watch.id}</span>
                      </div>
                      <div style={{ position: 'absolute', top: 10, right: 10 }}>
                        <span className="badge badge-gray">{watch.gender || 'Unisex'}</span>
                      </div>
                    </div>

                    <div style={{ padding: '1rem', display: 'flex', flexDirection: 'column', flex: 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '0.35rem' }}>
                        <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--accent-gold)' }}>
                          {watch.brand || 'TIMECT'}
                        </span>
                        <span style={{ fontWeight: 800, fontSize: '0.95rem', color: '#fff' }}>
                          {watch.price || '₹0.00'}
                        </span>
                      </div>

                      <h3 style={{ fontSize: '0.95rem', fontWeight: 600, marginBottom: '0.35rem', lineHeight: 1.3 }}>
                        {watch.name}
                      </h3>

                      <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginBottom: '0.75rem', flex: 1 }}>
                        {watch.subtitle || 'Wristwatch'}
                      </p>

                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', paddingTop: '0.5rem', borderTop: '1px solid var(--border-color)', fontSize: '0.75rem', color: 'var(--text-dim)' }}>
                        <span>Ø {watch.sizes?.[0] || '40 mm'}</span>
                        <span>•</span>
                        <span>{watch.tag || 'Quartz'}</span>
                        <span>•</span>
                        <span>⭐ {watch.rating || '4.5'}</span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 4: SOURCE LIBRARY                                        */}
        {/* ============================================================ */}
        {activeTab === 'library' && (
          <div>
            <div className="card" style={{ padding: '1.25rem 1.5rem', marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h2 className="heading-font" style={{ fontSize: '1.1rem' }}>
                  Source Image Library (`images/` folder)
                </h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  Total of {localImages.length} watch photos available for analysis
                </p>
              </div>

              <button onClick={fetchLocalImages} className="btn-secondary">
                <RefreshCw size={14} className={libraryLoading ? 'animate-spin' : ''} />
                Refresh Images
              </button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '1rem' }}>
              {localImages.map((img) => (
                <div
                  key={img.name}
                  className="card"
                  style={{
                    padding: '0.75rem',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    textAlign: 'center',
                  }}
                >
                  <img
                    src={img.preview_url}
                    alt={img.name}
                    style={{
                      width: '100%',
                      height: 160,
                      objectFit: 'contain',
                      borderRadius: 8,
                      background: '#07080b',
                      marginBottom: '0.65rem',
                    }}
                  />

                  <p style={{ fontWeight: 600, fontSize: '0.85rem', wordBreak: 'break-all', marginBottom: '0.2rem' }}>
                    {img.name}
                  </p>
                  <span style={{ fontSize: '0.7rem', color: 'var(--text-dim)', marginBottom: '0.75rem' }}>
                    {img.size_kb} KB {img.is_cached && '• Cached'}
                  </span>

                  <button
                    onClick={() => handleAnalyzeExisting(img.name)}
                    className="btn-outline-gold"
                    style={{ width: '100%', justifyContent: 'center', fontSize: '0.75rem', padding: '0.4rem' }}
                  >
                    <Sparkles size={13} />
                    Analyze with AI
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Modal */}
      {selectedModalProduct && (
        <div
          onClick={() => setSelectedModalProduct(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.75)',
            backdropFilter: 'blur(5px)',
            zIndex: 60,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.5rem',
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="card"
            style={{
              maxWidth: 720,
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              padding: '1.75rem',
              position: 'relative',
            }}
          >
            <button
              onClick={() => setSelectedModalProduct(null)}
              style={{
                position: 'absolute',
                top: 16,
                right: 16,
                background: 'transparent',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
              }}
            >
              <X size={20} />
            </button>

            <div style={{ display: 'flex', gap: '1.5rem', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
              <div style={{ width: 180, height: 180, background: '#07080b', borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
                <img
                  src={selectedModalProduct.image}
                  alt={selectedModalProduct.name}
                  style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }}
                />
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <span className="badge badge-gold">ID #{selectedModalProduct.id}</span>
                  <span className="badge badge-emerald">{selectedModalProduct.status || 'published'}</span>
                  <span className="badge badge-gray">{selectedModalProduct.gender}</span>
                </div>
                <h2 className="heading-font" style={{ fontSize: '1.25rem', marginBottom: '0.25rem' }}>
                  {selectedModalProduct.name}
                </h2>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.85rem', marginBottom: '0.75rem' }}>
                  {selectedModalProduct.subtitle}
                </p>
                <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--accent-gold)' }}>
                  {selectedModalProduct.price || '₹0.00'}
                </div>
              </div>
            </div>

            <div style={{ marginBottom: '1.25rem' }}>
              <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--accent-gold)', marginBottom: '0.35rem' }}>
                Description
              </h4>
              <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {selectedModalProduct.description}
              </p>
            </div>

            <div>
              <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--accent-gold)', marginBottom: '0.5rem' }}>
                Full Specifications
              </h4>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {selectedModalProduct.specifications?.map((spec, idx) => (
                  <div key={idx} style={{ background: '#0d0f17', padding: '0.65rem 0.85rem', borderRadius: 8, fontSize: '0.8rem' }}>
                    <div style={{ fontWeight: 700, marginBottom: '0.35rem', color: '#fff' }}>{spec.title}</div>
                    {spec.items && (
                      <ul style={{ listStyle: 'none', paddingLeft: 0, color: 'var(--text-muted)' }}>
                        {spec.items.map((it, i) => (
                          <li key={i}>• {typeof it === 'string' ? it : `${it.label}: ${it.value}`}</li>
                        ))}
                      </ul>
                    )}
                    {spec.content && <p style={{ color: 'var(--text-muted)' }}>{spec.content}</p>}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
