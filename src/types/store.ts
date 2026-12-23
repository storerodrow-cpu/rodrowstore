export type PaymentMethodId = 'bkash' | 'nagad' | 'rocket' | 'upay' | 'cod';
export type PaymentStatus = 'pending' | 'verified' | 'failed' | 'cod_due' | 'refunded';
export type OrderStatus =
  | 'pending'
  | 'on_hold'
  | 'confirmed'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled';

export type CourierProvider = 'Pathao' | 'Steadfast' | 'RedX' | 'Own Rider';
export type AdminRole = 'super_admin' | 'manager' | 'staff' | 'admin';

export interface ProductVariantOption {
  name: string;
  price?: number | null;
  salePrice?: number | null;
  stock?: number;
  image?: string;
}

export interface ProductImageMedia {
  imageUrl: string;
  imageKey?: string;
}

export interface Product {
  id: string;
  name: string;
  nameBn?: string;
  slug: string;
  description: string;
  categoryId: string;
  categoryName: string;
  brand?: string;
  price: number;
  salePrice?: number | null;
  stock: number;
  images: string[];
  imageMedia?: ProductImageMedia[];
  videoUrl?: string;
  variants?: string[];
  variantOptions?: ProductVariantOption[];
  ratingAvg?: number;
  ratingCount?: number;
  soldCount?: number;
  warrantyInfo?: string;
  returnPolicy?: string;
  seoTitle?: string;
  seoDescription?: string;
  isFlashSale?: boolean;
  flashSaleEndsAt?: string;
  featured: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Category {
  id: string;
  name: string;
  nameBn?: string;
  slug: string;
  image?: string;
  imageKey?: string;
  active: boolean;
  sortOrder: number;
}

export interface CartItem {
  productId: string;
  name: string;
  slug: string;
  image: string;
  price: number;
  salePrice?: number | null;
  variant?: string;
  quantity: number;
  stock: number;
  selected?: boolean;
}

export interface OrderItem {
  productId: string;
  name: string;
  image: string;
  variant?: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface Order {
  id: string;
  orderNumber: string;
  uid: string;
  customerName: string;
  phone: string;
  address: string;
  division?: string;
  district: string;
  upazila?: string;
  area?: string;
  pathaoCityId?: number;
  pathaoZoneId?: number;
  pathaoAreaId?: number;
  productIds?: string[];
  items: OrderItem[];
  subtotal: number;
  deliveryCharge: number;
  codFee?: number;
  discount: number;
  couponCode?: string;
  total: number;
  paymentMethod: PaymentMethodId;
  paymentStatus: PaymentStatus;
  trxId?: string;
  senderPhone?: string;
  status: OrderStatus;
  courierProvider?: CourierProvider;
  trackingCode?: string;
  returnStatus?: 'none' | 'requested' | 'approved' | 'rejected';
  returnReason?: string;
  statusReason?: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface OrderTracking {
  orderNumber: string;
  status: OrderStatus;
  paymentMethod: PaymentMethodId;
  paymentStatus: PaymentStatus;
  total: number;
  district: string;
  itemCount: number;
  courierProvider?: CourierProvider;
  trackingCode?: string;
  statusReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedAddress {
  id: string;
  label: 'Home' | 'Office' | 'Other';
  recipientName: string;
  phone: string;
  division: string;
  district: string;
  upazila: string;
  address: string;
  isDefault?: boolean;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  division?: string;
  district?: string;
  upazila?: string;
  wishlist?: string[];
  savedAddresses?: SavedAddress[];
  referralCode?: string;
  walletPoints?: number;
  blocked?: boolean;
  role: 'admin' | 'customer';
  createdAt: string;
  updatedAt: string;
}

export interface Coupon {
  code: string;
  title?: string;
  type: 'percent' | 'fixed';
  value: number;
  minOrder: number;
  categoryId?: string;
  maxUses: number;
  usedCount: number;
  expiresAt: string;
  active: boolean;
  createdAt: string;
}

export interface HeroSlide {
  id: string;
  title: string;
  subtitle: string;
  ctaText: string;
  image: string;
  link: string;
  badge?: string;
  active: boolean;
}

export interface BannerSlide {
  id: string;
  title: string;
  subtitle: string;
  image: string;
  imageKey?: string;
  link: string;
  placement: 'hero' | 'popup' | 'category';
  startsAt?: string;
  endsAt?: string;
  active: boolean;
  sortOrder: number;
}

export interface FlashSaleItem {
  id: string;
  productId: string;
  salePrice: number;
  stockLimit: number;
  soldCount: number;
  startsAt: string;
  endsAt: string;
  active: boolean;
}

export interface MobileWalletConfig {
  enabled: boolean;
  number: string;
  accountType: 'Personal' | 'Merchant' | 'Agent';
}

export interface StoreSettings {
  storeName: string;
  tagline: string;
  supportPhone: string;
  supportEmail: string;
  supportAddress: string;
  whatsappNumber?: string;
  messengerUsername?: string;
  gaMeasurementId?: string;
  metaPixelId?: string;
  heroTitle: string;
  heroSubtitle: string;
  heroCtaText: string;
  heroImage: string;
  heroSlides?: HeroSlide[];
  flashSaleActive?: boolean;
  flashSaleEndTime?: string;
  promoBannerText: string;
  promoBannerActive: boolean;
  dhakaDeliveryCharge: number;
  outsideDhakaDeliveryCharge: number;
  freeDeliveryThreshold: number;
  districtCharges?: Record<string, number>;
  paymentMethods: {
    bkash: MobileWalletConfig;
    nagad: MobileWalletConfig;
    rocket: MobileWalletConfig;
    upay: MobileWalletConfig;
    cod: { enabled: boolean; fee?: number };
  };
  cloudflareCdnBase?: string;
  r2UploadWorkerUrl?: string;
  brevoEnabled?: boolean;
  brevoSenderEmail?: string;
  brevoSenderName?: string;
  updatedAt: string;
}

export interface Review {
  id: string;
  productId: string;
  uid: string;
  userName: string;
  orderId: string;
  rating: number;
  comment: string;
  images: string[];
  verifiedPurchase: boolean;
  approved?: boolean;
  adminReply?: string;
  createdAt: string;
}

export interface ProductQuestion {
  id: string;
  productId: string;
  uid: string;
  userName: string;
  question: string;
  answer?: string;
  answeredBy?: string;
  createdAt: string;
  answeredAt?: string;
}

export interface UserNotification {
  id: string;
  uid: string;
  orderNumber?: string;
  title: string;
  body: string;
  read: boolean;
  createdAt: string;
}

export interface StockHistoryEntry {
  id: string;
  productId: string;
  productName: string;
  delta: number;
  newStock: number;
  reason: string;
  actorEmail: string;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: string;
  target: string;
  details: string;
  createdAt: string;
}

export interface AdminMember {
  uid: string;
  email: string;
  role: AdminRole;
  createdAt?: string;
}
