import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Copy, Download, Edit2, Plus, Trash2, Upload, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { useCategories, useProducts } from '../hooks/useCatalog';
import { useStoreSettings } from '../hooks/useSettings';
import { useAuth } from '../hooks/useAuth';
import { recordAuditLog, recordStockHistory } from '../hooks/useStoreExtras';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { formatBDT, slugify } from '../lib/format';
import { uploadImageWithR2Fallback } from '../lib/media';
import { downloadFile } from '../lib/platform';
import { useToastStore } from '../store/toastStore';
import type { Product, ProductVariantOption } from '../types/store';
import { FallbackImage } from '../components/FallbackImage';

export default function AdminProducts() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { data: products = [], isLoading } = useProducts(true);
  const { data: categories = [] } = useCategories(true);
  const { data: settings } = useStoreSettings();
  const pushToast = useToastStore((s) => s.push);

  const [editing, setEditing] = useState<Product | null>(null);
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [nameBn, setNameBn] = useState('');
  const [brand, setBrand] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [price, setPrice] = useState('');
  const [salePrice, setSalePrice] = useState('');
  const [stock, setStock] = useState('10');
  const [description, setDescription] = useState('');
  const [imagesText, setImagesText] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [variantsText, setVariantsText] = useState('');
  const [variantOptionsText, setVariantOptionsText] = useState('');
  const [warrantyInfo, setWarrantyInfo] = useState('7 days replacement warranty');
  const [returnPolicy, setReturnPolicy] = useState('7-day easy return');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [featured, setFeatured] = useState(true);
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadStatus, setUploadStatus] = useState('');
  const [error, setError] = useState('');

  const openCreate = () => {
    setEditing(null);
    setName('');
    setNameBn('');
    setBrand('RODROW');
    setCategoryId(categories[0]?.id || 'cat-tech');
    setPrice('');
    setSalePrice('');
    setStock('15');
    setDescription('');
    setImagesText('');
    setVideoUrl('');
    setVariantsText('');
    setVariantOptionsText('');
    setWarrantyInfo('7 days replacement warranty');
    setReturnPolicy('7-day easy return');
    setSeoTitle('');
    setSeoDescription('');
    setFeatured(true);
    setActive(true);
    setError('');
    setUploadStatus('');
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    setEditing(p);
    setName(p.name);
    setNameBn(p.nameBn || '');
    setBrand(p.brand || '');
    setCategoryId(p.categoryId);
    setPrice(String(p.price));
    setSalePrice(p.salePrice ? String(p.salePrice) : '');
    setStock(String(p.stock));
    setDescription(p.description);
    setImagesText(p.images.join('\n'));
    setVideoUrl(p.videoUrl || '');
    setVariantsText((p.variants || []).join(', '));
    setVariantOptionsText(
      (p.variantOptions || [])
        .map((vo) => `${vo.name}:${vo.salePrice || vo.price || p.price}:${vo.stock ?? p.stock}`)
        .join('\n'),
    );
    setWarrantyInfo(p.warrantyInfo || '7 days replacement warranty');
    setReturnPolicy(p.returnPolicy || '7-day easy return');
    setSeoTitle(p.seoTitle || '');
    setSeoDescription(p.seoDescription || '');
    setFeatured(p.featured);
    setActive(p.active);
    setError('');
    setUploadStatus('');
    setModalOpen(true);
  };

  const handleDuplicate = async (p: Product) => {
    const newId = `${slugify(p.name)}-copy-${Date.now().toString(36)}`;
    try {
      await setDoc(doc(db, 'products', newId), {
        ...p,
        id: newId,
        name: `${p.name} (Copy)`,
        slug: `${p.slug}-copy-${Date.now().toString(36)}`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      pushToast(`Duplicated "${p.name}"`, 'success');
    } catch {
      pushToast('Failed to duplicate product', 'error');
    }
  };

  const handleExportCsv = () => {
    const headers = ['id', 'name', 'nameBn', 'brand', 'categoryId', 'price', 'salePrice', 'stock', 'active'];
    const rows = products.map((p) =>
      [
        p.id,
        `"${p.name.replace(/"/g, '""')}"`,
        `"${(p.nameBn || '').replace(/"/g, '""')}"`,
        `"${(p.brand || '').replace(/"/g, '""')}"`,
        p.categoryId,
        p.price,
        p.salePrice ?? '',
        p.stock,
        p.active,
      ].join(','),
    );
    downloadFile(`rodrow-products-${new Date().toISOString().slice(0, 10)}.csv`, [headers.join(','), ...rows].join('\n'));
    pushToast('Exported products CSV', 'success');
  };

  const handleCsvImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const lines = text.split(/\r?\n/).filter(Boolean);
    if (lines.length < 2) {
      pushToast('CSV must contain header and at least one product row.', 'error');
      return;
    }

    let imported = 0;
    for (const line of lines.slice(1)) {
      const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const [rowName, rowCat, rowPrice, rowSale, rowStock, rowImg] = cols;
      if (!rowName || !Number(rowPrice)) continue;
      const docId = `${slugify(rowName)}-${Date.now().toString(36)}-${imported}`;
      const cat = categories.find((c) => c.id === rowCat) || categories[0];
      await setDoc(doc(db, 'products', docId), {
        id: docId,
        name: rowName.slice(0, 140),
        slug: slugify(rowName) || docId,
        description: rowName,
        categoryId: cat?.id || 'cat-tech',
        categoryName: cat?.name || 'Smart Tech',
        price: Math.round(Number(rowPrice)),
        salePrice: Number(rowSale) > 0 ? Math.round(Number(rowSale)) : null,
        stock: Math.max(0, Number(rowStock) || 10),
        images: [rowImg || '/assets/aistudio/file_00000000bf4882088cee1e8f7fdd0062_688f9ab9.png'],
        featured: false,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      imported += 1;
    }
    await queryClient.invalidateQueries({ queryKey: ['products'] });
    pushToast(`Imported ${imported} products from CSV`, 'success');
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadStatus('Compressing image to WebP...');
    setError('');
    try {
      const endpoint = settings?.cloudflareUploadEndpoint?.trim();
      const result = await uploadImageWithR2Fallback(file, {
        uploadEndpoint: endpoint,
        maxWidth: endpoint ? 1200 : 480,
        quality: endpoint ? 0.84 : 0.7,
      });
      setImagesText((prev) => (prev.trim() ? `${prev.trim()}\n${result.url}` : result.url));
      setUploadStatus(
        result.source === 'r2'
          ? `Uploaded WebP (${Math.round(result.compressedBytes / 1024)} KB) to Cloudflare R2.`
          : `Compressed to WebP (${Math.round(result.compressedBytes / 1024)} KB). You can also paste an R2 CDN URL.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
      setUploadStatus('');
    }
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    const parsedPrice = Number(price);
    const parsedSale = salePrice.trim() ? Number(salePrice) : null;
    const parsedStock = Math.max(0, Math.floor(Number(stock) || 0));
    const images = imagesText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);

    if (name.trim().length < 2) {
      setError('Product name must be at least 2 characters.');
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setError('Enter a valid regular price.');
      return;
    }
    if (parsedSale !== null && (parsedSale <= 0 || parsedSale >= parsedPrice)) {
      setError('Sale price must be greater than 0 and less than regular price.');
      return;
    }
    if (images.length === 0) {
      setError('Add at least one image URL.');
      return;
    }

    const cat = categories.find((c) => c.id === categoryId) || categories[0];
    const docId = editing?.id || `${slugify(name)}-${Date.now().toString(36)}`;
    const slug = editing?.slug || slugify(name) || docId;
    const variants = variantsText
      .split(',')
      .map((v) => v.trim())
      .filter(Boolean)
      .slice(0, 16);

    const variantOptions: ProductVariantOption[] = variantOptionsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [vName, vPrice, vStock] = line.split(':').map((s) => s.trim());
        const numPrice = Number(vPrice);
        const numStock = Number(vStock);
        return {
          name: vName,
          ...(Number.isFinite(numPrice) && numPrice > 0 ? { salePrice: numPrice, price: parsedPrice } : {}),
          ...(Number.isFinite(numStock) && numStock >= 0 ? { stock: numStock } : {}),
        };
      })
      .filter((vo) => vo.name.length > 0);

    setSaving(true);
    try {
      const payload = {
        id: docId,
        name: name.trim().slice(0, 140),
        ...(nameBn.trim() ? { nameBn: nameBn.trim().slice(0, 160) } : {}),
        ...(brand.trim() ? { brand: brand.trim().slice(0, 60) } : {}),
        slug: slug.slice(0, 160),
        description: description.trim().slice(0, 3000),
        categoryId: cat?.id || 'cat-tech',
        categoryName: cat?.name || 'Smart Tech',
        price: Math.round(parsedPrice),
        salePrice: parsedSale ? Math.round(parsedSale) : null,
        stock: parsedStock,
        images,
        ...(videoUrl.trim() ? { videoUrl: videoUrl.trim().slice(0, 500) } : {}),
        variants,
        ...(variantOptions.length > 0 ? { variantOptions } : {}),
        ...(warrantyInfo.trim() ? { warrantyInfo: warrantyInfo.trim().slice(0, 160) } : {}),
        ...(returnPolicy.trim() ? { returnPolicy: returnPolicy.trim().slice(0, 160) } : {}),
        ...(seoTitle.trim() ? { seoTitle: seoTitle.trim().slice(0, 140) } : {}),
        ...(seoDescription.trim() ? { seoDescription: seoDescription.trim().slice(0, 300) } : {}),
        featured,
        active,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'products', docId), payload);
        if (editing.stock !== parsedStock) {
          await recordStockHistory({
            productId: docId,
            productName: name.trim(),
            delta: parsedStock - editing.stock,
            newStock: parsedStock,
            reason: 'Edited in product form',
            actorEmail: user?.email || 'admin',
          });
        }
      } else {
        await setDoc(doc(db, 'products', docId), {
          ...payload,
          createdAt: serverTimestamp(),
        });
      }

      await recordAuditLog({
        actorUid: user?.uid || 'admin',
        actorEmail: user?.email || 'admin',
        action: editing ? 'PRODUCT_UPDATE' : 'PRODUCT_CREATE',
        target: docId,
        details: `${name.trim()} (${formatBDT(parsedPrice)})`,
      });

      await queryClient.invalidateQueries({ queryKey: ['products'] });
      pushToast('Product saved!', 'success');
      setModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `products/${docId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (product: Product) => {
    try {
      await deleteDoc(doc(db, 'products', product.id));
      await recordAuditLog({
        actorUid: user?.uid || 'admin',
        actorEmail: user?.email || 'admin',
        action: 'PRODUCT_DELETE',
        target: product.id,
        details: product.name,
      });
      await queryClient.invalidateQueries({ queryKey: ['products'] });
      pushToast('Product deleted', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${product.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Products</h1>
          <p className="text-xs text-slate-500">Manage variants, Bangla titles, SEO fields, CSV import/export, and Cloudflare media.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#081B33] hover:bg-slate-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
          <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-[#081B33] hover:bg-slate-50 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            <span>Import CSV</span>
            <input type="file" accept=".csv" onChange={(e) => void handleCsvImport(e)} className="hidden" />
          </label>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Product</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-500 uppercase">
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-4">Brand / Cat</th>
                <th className="py-3 px-4 text-right">Price</th>
                <th className="py-3 px-4 text-right">Stock</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {isLoading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">Loading products...</td>
                </tr>
              ) : (
                products.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-slate-100 shrink-0 border border-slate-200">
                          <FallbackImage src={p.images[0]} alt={p.name} className="w-full h-full object-cover" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-semibold text-[#081B33] line-clamp-1">{p.name}</p>
                          {p.nameBn && <p className="text-[11px] text-slate-500 line-clamp-1">{p.nameBn}</p>}
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 px-4 text-slate-600">
                      <p className="font-medium">{p.categoryName}</p>
                      {p.brand && <p className="text-[10px] text-slate-400">{p.brand}</p>}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      {p.salePrice ? (
                        <div>
                          <span className="font-semibold text-[#081B33]">{formatBDT(p.salePrice)}</span>
                          <span className="block text-[10px] text-slate-400 line-through">{formatBDT(p.price)}</span>
                        </div>
                      ) : (
                        <span className="font-semibold text-[#081B33]">{formatBDT(p.price)}</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                      <span className={p.stock <= 5 ? 'text-amber-600 font-semibold' : 'text-[#081B33]'}>{p.stock}</span>
                    </td>
                    <td className="py-2.5 px-4">
                      <span className={p.active ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                        {p.active ? 'Active' : 'Hidden'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          aria-label={`Edit ${p.name}`}
                          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#081B33] cursor-pointer"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicate(p)}
                          aria-label={`Duplicate ${p.name}`}
                          className="p-1.5 rounded-md text-slate-600 hover:bg-slate-100 hover:text-[#FF5500] cursor-pointer"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(p)}
                          aria-label={`Delete ${p.name}`}
                          className="p-1.5 rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl border border-slate-200 max-w-2xl w-full max-h-[90vh] overflow-y-auto p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-[#081B33]">
                {editing ? 'Edit Product' : 'Add New Product'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close modal" className="p-1 text-slate-400 hover:text-[#081B33]">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Product Name (English) *</label>
                  <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Product Name (Bangla)</label>
                  <input type="text" value={nameBn} onChange={(e) => setNameBn(e.target.value)} placeholder="বাংলা নাম" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Brand</label>
                  <input type="text" value={brand} onChange={(e) => setBrand(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Category *</label>
                  <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white">
                    {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Stock *</label>
                  <input type="number" min={0} required value={stock} onChange={(e) => setStock(e.target.value)} className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Regular Price (৳) *</label>
                  <input type="number" min={1} required value={price} onChange={(e) => setPrice(e.target.value)} className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Sale Price (৳)</label>
                  <input type="number" min={0} value={salePrice} onChange={(e) => setSalePrice(e.target.value)} className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-medium text-slate-700">Image URLs (Cloudflare CDN, 1 per line) *</label>
                  <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#FF5500] cursor-pointer hover:underline">
                    <Upload className="w-3 h-3" />
                    <span>Compress & Upload WebP</span>
                    <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
                  </label>
                </div>
                <textarea rows={2} required value={imagesText} onChange={(e) => setImagesText(e.target.value)} className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
                {uploadStatus && <p className="text-[11px] text-slate-600">{uploadStatus}</p>}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Variants (comma separated)</label>
                  <input type="text" value={variantsText} onChange={(e) => setVariantsText(e.target.value)} placeholder="M, L, XL" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Video URL (Optional)</label>
                  <input type="url" value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} placeholder="https://youtube.com/..." className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Variant Pricing &amp; Stock (`Name:Price:Stock`, 1 per line)</label>
                <textarea rows={2} value={variantOptionsText} onChange={(e) => setVariantOptionsText(e.target.value)} placeholder="Black:1890:12" className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input type="text" value={warrantyInfo} onChange={(e) => setWarrantyInfo(e.target.value)} placeholder="Warranty info" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                <input type="text" value={returnPolicy} onChange={(e) => setReturnPolicy(e.target.value)} placeholder="Return policy" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input type="text" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} placeholder="SEO Title (optional)" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
                <input type="text" value={seoDescription} onChange={(e) => setSeoDescription(e.target.value)} placeholder="SEO Description (optional)" className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Description</label>
                <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg" />
              </div>

              <div className="flex items-center gap-6 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} />
                  <span>Featured on Home</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                  <span>Active (Visible)</span>
                </label>
              </div>

              {error && <p className="text-xs text-red-600">{error}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700">Cancel</button>
                <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800]">
                  {saving ? 'Saving...' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
