import React, { useState, useEffect, useCallback } from 'react';
import './styles/studio.css';
import { api } from './services/api';

import Sidebar from './components/Sidebar';
import TopHeader from './components/TopHeader';
import NotificationToast from './components/NotificationToast';
import SingleScannerModal from './components/SingleScannerModal';

import DashboardPage from './pages/DashboardPage';
import BatchManagerPage from './pages/BatchManagerPage';
import CatalogPage from './pages/CatalogPage';
import SourceLibraryPage from './pages/SourceLibraryPage';
import SettingsPage from './pages/SettingsPage';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard'); // 'dashboard' | 'batch' | 'catalog' | 'library' | 'settings'

  // Global state
  const [status, setStatus] = useState(null);
  const [statusLoading, setStatusLoading] = useState(true);

  const [products, setProducts] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);

  const [batches, setBatches] = useState([]);
  const [activeBatchId, setActiveBatchId] = useState(null);

  const [localImages, setLocalImages] = useState([]);
  const [libraryLoading, setLibraryLoading] = useState(false);

  // Modals & Notifications
  const [scannerOpen, setScannerOpen] = useState(false);
  const [notification, setNotification] = useState(null);

  const showNotification = useCallback((type, message) => {
    setNotification({ type, message });
    setTimeout(() => {
      setNotification((curr) => (curr?.message === message ? null : curr));
    }, 6000);
  }, []);

  // Data Fetchers
  const fetchStatus = useCallback(async () => {
    try {
      setStatusLoading(true);
      const data = await api.getStatus();
      setStatus(data);
    } catch (err) {
      console.error('Failed to fetch status:', err);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  const fetchProducts = useCallback(async () => {
    try {
      setCatalogLoading(true);
      const data = await api.getProducts();
      setProducts(data.products || []);
    } catch (err) {
      console.error('Failed to fetch products:', err);
    } finally {
      setCatalogLoading(false);
    }
  }, []);

  const fetchBatches = useCallback(async () => {
    try {
      const data = await api.listBatches();
      setBatches(data.batches || []);
    } catch (err) {
      console.error('Failed to fetch batches:', err);
    }
  }, []);

  const fetchLocalImages = useCallback(async () => {
    try {
      setLibraryLoading(true);
      const data = await api.getLocalImages();
      setLocalImages(data || []);
    } catch (err) {
      console.error('Failed to fetch local images:', err);
    } finally {
      setLibraryLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    fetchProducts();
    fetchBatches();
    fetchLocalImages();
  }, [fetchStatus, fetchProducts, fetchBatches, fetchLocalImages]);

  // Quick navigation handlers
  const handleOpenBatch = (batchId) => {
    setActiveBatchId(batchId);
    setActiveTab('batch');
  };

  const handleCreateBatch = () => {
    setActiveTab('batch');
  };

  const handleInspectProduct = (product) => {
    setActiveTab('catalog');
  };

  const handleCreateBatchWithFiles = (files) => {
    setActiveTab('batch');
    showNotification('info', `Selected ${files.length} images. Create your batch in the Batch Manager.`);
  };

  return (
    <div className="studio-container">
      {/* Sidebar Navigation */}
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenScanner={() => setScannerOpen(true)}
        status={status}
      />

      {/* Main Workspace Area */}
      <div className="studio-main">
        {/* Sticky Top Header */}
        <TopHeader
          activeTab={activeTab}
          status={status}
          statusLoading={statusLoading}
          onRefreshStatus={() => {
            fetchStatus();
            fetchProducts();
            fetchBatches();
            showNotification('info', 'Refreshed system and database connection status.');
          }}
          onCreateBatch={handleCreateBatch}
        />

        {/* Dynamic Page Content */}
        <main className="studio-content">
          {activeTab === 'dashboard' && (
            <DashboardPage
              status={status}
              batches={batches}
              products={products}
              onNavigate={setActiveTab}
              onOpenScanner={() => setScannerOpen(true)}
              onCreateBatch={handleCreateBatch}
              onOpenBatch={handleOpenBatch}
              onInspectProduct={handleInspectProduct}
            />
          )}

          {activeTab === 'batch' && (
            <BatchManagerPage
              batches={batches}
              activeBatchId={activeBatchId}
              onSelectBatch={setActiveBatchId}
              onRefreshBatches={() => {
                fetchBatches();
                fetchStatus();
                fetchProducts();
              }}
              showNotification={showNotification}
            />
          )}

          {activeTab === 'catalog' && (
            <CatalogPage
              products={products}
              loading={catalogLoading}
              onSaveProduct={async (p) => {
                await api.saveProduct(p);
                fetchProducts();
                fetchStatus();
              }}
              onRefresh={() => {
                fetchProducts();
                fetchStatus();
              }}
              showNotification={showNotification}
            />
          )}

          {activeTab === 'library' && (
            <SourceLibraryPage
              images={localImages}
              loading={libraryLoading}
              onOpenScannerWithImage={(img) => {
                setScannerOpen(true);
              }}
              onCreateBatchWithFiles={handleCreateBatchWithFiles}
              onRefresh={fetchLocalImages}
              showNotification={showNotification}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsPage
              status={status}
              onRefreshStatus={() => {
                fetchStatus();
                fetchProducts();
                fetchBatches();
              }}
              showNotification={showNotification}
            />
          )}
        </main>
      </div>

      {/* Single Scanner Modal Tool */}
      <SingleScannerModal
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onProductSaved={() => {
          fetchProducts();
          fetchStatus();
        }}
        showNotification={showNotification}
      />

      {/* Toast Notification Container */}
      <NotificationToast
        notification={notification}
        onClose={() => setNotification(null)}
      />
    </div>
  );
}
