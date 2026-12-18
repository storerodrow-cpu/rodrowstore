import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import type {
  BannerSlide,
  Category,
  Coupon,
  FlashSaleItem,
  Product,
  ProductQuestion,
  StoreSettings,
} from '../types/store';

export const DEFAULT_FLASH_END = new Date(Date.now() + 1000 * 60 * 60 * 14).toISOString();

export const DEFAULT_SETTINGS: StoreSettings = {
  storeName: 'RODROW',
  tagline: 'Fast, dependable everyday tech, fashion & carry essentials across Bangladesh.',
  supportPhone: '+880 1700-000000',
  supportEmail: 'support@rodrow.com',
  supportAddress: 'House 24, Road 11, Banani, Dhaka 1213',
  whatsappNumber: '8801700000000',
  messengerUsername: 'rodrowstorebd',
  gaMeasurementId: '',
  metaPixelId: '',
  heroTitle: 'Built for everyday speed and clean utility.',
  heroSubtitle:
    'Curated smart wearables, audio gear, minimalist carry, and tailored essentials delivered across all 64 districts with bKash, Nagad, Rocket, Upay & Cash on Delivery.',
  heroCtaText: 'Shop Collection',
  heroImage: '/src/assets/images/hero_rodrow_flagship_1797511596464.jpg',
  heroSlides: [
    {
      id: 'slide-1',
      badge: 'Flagship Drop',
      title: 'Built for everyday speed and clean utility.',
      subtitle: 'Same-day dispatch from Dhaka · Pay with bKash, Nagad, Rocket, Upay or COD.',
      ctaText: 'Shop Collection',
      image: '/src/assets/images/hero_rodrow_flagship_1797511596464.jpg',
      link: '/shop',
      active: true,
    },
    {
      id: 'slide-2',
      badge: 'Flash Deals · Up to 25% Off',
      title: 'Smart Wearables & ANC Audio Gear',
      subtitle: 'Official warranty backed wearables built for daily Dhaka commutes.',
      ctaText: 'Explore Smart Tech',
      image: '/src/assets/images/product_smartwatch_pro_1797511595020.jpg',
      link: '/shop?category=smart-tech',
      active: true,
    },
    {
      id: 'slide-3',
      badge: 'Apparel & Carry',
      title: 'Breathable Linen & Water-Resistant Carry',
      subtitle: 'Minimalist silhouettes crafted for tropical weather and daily travel.',
      ctaText: 'Browse Carry & Apparel',
      image: '/src/assets/images/product_leather_backpack_1797511595364.jpg',
      link: '/shop?category=carry-bags',
      active: true,
    },
  ],
  flashSaleActive: true,
  flashSaleEndTime: DEFAULT_FLASH_END,
  promoBannerText: 'Free delivery across Bangladesh on orders ৳3,500+ · Code RODROW10 for 10% off',
  promoBannerActive: true,
  dhakaDeliveryCharge: 60,
  outsideDhakaDeliveryCharge: 120,
  freeDeliveryThreshold: 3500,
  districtCharges: {},
  paymentMethods: {
    bkash: { enabled: true, number: '01700-000001', accountType: 'Merchant' },
    nagad: { enabled: true, number: '01800-000002', accountType: 'Merchant' },
    rocket: { enabled: true, number: '01900-000003', accountType: 'Personal' },
    upay: { enabled: true, number: '01600-000004', accountType: 'Personal' },
    cod: { enabled: true, fee: 5 },
  },
  cloudflareCdnBase: '',
  r2UploadWorkerUrl: '',
  brevoEnabled: true,
  brevoSenderEmail: '',
  brevoSenderName: 'RODROW',
  updatedAt: new Date().toISOString(),
};

export const INITIAL_CATEGORIES: Category[] = [
  {
    id: 'cat-tech',
    name: 'Smart Tech',
    nameBn: 'স্মার্ট টেক',
    slug: 'smart-tech',
    image: '/src/assets/images/product_smartwatch_pro_1797511595020.jpg',
    active: true,
    sortOrder: 1,
  },
  {
    id: 'cat-audio',
    name: 'Audio Gear',
    nameBn: 'অডিও গিয়ার',
    slug: 'audio-gear',
    image: '/src/assets/images/product_earbuds_anc_1797511595438.jpg',
    active: true,
    sortOrder: 2,
  },
  {
    id: 'cat-carry',
    name: 'Carry & Bags',
    nameBn: 'ব্যাগ ও ক্যারি',
    slug: 'carry-bags',
    image: '/src/assets/images/product_leather_backpack_1797511595364.jpg',
    active: true,
    sortOrder: 3,
  },
  {
    id: 'cat-apparel',
    name: 'Apparel',
    nameBn: 'পোশাক',
    slug: 'apparel',
    image: '/src/assets/images/product_panjabi_linen_1797511595896.jpg',
    active: true,
    sortOrder: 4,
  },
  {
    id: 'cat-footwear',
    name: 'Footwear',
    nameBn: 'জুতা',
    slug: 'footwear',
    image: '/src/assets/images/product_running_sneakers_1797511596085.jpg',
    active: true,
    sortOrder: 5,
  },
];

export const INITIAL_PRODUCTS: Product[] = [
  {
    id: 'rodrow-pulse-watch-pro',
    name: 'RODROW Pulse AMOLED Watch Pro',
    nameBn: 'রদ্রো পালস অ্যামোলেড স্মার্টওয়াচ প্রো',
    slug: 'rodrow-pulse-amoled-watch-pro',
    description:
      '1.96-inch crisp AMOLED always-on display, 12-day battery endurance, Bluetooth calling, and IP68 sweat-resistant aluminum casing tailored for daily commutes in Dhaka.',
    categoryId: 'cat-tech',
    categoryName: 'Smart Tech',
    brand: 'RODROW Tech',
    price: 4200,
    salePrice: 3490,
    stock: 24,
    images: [
      '/src/assets/images/product_smartwatch_pro_1797511595020.jpg',
      '/src/assets/images/hero_rodrow_flagship_1797511596464.jpg',
    ],
    variants: ['Obsidian Black', 'Midnight Navy'],
    variantOptions: [
      { name: 'Obsidian Black', price: 4200, salePrice: 3490, stock: 16, image: '/src/assets/images/product_smartwatch_pro_1797511595020.jpg' },
      { name: 'Midnight Navy', price: 4400, salePrice: 3690, stock: 8, image: '/src/assets/images/hero_rodrow_flagship_1797511596464.jpg' },
    ],
    ratingAvg: 4.8,
    ratingCount: 46,
    soldCount: 184,
    warrantyInfo: '6 Months Official Replacement Warranty',
    returnPolicy: '7-day easy return if seal intact or defective',
    isFlashSale: true,
    flashSaleEndsAt: DEFAULT_FLASH_END,
    featured: true,
    active: true,
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'rodrow-airbuds-anc-s2',
    name: 'RODROW AirBuds ANC S2 Wireless',
    nameBn: 'রদ্রো এয়ারবাডস এএনসি এস২ ওয়্যারলেস',
    slug: 'rodrow-airbuds-anc-s2-wireless',
    description:
      '42dB hybrid active noise cancellation, dual-mic clear call isolation, 32-hour total playback with USB-C fast charging case in brushed navy aluminum.',
    categoryId: 'cat-audio',
    categoryName: 'Audio Gear',
    brand: 'RODROW Audio',
    price: 2850,
    salePrice: 2290,
    stock: 38,
    images: [
      '/src/assets/images/product_earbuds_anc_1797511595438.jpg',
      '/src/assets/images/hero_rodrow_flagship_1797511596464.jpg',
    ],
    variants: ['Midnight Navy', 'Matte Slate'],
    variantOptions: [
      { name: 'Midnight Navy', price: 2850, salePrice: 2290, stock: 26 },
      { name: 'Matte Slate', price: 2850, salePrice: 2350, stock: 12 },
    ],
    ratingAvg: 4.7,
    ratingCount: 62,
    soldCount: 240,
    warrantyInfo: '6 Months Official Warranty',
    returnPolicy: '7-day easy return & replacement',
    isFlashSale: true,
    flashSaleEndsAt: DEFAULT_FLASH_END,
    featured: true,
    active: true,
    createdAt: '2026-11-03T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'rodrow-metro-commuter-pack',
    name: 'RODROW Metro 20L Water-Resistant Pack',
    nameBn: 'রদ্রো মেট্রো ২০লি ওয়াটার-রেজিস্ট্যান্ট ব্যাকপ্যাক',
    slug: 'rodrow-metro-20l-commuter-pack',
    description:
      'Structured water-repellent ballistic nylon shell, padded 16-inch laptop suspension sleeve, hidden passport pocket, and breathable back mesh for rainy season travel.',
    categoryId: 'cat-carry',
    categoryName: 'Carry & Bags',
    brand: 'RODROW Carry',
    price: 3200,
    salePrice: 2690,
    stock: 15,
    images: ['/src/assets/images/product_leather_backpack_1797511595364.jpg'],
    variants: ['Charcoal 20L', 'Navy 20L'],
    ratingAvg: 4.9,
    ratingCount: 31,
    soldCount: 96,
    warrantyInfo: '1 Year Zipper & Seam Warranty',
    returnPolicy: '7-day size/color exchange',
    isFlashSale: true,
    flashSaleEndsAt: DEFAULT_FLASH_END,
    featured: true,
    active: true,
    createdAt: '2026-11-05T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'rodrow-dhaka-linen-shirt',
    name: 'RODROW Midnight Linen-Cotton Shirt',
    nameBn: 'রদ্রো মিডনাইট লিনেন-কটন শার্ট',
    slug: 'rodrow-midnight-linen-cotton-shirt',
    description:
      'Breathable 55% linen / 45% combed cotton weave designed for humid tropical weather. Clean tailored silhouette that transitions smoothly from office to evening.',
    categoryId: 'cat-apparel',
    categoryName: 'Apparel',
    brand: 'RODROW Apparel',
    price: 1850,
    salePrice: 1490,
    stock: 42,
    images: ['/src/assets/images/product_panjabi_linen_1797511595896.jpg'],
    variants: ['M', 'L', 'XL', 'XXL'],
    ratingAvg: 4.6,
    ratingCount: 28,
    soldCount: 150,
    warrantyInfo: 'Pre-shrunk guaranteed fabric',
    returnPolicy: '7-day easy size exchange',
    featured: true,
    active: true,
    createdAt: '2026-11-08T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'rodrow-velocity-knit-runner',
    name: 'RODROW Velocity Knit Sneakers',
    nameBn: 'রদ্রো ভেলোসিটি নিট স্নিকার্স',
    slug: 'rodrow-velocity-knit-sneakers',
    description:
      'Featherweight breathable knit upper paired with responsive EVA midsole and high-grip burnt-orange rubber outsole for urban walking and daily training.',
    categoryId: 'cat-footwear',
    categoryName: 'Footwear',
    brand: 'RODROW Active',
    price: 3600,
    salePrice: 2990,
    stock: 7,
    images: ['/src/assets/images/product_running_sneakers_1797511596085.jpg'],
    variants: ['EU 40', 'EU 41', 'EU 42', 'EU 43', 'EU 44'],
    ratingAvg: 4.8,
    ratingCount: 19,
    soldCount: 74,
    warrantyInfo: '3 Months Sole Bonding Warranty',
    returnPolicy: '7-day size exchange if unworn',
    isFlashSale: true,
    flashSaleEndsAt: DEFAULT_FLASH_END,
    featured: true,
    active: true,
    createdAt: '2026-11-10T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  },
  {
    id: 'rodrow-everyday-bundle',
    name: 'RODROW Everyday Executive Kit',
    nameBn: 'রদ্রো এভরিডে এক্সিকিউটিভ কিট',
    slug: 'rodrow-everyday-executive-kit',
    description:
      'Curated daily essentials bundle combining our minimalist leather cardholder, matte wireless earbuds, and brushed steel timepiece at bundle savings.',
    categoryId: 'cat-tech',
    categoryName: 'Smart Tech',
    brand: 'RODROW Tech',
    price: 6800,
    salePrice: 5490,
    stock: 4,
    images: ['/src/assets/images/hero_rodrow_flagship_1797511596464.jpg'],
    variants: ['Standard Gift Box'],
    ratingAvg: 4.9,
    ratingCount: 14,
    soldCount: 41,
    warrantyInfo: '6 Months Official Kit Warranty',
    returnPolicy: '7-day easy replacement',
    featured: true,
    active: true,
    createdAt: '2026-11-12T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
  },
];

export const INITIAL_COUPONS: Coupon[] = [
  {
    code: 'RODROW10',
    title: '10% Off Sitewide',
    type: 'percent',
    value: 10,
    minOrder: 1000,
    maxUses: 500,
    usedCount: 12,
    expiresAt: '2027-12-31T23:59:59.000Z',
    active: true,
    createdAt: '2026-11-01T08:00:00.000Z',
  },
  {
    code: 'DHAKA200',
    title: 'Flat ৳200 Off Orders ৳2,500+',
    type: 'fixed',
    value: 200,
    minOrder: 2500,
    maxUses: 300,
    usedCount: 8,
    expiresAt: '2027-12-31T23:59:59.000Z',
    active: true,
    createdAt: '2026-11-01T08:00:00.000Z',
  },
];

export const INITIAL_FLASH_SALES: FlashSaleItem[] = [
  {
    id: 'fs-watch-pro',
    productId: 'rodrow-pulse-watch-pro',
    salePrice: 3290,
    stockLimit: 30,
    soldCount: 22,
    startsAt: '2026-01-01T00:00:00.000Z',
    endsAt: DEFAULT_FLASH_END,
    active: true,
  },
  {
    id: 'fs-airbuds-s2',
    productId: 'rodrow-airbuds-anc-s2',
    salePrice: 2150,
    stockLimit: 40,
    soldCount: 29,
    startsAt: '2026-01-01T00:00:00.000Z',
    endsAt: DEFAULT_FLASH_END,
    active: true,
  },
  {
    id: 'fs-metro-pack',
    productId: 'rodrow-metro-commuter-pack',
    salePrice: 2490,
    stockLimit: 25,
    soldCount: 16,
    startsAt: '2026-01-01T00:00:00.000Z',
    endsAt: DEFAULT_FLASH_END,
    active: true,
  },
  {
    id: 'fs-velocity-runner',
    productId: 'rodrow-velocity-knit-runner',
    salePrice: 2790,
    stockLimit: 20,
    soldCount: 15,
    startsAt: '2026-01-01T00:00:00.000Z',
    endsAt: DEFAULT_FLASH_END,
    active: true,
  },
];

export const INITIAL_BANNERS: BannerSlide[] = [
  {
    id: 'banner-hero-1',
    title: 'Everyday Speed & Clean Utility',
    subtitle: 'Free delivery above ৳3,500 · Pay via bKash, Nagad, Rocket, Upay or COD.',
    image: '/src/assets/images/hero_rodrow_flagship_1797511596464.jpg',
    link: '/shop',
    placement: 'hero',
    active: true,
    sortOrder: 1,
  },
  {
    id: 'banner-hero-2',
    title: 'Flash Deals on Smart Tech',
    subtitle: 'AMOLED Smartwatches & ANC Earbuds up to 25% off today.',
    image: '/src/assets/images/product_smartwatch_pro_1797511595020.jpg',
    link: '/shop?category=smart-tech',
    placement: 'hero',
    active: true,
    sortOrder: 2,
  },
];

export const INITIAL_QUESTIONS: ProductQuestion[] = [
  {
    id: 'q-watch-water',
    productId: 'rodrow-pulse-watch-pro',
    uid: 'seed-qa',
    userName: 'Rafiqul Islam',
    question: 'Does it support Bangla notifications and iOS/Android calls?',
    answer: 'Yes, it connects cleanly via Bluetooth to both Android & iOS and displays Bangla/English notifications.',
    answeredBy: 'RODROW Official Store',
    createdAt: '2026-12-02T10:00:00.000Z',
    answeredAt: '2026-12-02T12:15:00.000Z',
  },
];

export async function seedCatalogToFirestore(): Promise<void> {
  const batch = writeBatch(db);

  for (const category of INITIAL_CATEGORIES) {
    batch.set(doc(db, 'categories', category.id), category);
  }

  for (const product of INITIAL_PRODUCTS) {
    batch.set(doc(db, 'products', product.id), {
      ...product,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  for (const coupon of INITIAL_COUPONS) {
    batch.set(doc(db, 'coupons', coupon.code), {
      ...coupon,
      createdAt: serverTimestamp(),
    });
  }

  for (const fsItem of INITIAL_FLASH_SALES) {
    batch.set(doc(db, 'flashSales', fsItem.id), fsItem);
  }

  for (const banner of INITIAL_BANNERS) {
    batch.set(doc(db, 'banners', banner.id), banner);
  }

  batch.set(doc(db, 'settings', 'store'), {
    ...DEFAULT_SETTINGS,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
}
