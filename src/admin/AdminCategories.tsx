import { useState, type ChangeEvent, type FormEvent } from 'react';
import { Edit2, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { deleteDoc, doc, setDoc } from 'firebase/firestore';
import { useCategories } from '../hooks/useCatalog';
import { useStoreSettings } from '../hooks/useSettings';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { slugify } from '../lib/format';
import { deleteImageFromR2Worker, uploadImageToR2Worker } from '../lib/media';
import { useToastStore } from '../store/toastStore';
import type { Category } from '../types/store';
import { FallbackImage } from '../components/FallbackImage';

export default function AdminCategories() {
  const queryClient = useQueryClient();
  const { data: categories = [], isLoading } = useCategories(true);
  const { data: settings } = useStoreSettings();
  const pushToast = useToastStore((s) => s.push);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState('');
  const [image, setImage] = useState('');
  const [imageKey, setImageKey] = useState('');
  const [sortOrder, setSortOrder] = useState('1');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadNote, setUploadNote] = useState('');

  const openCreate = () => {
    setEditing(null);
    setName('');
    setImage('');
    setImageKey('');
    setSortOrder(String(categories.length + 1));
    setActive(true);
    setUploadNote('');
    setModalOpen(true);
  };

  const openEdit = (cat: Category) => {
    setEditing(cat);
    setName(cat.name);
    setImage(cat.image || '');
    setImageKey(cat.imageKey || '');
    setSortOrder(String(cat.sortOrder));
    setActive(cat.active);
    setUploadNote('');
    setModalOpen(true);
  };

  const handleThumbnailUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploading(true);
    setUploadNote('Compressing & uploading thumbnail to R2...');
    try {
      const previousKey = imageKey;
      const res = await uploadImageToR2Worker(file, {
        workerUrl: settings?.r2UploadWorkerUrl,
        cdnBase: settings?.cloudflareCdnBase,
        folder: 'categories',
        maxWidth: 600,
        quality: 0.85,
      });

      if (previousKey && previousKey !== res.imageKey) {
        void deleteImageFromR2Worker(previousKey, { workerUrl: settings?.r2UploadWorkerUrl });
      }

      setImage(res.imageUrl);
      setImageKey(res.imageKey || '');
      setUploadNote(
        res.source === 'r2'
          ? `Uploaded to R2 (${Math.round(res.compressedBytes / 1024)} KB) · ${res.imageKey}`
          : `Compressed local WebP (${Math.round(res.compressedBytes / 1024)} KB). Configure R2 Upload Worker URL for direct R2 hosting.`,
      );
    } catch (err) {
      setUploadNote(err instanceof Error ? err.message : 'Thumbnail upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleRemoveThumbnail = async () => {
    if (imageKey) {
      const res = await deleteImageFromR2Worker(imageKey, {
        workerUrl: settings?.r2UploadWorkerUrl,
      });
      if (res.deleted) {
        pushToast(`Deleted ${imageKey} from R2`, 'info');
      }
    }
    setImage('');
    setImageKey('');
    setUploadNote('');
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return;
    const id = editing?.id || `cat-${slugify(name)}-${Date.now().toString(36)}`;
    const slug = editing?.slug || slugify(name) || id;

    setSaving(true);
    try {
      await setDoc(doc(db, 'categories', id), {
        id,
        name: name.trim().slice(0, 80),
        slug: slug.slice(0, 80),
        image: image.trim().slice(0, 600),
        ...(imageKey.trim() ? { imageKey: imageKey.trim().slice(0, 240) } : {}),
        active,
        sortOrder: Math.max(0, Math.floor(Number(sortOrder) || 0)),
      });
      await queryClient.invalidateQueries({ queryKey: ['categories'] });
      pushToast('Category saved!', 'success');
      setModalOpen(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `categories/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (cat: Category) => {
    try {
      await deleteDoc(doc(db, 'categories', cat.id));
      if (cat.imageKey) {
        void deleteImageFromR2Worker(cat.imageKey, { workerUrl: settings?.r2UploadWorkerUrl });
      }
      await queryClient.invalidateQueries({ queryKey: ['categories'] });
      pushToast('Category deleted', 'info');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `categories/${cat.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-[#081B33]">Categories</h1>
          <p className="text-xs text-slate-500">Organize storefront navigation, shop filters, and R2 category thumbnails.</p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#FF5500] text-white text-xs sm:text-sm font-semibold hover:bg-[#E04800] cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Category</span>
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {isLoading ? (
          <p className="text-xs text-slate-500">Loading categories...</p>
        ) : (
          categories.map((cat) => (
            <div key={cat.id} className="bg-white border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0">
                  <FallbackImage src={cat.image} alt={cat.name} className="w-full h-full object-cover" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#081B33] truncate">{cat.name}</p>
                  <p className="text-[11px] text-slate-500">
                    Order #{cat.sortOrder} · {cat.active ? 'Active' : 'Hidden'}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(cat)}
                  aria-label={`Edit ${cat.name}`}
                  className="p-1.5 text-slate-500 hover:text-[#081B33] cursor-pointer"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void handleDelete(cat)}
                  aria-label={`Delete ${cat.name}`}
                  className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50" role="dialog" aria-modal="true">
          <div className="bg-white rounded-xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-[#081B33]">
                {editing ? 'Edit Category' : 'Add Category'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close modal" className="p-1 text-slate-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-xs font-medium text-slate-700">Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-medium text-slate-700">Category Thumbnail</label>
                  <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#081B33] text-white text-[11px] font-semibold hover:bg-[#102A4C] cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-[#FF5500]" />
                    <span>{uploading ? 'Uploading...' : 'Upload Image to R2'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploading}
                      onChange={handleThumbnailUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {image && (
                  <div className="flex items-center gap-3 p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                    <div className="relative w-14 h-14 rounded-lg overflow-hidden bg-white border border-slate-200 shrink-0">
                      <FallbackImage src={image} alt="Category thumbnail preview" className="w-full h-full object-cover" />
                      {imageKey && (
                        <span className="absolute bottom-0.5 left-0.5 px-1 rounded bg-[#081B33]/85 text-[9px] font-bold text-white">
                          R2
                        </span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[11px] font-mono text-slate-600 truncate">{image}</p>
                      <button
                        type="button"
                        onClick={() => void handleRemoveThumbnail()}
                        className="mt-1 text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
                      >
                        Remove thumbnail
                      </button>
                    </div>
                  </div>
                )}

                <input
                  type="text"
                  value={image}
                  onChange={(e) => {
                    setImage(e.target.value);
                    if (!e.target.value.trim()) setImageKey('');
                  }}
                  placeholder="Or paste image URL (auto-filled on R2 upload)"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
                {uploadNote && <p className="text-[11px] text-slate-600">{uploadNote}</p>}
              </div>

              <div className="grid grid-cols-2 gap-3 items-center">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">Sort Order</label>
                  <input
                    type="number"
                    min={0}
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs pt-5 cursor-pointer">
                  <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
                  <span>Active</span>
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs">
                  Cancel
                </button>
                <button type="submit" disabled={saving || uploading} className="px-4 py-2 rounded-lg bg-[#FF5500] text-white text-xs font-semibold">
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
