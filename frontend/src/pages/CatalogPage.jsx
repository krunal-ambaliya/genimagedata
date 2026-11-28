import React, { useState, useMemo } from 'react';
import {
  Database,
  Search,
  Filter,
  ArrowUpDown,
  Download,
  LayoutGrid,
  List,
  Edit3,
  ExternalLink,
  Tag,
  CheckCircle2,
  Clock,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import ProductDetailModal from '../components/ProductDetailModal';

export default function CatalogPage({
  products = [],
  loading = false,
  onSaveProduct,
  onRefresh,
  showNotification,
}) {
  const [viewMode, setViewMode] = useState('table'); // 'table' | 'grid'
  const [searchQuery, setSearchQuery] = useState('');
  const [filterGender, setFilterGender] = useState('all');
  const [filterBrand, setFilterBrand] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterMovement, setFilterMovement] = useState('all');
  const [sortBy, setSortBy] = useState('id-asc'); // 'id-asc' | 'id-desc' | 'name-asc' | 'name-desc'
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [inspectingProduct, setInspectingProduct] = useState(null);

  // Derive unique brands
  const brands = useMemo(() => {
    const set = new Set();
    products.forEach((p) => {
      if (p.brand) set.add(p.brand);
    });
    return Array.from(set).sort();
  }, [products]);

  // Filter & Sort
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const q = searchQuery.toLowerCase();
      const matchSearch =
        !q ||
        p.name?.toLowerCase().includes(q) ||
        p.brand?.toLowerCase().includes(q) ||
        p.title?.toLowerCase().includes(q) ||
        p.subtitle?.toLowerCase().includes(q) ||
        String(p.id).includes(q) ||
        p.slug?.toLowerCase().includes(q);

      const matchGender =
        filterGender === 'all' || p.gender?.toLowerCase() === filterGender.toLowerCase();

      const matchBrand =
        filterBrand === 'all' || p.brand?.toLowerCase() === filterBrand.toLowerCase();

      const matchStatus =
        filterStatus === 'all' || p.status?.toLowerCase() === filterStatus.toLowerCase();

      // Check movement inside specifications
      let matchMovement = true;
      if (filterMovement !== 'all') {
        const specsText = JSON.stringify(p.specifications || '').toLowerCase();
        matchMovement = specsText.includes(filterMovement.toLowerCase());
      }

      return matchSearch && matchGender && matchBrand && matchStatus && matchMovement;
    });
  }, [products, searchQuery, filterGender, filterBrand, filterStatus, filterMovement]);

  const sortedProducts = useMemo(() => {
    const list = [...filteredProducts];
    if (sortBy === 'id-asc') list.sort((a, b) => (a.id || 0) - (b.id || 0));
    else if (sortBy === 'id-desc') list.sort((a, b) => (b.id || 0) - (a.id || 0));
    else if (sortBy === 'name-asc') list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    else if (sortBy === 'name-desc') list.sort((a, b) => (b.name || '').localeCompare(a.name || ''));
    return list;
  }, [filteredProducts, sortBy]);

  // Pagination
  const totalPages = Math.ceil(sortedProducts.length / pageSize) || 1;
  const pagedProducts = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return sortedProducts.slice(start, start + pageSize);
  }, [sortedProducts, currentPage, pageSize]);

  // Export
  const handleExportJSON = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(sortedProducts, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', `timect_catalog_${sortedProducts.length}_products.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  const handleExportCSV = () => {
    if (sortedProducts.length === 0) return;
    const headers = ['id', 'name', 'brand', 'price', 'gender', 'title', 'subtitle', 'image', 'status'];
    const rows = sortedProducts.map((p) => [
      p.id,
      `"${(p.name || '').replace(/"/g, '""')}"`,
      `"${p.brand || ''}"`,
      `"${p.price || ''}"`,
      `"${p.gender || ''}"`,
      `"${(p.title || '').replace(/"/g, '""')}"`,
      `"${(p.subtitle || '').replace(/"/g, '""')}"`,
      `"${p.image || ''}"`,
      `"${p.status || ''}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `timect_catalog_${sortedProducts.length}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Search, Filter & Control Toolbar */}
      <div className="studio-card" style={{ padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
          {/* Search Box */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, minWidth: 260 }}>
            <div style={{ position: 'relative', width: '100%' }}>
              <Search size={15} style={{ position: 'absolute', left: 10, top: 11, color: 'var(--text-dim)' }} />
              <input
                type="text"
                placeholder="Search by name, brand, marketing title, or #ID..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setCurrentPage(1);
                }}
                style={{ paddingLeft: '2rem', height: 38 }}
              />
            </div>
          </div>

          {/* Quick Filters */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            {/* Gender */}
            <select
              value={filterGender}
              onChange={(e) => {
                setFilterGender(e.target.value);
                setCurrentPage(1);
              }}
              style={{ width: 'auto', fontSize: '0.82rem', height: 38 }}
            >
              <option value="all">All Genders</option>
              <option value="Men">Men</option>
              <option value="Women">Women</option>
              <option value="Unisex">Unisex</option>
            </select>

            {/* Brand */}
            <select
              value={filterBrand}
              onChange={(e) => {
                setFilterBrand(e.target.value);
                setCurrentPage(1);
              }}
              style={{ width: 'auto', fontSize: '0.82rem', height: 38 }}
            >
              <option value="all">All Brands</option>
              {brands.map((b) => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>

            {/* Movement */}
            <select
              value={filterMovement}
              onChange={(e) => {
                setFilterMovement(e.target.value);
                setCurrentPage(1);
              }}
              style={{ width: 'auto', fontSize: '0.82rem', height: 38 }}
            >
              <option value="all">All Movements</option>
              <option value="Quartz">Quartz</option>
              <option value="Automatic">Automatic</option>
              <option value="Manual">Manual</option>
            </select>

            {/* Sort */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{ width: 'auto', fontSize: '0.82rem', height: 38 }}
            >
              <option value="id-asc">ID: Low to High</option>
              <option value="id-desc">ID: High to Low</option>
              <option value="name-asc">Name: A to Z</option>
              <option value="name-desc">Name: Z to A</option>
            </select>

            {/* View Mode Toggle */}
            <div style={{ display: 'flex', border: '1px solid var(--border-color)', borderRadius: 6, overflow: 'hidden' }}>
              <button
                onClick={() => setViewMode('table')}
                className="btn-ghost"
                style={{
                  padding: '0.45rem 0.65rem',
                  borderRadius: 0,
                  background: viewMode === 'table' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
                }}
              >
                <List size={16} />
              </button>
              <button
                onClick={() => setViewMode('grid')}
                className="btn-ghost"
                style={{
                  padding: '0.45rem 0.65rem',
                  borderRadius: 0,
                  background: viewMode === 'grid' ? 'rgba(255, 255, 255, 0.08)' : 'transparent',
                }}
              >
                <LayoutGrid size={16} />
              </button>
            </div>

            {/* Export Buttons */}
            <button onClick={handleExportJSON} className="btn-ghost btn-sm" title="Export as JSON">
              <Download size={14} /> JSON
            </button>
            <button onClick={handleExportCSV} className="btn-ghost btn-sm" title="Export as CSV">
              <Download size={14} /> CSV
            </button>
          </div>
        </div>

        {/* Count and Active Filter Indicators */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.75rem', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          <div>
            Showing <strong>{sortedProducts.length}</strong> watches in catalog
            {products.length > sortedProducts.length && ` (filtered from ${products.length} total)`}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span>Page Size:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              style={{ width: 'auto', padding: '0.2rem 0.4rem', fontSize: '0.75rem' }}
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Catalog View: Table or Grid */}
      {viewMode === 'table' ? (
        <div className="studio-card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="studio-table-container" style={{ border: 'none' }}>
            <table className="studio-table">
              <thead>
                <tr>
                  <th style={{ width: 50 }}>ID</th>
                  <th style={{ width: 60 }}>Image</th>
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
                {pagedProducts.map((p) => (
                  <tr key={p.id}>
                    <td style={{ fontFamily: 'monospace', color: 'var(--accent-gold)', fontWeight: 600 }}>
                      #{p.id}
                    </td>
                    <td>
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 6,
                          background: '#090a10',
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {p.image ? (
                          <img src={p.image} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        ) : (
                          <Clock size={16} style={{ color: 'var(--text-dim)' }} />
                        )}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, color: '#ffffff' }}>{p.name}</div>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-dim)', maxWidth: 300, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {p.subtitle || p.title}
                      </div>
                    </td>
                    <td>{p.brand}</td>
                    <td>
                      <span className="badge badge-gray" style={{ fontSize: '0.68rem' }}>{p.gender}</span>
                    </td>
                    <td style={{ fontWeight: 600 }}>{p.price || '₹0.00'}</td>
                    <td style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {Array.isArray(p.sizes) ? p.sizes.join(', ') : '40 mm'}
                    </td>
                    <td>
                      <span className={`status-pill status-${p.status || 'completed'}`}>
                        {p.status || 'published'}
                      </span>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        onClick={() => setInspectingProduct(p)}
                        className="btn-secondary btn-sm"
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                      >
                        <Edit3 size={13} />
                        <span>Inspect & Edit</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Grid View: Compact uniform cards */
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: '1rem' }}>
          {pagedProducts.map((p) => (
            <div
              key={p.id}
              onClick={() => setInspectingProduct(p)}
              className="studio-card"
              style={{
                padding: '0.85rem',
                cursor: 'pointer',
                display: 'flex',
                flexDirection: 'column',
                transition: 'transform 0.15s, border-color 0.15s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'var(--accent-gold)';
                e.currentTarget.style.transform = 'translateY(-2px)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'var(--border-color)';
                e.currentTarget.style.transform = 'none';
              }}
            >
              {/* Product Thumbnail */}
              <div
                style={{
                  width: '100%',
                  height: 180,
                  borderRadius: 6,
                  background: '#090a10',
                  overflow: 'hidden',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '0.65rem',
                }}
              >
                {p.image ? (
                  <img src={p.image} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                ) : (
                  <Clock size={32} style={{ color: 'var(--text-dim)' }} />
                )}
              </div>

              {/* Product Meta */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                <span style={{ fontSize: '0.72rem', color: 'var(--accent-gold)', fontWeight: 600 }}>#{p.id}</span>
                <span className="badge badge-gray" style={{ fontSize: '0.65rem' }}>{p.gender}</span>
              </div>

              <div style={{ fontWeight: 600, fontSize: '0.85rem', color: '#ffffff', lineHeight: 1.3, marginBottom: '0.25rem', height: 34, overflow: 'hidden' }}>
                {p.name}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: '0.4rem', borderTop: '1px solid #1a1d2b' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#f1f5f9' }}>{p.price || '₹0.00'}</span>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{p.brand}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Pagination Controls */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.5rem 0' }}>
        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          Page <strong>{currentPage}</strong> of <strong>{totalPages}</strong>
        </div>

        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="btn-secondary btn-sm"
          >
            <ChevronLeft size={14} /> Previous
          </button>
          <button
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="btn-secondary btn-sm"
          >
            Next <ChevronRight size={14} />
          </button>
        </div>
      </div>

      {/* Inspect & Edit Modal */}
      {inspectingProduct && (
        <ProductDetailModal
          isOpen={!!inspectingProduct}
          product={inspectingProduct}
          onSave={async (updated) => {
            await onSaveProduct(updated);
            showNotification('success', `Product #${updated.id} saved to database!`);
            onRefresh();
          }}
          onClose={() => setInspectingProduct(null)}
        />
      )}
    </div>
  );
}
