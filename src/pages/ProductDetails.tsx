import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  Bell,
  Camera,
  Check,
  Heart,
  HelpCircle,
  Lock,
  MessageSquarePlus,
  Minus,
  PlayCircle,
  Plus,
  RotateCcw,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Star,
  Truck,
  X,
  ZoomIn,
} from 'lucide-react';
import { useProductByIdOrSlug, useProducts } from '../hooks/useCatalog';
import { useStoreSettings } from '../hooks/useSettings';
import { useAuth } from '../hooks/useAuth';
import { useMyOrders } from '../hooks/useOrders';
import { createVerifiedReview, useProductReviews } from '../hooks/useReviews';
import { useProductQuestions } from '../hooks/useStoreExtras';
import { calculateDeliveryCharge, calculateReviewSummary, findEligibleOrderForProduct } from '../lib/reviews-bridge';
import { getDiscountPercent, getEffectivePrice } from '../lib/pricing';
import { sanitizeRichDescriptionHtml, stripHtmlToText } from '../lib/sanitizeHtml';
import { uploadReviewImageToImgBB } from '../lib/media';
import { db } from '../lib/firebase';
import { BD_DISTRICTS, formatBDT, formatNumberLocale } from '../lib/format';
import { useCartStore } from '../store/cartStore';
import { useUiStore } from '../store/uiStore';
import { useToastStore } from '../store/toastStore';
import { FallbackImage } from '../components/FallbackImage';
import { ProductCard } from '../components/ProductCard';
import { SeoHead } from '../components/SeoHead';

export default function ProductDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { user, profile, authReady } = useAuth();
  const { data: product, isLoading } = useProductByIdOrSlug(id);
  const { data: allProducts = [] } = useProducts(false);
  const { data: settings } = useStoreSettings();
  const { data: reviews = [], isLoading: reviewsLoading } = useProductReviews(product?.id);
  const { data: questions = [] } = useProductQuestions(product?.id);
  const { data: myOrders = [], isLoading: ordersLoading } = useMyOrders(user?.uid, authReady);

  const addItem = useCartStore((s) => s.addItem);
  const { language, bnNumbers, wishlistIds, recentlyViewedIds, toggleWishlist, trackViewedProduct } = useUiStore();
  const pushToast = useToastStore((s) => s.push);

  const [selectedImage, setSelectedImage] = useState(0);
  const [selectedVariant, setSelectedVariant] = useState<string | undefined>(undefined);
  const [quantity, setQuantity] = useState(1);
  const [deliveryDistrict, setDeliveryDistrict] = useState('Dhaka');
  const [zoomOpen, setZoomOpen] = useState(false);

  // Review state
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [reviewImages, setReviewImages] = useState<string[]>([]);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState(false);

  // Q&A state
  const [questionText, setQuestionText] = useState('');
  const [submittingQuestion, setSubmittingQuestion] = useState(false);

  // Back-in-stock alert state
  const [alertEmail, setAlertEmail] = useState('');
  const [submittingAlert, setSubmittingAlert] = useState(false);
  const [alertSaved, setAlertSaved] = useState(false);

  useEffect(() => {
    if (user?.email && !alertEmail) {
      setAlertEmail(user.email);
    }
  }, [user?.email, alertEmail]);

  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    setSelectedImage(0);
    setQuantity(1);
    setSelectedVariant(product?.variants?.[0]);
    setReviewError('');
    setReviewSuccess(false);
    setAlertSaved(false);
    if (product?.id) {
      trackViewedProduct(product.id);
    }
  }, [product?.id]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setZoomOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomOpen]);

  const activeVariantObj = useMemo(() => {
    if (!product?.variantOptions || !selectedVariant) return null;
    return product.variantOptions.find((v) => v.name === selectedVariant) || null;
  }, [product, selectedVariant]);

  const activeGallery = useMemo(() => {
    if (!product) return [];
    const base = [...product.images];
    if (activeVariantObj?.image && !base.includes(activeVariantObj.image)) {
      base.unshift(activeVariantObj.image);
    }
    return base;
  }, [product, activeVariantObj]);

  if (isLoading) {
    return (
      <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 py-10 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-7 aspect-[4/3] bg-[#F5F4F0] animate-pulse" />
        <div className="lg:col-span-5 space-y-4">
          <div className="h-9 w-2/3 bg-[#F5F4F0] animate-pulse" />
          <div className="h-6 w-1/3 bg-[#F5F4F0] animate-pulse" />
          <div className="h-32 bg-[#F5F4F0] animate-pulse" />
        </div>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-[#081B33]">Product Not Found</h1>
        <p className="text-xs text-slate-500">This item may have been removed or is temporarily unavailable.</p>
        <Link
          to="/shop"
          className="inline-flex items-center justify-center h-10 px-5 rounded-lg bg-[#081B33] text-white text-xs font-semibold"
        >
          Back to Shop
        </Link>
      </div>
    );
  }

  const effectiveBasePrice = activeVariantObj?.price ?? product.price;
  const effectiveSalePrice = activeVariantObj?.salePrice !== undefined ? activeVariantObj.salePrice : product.salePrice;
  const effectiveStock = activeVariantObj?.stock !== undefined ? activeVariantObj.stock : product.stock;
  const effectivePrice = getEffectivePrice({ price: effectiveBasePrice, salePrice: effectiveSalePrice });
  const discountPct = getDiscountPercent({ price: effectiveBasePrice, salePrice: effectiveSalePrice });
  const isOutOfStock = effectiveStock <= 0;

  const activeImage = activeGallery[selectedImage] || activeGallery[0];
  const related = allProducts.filter((p) => p.id !== product.id && p.categoryId === product.categoryId).slice(0, 4);
  const recentlyViewed = recentlyViewedIds
    .filter((vid) => vid !== product.id)
    .map((vid) => allProducts.find((p) => p.id === vid))
    .filter((p): p is NonNullable<typeof p> => Boolean(p))
    .slice(0, 4);

  const reviewSummary = calculateReviewSummary(reviews);
  const displayReviewCount = reviewSummary.totalReviews > 0 ? reviewSummary.totalReviews : (product.ratingCount || 0);
  const displayRating =
    reviewSummary.totalReviews > 0
      ? reviewSummary.averageRating
      : (product.ratingCount ?? 0) > 0
        ? (product.ratingAvg ?? 0)
        : 0;
  const eligibleOrder = user ? findEligibleOrderForProduct(myOrders, product.id) : null;
  const alreadyReviewed = Boolean(user && reviews.some((r) => r.uid === user.uid));
  const wishlisted = wishlistIds.includes(product.id);

  const estimatedDeliveryFee = calculateDeliveryCharge(effectivePrice * quantity, deliveryDistrict, {
    dhakaDeliveryCharge: settings?.dhakaDeliveryCharge ?? 60,
    outsideDhakaDeliveryCharge: settings?.outsideDhakaDeliveryCharge ?? 120,
    freeDeliveryThreshold: settings?.freeDeliveryThreshold ?? 3500,
    districtCharges: settings?.districtCharges,
  });
  const estimatedEta = deliveryDistrict === 'Dhaka' ? 'Tomorrow – 48 hours' : '2 – 4 business days';

  const handleAdd = () => {
    if (isOutOfStock) return;
    addItem(product, quantity, selectedVariant, {
      price: effectiveBasePrice,
      salePrice: effectiveSalePrice,
      stock: effectiveStock,
      image: activeImage,
    });
    pushToast(`Added ${quantity} × ${product.name} to bag`, 'success');
  };

  const handleBuyNow = () => {
    if (isOutOfStock) return;
    addItem(product, quantity, selectedVariant, {
      price: effectiveBasePrice,
      salePrice: effectiveSalePrice,
      stock: effectiveStock,
      image: activeImage,
    });
    navigate('/checkout');
  };

  const handleShare = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: product.name, url: shareUrl });
      } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(shareUrl);
        pushToast('Product link copied to clipboard', 'success');
      }
    } catch {
      // user cancelled share sheet
    }
  };

  const handleReviewPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;
    if (reviewImages.length >= 3) {
      setReviewError('You can attach up to 3 photos per review.');
      return;
    }

    setReviewError('');
    setUploadingPhoto(true);
    try {
      const uploaded = await uploadReviewImageToImgBB(file, {
        maxWidth: 420,
        quality: 0.72,
      });
      setReviewImages((prev) => [...prev, uploaded.url].slice(0, 3));
      pushToast(
        uploaded.source === 'imgbb'
          ? 'Review photo uploaded via ImgBB.'
          : 'Review photo attached (WebP compressed).',
        'success',
      );
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Failed to attach review photo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleSubmitReview = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !eligibleOrder) return;
    if (comment.trim().length < 5) {
      setReviewError('Please write at least 5 characters in your review.');
      return;
    }

    setReviewError('');
    setSubmittingReview(true);
    try {
      await createVerifiedReview({
        productId: product.id,
        uid: user.uid,
        userName: profile?.name || user.displayName || 'Verified Buyer',
        orderId: eligibleOrder.id,
        rating,
        comment,
        images: reviewImages,
      });
      await queryClient.invalidateQueries({ queryKey: ['product-reviews', product.id] });
      setComment('');
      setReviewImages([]);
      setReviewSuccess(true);
      pushToast('Review published', 'success');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Could not publish your review.');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleAskQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      pushToast('Please sign in to ask a question', 'info');
      return;
    }
    if (questionText.trim().length < 4) {
      pushToast('Question must be at least 4 characters', 'error');
      return;
    }
    setSubmittingQuestion(true);
    try {
      const qId = `q-${Date.now().toString(36)}`;
      await setDoc(doc(db, 'productQuestions', qId), {
        productId: product.id,
        uid: user.uid,
        userName: profile?.name || user.displayName || 'Shopper',
        question: questionText.trim().slice(0, 500),
        createdAt: serverTimestamp(),
      });
      setQuestionText('');
      await queryClient.invalidateQueries({ queryKey: ['product-questions', product.id] });
      pushToast('Question submitted to seller', 'success');
    } catch {
      pushToast('Could not submit question right now', 'error');
    } finally {
      setSubmittingQuestion(false);
    }
  };

  const handleSubscribeRestock = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = alertEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      pushToast('Please enter a valid email address.', 'error');
      return;
    }
    setSubmittingAlert(true);
    try {
      const alertId = `stk-${product.id.slice(0, 12)}-${Date.now().toString(36)}`;
      await setDoc(doc(db, 'stockAlerts', alertId), {
        productId: product.id,
        productName: product.name.slice(0, 160),
        productSlug: product.slug.slice(0, 160),
        ...(selectedVariant ? { variant: selectedVariant.slice(0, 80) } : {}),
        email: cleaned.slice(0, 150),
        status: 'pending',
        createdAt: serverTimestamp(),
      });
      setAlertSaved(true);
      pushToast('You will be emailed as soon as this item is back in stock!', 'success');
    } catch {
      pushToast('Could not save restock alert right now.', 'error');
    } finally {
      setSubmittingAlert(false);
    }
  };

  const plainDescription = stripHtmlToText(product.description);
  const sanitizedDescriptionHtml = sanitizeRichDescriptionHtml(product.description);

  const productSchema = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: plainDescription,
    brand: { '@type': 'Brand', name: product.brand || 'RODROW' },
    offers: {
      '@type': 'Offer',
      priceCurrency: 'BDT',
      price: effectivePrice,
      availability: isOutOfStock ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
    },
    ...(displayReviewCount > 0
      ? {
          aggregateRating: {
            '@type': 'AggregateRating',
            ratingValue: displayRating,
            reviewCount: displayReviewCount,
          },
        }
      : {}),
  };

  return (
    <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-10 py-6 sm:py-10 pb-28 lg:pb-20 space-y-14">
      <SeoHead
        title={product.seoTitle || `${product.name} – RODROW Bangladesh`}
        description={product.seoDescription || plainDescription.slice(0, 155)}
        canonicalPath={`/product/${product.slug}`}
        jsonLd={productSchema}
      />

      <div>
        <div className="flex items-center justify-between mb-6 pb-4 border-b border-[#E8E5DF]">
          <Link
            to="/shop"
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#0B0F17]/65 hover:text-[#0B0F17] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Shop</span>
          </Link>

          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => {
                const added = toggleWishlist(product.id);
                pushToast(added ? 'Saved to wishlist' : 'Removed from wishlist', 'info');
              }}
              aria-label="Toggle wishlist"
              className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0B0F17]/75 hover:text-[#FF4500] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Heart className={`w-4 h-4 ${wishlisted ? 'fill-[#FF4500] text-[#FF4500]' : ''}`} />
              <span className="hidden sm:inline">{wishlisted ? 'Saved' : 'Save'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleShare()}
              aria-label="Share product"
              className="text-xs font-semibold uppercase tracking-[0.08em] text-[#0B0F17]/75 hover:text-[#FF4500] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Share2 className="w-4 h-4" />
              <span className="hidden sm:inline">Share</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-14 items-start">
          {/* Gallery with Swipe + Zoom */}
          <div className="lg:col-span-7 space-y-3 lg:sticky lg:top-28">
            <div
              className="aspect-square sm:aspect-[4/3] overflow-hidden bg-[#F5F4F0] relative group cursor-zoom-in"
              onClick={() => setZoomOpen(true)}
              onTouchStart={(e) => {
                touchStartX.current = e.touches[0]?.clientX ?? null;
              }}
              onTouchEnd={(e) => {
                if (touchStartX.current === null || activeGallery.length <= 1) return;
                const diff = e.changedTouches[0]?.clientX - touchStartX.current;
                if (diff > 40) setSelectedImage((i) => (i - 1 + activeGallery.length) % activeGallery.length);
                if (diff < -40) setSelectedImage((i) => (i + 1) % activeGallery.length);
                touchStartX.current = null;
              }}
            >
              <FallbackImage
                src={activeImage}
                alt={product.name}
                loading="eager"
                className="w-full h-full object-cover"
              />
              {discountPct > 0 && (
                <span className="absolute top-4 left-4 bg-[#FF4500] text-white text-[11px] font-bold uppercase tracking-[0.08em] px-2.5 py-1 tabular-nums">
                  -{discountPct}%
                </span>
              )}
              <span className="absolute bottom-4 right-4 w-9 h-9 bg-[#0B0F17]/75 text-white flex items-center justify-center">
                <ZoomIn className="w-4 h-4" />
              </span>
            </div>

            <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-1">
              {activeGallery.map((img, idx) => (
                <button
                  key={`${img}-${idx}`}
                  type="button"
                  onClick={() => setSelectedImage(idx)}
                  aria-label={`View image ${idx + 1}`}
                  className={`w-20 h-20 overflow-hidden bg-[#F5F4F0] border-2 shrink-0 cursor-pointer transition-opacity ${
                    selectedImage === idx ? 'border-[#0B0F17] opacity-100' : 'border-transparent opacity-60 hover:opacity-100'
                  }`}
                >
                  <FallbackImage src={img} alt={`${product.name} thumbnail ${idx + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
              {product.videoUrl && (
                <a
                  href={product.videoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-20 h-20 bg-[#0B0F17] text-white flex flex-col items-center justify-center gap-1 text-[10px] font-semibold uppercase tracking-wider shrink-0"
                >
                  <PlayCircle className="w-5 h-5 text-[#FF4500]" />
                  <span>Video</span>
                </a>
              )}
            </div>
          </div>

          {/* Contiguous Purchase & Delivery Module */}
          <div className="lg:col-span-5 space-y-6">
            <div className="space-y-6">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-[0.14em]">
                  <span className="font-bold text-[#0B0F17]/50">
                    {product.brand || 'RODROW'} · {product.categoryName}
                  </span>
                  <span
                    className={
                      isOutOfStock
                        ? 'text-red-600 font-bold'
                        : effectiveStock <= 5
                          ? 'text-amber-600 font-bold'
                          : 'text-emerald-700 font-semibold'
                    }
                  >
                    {isOutOfStock
                      ? 'Out of Stock'
                      : effectiveStock <= 5
                        ? `Only ${effectiveStock} left`
                        : `In Stock (${effectiveStock})`}
                  </span>
                </div>

                <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-[-0.025em] text-[#0B0F17] leading-[1.08]">
                  {language === 'bn' && product.nameBn ? product.nameBn : product.name}
                </h1>

                <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                  <a href="#reviews" className="inline-flex items-center gap-1 font-medium text-[#0B0F17] hover:text-[#FF4500]">
                    <Star className={`w-3.5 h-3.5 ${displayReviewCount > 0 ? 'fill-[#FF4500] text-[#FF4500]' : 'text-slate-300'}`} />
                    {displayReviewCount > 0 ? (
                      <>
                        <span className="font-bold tabular-nums">{displayRating.toFixed(1)}</span>
                        <span className="text-[#0B0F17]/55 tabular-nums">({displayReviewCount} reviews)</span>
                      </>
                    ) : (
                      <span className="text-[#0B0F17]/55">New arrival</span>
                    )}
                  </a>
                  <span className="text-[#E8E5DF]">|</span>
                  <a href="#qa" className="text-[#0B0F17]/60 hover:text-[#0B0F17]">
                    {questions.length} Q&amp;A
                  </a>
                  {typeof product.soldCount === 'number' && product.soldCount > 0 && (
                    <>
                      <span className="text-[#E8E5DF]">|</span>
                      <span className="text-[#0B0F17]/65 tabular-nums">{product.soldCount} sold</span>
                    </>
                  )}
                </div>
              </div>

              <div className="flex items-baseline gap-3 pb-5 border-b border-[#E8E5DF]">
                <span className="font-display text-3xl sm:text-4xl font-bold tabular-nums text-[#0B0F17]">
                  {formatBDT(effectivePrice, bnNumbers)}
                </span>
                {discountPct > 0 && (
                  <>
                    <span className="text-sm font-mono tabular-nums text-slate-400 line-through">
                      {formatBDT(effectiveBasePrice, bnNumbers)}
                    </span>
                    <span className="text-xs font-bold text-[#081B33] bg-orange-50 px-2 py-0.5 rounded">
                      Save {discountPct}%
                    </span>
                  </>
                )}
              </div>

              {product.variants && product.variants.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#081B33]">
                    Select Option: <span className="text-[#FF5500]">{selectedVariant}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {product.variants.map((variant) => {
                      const active = selectedVariant === variant;
                      return (
                        <button
                          key={variant}
                          type="button"
                          onClick={() => setSelectedVariant(variant)}
                          className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'border-[#081B33] bg-[#081B33] text-white'
                              : 'border-slate-300 bg-white text-[#081B33] hover:border-slate-400'
                          }`}
                        >
                          {active && <Check className="w-3 h-3 text-[#FF5500]" />}
                          <span>{variant}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2.5">
                <div className="inline-flex items-center border border-[#E8E5DF] h-12">
                  <button
                    type="button"
                    disabled={quantity <= 1}
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    className="w-11 h-12 flex items-center justify-center text-[#0B0F17] hover:bg-[#F5F4F0] disabled:opacity-40 cursor-pointer"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-3 text-xs font-mono tabular-nums font-bold text-[#0B0F17]">
                    {formatNumberLocale(quantity, bnNumbers)}
                  </span>
                  <button
                    type="button"
                    disabled={isOutOfStock || quantity >= effectiveStock}
                    onClick={() => setQuantity((q) => Math.min(effectiveStock, q + 1))}
                    aria-label="Increase quantity"
                    className="w-11 h-12 flex items-center justify-center text-[#0B0F17] hover:bg-[#F5F4F0] disabled:opacity-40 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <button
                  type="button"
                  disabled={isOutOfStock}
                  onClick={handleAdd}
                  className="flex-1 h-12 inline-flex items-center justify-center gap-2 px-4 bg-[#0B0F17] text-white text-xs font-bold uppercase tracking-[0.12em] hover:bg-[#1E2638] disabled:bg-slate-200 disabled:text-slate-400 transition-colors cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>{isOutOfStock ? 'Out of Stock' : 'Add to Bag'}</span>
                </button>

                <button
                  type="button"
                  disabled={isOutOfStock}
                  onClick={handleBuyNow}
                  className="flex-1 h-12 inline-flex items-center justify-center px-4 bg-[#FF4500] text-white text-xs font-bold uppercase tracking-[0.12em] hover:bg-[#DC3B00] disabled:bg-slate-200 disabled:text-slate-400 transition-colors cursor-pointer"
                >
                  Buy Now
                </button>
              </div>

              {isOutOfStock && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#081B33]">
                    <Bell className="w-4 h-4 text-[#FF5500]" />
                    <span>Notify Me When Back in Stock</span>
                  </div>
                  {alertSaved ? (
                    <p className="text-xs text-emerald-700 font-medium flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5" />
                      <span>Alert saved! We&apos;ll email you when {product.name} restocks.</span>
                    </p>
                  ) : (
                    <form onSubmit={handleSubscribeRestock} className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="email"
                        required
                        value={alertEmail}
                        onChange={(e) => setAlertEmail(e.target.value)}
                        placeholder="Enter your email address"
                        aria-label="Email for restock alert"
                        className="flex-1 h-9 px-3 text-xs border border-amber-300 rounded-lg bg-white focus:outline-none focus:border-[#FF5500]"
                      />
                      <button
                        type="submit"
                        disabled={submittingAlert}
                        className="h-9 px-4 rounded-lg bg-[#081B33] text-white text-xs font-semibold hover:bg-[#102A4C] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                      >
                        {submittingAlert ? 'Saving...' : 'Notify Me'}
                      </button>
                    </form>
                  )}
                </div>
              )}

              {plainDescription && (
                <div className="pt-2 border-t border-slate-100 space-y-1">
                  <p className="text-xs sm:text-[13px] text-slate-700 leading-relaxed line-clamp-3">
                    {plainDescription}
                  </p>
                  <a
                    href="#description"
                    className="inline-block text-[11px] font-semibold text-[#FF5500] hover:underline"
                  >
                    Read full description ↓
                  </a>
                </div>
              )}
            </div>

            {/* District Delivery Estimate & Warranty Strip */}
            <div className="bg-[#F5F4F0] p-5 space-y-3.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold uppercase tracking-[0.12em] text-[#0B0F17] flex items-center gap-2 text-[11px]">
                  <Truck className="w-4 h-4 text-[#FF4500]" /> Delivery Options
                </span>
                <select
                  aria-label="Check delivery charge by district"
                  value={deliveryDistrict}
                  onChange={(e) => setDeliveryDistrict(e.target.value)}
                  className="h-9 px-3 border border-[#D9D5CD] text-xs font-medium bg-white"
                >
                  {BD_DISTRICTS.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between border-t border-[#E8E5DF] pt-3">
                <div>
                  <p className="font-semibold text-[#0B0F17]">Standard Delivery ({deliveryDistrict})</p>
                  <p className="text-[11px] text-[#0B0F17]/55">Est. arrival: {estimatedEta}</p>
                </div>
                <span className="font-mono font-bold text-[#0B0F17]">
                  {estimatedDeliveryFee === 0 ? 'Free' : formatBDT(estimatedDeliveryFee, bnNumbers)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-[#E8E5DF] text-[11px] text-[#0B0F17]/70">
                <div className="flex items-start gap-2">
                  <RotateCcw className="w-3.5 h-3.5 text-[#FF4500] shrink-0 mt-0.5" />
                  <span>{product.returnPolicy || '7-day easy replacement & return'}</span>
                </div>
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#FF4500] shrink-0 mt-0.5" />
                  <span>{product.warrantyInfo || '100% Authentic · Quality Checked'}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Full-Width Rich Product Description */}
      {sanitizedDescriptionHtml && (
        <section id="description" className="scroll-mt-24 pt-5 border-t border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base sm:text-lg font-bold text-[#081B33]">Product Description &amp; Details</h2>
          </div>
          <div
            className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-6 rich-description text-sm text-[#081B33] leading-relaxed overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: sanitizedDescriptionHtml }}
          />
        </section>
      )}

      {/* Verified Buyer Reviews */}
      <section id="reviews" className="scroll-mt-24 pt-5 border-t border-slate-200 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base sm:text-lg font-bold text-[#081B33]">Verified Buyer Reviews</h2>
            <p className="text-xs text-slate-500">
              {reviewSummary.totalReviews > 0
                ? `${reviewSummary.averageRating}/5 average from ${reviewSummary.totalReviews} verified order${reviewSummary.totalReviews === 1 ? '' : 's'}`
                : 'Only customers who ordered this item can post a review & photos.'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5">
            <h3 className="text-sm font-bold text-[#081B33]">Write a Review</h3>
            {!user ? (
              <div className="space-y-3 text-xs text-slate-600">
                <p className="flex items-start gap-2">
                  <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <span>Sign in to verify your purchase. Only buyers of this product can submit a review.</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  <Link
                    to="/login"
                    className="inline-flex items-center h-9 px-4 rounded-lg bg-[#081B33] text-white text-xs font-semibold"
                  >
                    Sign In with Email
                  </Link>
                </div>
              </div>
            ) : ordersLoading ? (
              <p className="text-xs text-slate-500">Verifying your purchase history...</p>
            ) : alreadyReviewed || reviewSuccess ? (
              <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                Thank you. Your verified review has been published.
              </div>
            ) : !eligibleOrder ? (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
                <p className="font-semibold text-[#081B33] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#FF5500]" /> Verified Purchase Required
                </p>
                <p>You can only review products you have ordered with this account.</p>
              </div>
            ) : (
              <form onSubmit={handleSubmitReview} className="space-y-3">
                <p className="text-[11px] text-emerald-700 font-medium">
                  Verified order ({eligibleOrder.orderNumber})
                </p>
                <div className="flex items-center gap-1">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setRating(n)}
                      aria-label={`Rate ${n} stars`}
                      className="w-9 h-9 flex items-center justify-center rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <Star className={`w-5 h-5 ${n <= rating ? 'fill-[#FF5500] text-[#FF5500]' : 'text-slate-300'}`} />
                    </button>
                  ))}
                </div>
                <textarea
                  rows={3}
                  required
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  placeholder="Share build quality, sizing, delivery speed..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:border-[#FF5500]"
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] text-slate-500">Customer Photos (max 3)</span>
                  <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-[#081B33] hover:bg-slate-50 cursor-pointer">
                    <Camera className="w-3.5 h-3.5 text-[#FF5500]" />
                    <span>{uploadingPhoto ? 'Uploading...' : 'Add Photo'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingPhoto || reviewImages.length >= 3}
                      onChange={handleReviewPhotoUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                {reviewImages.length > 0 && (
                  <div className="flex items-center gap-2 flex-wrap">
                    {reviewImages.map((imgUrl, idx) => (
                      <div key={`${imgUrl}-${idx}`} className="relative w-14 h-14 rounded-lg overflow-hidden border border-slate-200">
                        <FallbackImage src={imgUrl} alt={`Review photo ${idx + 1}`} className="w-full h-full object-cover" />
                        <button
                          type="button"
                          onClick={() => setReviewImages((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label="Remove photo"
                          className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-black/70 text-white flex items-center justify-center"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {reviewError && <p className="text-xs text-red-600">{reviewError}</p>}

                <button
                  type="submit"
                  disabled={submittingReview || uploadingPhoto}
                  className="w-full h-10 rounded-lg bg-[#FF5500] text-white text-xs font-semibold hover:bg-[#E04800] disabled:opacity-50 cursor-pointer"
                >
                  {submittingReview ? 'Submitting...' : 'Submit Verified Review'}
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-7 space-y-3">
            {reviewsLoading ? (
              <div className="h-24 rounded-xl bg-slate-200/70 animate-pulse" />
            ) : reviews.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-xs text-slate-500">
                No verified buyer reviews yet for this product.
              </div>
            ) : (
              reviews.map((rev) => (
                <article key={rev.id} className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-[#081B33]">{rev.userName}</span>
                        <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                          <Check className="w-2.5 h-2.5" /> Verified Buyer
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-400">
                        {new Date(rev.createdAt).toLocaleDateString('en-BD')}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`w-3.5 h-3.5 ${star <= rev.rating ? 'fill-[#FF5500] text-[#FF5500]' : 'text-slate-200'}`}
                        />
                      ))}
                    </div>
                  </div>
                  <p className="text-xs text-slate-700 leading-relaxed">{rev.comment}</p>
                  {rev.images && rev.images.length > 0 && (
                    <div className="flex items-center gap-2 flex-wrap pt-1">
                      {rev.images.map((imgUrl, idx) => (
                        <a key={`${imgUrl}-${idx}`} href={imgUrl} target="_blank" rel="noreferrer" className="w-16 h-16 rounded-lg overflow-hidden border border-slate-200">
                          <FallbackImage src={imgUrl} alt={`Customer photo ${idx + 1}`} className="w-full h-full object-cover" />
                        </a>
                      ))}
                    </div>
                  )}
                  {rev.adminReply && (
                    <div className="bg-slate-50 border-l-2 border-[#FF5500] px-3 py-2 text-[11px] text-slate-700">
                      <strong className="text-[#081B33]">Seller Reply:</strong> {rev.adminReply}
                    </div>
                  )}
                </article>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Customer Q&A Section */}
      <section id="qa" className="scroll-mt-24 pt-5 border-t border-slate-200 space-y-3.5">
        <div className="flex items-center gap-2">
          <HelpCircle className="w-4 h-4 text-[#FF5500]" />
          <h2 className="text-base sm:text-lg font-bold text-[#081B33]">Questions &amp; Answers ({questions.length})</h2>
        </div>

        <form onSubmit={handleAskQuestion} className="flex gap-2">
          <input
            type="text"
            value={questionText}
            onChange={(e) => setQuestionText(e.target.value)}
            placeholder={user ? 'Ask a question about sizing, compatibility, or delivery...' : 'Sign in to ask the seller a question'}
            className="flex-1 h-10 px-3 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#FF5500]"
          />
          <button
            type="submit"
            disabled={submittingQuestion || !user}
            className="h-10 px-4 rounded-lg bg-[#081B33] text-white text-xs font-semibold hover:bg-[#102A4C] disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>Ask</span>
          </button>
        </form>

        <div className="space-y-2.5">
          {questions.length === 0 ? (
            <p className="text-xs text-slate-500">No questions asked yet for this item.</p>
          ) : (
            questions.map((q) => (
              <div key={q.id} className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
                <div className="flex items-start gap-2">
                  <span className="font-bold text-[#FF5500]">Q:</span>
                  <div className="flex-1">
                    <p className="font-semibold text-[#081B33]">{q.question}</p>
                    <p className="text-[10px] text-slate-400">Asked by {q.userName}</p>
                  </div>
                </div>
                {q.answer ? (
                  <div className="flex items-start gap-2 bg-slate-50 rounded-lg p-2.5">
                    <span className="font-bold text-emerald-700">A:</span>
                    <div className="flex-1">
                      <p className="text-slate-700">{q.answer}</p>
                      <p className="text-[10px] text-slate-400 mt-0.5">{q.answeredBy || 'RODROW Official Store'}</p>
                    </div>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 pl-5">Awaiting seller reply...</p>
                )}
              </div>
            ))
          )}
        </div>
      </section>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="space-y-3 pt-5 border-t border-slate-200">
          <h2 className="text-base font-bold text-[#081B33]">Related Products</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed */}
      {recentlyViewed.length > 0 && (
        <section className="space-y-3 pt-5 border-t border-slate-200">
          <h2 className="text-base font-bold text-[#081B33]">Recently Viewed</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            {recentlyViewed.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}

      {/* Mobile Sticky Bottom Buy Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 px-3 pt-2 pb-2 safe-bottom flex items-center justify-between gap-2.5">
        <div>
          <p className="text-[10px] text-slate-500">Total</p>
          <p className="text-sm font-bold font-mono tabular-nums text-[#FF5500]">
            {formatBDT(effectivePrice * quantity, bnNumbers)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isOutOfStock}
            onClick={handleAdd}
            className="h-10 px-3.5 rounded-lg bg-[#081B33] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            Add to Bag
          </button>
          <button
            type="button"
            disabled={isOutOfStock}
            onClick={handleBuyNow}
            className="h-10 px-4 rounded-lg bg-[#FF5500] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            Buy Now
          </button>
        </div>
      </div>

      {/* Image Zoom Lightbox Modal */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomOpen(false)}
        >
          <button
            type="button"
            onClick={() => setZoomOpen(false)}
            aria-label="Close zoom preview"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={activeImage}
            alt={product.name}
            className="max-h-[85vh] max-w-full rounded-xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
