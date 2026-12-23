import type { PolicyPageDoc, PolicySlug } from '../types/store';

export const POLICY_SLUGS: PolicySlug[] = [
  'privacy-policy',
  'terms',
  'return-policy',
  'shipping-policy',
];

export const DEFAULT_POLICIES: Record<PolicySlug, Omit<PolicyPageDoc, 'updatedAt'>> = {
  'privacy-policy': {
    slug: 'privacy-policy',
    title: 'Privacy Policy',
    titleBn: 'গোপনীয়তা নীতি',
    contentHtml: `
<h2>Information We Collect</h2>
<p>When you place an order or create an account on RODROW, we collect your name, mobile number, delivery address, email address, and order details solely to fulfill your orders and provide customer support.</p>
<h2>How We Use Your Information</h2>
<ul>
  <li>Process, pack, and dispatch your parcels through our courier partners (such as Pathao Courier).</li>
  <li>Send transactional order confirmations, shipping updates, and delivery notices via email.</li>
  <li>Verify payment transaction IDs (bKash, Nagad, Rocket, Upay) and prevent fraudulent or duplicate orders.</li>
</ul>
<h2>Data Protection &amp; Sharing</h2>
<p>We never sell or rent your personal information to third parties. Delivery details are shared strictly with the assigned courier partner to complete your delivery. You can request account updates or removal at any time by contacting our support team.</p>
<h2>Cookies &amp; Analytics</h2>
<p>We use essential browser storage to keep your shopping bag, wishlist, language preference, and recently viewed items available across visits.</p>
    `.trim(),
  },
  terms: {
    slug: 'terms',
    title: 'Terms & Conditions',
    titleBn: 'শর্তাবলী',
    contentHtml: `
<h2>Order Acceptance &amp; Pricing</h2>
<p>All prices displayed on RODROW are in Bangladeshi Taka (BDT). We reserve the right to cancel or place an order on hold if a product becomes out of stock, pricing contains an obvious error, or a submitted payment transaction ID cannot be verified.</p>
<h2>Payments &amp; Cash on Delivery</h2>
<p>Customers may pay via bKash, Nagad, Rocket, Upay (Send Money), or Cash on Delivery (COD). For mobile wallet payments, please submit the exact amount along with the correct sender number and TrxID. COD orders include a small handling charge displayed clearly at checkout.</p>
<h2>Customer Responsibility</h2>
<p>Please provide an accurate delivery address and active Bangladeshi mobile number so our courier rider can reach you. Repeated unverified refusals on confirmed COD parcels may result in advance payment requirements for future orders.</p>
<h2>Product Display</h2>
<p>We strive to display product photos, specifications, and colors as accurately as possible. Minor variations may occur depending on screen calibration or updated manufacturer packaging.</p>
    `.trim(),
  },
  'return-policy': {
    slug: 'return-policy',
    title: 'Return & Refund Policy',
    titleBn: 'রিটার্ন ও রিফান্ড নীতি',
    contentHtml: `
<h2>7-Day Easy Exchange &amp; Return</h2>
<p>If you receive a damaged, defective, or wrong product, you may request an exchange or return within <strong>7 days of delivery</strong>.</p>
<h2>How to Request a Return</h2>
<ol>
  <li>Log in to <strong>My Account → Orders</strong> or open the <strong>Track Order</strong> page for your delivered order.</li>
  <li>Click <strong>Request Return / Exchange</strong> and describe the issue clearly (defective item, wrong size/variant, or damaged parcel).</li>
  <li>Our Dhaka fulfillment desk will review your request and coordinate pickup or replacement within 24–48 hours.</li>
</ol>
<h2>Return Eligibility Conditions</h2>
<ul>
  <li>Items must be unused, unwashed, and returned with original tags, packaging, and accessories.</li>
  <li>Please record a quick unboxing video when opening electronics or fragile parcels to speed up defect claims.</li>
</ul>
<h2>Refund Timeline</h2>
<p>Approved prepaid refunds (bKash, Nagad, Rocket, Upay) are processed back to the original sender number within <strong>3–5 working days</strong> after we inspect the returned parcel.</p>
    `.trim(),
  },
  'shipping-policy': {
    slug: 'shipping-policy',
    title: 'Shipping & Delivery Policy',
    titleBn: 'শিপিং ও ডেলিভারি নীতি',
    contentHtml: `
<h2>Nationwide Delivery Across 64 Districts</h2>
<p>We deliver across all 64 districts of Bangladesh via trusted courier partners including Pathao Courier and dedicated local riders.</p>
<h2>Estimated Delivery Time</h2>
<ul>
  <li><strong>Inside Dhaka City:</strong> 24–48 hours after order confirmation.</li>
  <li><strong>Outside Dhaka:</strong> 2–4 business days depending on your district and zone.</li>
</ul>
<h2>Delivery Charges &amp; Free Shipping</h2>
<p>Exact delivery charges are calculated automatically at checkout based on your selected district/zone. Orders meeting our free delivery threshold automatically qualify for free standard shipping.</p>
<h2>Live Order Tracking</h2>
<p>Once your parcel is booked with our courier partner, you will receive an email with your consignment ID and can follow live progress anytime on our <strong>Track Order</strong> page.</p>
    `.trim(),
  },
};

export function isPolicySlug(value: string | undefined): value is PolicySlug {
  return Boolean(value && POLICY_SLUGS.includes(value as PolicySlug));
}
