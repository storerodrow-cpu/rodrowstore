// src/serverApp.ts
import crypto from "node:crypto";
import dns from "node:dns";
import express from "express";
import fs from "fs";
import path from "path";

// src/lib/platform.ts
function isNativeCapacitor() {
  if (typeof window === "undefined") return false;
  const cap = window.Capacitor;
  return Boolean(cap?.isNativePlatform?.());
}

// src/lib/env.ts
function normalizeEnvValue(raw, envKeyName) {
  if (typeof raw !== "string") return "";
  let val = raw.trim();
  if (!val) return "";
  if (envKeyName) {
    const eqPrefix = `${envKeyName}=`;
    if (val.toUpperCase().startsWith(eqPrefix.toUpperCase())) {
      val = val.slice(eqPrefix.length).trim();
    }
  }
  let prev = "";
  while (val.length >= 2 && val !== prev) {
    prev = val;
    const first = val[0];
    const last = val[val.length - 1];
    if (first === '"' && last === '"' || first === "'" && last === "'" || first === "`" && last === "`") {
      val = val.slice(1, -1).trim();
    }
  }
  if (!val) return "";
  if (/^(?:MY|YOUR|REPLACE|PLACEHOLDER)_[A-Z0-9_]+$/i.test(val)) return "";
  if (/^<[^>]+>$/.test(val)) return "";
  return val;
}
function normalizeBrevoApiKey(raw) {
  let val = normalizeEnvValue(raw, "BREVO_API_KEY");
  val = normalizeEnvValue(val, "VITE_BREVO_API_KEY");
  if (!val) return "";
  val = val.replace(/^(?:api-key|x-sib-api-key)\s*:\s*/i, "");
  val = val.replace(/^bearer\s+/i, "");
  val = normalizeEnvValue(val, "BREVO_API_KEY");
  val = normalizeEnvValue(val, "VITE_BREVO_API_KEY");
  val = val.replace(/\s+/g, "");
  return val;
}
function normalizeBrevoSenderEmail(raw) {
  let val = normalizeEnvValue(raw, "BREVO_SENDER_EMAIL");
  val = normalizeEnvValue(val, "VITE_BREVO_SENDER_EMAIL");
  if (!val) return "";
  const angleMatch = val.match(/<([^<>\s]+@[^<>\s]+)>/);
  return (angleMatch ? angleMatch[1] : val).trim();
}
function getBrevoKeyDiagnostics(rawKey) {
  const key = normalizeBrevoApiKey(rawKey ?? readViteEnv("VITE_BREVO_API_KEY"));
  if (!key) {
    return { configured: false, format: "missing" };
  }
  if (/[*•…]/.test(key)) {
    return { configured: true, format: "masked" };
  }
  if (/^xsmtpsib-/i.test(key)) {
    return { configured: true, format: "smtp_key" };
  }
  if (/^xkeysib-\S{8,}$/.test(key)) {
    return { configured: true, format: "v3_api" };
  }
  return { configured: true, format: "unrecognized" };
}
function readViteEnv(key) {
  if (typeof import.meta !== "undefined" && import.meta.env) {
    const val = import.meta.env[key];
    return normalizeEnvValue(val, key);
  }
  return "";
}
var metaMode = readViteEnv("MODE") || "production";
var IS_CAPACITOR_BUILD = metaMode === "capacitor" || isNativeCapacitor();
var IS_ADMIN_ENABLED = metaMode !== "capacitor" && !isNativeCapacitor();
function getBrevoEnvConfig() {
  return {
    apiKey: normalizeBrevoApiKey(readViteEnv("VITE_BREVO_API_KEY")),
    senderEmail: normalizeBrevoSenderEmail(readViteEnv("VITE_BREVO_SENDER_EMAIL")),
    senderName: readViteEnv("VITE_BREVO_SENDER_NAME") || "RODROW"
  };
}

// src/lib/pathao.ts
var PATHAO_PRODUCTION_BASE_URL = "https://api-hermes.pathao.com";
var PATHAO_SANDBOX_BASE_URL = "https://courier-api-sandbox.pathao.com";
function resolvePathaoBaseUrl(raw) {
  const cleaned = (raw || "").trim().replace(/\/+$/, "");
  if (!cleaned || /^prod(uction)?$/i.test(cleaned)) {
    return { baseUrl: PATHAO_PRODUCTION_BASE_URL, mode: "production", valid: true };
  }
  if (/^sandbox$/i.test(cleaned)) {
    return { baseUrl: PATHAO_SANDBOX_BASE_URL, mode: "sandbox", valid: true };
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== "https:") {
      return { baseUrl: PATHAO_PRODUCTION_BASE_URL, mode: "production", valid: false };
    }
    const origin = parsed.origin.toLowerCase();
    if (origin === PATHAO_PRODUCTION_BASE_URL) {
      return { baseUrl: PATHAO_PRODUCTION_BASE_URL, mode: "production", valid: true };
    }
    if (origin === PATHAO_SANDBOX_BASE_URL) {
      return { baseUrl: PATHAO_SANDBOX_BASE_URL, mode: "sandbox", valid: true };
    }
    return { baseUrl: PATHAO_PRODUCTION_BASE_URL, mode: "production", valid: false };
  } catch {
    return { baseUrl: PATHAO_PRODUCTION_BASE_URL, mode: "production", valid: false };
  }
}
function normalizePathaoPhone(phone) {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("8801") && digits.length === 13) {
    return `0${digits.slice(3)}`;
  }
  if (digits.startsWith("01") && digits.length === 11) {
    return digits;
  }
  if (digits.startsWith("1") && digits.length === 10) {
    return `0${digits}`;
  }
  return digits.slice(0, 14);
}
function isValidPathaoConsignmentId(id) {
  return /^[A-Za-z0-9_-]{4,40}$/.test(id.trim());
}
function getPathaoPublicTrackingUrl(consignmentId) {
  const cleaned = consignmentId.trim();
  return `https://merchant.pathao.com/public-tracking?consignment_id=${encodeURIComponent(cleaned)}`;
}
function buildPathaoOrderPayload(input) {
  const storeId = Math.floor(Number(input.storeId));
  if (!Number.isFinite(storeId) || storeId <= 0) {
    return { ok: false, error: "A valid Pathao pickup Store ID is required." };
  }
  const merchantOrderId = input.merchantOrderId.trim().slice(0, 40);
  if (!merchantOrderId) {
    return { ok: false, error: "Merchant order number is required." };
  }
  const recipientName = input.recipientName.trim().slice(0, 100);
  if (recipientName.length < 2) {
    return { ok: false, error: "Recipient name must be at least 2 characters." };
  }
  const recipientPhone = normalizePathaoPhone(input.recipientPhone);
  if (!/^01[3-9]\d{8}$/.test(recipientPhone)) {
    return { ok: false, error: "Recipient phone must be a valid 11-digit Bangladeshi mobile number (01XXXXXXXXX)." };
  }
  const recipientAddress = input.recipientAddress.trim().slice(0, 220);
  if (recipientAddress.length < 10) {
    return {
      ok: false,
      error: "Recipient address must be at least 10 characters for Pathao booking (include house/road/area)."
    };
  }
  const qty = Math.max(1, Math.min(500, Math.floor(Number(input.itemQuantity) || 1)));
  const weightNum = Number(input.itemWeight);
  const clampedWeight = Number.isFinite(weightNum) ? Math.min(10, Math.max(0.5, weightNum)) : 0.5;
  const amountToCollect = Math.max(0, Math.round(Number(input.amountToCollect) || 0));
  const payload = {
    store_id: storeId,
    merchant_order_id: merchantOrderId,
    recipient_name: recipientName,
    recipient_phone: recipientPhone,
    recipient_address: recipientAddress,
    delivery_type: input.deliveryType === 12 ? 12 : 48,
    item_type: input.itemType === 1 ? 1 : 2,
    item_quantity: qty,
    item_weight: clampedWeight.toFixed(2).replace(/\.00$/, ""),
    amount_to_collect: amountToCollect
  };
  if (input.recipientCity && Number(input.recipientCity) > 0) {
    payload.recipient_city = Math.floor(Number(input.recipientCity));
  }
  if (input.recipientZone && Number(input.recipientZone) > 0) {
    payload.recipient_zone = Math.floor(Number(input.recipientZone));
  }
  if (input.recipientArea && Number(input.recipientArea) > 0) {
    payload.recipient_area = Math.floor(Number(input.recipientArea));
  }
  if (input.specialInstruction?.trim()) {
    payload.special_instruction = input.specialInstruction.trim().slice(0, 200);
  }
  if (input.itemDescription?.trim()) {
    payload.item_description = input.itemDescription.trim().slice(0, 200);
  }
  return { ok: true, payload };
}
function buildPathaoStorePayload(input) {
  const name = input.name.trim().slice(0, 50);
  if (name.length < 3) {
    return { ok: false, error: "Store name must be 3\u201350 characters." };
  }
  const contactName = input.contactName.trim().slice(0, 50);
  if (contactName.length < 3) {
    return { ok: false, error: "Contact person name must be 3\u201350 characters." };
  }
  const contactNumber = normalizePathaoPhone(input.contactNumber);
  if (!/^01[3-9]\d{8}$/.test(contactNumber)) {
    return { ok: false, error: "Contact phone must be a valid 11-digit BD number (01XXXXXXXXX)." };
  }
  const address = input.address.trim().slice(0, 120);
  if (address.length < 15) {
    return { ok: false, error: "Pickup store address must be 15\u2013120 characters." };
  }
  const cityId = Math.floor(Number(input.cityId));
  const zoneId = Math.floor(Number(input.zoneId));
  const areaId = Math.floor(Number(input.areaId));
  if (!cityId || !zoneId || !areaId) {
    return { ok: false, error: "City, Zone, and Area are required to create a Pathao pickup store." };
  }
  const secondaryContact = input.secondaryContact ? normalizePathaoPhone(input.secondaryContact) : "";
  return {
    ok: true,
    payload: {
      name,
      contact_name: contactName,
      contact_number: contactNumber,
      ...secondaryContact && /^01[3-9]\d{8}$/.test(secondaryContact) ? { secondary_contact: secondaryContact } : {},
      address,
      city_id: cityId,
      zone_id: zoneId,
      area_id: areaId
    }
  };
}
function buildPathaoPricePayload(input) {
  const storeId = Math.floor(Number(input.storeId));
  const cityId = Math.floor(Number(input.recipientCity));
  const zoneId = Math.floor(Number(input.recipientZone));
  if (!storeId || !cityId || !zoneId) {
    return { ok: false, error: "Store ID, City, and Zone are required for Pathao price calculation." };
  }
  const weight = Math.min(10, Math.max(0.5, Number(input.itemWeight) || 0.5));
  return {
    ok: true,
    payload: {
      store_id: storeId,
      item_type: input.itemType === 1 ? 1 : 2,
      delivery_type: input.deliveryType === 12 ? 12 : 48,
      item_weight: Number(weight.toFixed(2)),
      recipient_city: cityId,
      recipient_zone: zoneId
    }
  };
}
var PATHAO_PIPELINE_STEPS = [
  {
    key: "pickup_requested",
    label: "Pickup Requested",
    shortLabel: "Pickup Req.",
    description: "Booked with Pathao; pickup rider queued for collection from RODROW."
  },
  {
    key: "picked",
    label: "Picked Up",
    shortLabel: "Picked",
    description: "Pathao rider collected the parcel from RODROW warehouse."
  },
  {
    key: "sorting_hub",
    label: "At Sorting Hub",
    shortLabel: "Sorting Hub",
    description: "Parcel scanned and sorted at Pathao central sorting facility."
  },
  {
    key: "in_transit",
    label: "Shipped / In Transit",
    shortLabel: "In Transit",
    description: "Moving between hubs toward the destination city."
  },
  {
    key: "last_mile_hub",
    label: "Received at Delivery Hub",
    shortLabel: "Dest. Hub",
    description: "Arrived at the Pathao last-mile hub near your delivery address."
  },
  {
    key: "out_for_delivery",
    label: "Out for Delivery",
    shortLabel: "With Rider",
    description: "Assigned to a Pathao delivery rider for doorstep drop-off."
  },
  {
    key: "delivered",
    label: "Delivered",
    shortLabel: "Delivered",
    description: "Parcel successfully handed over by Pathao."
  }
];
function mapPathaoStatusToPipeline(orderStatusSlug, orderStatus) {
  const rawSlug = (orderStatusSlug || "").trim();
  const rawStatus = (orderStatus || "").trim();
  const token = `${rawSlug} ${rawStatus}`.toLowerCase().replace(/[\s-]+/g, "_");
  const build = (stageKey, label, subtitle, mappedOrderStatus, alertKind) => ({
    rawStatus: rawStatus || rawSlug || label,
    rawSlug: rawSlug || stageKey,
    stageKey,
    stageIndex: PATHAO_PIPELINE_STEPS.findIndex((s) => s.key === stageKey),
    label,
    subtitle,
    mappedOrderStatus,
    ...alertKind ? { alertKind } : {}
  });
  if (token.includes("partial_delivery")) {
    return build(
      "delivered",
      "Partially Delivered",
      "Pathao marked this consignment as partially delivered.",
      "delivered"
    );
  }
  if (token.includes("payment_invoice") || token === "delivered" || token.includes("delivered")) {
    return build(
      "delivered",
      "Delivered by Pathao",
      "Your parcel was delivered successfully by Pathao Courier.",
      "delivered"
    );
  }
  if (token.includes("pickup_cancel") || token.includes("cancelled") || token.includes("canceled")) {
    return build(
      "pickup_requested",
      "Pickup Cancelled",
      "Pathao pickup request was cancelled before collection.",
      "cancelled",
      "failed"
    );
  }
  if (token.includes("return_ongoing") || token.includes("returned") || token.includes("return")) {
    return build(
      "last_mile_hub",
      rawStatus || "Returning to Merchant",
      "Pathao is returning this parcel back to the merchant hub.",
      "on_hold",
      "return"
    );
  }
  if (token.includes("delivery_failed") || token.includes("pickup_failed") || token.includes("hold")) {
    const isPickupStage = token.includes("pickup_failed");
    return build(
      isPickupStage ? "pickup_requested" : "last_mile_hub",
      rawStatus || (isPickupStage ? "Pickup Attempt Failed" : "On Hold at Pathao Hub"),
      isPickupStage ? "Pathao could not complete pickup on the first attempt and will retry." : "Delivery is temporarily on hold at Pathao hub (rider may call to reschedule).",
      "on_hold",
      "hold"
    );
  }
  if (token.includes("assigned_for_delivery") || token.includes("out_for_delivery")) {
    return build(
      "out_for_delivery",
      "Out for Delivery",
      "Pathao delivery rider is on the way with your parcel.",
      "out_for_delivery"
    );
  }
  if (token.includes("last_mile") || token.includes("destination_hub")) {
    return build(
      "last_mile_hub",
      "Received at Delivery Hub",
      "Arrived at the local Pathao destination hub; awaiting delivery rider assignment.",
      "shipped"
    );
  }
  if (token.includes("in_transit") || token.includes("transit")) {
    return build(
      "in_transit",
      "Shipped \xB7 In Transit",
      "Parcel is in transit between Pathao hubs toward the destination city.",
      "shipped"
    );
  }
  if (token.includes("sorting_hub") || token.includes("received_at_hub") || token.includes("at_hub")) {
    return build(
      "sorting_hub",
      "Received at Pathao Sorting Hub",
      "Scanned at Pathao sorting hub for dispatch routing.",
      "shipped"
    );
  }
  if (token.includes("picked")) {
    return build(
      "picked",
      "Picked Up by Pathao",
      "Pathao pickup agent has collected the parcel from RODROW warehouse.",
      "shipped"
    );
  }
  if (token.includes("assigned_for_pickup")) {
    return build(
      "pickup_requested",
      "Rider Assigned for Pickup",
      "Pathao rider is assigned to collect the parcel from RODROW warehouse.",
      "shipped"
    );
  }
  return build(
    "pickup_requested",
    rawStatus || "Pickup Requested",
    "Order registered on Pathao Courier; awaiting rider pickup.",
    "shipped"
  );
}

// src/lib/email.ts
var BREVO_SMTP_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
var RODROW_EMAIL_LOGO_PATH = "/assets/aistudio/file_00000000bf4882088cee1e8f7fdd0062_688f9ab9.png";
var RODROW_PUBLIC_STORE_URL = "https://rodrowstore.vercel.app";
var BASIC_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
function isDeliverableCustomerEmail(email) {
  if (!email) return false;
  const trimmed = email.trim().toLowerCase();
  if (!BASIC_EMAIL_REGEX.test(trimmed)) return false;
  if (trimmed.endsWith("@phone.rodrow.com")) return false;
  return true;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function formatBdtEmail(amount) {
  const num = Math.max(0, Math.round(Number(amount) || 0));
  return `\u09F3${num.toLocaleString("en-US")}`;
}
function formatPaymentLabel(method) {
  const map = {
    bkash: "bKash (Send Money)",
    nagad: "Nagad (Send Money)",
    rocket: "Rocket (Send Money)",
    upay: "Upay (Send Money)",
    cod: "Cash on Delivery (+\u09F35 COD fee)"
  };
  return map[method] || String(method || "cod").toUpperCase();
}
function sanitizeHttpUrl(raw) {
  const trimmed = (raw || "").trim();
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) return trimmed;
  return "";
}
function isUnreachableEmailHost(rawUrl) {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase();
    return host === "localhost" || host === "127.0.0.1" || host.startsWith("ais-dev-") || host.startsWith("ais-pre-") || host === "rodrow.com" || host === "www.rodrow.com";
  } catch {
    return true;
  }
}
function resolveDefaultSiteUrl(explicitSiteUrl) {
  const cleanExplicit = sanitizeHttpUrl(explicitSiteUrl).replace(/\/+$/, "");
  if (cleanExplicit && !isUnreachableEmailHost(cleanExplicit)) return cleanExplicit;
  if (typeof window !== "undefined" && window.location?.origin && /^https?:\/\//i.test(window.location.origin) && !isUnreachableEmailHost(window.location.origin)) {
    return window.location.origin.replace(/\/+$/, "");
  }
  return RODROW_PUBLIC_STORE_URL;
}
function resolveEmailLogoUrl(branding) {
  const siteBase = resolveDefaultSiteUrl(branding?.siteUrl);
  const explicitLogo = sanitizeHttpUrl(branding?.logoUrl);
  if (explicitLogo) {
    if (!isUnreachableEmailHost(explicitLogo)) return explicitLogo;
    try {
      const parsed = new URL(explicitLogo);
      return `${siteBase}${parsed.pathname}${parsed.search}`;
    } catch {
      return `${siteBase}${RODROW_EMAIL_LOGO_PATH}`;
    }
  }
  if (branding?.logoUrl?.startsWith("/")) return `${siteBase}${branding.logoUrl}`;
  return `${siteBase}${RODROW_EMAIL_LOGO_PATH}`;
}
function resolveEmailItemImageUrl(rawImage, siteBase, cdnBase) {
  const trimmed = (rawImage || "").trim();
  if (!trimmed || /^data:/i.test(trimmed)) return "";
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) {
    if (!isUnreachableEmailHost(trimmed)) return trimmed;
    try {
      const parsed = new URL(trimmed);
      return `${siteBase}${parsed.pathname}${parsed.search}`;
    } catch {
      return "";
    }
  }
  if (trimmed.startsWith("/") && !trimmed.startsWith("//") && !/[\s"'<>]/.test(trimmed)) {
    return `${siteBase}${trimmed}`;
  }
  const cleanCdn = sanitizeHttpUrl(cdnBase).replace(/\/+$/, "");
  if (cleanCdn && !/[\s"'<>]/.test(trimmed)) {
    return `${cleanCdn}/${trimmed.replace(/^\/+/, "")}`;
  }
  return "";
}
function renderItemRowsHtml(items, siteBase, cdnBase) {
  return items.slice(0, 25).map((item, index, arr) => {
    const name = escapeHtml(item.name);
    const variant = item.variant ? `<span style="display:inline-block;margin-top:3px;padding:1px 7px;border-radius:4px;background:#F1F5F9;color:#475569;font-size:11px;font-weight:500;">${escapeHtml(item.variant)}</span>` : "";
    const qty = Math.max(1, Number(item.quantity) || 1);
    const computedUnit = typeof item.unitPrice === "number" && item.unitPrice > 0 ? item.unitPrice : Math.round((Number(item.lineTotal) || 0) / qty);
    const lineTotal = formatBdtEmail(item.lineTotal);
    const borderStyle = index === arr.length - 1 ? "" : "border-bottom:1px solid #EEF2F6;";
    const imgUrl = resolveEmailItemImageUrl(item.image, siteBase, cdnBase);
    const initial = escapeHtml((item.name || "R").trim().charAt(0).toUpperCase() || "R");
    const thumbHtml = imgUrl ? `<img src="${escapeHtml(imgUrl)}" alt="${name}" width="54" height="54" style="display:block;width:54px;height:54px;object-fit:cover;border-radius:8px;border:1px solid #E2E8F0;background:#F8FAFC;" />` : `<div style="width:54px;height:54px;border-radius:8px;border:1px solid #E2E8F0;background:#F1F5F9;color:#081B33;font-size:18px;font-weight:700;line-height:54px;text-align:center;">${initial}</div>`;
    return `
        <tr>
          <td style="padding:12px 10px 12px 0;${borderStyle}width:56px;vertical-align:top;">
            ${thumbHtml}
          </td>
          <td style="padding:12px 8px 12px 0;${borderStyle}color:#081B33;font-size:13.5px;line-height:1.4;vertical-align:top;">
            <div style="font-weight:600;color:#081B33;">${name}</div>
            ${variant ? `<div>${variant}</div>` : ""}
            <div style="margin-top:4px;font-size:12px;color:#64748B;font-variant-numeric:tabular-nums;">
              ${formatBdtEmail(computedUnit)} &times; ${qty}
            </div>
          </td>
          <td style="padding:12px 0;${borderStyle}color:#081B33;font-size:13.5px;text-align:right;vertical-align:top;font-weight:700;font-variant-numeric:tabular-nums;white-space:nowrap;">${lineTotal}</td>
        </tr>
      `;
  }).join("");
}
function renderFinancialBreakdownHtml(params) {
  const derivedSubtotal = typeof params.subtotal === "number" && params.subtotal > 0 ? params.subtotal : params.items.reduce((sum, item) => sum + (Number(item.lineTotal) || 0), 0);
  const delivery = typeof params.deliveryCharge === "number" ? params.deliveryCharge : void 0;
  const codFee = typeof params.codFee === "number" ? params.codFee : 0;
  const discount = typeof params.discount === "number" ? params.discount : 0;
  const couponLabel = params.couponCode?.trim() ? `Discount (Coupon: ${escapeHtml(params.couponCode.trim())})` : "Promo Discount";
  const districtSuffix = params.district ? ` (${escapeHtml(params.district)})` : "";
  const deliveryRow = delivery !== void 0 ? `<tr><td style="padding:5px 0;color:#64748B;font-size:13px;">Delivery Charge${districtSuffix}</td><td style="padding:5px 0;text-align:right;font-size:13px;color:#334155;font-variant-numeric:tabular-nums;">${delivery === 0 ? "Free" : formatBdtEmail(delivery)}</td></tr>` : "";
  const codRow = codFee > 0 ? `<tr><td style="padding:5px 0;color:#64748B;font-size:13px;">Cash on Delivery Fee</td><td style="padding:5px 0;text-align:right;font-size:13px;color:#334155;font-variant-numeric:tabular-nums;">+${formatBdtEmail(codFee)}</td></tr>` : "";
  const discountRow = discount > 0 ? `<tr><td style="padding:5px 0;color:#059669;font-size:13px;">${couponLabel}</td><td style="padding:5px 0;text-align:right;font-size:13px;color:#059669;font-weight:600;font-variant-numeric:tabular-nums;">-${formatBdtEmail(discount)}</td></tr>` : "";
  return `
    <table role="presentation" style="width:100%;border-collapse:collapse;margin-top:12px;">
      ${derivedSubtotal > 0 ? `<tr><td style="padding:5px 0;color:#64748B;font-size:13px;">Subtotal</td><td style="padding:5px 0;text-align:right;font-size:13px;color:#334155;font-variant-numeric:tabular-nums;">${formatBdtEmail(derivedSubtotal)}</td></tr>` : ""}
      ${deliveryRow}
      ${codRow}
      ${discountRow}
      <tr>
        <td style="padding:12px 0 4px;border-top:1px solid #E2E8F0;font-weight:700;font-size:15px;color:#081B33;">Total Payable</td>
        <td style="padding:12px 0 4px;border-top:1px solid #E2E8F0;text-align:right;font-weight:800;font-size:17px;color:#FF5500;font-variant-numeric:tabular-nums;">${formatBdtEmail(params.total)}</td>
      </tr>
    </table>
  `;
}
function renderOrderProgressHtml(step) {
  const placedColor = "#081B33";
  const transitColor = step === "transit" || step === "delivered" ? "#FF5500" : step === "hold" ? "#D97706" : "#CBD5E1";
  const endColor = step === "delivered" ? "#059669" : step === "cancelled" ? "#E11D48" : "#CBD5E1";
  const endLabel = step === "cancelled" ? "Cancelled" : "Delivered";
  const midLabel = step === "hold" ? "On Hold" : "On the Way";
  return `
    <table role="presentation" style="width:100%;border-collapse:collapse;margin:18px 0 22px;">
      <tr>
        <td style="width:33.33%;padding-right:4px;">
          <div style="height:4px;border-radius:99px;background:${placedColor};"></div>
          <div style="font-size:11px;font-weight:600;color:#081B33;margin-top:6px;">Placed</div>
        </td>
        <td style="width:33.33%;padding:0 2px;">
          <div style="height:4px;border-radius:99px;background:${transitColor};"></div>
          <div style="font-size:11px;font-weight:${step === "transit" || step === "delivered" || step === "hold" ? "600" : "500"};color:${step === "hold" ? "#B45309" : step === "transit" || step === "delivered" ? "#081B33" : "#94A3B8"};margin-top:6px;">${midLabel}</div>
        </td>
        <td style="width:33.33%;padding-left:4px;">
          <div style="height:4px;border-radius:99px;background:${endColor};"></div>
          <div style="font-size:11px;font-weight:${step === "delivered" || step === "cancelled" ? "600" : "500"};color:${step === "cancelled" ? "#BE123C" : step === "delivered" ? "#047857" : "#94A3B8"};margin-top:6px;">${endLabel}</div>
        </td>
      </tr>
    </table>
  `;
}
function renderPrimaryButtonHtml(label, href, tone = "orange") {
  const safeHref = escapeHtml(href);
  const bg = tone === "navy" ? "#081B33" : "#FF5500";
  return `
    <div style="margin-top:22px;">
      <a href="${safeHref}" style="display:inline-block;padding:12px 24px;border-radius:10px;background:${bg};color:#ffffff;font-size:13.5px;font-weight:600;letter-spacing:0.1px;text-decoration:none;">
        ${escapeHtml(label)}
      </a>
    </div>
  `;
}
function renderRodrowShell(params) {
  const siteBase = resolveDefaultSiteUrl(params.branding?.siteUrl);
  const logoUrl = escapeHtml(resolveEmailLogoUrl(params.branding));
  const supportPhone = escapeHtml(params.branding?.supportPhone || "+880 1700-000000");
  const supportEmailRaw = (params.branding?.supportEmail || "support@rodrow.com").trim();
  const supportEmail = escapeHtml(supportEmailRaw);
  const supportAddress = escapeHtml(params.branding?.supportAddress || "Banani, Dhaka 1213, Bangladesh");
  const year = (/* @__PURE__ */ new Date()).getFullYear();
  const toneColor = params.statusTone === "emerald" ? "#059669" : params.statusTone === "navy" ? "#1E3A8A" : params.statusTone === "amber" ? "#B45309" : params.statusTone === "rose" ? "#BE123C" : "#E04800";
  const statusHtml = params.statusLabel ? `<span style="font-size:11px;font-weight:700;letter-spacing:0.9px;text-transform:uppercase;color:${toneColor};">${escapeHtml(params.statusLabel)}</span>` : "";
  const eyebrowHtml = params.eyebrow ? `<div style="font-size:11.5px;font-weight:600;letter-spacing:0.4px;color:#64748B;margin-bottom:8px;">${escapeHtml(params.eyebrow)}</div>` : "";
  const footerNote = escapeHtml(
    params.footerReason || "Sent because you have an account or order with RODROW."
  );
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${params.brand}</title>
</head>
<body style="margin:0;padding:0;background:#F3F5F8;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#081B33;-webkit-font-smoothing:antialiased;">
  <table role="presentation" style="width:100%;border-collapse:collapse;background:#F3F5F8;">
    <tr>
      <td align="center" style="padding:28px 12px 36px;">
        <table role="presentation" style="width:100%;max-width:600px;border-collapse:collapse;background:#FFFFFF;border:1px solid #E5E9F0;border-radius:16px;overflow:hidden;">
          <!-- Razor-thin Brand Accent -->
          <tr>
            <td style="height:4px;background:linear-gradient(90deg,#FF5500 0%,#FF8A00 55%,#081B33 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Clean Logo Header -->
          <tr>
            <td style="padding:24px 28px 20px;border-bottom:1px solid #EEF2F6;background:#FFFFFF;">
              <table role="presentation" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="vertical-align:middle;">
                    <a href="${escapeHtml(siteBase)}" style="text-decoration:none;display:inline-block;">
                      <img src="${logoUrl}" alt="${params.brand}" width="138" style="display:block;height:30px;width:auto;max-width:160px;border:0;font-size:20px;font-weight:800;letter-spacing:0.8px;color:#081B33;" />
                    </a>
                  </td>
                  <td style="text-align:right;vertical-align:middle;">
                    ${statusHtml}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Content -->
          <tr>
            <td style="padding:28px 28px 30px;background:#FFFFFF;">
              ${eyebrowHtml}
              ${params.bodyHtml}
            </td>
          </tr>

          <!-- Refined Footer -->
          <tr>
            <td style="padding:22px 28px;background:#081B33;color:#CBD5E1;">
              <table role="presentation" style="width:100%;border-collapse:collapse;">
                <tr>
                  <td style="padding-bottom:14px;border-bottom:1px solid #1E3250;">
                    <table role="presentation" style="width:100%;border-collapse:collapse;">
                      <tr>
                        <td style="font-size:13px;font-weight:700;letter-spacing:0.8px;color:#FFFFFF;vertical-align:middle;">
                          ${params.brand}
                        </td>
                        <td style="text-align:right;vertical-align:middle;font-size:12px;">
                          <a href="${escapeHtml(siteBase)}/shop" style="color:#E2E8F0;text-decoration:none;margin-left:14px;">Shop</a>
                          <a href="${escapeHtml(siteBase)}/track" style="color:#E2E8F0;text-decoration:none;margin-left:14px;">Track Order</a>
                          <a href="${escapeHtml(siteBase)}/account" style="color:#E2E8F0;text-decoration:none;margin-left:14px;">Account</a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
                <tr>
                  <td style="padding-top:14px;font-size:11.5px;line-height:1.65;color:#94A3B8;">
                    <div style="color:#CBD5E1;">${supportAddress}</div>
                    <div>
                      <a href="mailto:${supportEmail}" style="color:#CBD5E1;text-decoration:none;">${supportEmail}</a>
                      <span style="color:#475569;padding:0 6px;">&middot;</span>
                      <span>${supportPhone}</span>
                    </div>
                    <div style="margin-top:8px;color:#64748B;">
                      ${footerNote}
                    </div>
                    <div style="margin-top:6px;color:#64748B;">
                      &copy; ${year} ${params.brand}. All rights reserved.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
function renderBrevoEmailContent(payload, senderName, branding) {
  const rawBrand = (senderName || "RODROW").trim() || "RODROW";
  const brand = escapeHtml(rawBrand);
  const toName = escapeHtml(payload.toName || "there");
  const siteBase = resolveDefaultSiteUrl(branding?.siteUrl);
  if (payload.type === "order_confirmation") {
    const orderNumber = escapeHtml(payload.orderNumber);
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const trxId = payload.trxId ? escapeHtml(payload.trxId) : "";
    const district = escapeHtml(payload.district || "");
    const address = escapeHtml(payload.address || "");
    const phone = escapeHtml(payload.phone || "");
    const itemRowsHtml = renderItemRowsHtml(payload.items, siteBase, branding?.cdnBase);
    const breakdownHtml = renderFinancialBreakdownHtml({
      subtotal: payload.subtotal,
      deliveryCharge: payload.deliveryCharge,
      codFee: payload.codFee,
      discount: payload.discount,
      couponCode: payload.couponCode,
      total: payload.total,
      district: payload.district,
      items: payload.items
    });
    const trackUrl = `${siteBase}/track?order=${encodeURIComponent(payload.orderNumber)}`;
    const subject2 = `Order ${payload.orderNumber} is confirmed | ${rawBrand}`;
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: `Order ${payload.orderNumber}`,
      statusLabel: "Confirmed",
      statusTone: "orange",
      branding,
      footerReason: `You're receiving this receipt for order ${payload.orderNumber}.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          We've got your order.
        </h1>
        <p style="margin:0;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, thanks for shopping with ${brand}. Your order <strong style="color:#081B33;">#${orderNumber}</strong> is confirmed and our Dhaka desk is preparing your parcel.
        </p>
        ${renderOrderProgressHtml("placed")}
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:14px 16px;margin-bottom:18px;font-size:13px;color:#334155;line-height:1.7;">
          <div><strong style="color:#081B33;">Customer:</strong> ${toName} &middot; ${phone}</div>
          <div><strong style="color:#081B33;">Order ID:</strong> <span style="font-family:monospace;font-weight:700;color:#FF5500;">${orderNumber}</span></div>
          <div><strong style="color:#081B33;">Payment:</strong> ${paymentLabel}${trxId ? ` &middot; TrxID <strong style="color:#081B33;">${trxId}</strong>` : ""}</div>
          <div><strong style="color:#081B33;">Deliver to:</strong> ${address}, ${district}</div>
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #E2E8F0;border-bottom:1px solid #E2E8F0;">
          <thead>
            <tr>
              <th colspan="2" style="padding:10px 0;text-align:left;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Items Ordered</th>
              <th style="padding:10px 0;text-align:right;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        ${breakdownHtml}
        ${renderPrimaryButtonHtml("Track Your Order", trackUrl, "orange")}
      `
    });
    const discountNote = payload.discount > 0 ? ` Discount (${payload.couponCode ? `Coupon ${payload.couponCode}` : "Promo"}): -${formatBdtEmail(payload.discount)}.` : "";
    const textContent2 = `Hi ${payload.toName || "there"}, your ${rawBrand} order ${payload.orderNumber} is confirmed. Subtotal: ${formatBdtEmail(payload.subtotal)}, Total: ${formatBdtEmail(payload.total)} via ${formatPaymentLabel(payload.paymentMethod)}.${discountNote} Deliver to: ${payload.address}, ${payload.district}. Track: ${trackUrl}`;
    return { subject: subject2, htmlContent: htmlContent2, textContent: textContent2 };
  }
  if (payload.type === "order_in_transit") {
    const orderNumber = escapeHtml(payload.orderNumber);
    const courierProvider = payload.courierProvider ? escapeHtml(payload.courierProvider) : "Courier Partner";
    const trackingCode = payload.trackingCode ? escapeHtml(payload.trackingCode) : "";
    const district = escapeHtml(payload.district || "");
    const address = escapeHtml(payload.address || "");
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items, siteBase, branding?.cdnBase);
    const breakdownHtml = renderFinancialBreakdownHtml({
      subtotal: payload.subtotal,
      deliveryCharge: payload.deliveryCharge,
      codFee: payload.codFee,
      discount: payload.discount,
      couponCode: payload.couponCode,
      total: payload.total,
      district: payload.district,
      items: payload.items
    });
    const trackUrl = `${siteBase}/track?order=${encodeURIComponent(payload.orderNumber)}`;
    const pathaoUrl = payload.courierProvider?.trim().toLowerCase() === "pathao" && payload.trackingCode?.trim() ? getPathaoPublicTrackingUrl(payload.trackingCode.trim()) : "";
    const subject2 = `Shipped: Order ${payload.orderNumber} is ${payload.statusLabel || "on the way"} | ${rawBrand}`;
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: `Order ${payload.orderNumber}`,
      statusLabel: payload.statusLabel || "Shipped",
      statusTone: "orange",
      branding,
      footerReason: `Shipping update for order ${payload.orderNumber}.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Your parcel is on the way!
        </h1>
        <p style="margin:0;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, great news &mdash; order <strong style="color:#081B33;">#${orderNumber}</strong> has been handed over to our courier and is headed to ${district}. Please keep your phone active for the delivery rider.
        </p>
        ${renderOrderProgressHtml("transit")}
        <div style="background:#FFF7ED;border:1px solid #FED7AA;border-radius:12px;padding:16px 18px;margin-bottom:18px;font-size:13.5px;color:#081B33;line-height:1.7;">
          <div><strong style="color:#9A3412;">Customer:</strong> ${toName}</div>
          <div><strong style="color:#9A3412;">Order ID:</strong> <span style="font-family:monospace;font-weight:700;">${orderNumber}</span></div>
          <div><strong style="color:#9A3412;">Courier Partner:</strong> ${courierProvider}</div>
          ${trackingCode ? `<div><strong style="color:#9A3412;">Consignment / Tracking ID:</strong> <span style="font-family:monospace;font-weight:800;color:#FF5500;letter-spacing:0.3px;">${trackingCode}</span></div>` : ""}
          <div><strong style="color:#9A3412;">Deliver to:</strong> ${address}, ${district}</div>
          <div><strong style="color:#9A3412;">Payment:</strong> ${paymentLabel}</div>
        </div>
        <div style="margin:0 0 20px;">
          ${renderPrimaryButtonHtml("Track Package Live", trackUrl, "orange")}
          ${pathaoUrl ? `<a href="${escapeHtml(pathaoUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin-left:8px;margin-top:6px;padding:11px 18px;border-radius:8px;border:1px solid #FF5500;background:#FFFFFF;color:#FF5500;font-size:13.5px;font-weight:700;text-decoration:none;">Track via Pathao</a>` : ""}
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #E2E8F0;border-bottom:1px solid #E2E8F0;">
          <thead>
            <tr>
              <th colspan="2" style="padding:10px 0;text-align:left;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Items in Parcel</th>
              <th style="padding:10px 0;text-align:right;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        ${breakdownHtml}
        <p style="margin:16px 0 0;font-size:12px;color:#64748B;line-height:1.6;">
          Tracking link: <a href="${escapeHtml(trackUrl)}" style="color:#FF5500;word-break:break-all;text-decoration:none;">${escapeHtml(trackUrl)}</a>
          ${pathaoUrl ? `<br/>Pathao Direct Tracking: <a href="${escapeHtml(pathaoUrl)}" style="color:#FF5500;word-break:break-all;text-decoration:none;">${escapeHtml(pathaoUrl)}</a>` : ""}
        </p>
      `
    });
    const textContent2 = `Hi ${payload.toName || "there"}, your ${rawBrand} order ${payload.orderNumber} is ${payload.statusLabel || "Shipped"} via ${payload.courierProvider || "Courier"}${payload.trackingCode ? ` (Tracking ID: ${payload.trackingCode})` : ""}. Deliver to: ${payload.address}, ${payload.district}. Total: ${formatBdtEmail(payload.total)}. Track live: ${trackUrl}${pathaoUrl ? ` | Track via Pathao: ${pathaoUrl}` : ""}`;
    return { subject: subject2, htmlContent: htmlContent2, textContent: textContent2 };
  }
  if (payload.type === "order_delivered") {
    const orderNumber = escapeHtml(payload.orderNumber);
    const district = escapeHtml(payload.district || "");
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items, siteBase, branding?.cdnBase);
    const breakdownHtml = renderFinancialBreakdownHtml({
      subtotal: payload.subtotal,
      deliveryCharge: payload.deliveryCharge,
      codFee: payload.codFee,
      discount: payload.discount,
      couponCode: payload.couponCode,
      total: payload.total,
      district: payload.district,
      items: payload.items
    });
    const subject2 = `Delivered: Order ${payload.orderNumber} | ${rawBrand}`;
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: `Order ${payload.orderNumber}`,
      statusLabel: "Delivered",
      statusTone: "emerald",
      branding,
      footerReason: `Delivery confirmation for order ${payload.orderNumber}.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Package delivered &mdash; enjoy your order!
        </h1>
        <p style="margin:0;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, order <strong style="color:#081B33;">#${orderNumber}</strong> has been delivered in ${district}. Thank you for shopping with ${brand}!
        </p>
        ${renderOrderProgressHtml("delivered")}
        <div style="background:#ECFDF5;border:1px solid #A7F3D0;border-radius:12px;padding:16px 18px;margin-bottom:18px;font-size:13.5px;color:#065F46;line-height:1.65;">
          <div><strong>Customer:</strong> ${toName} &middot; <strong>Order ID:</strong> <span style="font-family:monospace;">${orderNumber}</span></div>
          <div><strong>Paid / Method:</strong> <span style="font-variant-numeric:tabular-nums;">${formatBdtEmail(payload.total)}</span> &middot; ${paymentLabel}</div>
          <div style="margin-top:4px;">Happy with your parcel? Share a verified photo review from your account to help fellow shoppers.</div>
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #E2E8F0;border-bottom:1px solid #E2E8F0;">
          <thead>
            <tr>
              <th colspan="2" style="padding:10px 0;text-align:left;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Delivered Items</th>
              <th style="padding:10px 0;text-align:right;font-size:11px;letter-spacing:0.6px;text-transform:uppercase;color:#64748B;border-bottom:1px solid #EEF2F6;">Amount</th>
            </tr>
          </thead>
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        ${breakdownHtml}
        ${renderPrimaryButtonHtml("View Order & Leave a Review", `${siteBase}/account`, "navy")}
      `
    });
    const textContent2 = `Hi ${payload.toName || "there"}, your ${rawBrand} order ${payload.orderNumber} (${formatBdtEmail(payload.total)}) has been delivered in ${payload.district}. Leave a verified review at ${siteBase}/account.`;
    return { subject: subject2, htmlContent: htmlContent2, textContent: textContent2 };
  }
  if (payload.type === "order_on_hold") {
    const orderNumber = escapeHtml(payload.orderNumber);
    const holdReason = escapeHtml(
      payload.holdReason || "We paused dispatch briefly to double-check your payment or delivery details."
    );
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items, siteBase, branding?.cdnBase);
    const supportPhone = escapeHtml(payload.supportPhone || branding?.supportPhone || "+880 1700-000000");
    const supportEmail = escapeHtml(payload.supportEmail || branding?.supportEmail || "support@rodrow.com");
    const subject2 = `Quick check needed: Order ${payload.orderNumber} | ${rawBrand}`;
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: `Order ${payload.orderNumber}`,
      statusLabel: "On Hold",
      statusTone: "amber",
      branding: {
        ...branding,
        ...payload.supportPhone ? { supportPhone: payload.supportPhone } : {},
        ...payload.supportEmail ? { supportEmail: payload.supportEmail } : {}
      },
      footerReason: `Action needed on order ${payload.orderNumber}.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          A quick pause on your order.
        </h1>
        <p style="margin:0;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, we're holding order <strong style="color:#081B33;">#${orderNumber}</strong> for a moment so we can verify details before handing it to the courier.
        </p>
        ${renderOrderProgressHtml("hold")}
        <div style="background:#FFFBEB;border:1px solid #FDE68A;border-radius:12px;padding:16px 18px;margin-bottom:20px;font-size:13.5px;color:#78350F;line-height:1.65;">
          <div><strong>Note from our team:</strong> ${holdReason}</div>
          <div style="margin-top:4px;"><strong>Order value:</strong> <span style="font-variant-numeric:tabular-nums;">${formatBdtEmail(payload.total)}</span> &middot; ${paymentLabel}</div>
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #E2E8F0;border-bottom:1px solid #E2E8F0;">
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        <p style="margin:18px 0 0;font-size:13px;color:#475569;line-height:1.65;">
          Just reply to this email or reach us at <strong style="color:#081B33;">${supportPhone}</strong> / <strong style="color:#081B33;">${supportEmail}</strong> and we'll get your parcel moving right away.
        </p>
      `
    });
    const textContent2 = `Hi ${payload.toName || "there"}, order ${payload.orderNumber} (${formatBdtEmail(payload.total)}) is temporarily on hold. Note: ${payload.holdReason}. Reply or reach ${payload.supportPhone || "+880 1700-000000"} / ${payload.supportEmail || "support@rodrow.com"} to resume dispatch.`;
    return { subject: subject2, htmlContent: htmlContent2, textContent: textContent2 };
  }
  if (payload.type === "order_cancelled") {
    const orderNumber = escapeHtml(payload.orderNumber);
    const cancelReason = escapeHtml(
      payload.cancelReason || "Cancelled per request or due to verification and stock checks."
    );
    const paymentLabel = escapeHtml(formatPaymentLabel(payload.paymentMethod));
    const itemRowsHtml = renderItemRowsHtml(payload.items, siteBase, branding?.cdnBase);
    const supportPhone = escapeHtml(payload.supportPhone || branding?.supportPhone || "+880 1700-000000");
    const supportEmail = escapeHtml(payload.supportEmail || branding?.supportEmail || "support@rodrow.com");
    const refundNote = payload.paymentMethod !== "cod" ? "If you sent money via bKash, Nagad, Rocket, or Upay, our team will verify and return any eligible amount within 24\u201348 hours." : "Since you chose Cash on Delivery, nothing was charged.";
    const subject2 = `Order ${payload.orderNumber} cancelled | ${rawBrand}`;
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: `Order ${payload.orderNumber}`,
      statusLabel: "Cancelled",
      statusTone: "rose",
      branding: {
        ...branding,
        ...payload.supportPhone ? { supportPhone: payload.supportPhone } : {},
        ...payload.supportEmail ? { supportEmail: payload.supportEmail } : {}
      },
      footerReason: `Cancellation notice for order ${payload.orderNumber}.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Your order has been cancelled.
        </h1>
        <p style="margin:0;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, order <strong style="color:#081B33;">#${orderNumber}</strong> is now closed and will not be dispatched.
        </p>
        ${renderOrderProgressHtml("cancelled")}
        <div style="background:#FFF1F2;border:1px solid #FECDD3;border-radius:12px;padding:16px 18px;margin-bottom:20px;font-size:13.5px;color:#881337;line-height:1.65;">
          <div><strong>Reason:</strong> ${cancelReason}</div>
          <div style="margin-top:4px;"><strong>Order value:</strong> <span style="font-variant-numeric:tabular-nums;">${formatBdtEmail(payload.total)}</span> &middot; ${paymentLabel}</div>
          <div style="margin-top:6px;font-size:12.5px;color:#9F1239;">${refundNote}</div>
        </div>
        <table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid #E2E8F0;border-bottom:1px solid #E2E8F0;">
          <tbody>
            ${itemRowsHtml}
          </tbody>
        </table>
        <p style="margin:18px 0 0;font-size:13px;color:#475569;line-height:1.65;">
          Need to reorder or ask a question? Contact <strong style="color:#081B33;">${supportPhone}</strong> or <strong style="color:#081B33;">${supportEmail}</strong>.
        </p>
      `
    });
    const textContent2 = `Hi ${payload.toName || "there"}, your ${rawBrand} order ${payload.orderNumber} (${formatBdtEmail(payload.total)}) has been cancelled. Reason: ${payload.cancelReason}. ${refundNote}`;
    return { subject: subject2, htmlContent: htmlContent2, textContent: textContent2 };
  }
  if (payload.type === "custom_manual") {
    const cleanSubject = (payload.subject || "").trim() || `Note regarding your order`;
    const headline = escapeHtml((payload.headline || "").trim() || cleanSubject);
    const badgeText = (payload.badgeText || "").trim().toUpperCase().slice(0, 24);
    const orderNumber = payload.orderNumber?.trim() ? payload.orderNumber.trim() : "";
    const paragraphsHtml = String(payload.message || "").split(/\n{2,}/).map((block) => block.trim()).filter(Boolean).map((block) => {
      const lines = block.split("\n").map((line) => escapeHtml(line)).join("<br />");
      return `<p style="margin:0 0 14px;font-size:14.5px;color:#334155;line-height:1.7;">${lines}</p>`;
    }).join("");
    const rawCtaUrl = (payload.ctaUrl || "").trim();
    const safeCtaUrl = sanitizeHttpUrl(rawCtaUrl);
    const safeCtaLabel = (payload.ctaLabel || "Open Store").trim();
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: orderNumber ? `Order ${orderNumber}` : void 0,
      statusLabel: badgeText || void 0,
      statusTone: "orange",
      branding,
      footerReason: orderNumber ? `Follow-up note regarding order ${orderNumber}.` : `A personal note from our team in Dhaka.`,
      bodyHtml: `
        <h1 style="margin:0 0 14px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          ${headline}
        </h1>
        <p style="margin:0 0 14px;font-size:14.5px;font-weight:600;color:#081B33;">Hi ${toName},</p>
        ${paragraphsHtml || '<p style="margin:0 0 14px;font-size:14.5px;color:#334155;line-height:1.7;">We wanted to check in regarding your order.</p>'}
        ${orderNumber ? `<div style="background:#F8FAFC;border-radius:10px;padding:12px 16px;margin:16px 0 4px;font-size:13px;color:#475569;">Reference order: <strong style="color:#081B33;font-variant-numeric:tabular-nums;">${escapeHtml(orderNumber)}</strong></div>` : ""}
        ${safeCtaUrl ? renderPrimaryButtonHtml(safeCtaLabel, safeCtaUrl, "orange") : ""}
        <p style="margin:24px 0 0;font-size:13.5px;color:#64748B;">
          Warm regards,<br /><strong style="color:#081B33;">The ${brand} Team</strong>
        </p>
      `
    });
    const textContent2 = `Hi ${payload.toName || "there"},

${payload.message}${orderNumber ? `
Reference order: ${orderNumber}` : ""}${safeCtaUrl ? `
${safeCtaLabel}: ${rawCtaUrl}` : ""}

\u2014 The ${rawBrand} Team`;
    return { subject: `${cleanSubject} | ${rawBrand}`, htmlContent: htmlContent2, textContent: textContent2 };
  }
  if (payload.type === "password_reset_notice") {
    const requestedAt = escapeHtml(payload.requestedAt || (/* @__PURE__ */ new Date()).toISOString());
    const subject2 = `Password reset requested | ${rawBrand}`;
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: "Account Security",
      statusLabel: "Security",
      statusTone: "navy",
      branding,
      footerReason: `Security alert for your ${rawBrand} sign-in.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Password reset requested.
        </h1>
        <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, someone asked to reset the password on your ${brand} account at <strong style="color:#081B33;">${requestedAt}</strong>.
        </p>
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px 18px;font-size:13.5px;color:#334155;line-height:1.65;">
          Open the verification link from our separate authentication email to set a new password. If this wasn't you, ignore this message &mdash; your password stays untouched.
        </div>
      `
    });
    const textContent2 = `Hi ${payload.toName || "there"}, a password reset was requested for your ${rawBrand} account at ${payload.requestedAt}.`;
    return { subject: subject2, htmlContent: htmlContent2, textContent: textContent2 };
  }
  if (payload.type === "email_change_alert") {
    const previousEmail = escapeHtml(payload.previousEmail || "");
    const newEmail = escapeHtml(payload.newEmail || "");
    const requestedAt = escapeHtml(payload.requestedAt || (/* @__PURE__ */ new Date()).toISOString());
    const subject2 = `Confirm your email update | ${rawBrand}`;
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: "Account Security",
      statusLabel: "Email Update",
      statusTone: "navy",
      branding,
      footerReason: `Sent because an email update was initiated on your account.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Confirm your email update.
        </h1>
        <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, an email change was requested for your ${brand} account on <strong style="color:#081B33;">${requestedAt}</strong>.
        </p>
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px 18px;margin-bottom:16px;font-size:13.5px;color:#081B33;line-height:1.75;">
          <div><span style="color:#64748B;">Current:</span> <strong>${previousEmail}</strong></div>
          <div><span style="color:#64748B;">Requested:</span> <strong style="color:#FF5500;">${newEmail}</strong></div>
        </div>
        <p style="margin:0;font-size:13px;color:#475569;line-height:1.65;">
          Tap the verification link sent to your new inbox to finish switching. Didn't make this request? Reset your password right away.
        </p>
      `
    });
    const textContent2 = `Hi ${payload.toName || "there"}, an email change from ${payload.previousEmail} to ${payload.newEmail} was requested at ${payload.requestedAt}.`;
    return { subject: subject2, htmlContent: htmlContent2, textContent: textContent2 };
  }
  if (payload.type === "verify_email") {
    const safeActionUrl = sanitizeHttpUrl(payload.actionUrl) || `${siteBase}/account`;
    const subject2 = `Confirm your email address | ${rawBrand}`;
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: "Account Setup",
      statusLabel: "Verify Email",
      statusTone: "orange",
      branding,
      footerReason: `Sent because an account was created at ${rawBrand} with this email address.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          One quick click to get started.
        </h1>
        <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, thanks for joining ${brand}. Confirm your email address below so you can place orders, track deliveries live, and save addresses.
        </p>
        ${renderPrimaryButtonHtml("Verify Email Address", safeActionUrl, "orange")}
        <p style="margin:18px 0 0;font-size:12.5px;color:#64748B;line-height:1.6;">
          If the button doesn&apos;t open, copy and paste this link into your browser:<br />
          <a href="${escapeHtml(safeActionUrl)}" style="color:#FF5500;word-break:break-all;text-decoration:none;">${escapeHtml(safeActionUrl)}</a>
        </p>
        <p style="margin:14px 0 0;font-size:12px;color:#94A3B8;line-height:1.6;">
          Didn&apos;t sign up for ${brand}? You can safely ignore this email.
        </p>
      `
    });
    const textContent2 = `Hi ${payload.toName || "there"}, confirm your ${rawBrand} email address by visiting: ${safeActionUrl}`;
    return { subject: subject2, htmlContent: htmlContent2, textContent: textContent2 };
  }
  if (payload.type === "password_reset") {
    const safeActionUrl = sanitizeHttpUrl(payload.actionUrl) || `${siteBase}/login`;
    const subject2 = `Reset your password | ${rawBrand}`;
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: "Security Request",
      statusLabel: "Reset Password",
      statusTone: "navy",
      branding,
      footerReason: `Sent because a password reset was requested for your ${rawBrand} account.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Choose a new password.
        </h1>
        <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, we received a request to reset your ${brand} password. Click the button below to set a new password securely.
        </p>
        ${renderPrimaryButtonHtml("Reset Password", safeActionUrl, "navy")}
        <p style="margin:18px 0 0;font-size:12.5px;color:#64748B;line-height:1.6;">
          If the button doesn&apos;t work, paste this link into your browser:<br />
          <a href="${escapeHtml(safeActionUrl)}" style="color:#FF5500;word-break:break-all;text-decoration:none;">${escapeHtml(safeActionUrl)}</a>
        </p>
        <p style="margin:14px 0 0;font-size:12px;color:#94A3B8;line-height:1.6;">
          If you didn&apos;t request a password reset, ignore this message \u2014 your current password stays unchanged.
        </p>
      `
    });
    const textContent2 = `Hi ${payload.toName || "there"}, reset your ${rawBrand} password here: ${safeActionUrl}`;
    return { subject: subject2, htmlContent: htmlContent2, textContent: textContent2 };
  }
  if (payload.type === "email_change") {
    const previousEmail = escapeHtml(payload.previousEmail);
    const newEmail = escapeHtml(payload.newEmail);
    const safeActionUrl = sanitizeHttpUrl(payload.actionUrl) || `${siteBase}/account`;
    const subject2 = `Confirm your new email address | ${rawBrand}`;
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: "Account Security",
      statusLabel: "Confirm Change",
      statusTone: "amber",
      branding,
      footerReason: `Sent to confirm an email address update on your ${rawBrand} account.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Approve your email update.
        </h1>
        <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, confirm the switch below to start signing in to ${brand} with your new email address.
        </p>
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px 18px;margin-bottom:16px;font-size:13.5px;color:#081B33;line-height:1.75;">
          <div><span style="color:#64748B;">Previous:</span> <strong>${previousEmail}</strong></div>
          <div><span style="color:#64748B;">New email:</span> <strong style="color:#FF5500;">${newEmail}</strong></div>
        </div>
        ${renderPrimaryButtonHtml("Confirm New Email", safeActionUrl, "orange")}
        <p style="margin:18px 0 0;font-size:12px;color:#94A3B8;line-height:1.6;">
          Didn&apos;t request this update? Do not click the link and secure your account right away.
        </p>
      `
    });
    const textContent2 = `Hi ${payload.toName || "there"}, confirm changing your ${rawBrand} email from ${payload.previousEmail} to ${payload.newEmail}: ${safeActionUrl}`;
    return { subject: subject2, htmlContent: htmlContent2, textContent: textContent2 };
  }
  if (payload.type === "test_email") {
    const sentAt = escapeHtml(payload.sentAt || (/* @__PURE__ */ new Date()).toISOString());
    const triggeredBy = escapeHtml(payload.triggeredBy || "Admin Console");
    const recipient = escapeHtml(payload.toEmail);
    const subject2 = `Email delivery check | ${rawBrand}`;
    const htmlContent2 = renderRodrowShell({
      brand,
      eyebrow: "Store Diagnostics",
      statusLabel: "Delivered",
      statusTone: "emerald",
      branding,
      footerReason: `Triggered manually from your store admin console.`,
      bodyHtml: `
        <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
          Your inbox is connected.
        </h1>
        <p style="margin:0 0 18px;font-size:14.5px;color:#475569;line-height:1.65;">
          Hi ${toName}, outgoing mail for ${brand} is working smoothly. Order receipts, shipping updates, and customer follow-ups will arrive looking just like this.
        </p>
        <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:12px;padding:16px 18px;font-size:13px;color:#334155;line-height:1.8;">
          <div><strong style="color:#081B33;">Recipient:</strong> ${recipient}</div>
          <div><strong style="color:#081B33;">Triggered by:</strong> ${triggeredBy}</div>
          <div><strong style="color:#081B33;">Timestamp:</strong> ${sentAt}</div>
        </div>
      `
    });
    const textContent2 = `${rawBrand} email delivery check succeeded for ${payload.toEmail} at ${payload.sentAt}.`;
    return { subject: subject2, htmlContent: htmlContent2, textContent: textContent2 };
  }
  const subject = `Glad you're here | ${rawBrand}`;
  const htmlContent = renderRodrowShell({
    brand,
    eyebrow: "New Account",
    statusLabel: "Welcome",
    statusTone: "orange",
    branding,
    footerReason: `Sent because you just created an account with ${rawBrand}.`,
    bodyHtml: `
      <h1 style="margin:0 0 10px;font-size:22px;line-height:1.25;font-weight:700;color:#081B33;letter-spacing:-0.3px;">
        Glad you're here, ${toName}.
      </h1>
      <p style="margin:0 0 16px;font-size:14.5px;color:#475569;line-height:1.65;">
        Your ${brand} account is ready. Built for everyday carry, clean tech, and breathable essentials &mdash; delivered across all 64 districts with bKash, Nagad, Rocket, Upay, or Cash on Delivery.
      </p>
      <div style="background:#F8FAFC;border-radius:12px;padding:16px 18px;font-size:13px;color:#334155;line-height:1.75;">
        <div><strong style="color:#081B33;">Fast Dispatch:</strong> Inside Dhaka within 24\u201348 hours</div>
        <div><strong style="color:#081B33;">Easy Tracking:</strong> Live status anytime with your order ID</div>
        <div><strong style="color:#081B33;">7-Day Exchange:</strong> Hassle-free sizing &amp; defect replacement</div>
      </div>
      ${renderPrimaryButtonHtml("Explore the Shop", `${siteBase}/shop`, "orange")}
    `
  });
  const textContent = `Glad you're here, ${payload.toName || "there"}! Your ${rawBrand} account is ready. Explore the shop: ${siteBase}/shop`;
  return { subject, htmlContent, textContent };
}
async function sendTransactionalEmail(brevoConfig, payload, options) {
  if (brevoConfig?.enabled === false) {
    return { sent: false, skipped: true, reason: "Brevo transactional email is disabled in Store Settings" };
  }
  if (!isDeliverableCustomerEmail(payload.toEmail)) {
    return { sent: false, skipped: true, reason: "Recipient email is not deliverable" };
  }
  const envCfg = getBrevoEnvConfig();
  const apiKey = normalizeBrevoApiKey(brevoConfig?.apiKey ?? envCfg.apiKey);
  const senderEmail = normalizeBrevoSenderEmail(brevoConfig?.senderEmail || envCfg.senderEmail);
  const senderName = (brevoConfig?.senderName || envCfg.senderName || "RODROW").trim();
  if (!apiKey || !BASIC_EMAIL_REGEX.test(senderEmail)) {
    return { sent: false, skipped: true, reason: "Brevo API key or sender email is not configured" };
  }
  const keyDiag = getBrevoKeyDiagnostics(apiKey);
  if (keyDiag.format === "smtp_key") {
    return {
      sent: false,
      skipped: false,
      reason: 'Wrong Brevo key type: BREVO_API_KEY is an SMTP key (xsmtpsib-...). Create an API v3 key starting with "xkeysib-" under Brevo \u2192 SMTP & API \u2192 API Keys.'
    };
  }
  if (keyDiag.format === "masked") {
    return {
      sent: false,
      skipped: false,
      reason: "Masked Brevo API key detected. Generate a new v3 API key (xkeysib-...) in Brevo \u2192 SMTP & API \u2192 API Keys and copy the complete key."
    };
  }
  const fetchFn = options?.fetchImpl ?? (typeof fetch === "function" ? fetch : void 0);
  if (!fetchFn) {
    return { sent: false, skipped: true, reason: "Fetch API unavailable" };
  }
  const { subject, htmlContent, textContent } = renderBrevoEmailContent(payload, senderName, {
    siteUrl: brevoConfig?.siteUrl,
    logoUrl: brevoConfig?.logoUrl,
    cdnBase: brevoConfig?.cdnBase,
    supportPhone: brevoConfig?.supportPhone,
    supportEmail: brevoConfig?.supportEmail,
    supportAddress: brevoConfig?.supportAddress
  });
  const candidateSupport = normalizeBrevoSenderEmail(brevoConfig?.supportEmail || "");
  const senderDomain = senderEmail.split("@")[1]?.toLowerCase() || "";
  const isUnconfiguredDefaultSupport = candidateSupport === "support@rodrow.com" && senderDomain !== "rodrow.com";
  const replyToEmail = candidateSupport && isDeliverableCustomerEmail(candidateSupport) && !isUnconfiguredDefaultSupport ? candidateSupport : senderEmail;
  const timeoutMs = options?.timeoutMs ?? 1e4;
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetchFn(BREVO_SMTP_ENDPOINT, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": apiKey
      },
      body: JSON.stringify({
        sender: {
          name: senderName,
          email: senderEmail
        },
        replyTo: {
          name: senderName,
          email: replyToEmail
        },
        to: [
          {
            email: payload.toEmail.trim(),
            name: (payload.toName || "Customer").trim().slice(0, 100)
          }
        ],
        subject,
        htmlContent,
        textContent
      }),
      ...controller ? { signal: controller.signal } : {}
    });
    if (!response.ok) {
      let detail = "";
      let errMessage = "";
      try {
        const errBody = await response.json();
        if (errBody?.message) {
          errMessage = errBody.message;
          detail = ` (${errBody.message})`;
        }
      } catch {
      }
      if (response.status === 401 && /key not found/i.test(errMessage)) {
        return {
          sent: false,
          skipped: false,
          reason: 'Brevo responded with HTTP 401 (Key not found). Verify BREVO_API_KEY is an active Brevo v3 API key starting with "xkeysib-" (from SMTP & API \u2192 API Keys, not SMTP or MCP), without extra quotes or deleted keys.'
        };
      }
      if (response.status === 401 && /ip|unrecognised/i.test(errMessage)) {
        return {
          sent: false,
          skipped: false,
          reason: `Brevo blocked the server IP (${errMessage}). Disable "Authorized IPs" in Brevo \u2192 Security \u2192 Authorized IPs or add the server IP to the allowlist.`
        };
      }
      if (response.status === 400 && /sender/i.test(errMessage)) {
        return {
          sent: false,
          skipped: false,
          reason: `Brevo rejected sender "${senderEmail}" (${errMessage}). Verify this email in Brevo \u2192 Senders, Domains & Dedicated IPs \u2192 Senders.`
        };
      }
      return {
        sent: false,
        skipped: false,
        reason: `Brevo responded with HTTP ${response.status}${detail}`
      };
    }
    return { sent: true };
  } catch (error) {
    return {
      sent: false,
      skipped: false,
      reason: error instanceof Error ? error.message : "Network error"
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// src/serverApp.ts
try {
  dns.setDefaultResultOrder("ipv4first");
} catch {
}
var appBaseDir = typeof __dirname === "string" && __dirname ? __dirname : process.cwd();
var BOOTSTRAP_ADMIN_EMAIL = "storerodrow@gmail.com";
function loadFirebaseAppletConfig() {
  const candidates = [
    path.resolve(appBaseDir, "firebase-applet-config.json"),
    path.resolve(appBaseDir, "..", "firebase-applet-config.json"),
    path.resolve(process.cwd(), "firebase-applet-config.json")
  ];
  for (const cfgPath of candidates) {
    try {
      if (fs.existsSync(cfgPath)) {
        return JSON.parse(fs.readFileSync(cfgPath, "utf-8"));
      }
    } catch {
    }
  }
  return {};
}
var firebaseConfig = loadFirebaseAppletConfig();
var firebaseProjectId = firebaseConfig.projectId || process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || "gen-lang-client-0462987006";
var firestoreDatabaseId = firebaseConfig.firestoreDatabaseId || "ai-studio-ec0b6b54-065a-4bd2-8563-d7a9f8349a5e";
var FIREBASE_CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
var cachedFirebaseCerts = null;
async function getFirebasePublicCerts(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedFirebaseCerts && cachedFirebaseCerts.expiresAt > now) {
    return cachedFirebaseCerts.certs;
  }
  const res = await fetch(FIREBASE_CERTS_URL, { headers: { accept: "application/json" } });
  if (!res.ok) {
    throw new Error(`Failed to load Firebase public certificates (HTTP ${res.status})`);
  }
  const certs = await res.json();
  const cacheControl = res.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) : 3600;
  cachedFirebaseCerts = { certs, expiresAt: now + maxAgeSec * 1e3 };
  return certs;
}
async function verifyFirebaseIdToken(rawToken) {
  if (!firebaseProjectId) return null;
  const parts = rawToken.split(".");
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  if (!headerB64 || !payloadB64 || !sigB64) return null;
  let header;
  let payload;
  try {
    header = JSON.parse(Buffer.from(headerB64, "base64url").toString("utf-8"));
    payload = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf-8"));
  } catch {
    return null;
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string" || !header.kid) {
    return null;
  }
  const nowSec = Math.floor(Date.now() / 1e3);
  const expectedIss = `https://securetoken.google.com/${firebaseProjectId}`;
  if (payload.aud !== firebaseProjectId || payload.iss !== expectedIss || typeof payload.sub !== "string" || payload.sub.length === 0 || payload.sub.length > 128 || typeof payload.exp !== "number" || payload.exp <= nowSec || typeof payload.iat !== "number" || payload.iat > nowSec + 300 || typeof payload.auth_time === "number" && payload.auth_time > nowSec + 300) {
    return null;
  }
  let certs = await getFirebasePublicCerts(false);
  let certPem = certs[header.kid];
  if (!certPem) {
    certs = await getFirebasePublicCerts(true);
    certPem = certs[header.kid];
  }
  if (!certPem) return null;
  const verifier = crypto.createVerify("RSA-SHA256");
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const signatureOk = verifier.verify(certPem, Buffer.from(sigB64, "base64url"));
  if (!signatureOk) return null;
  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email : void 0,
    email_verified: Boolean(payload.email_verified),
    name: typeof payload.name === "string" ? payload.name : void 0
  };
}
function getServerBrevoConfig(req, senderOverride, branding) {
  const apiKey = normalizeBrevoApiKey(process.env.BREVO_API_KEY || process.env.VITE_BREVO_API_KEY || "");
  const envSenderEmail = normalizeBrevoSenderEmail(
    process.env.BREVO_SENDER_EMAIL || process.env.VITE_BREVO_SENDER_EMAIL || ""
  );
  const overrideEmail = normalizeBrevoSenderEmail(senderOverride?.email || "");
  const senderEmail = overrideEmail || envSenderEmail;
  const senderName = (senderOverride?.name || process.env.BREVO_SENDER_NAME || process.env.VITE_BREVO_SENDER_NAME || "RODROW").toString().trim().slice(0, 80) || "RODROW";
  const isUnreachableOrigin = (url) => /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?(?:\/|$)/i.test(url) || /^https?:\/\/(?:ais-dev-|ais-pre-)[^/]+/i.test(url) || /^https?:\/\/(?:www\.)?rodrow\.com(?:\/|$)/i.test(url);
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "https";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000";
  const fallbackBase = `${proto}://${host}`.replace(/\/+$/, "");
  const brandingSite = typeof branding?.siteUrl === "string" ? branding.siteUrl.trim().replace(/\/+$/, "") : "";
  const envSite = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  const candidateSites = [envSite, brandingSite, fallbackBase].filter(Boolean);
  const siteUrl = candidateSites.find((u) => !isUnreachableOrigin(u)) || "https://rodrowstore.vercel.app";
  const cdnBase = ((typeof branding?.cdnBase === "string" ? branding.cdnBase.trim() : "") || (process.env.VITE_CLOUDFLARE_R2_PUBLIC_URL || "").trim()).replace(/\/+$/, "");
  const rawSupportEmail = typeof branding?.supportEmail === "string" ? branding.supportEmail.trim().slice(0, 120) : "";
  const senderDomain = senderEmail.split("@")[1]?.toLowerCase() || "";
  const supportEmail = !rawSupportEmail || rawSupportEmail.toLowerCase() === "support@rodrow.com" && senderDomain !== "rodrow.com" ? senderEmail || rawSupportEmail || void 0 : rawSupportEmail;
  return {
    apiKey,
    senderEmail,
    senderName,
    siteUrl,
    cdnBase: /^https?:\/\//i.test(cdnBase) ? cdnBase : void 0,
    logoUrl: typeof branding?.logoUrl === "string" ? branding.logoUrl.trim().slice(0, 400) : void 0,
    supportPhone: typeof branding?.supportPhone === "string" ? branding.supportPhone.slice(0, 40) : void 0,
    supportEmail,
    supportAddress: typeof branding?.supportAddress === "string" ? branding.supportAddress.slice(0, 200) : void 0
  };
}
function maskEmail(email) {
  const clean = email.trim();
  const atIdx = clean.indexOf("@");
  if (atIdx <= 1) return clean ? "***" : "";
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx);
  return `${local[0]}***${local[local.length - 1]}${domain}`;
}
var rateBuckets = /* @__PURE__ */ new Map();
var welcomeSentCache = /* @__PURE__ */ new Map();
function isRateLimited(bucketKey, limit, windowMs) {
  const now = Date.now();
  const existing = (rateBuckets.get(bucketKey) || []).filter((ts) => now - ts < windowMs);
  if (existing.length >= limit) {
    rateBuckets.set(bucketKey, existing);
    return true;
  }
  existing.push(now);
  rateBuckets.set(bucketKey, existing);
  if (rateBuckets.size > 2e3) {
    for (const [k, list] of rateBuckets.entries()) {
      const fresh = list.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) rateBuckets.delete(k);
    }
  }
  return false;
}
async function extractVerifiedToken(req) {
  const authHeader = req.headers.authorization || "";
  if (!authHeader.startsWith("Bearer ")) return null;
  const raw = authHeader.slice(7).trim();
  if (!raw) return null;
  try {
    const token = await verifyFirebaseIdToken(raw);
    return token ? { token, raw } : null;
  } catch {
    return null;
  }
}
async function isCallerAdmin(decoded, rawIdToken) {
  if (!decoded.email_verified) return false;
  if (decoded.email && decoded.email.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  if (!firebaseProjectId) return false;
  const dbSegment = encodeURIComponent(firestoreDatabaseId);
  const uidSegment = encodeURIComponent(decoded.uid);
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseProjectId)}/databases/${dbSegment}/documents`;
  const headers = { Authorization: `Bearer ${rawIdToken}` };
  try {
    const adminDocRes = await fetch(`${baseUrl}/admins/${uidSegment}`, { headers });
    if (adminDocRes.ok) return true;
  } catch {
  }
  try {
    const userDocRes = await fetch(`${baseUrl}/users/${uidSegment}`, { headers });
    if (userDocRes.ok) {
      const data = await userDocRes.json();
      if (data.fields?.role?.stringValue === "admin") return true;
    }
  } catch {
  }
  return false;
}
var VALID_EMAIL_TYPES = /* @__PURE__ */ new Set([
  "order_confirmation",
  "order_in_transit",
  "order_delivered",
  "order_on_hold",
  "order_cancelled",
  "password_reset_notice",
  "password_reset",
  "email_change_alert",
  "email_change",
  "verify_email",
  "welcome_notice",
  "custom_manual",
  "test_email"
]);
function isValidPayloadObject(raw) {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw;
  if (typeof obj.type !== "string" || !VALID_EMAIL_TYPES.has(obj.type)) return false;
  if (typeof obj.toEmail !== "string" || !isDeliverableCustomerEmail(obj.toEmail)) return false;
  return true;
}
function createApiApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && (origin === "capacitor://localhost" || origin === "http://localhost" || origin === "https://localhost" || origin === process.env.APP_URL)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });
  const jsonParser = express.json({ limit: "1mb" });
  app.use((req, res, next) => {
    if (req.body !== void 0) {
      next();
      return;
    }
    jsonParser(req, res, next);
  });
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, service: "rodrow-api" });
  });
  let cachedLiveCheck = null;
  async function detectOutboundIpv4() {
    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 3e3);
      const r = await fetch("https://api.ipify.org?format=json", { signal: controller.signal });
      clearTimeout(t);
      if (!r.ok) return "";
      const d = await r.json();
      return typeof d.ip === "string" ? d.ip : "";
    } catch {
      return "";
    }
  }
  function sanitizePublicMessage(msg) {
    return msg.replace(/xkeysib-[A-Za-z0-9_-]+/g, "[redacted-key]").replace(/xsmtpsib-[A-Za-z0-9_-]+/g, "[redacted-key]").replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]");
  }
  async function runBrevoLiveCheck(cfg, force = false) {
    const now = Date.now();
    if (!force && cachedLiveCheck && now - cachedLiveCheck.at < 3e4) {
      return cachedLiveCheck.data;
    }
    const senderConfigured = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.senderEmail);
    const diag = getBrevoKeyDiagnostics(cfg.apiKey);
    if (!cfg.apiKey) {
      return {
        checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
        ok: false,
        httpStatus: 0,
        code: "missing_key",
        message: "BREVO_API_KEY is not set in server environment variables.",
        outboundIp: "",
        senderConfigured,
        senderVerified: null
      };
    }
    if (diag.format === "smtp_key") {
      return {
        checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
        ok: false,
        httpStatus: 0,
        code: "smtp_key",
        message: "BREVO_API_KEY is an SMTP key (xsmtpsib-...). Use a v3 API key starting with xkeysib-.",
        outboundIp: "",
        senderConfigured,
        senderVerified: null
      };
    }
    if (diag.format === "masked") {
      return {
        checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
        ok: false,
        httpStatus: 0,
        code: "masked_key",
        message: "BREVO_API_KEY is masked. Paste the full unmasked xkeysib-... key.",
        outboundIp: "",
        senderConfigured,
        senderVerified: null
      };
    }
    const outboundIpPromise = detectOutboundIpv4();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8e3);
      const acctRes = await fetch("https://api.brevo.com/v3/account", {
        headers: {
          accept: "application/json",
          "api-key": cfg.apiKey
        },
        signal: controller.signal
      });
      clearTimeout(timer);
      if (!acctRes.ok) {
        let brevoCode = "";
        let brevoMessage = "";
        try {
          const body = await acctRes.json();
          brevoCode = body.code || "";
          brevoMessage = body.message || "";
        } catch {
        }
        const outboundIp2 = await outboundIpPromise;
        const result2 = {
          checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
          ok: false,
          httpStatus: acctRes.status,
          code: brevoCode || `http_${acctRes.status}`,
          message: brevoMessage || `Brevo returned HTTP ${acctRes.status}.`,
          outboundIp: outboundIp2,
          senderConfigured,
          senderVerified: null
        };
        cachedLiveCheck = { at: now, data: result2 };
        return result2;
      }
      const acctData = await acctRes.json();
      const sendCredits = acctData.plan?.find((p) => p.creditsType === "sendLimit")?.credits ?? acctData.plan?.[0]?.credits ?? null;
      let senderVerified = null;
      let senderActive = null;
      let verifiedSenders = [];
      try {
        const senderRes = await fetch("https://api.brevo.com/v3/senders", {
          headers: { accept: "application/json", "api-key": cfg.apiKey }
        });
        if (senderRes.ok) {
          const senderJson = await senderRes.json();
          verifiedSenders = (senderJson.senders || []).filter((s) => typeof s.email === "string").map((s) => ({
            email: String(s.email).toLowerCase(),
            name: String(s.name || ""),
            active: Boolean(s.active)
          }));
          if (senderConfigured) {
            const match = verifiedSenders.find((s) => s.email === cfg.senderEmail.trim().toLowerCase());
            senderVerified = Boolean(match);
            senderActive = match ? match.active : false;
          }
        }
      } catch {
      }
      const outboundIp = await outboundIpPromise;
      const ok = senderConfigured && senderVerified !== false && senderActive !== false;
      let message = "Connected to Brevo API v3 successfully.";
      let code = "ok";
      if (!senderConfigured) {
        code = "missing_sender";
        message = "Brevo API key is valid, but BREVO_SENDER_EMAIL is missing.";
      } else if (senderVerified === false) {
        code = "sender_not_found";
        message = "Sender email is not registered in Brevo \u2192 Senders, Domains & Dedicated IPs \u2192 Senders.";
      } else if (senderActive === false) {
        code = "sender_unverified";
        message = "Sender email exists in Brevo but is not verified/active yet.";
      } else if (sendCredits !== null && sendCredits <= 0) {
        code = "no_credits";
        message = "Connected to Brevo, but daily/plan send credits are exhausted.";
      }
      const senderDomain = cfg.senderEmail.trim().toLowerCase().split("@")[1] || "";
      const freeWebmailSender = ["gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "live.com", "icloud.com"].includes(
        senderDomain
      );
      const result = {
        checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
        ok: ok && !(sendCredits !== null && sendCredits <= 0),
        httpStatus: 200,
        code,
        message,
        outboundIp,
        senderConfigured,
        senderVerified,
        senderActive,
        freeWebmailSender,
        verifiedSenders,
        creditsRemaining: sendCredits
      };
      cachedLiveCheck = { at: now, data: result };
      return result;
    } catch (err) {
      const outboundIp = await outboundIpPromise;
      const result = {
        checkedAt: (/* @__PURE__ */ new Date()).toISOString(),
        ok: false,
        httpStatus: 0,
        code: "network_error",
        message: err instanceof Error ? err.message : "Unable to reach Brevo API.",
        outboundIp,
        senderConfigured,
        senderVerified: null
      };
      cachedLiveCheck = { at: now, data: result };
      return result;
    }
  }
  app.get("/api/email/status", async (req, res) => {
    const cfg = getServerBrevoConfig(req);
    const diag = getBrevoKeyDiagnostics(cfg.apiKey);
    const senderConfigured = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cfg.senderEmail);
    const keyValid = diag.format === "v3_api";
    const checkLive = req.query.live === "true";
    let live;
    if (checkLive) {
      const full = await runBrevoLiveCheck(cfg, false);
      live = {
        checkedAt: full.checkedAt,
        ok: full.ok,
        httpStatus: full.httpStatus,
        code: full.code,
        message: sanitizePublicMessage(full.message),
        outboundIp: full.outboundIp,
        senderConfigured: full.senderConfigured,
        senderVerified: full.senderVerified,
        senderActive: full.senderActive,
        freeWebmailSender: full.freeWebmailSender
      };
    }
    res.json({
      apiReachable: true,
      hasApiKey: Boolean(cfg.apiKey && keyValid),
      configured: Boolean(cfg.apiKey && keyValid && senderConfigured),
      keyFormat: diag.format,
      senderConfigured,
      senderEmailMasked: senderConfigured ? maskEmail(cfg.senderEmail) : "",
      senderName: cfg.senderName,
      deliveryMode: "server",
      authActionMode: "smtp_relay_required",
      ...live ? { live } : {}
    });
  });
  app.get("/api/email/verify", async (req, res) => {
    const authResult = await extractVerifiedToken(req);
    if (!authResult) {
      res.status(401).json({ ok: false, error: "Authentication required." });
      return;
    }
    const adminAllowed = await isCallerAdmin(authResult.token, authResult.raw);
    if (!adminAllowed) {
      res.status(403).json({ ok: false, error: "Verified admin access required." });
      return;
    }
    const overrideEmail = typeof req.query.senderEmail === "string" ? req.query.senderEmail : void 0;
    const cfg = getServerBrevoConfig(req, overrideEmail ? { email: overrideEmail } : void 0);
    const diag = getBrevoKeyDiagnostics(cfg.apiKey);
    const result = await runBrevoLiveCheck(cfg, true);
    if (!result.ok) {
      console.warn("[brevo-verify]", {
        httpStatus: result.httpStatus,
        code: result.code,
        outboundIp: result.outboundIp,
        senderVerified: result.senderVerified
      });
    }
    res.json({
      ...result,
      keyFormat: diag.format,
      activeSenderSource: normalizeBrevoSenderEmail(overrideEmail || "") ? "settings_override" : "env",
      activeSenderMasked: cfg.senderEmail ? maskEmail(cfg.senderEmail) : ""
    });
  });
  app.post("/api/email/send", async (req, res) => {
    const authResult = await extractVerifiedToken(req);
    if (!authResult) {
      res.status(401).json({ sent: false, error: "Authentication required." });
      return;
    }
    const adminAllowed = await isCallerAdmin(authResult.token, authResult.raw);
    if (!adminAllowed) {
      res.status(403).json({ sent: false, error: "Verified admin access required to send store emails." });
      return;
    }
    if (isRateLimited(`admin-email:${authResult.token.uid}`, 40, 15 * 60 * 1e3)) {
      res.status(429).json({ sent: false, error: "Rate limit reached. Please wait a few minutes and try again." });
      return;
    }
    const payload = req.body?.payload;
    if (!isValidPayloadObject(payload)) {
      res.status(400).json({ sent: false, error: "Invalid email template payload or recipient address." });
      return;
    }
    const cfg = getServerBrevoConfig(req, req.body?.senderOverride, req.body?.branding);
    if (!cfg.apiKey || !cfg.senderEmail) {
      res.status(400).json({
        sent: false,
        skipped: true,
        reason: "Set BREVO_API_KEY and BREVO_SENDER_EMAIL in server environment variables first."
      });
      return;
    }
    const result = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: cfg.apiKey,
        senderEmail: cfg.senderEmail,
        senderName: cfg.senderName,
        siteUrl: cfg.siteUrl,
        cdnBase: cfg.cdnBase,
        logoUrl: cfg.logoUrl,
        supportPhone: cfg.supportPhone,
        supportEmail: cfg.supportEmail,
        supportAddress: cfg.supportAddress
      },
      payload
    );
    if (!result.sent) {
      console.warn("[email/send]", {
        type: payload.type,
        skipped: Boolean(result.skipped),
        reason: result.reason ? sanitizePublicMessage(result.reason) : "unknown"
      });
    }
    res.status(result.sent ? 200 : result.skipped ? 200 : 502).json(result);
  });
  app.post("/api/orders/notify", async (req, res) => {
    const authResult = await extractVerifiedToken(req);
    if (!authResult) {
      res.status(401).json({ sent: false, error: "Sign in required to send order notifications." });
      return;
    }
    const payload = req.body?.payload;
    if (!isValidPayloadObject(payload)) {
      res.status(400).json({ sent: false, error: "Invalid order email payload." });
      return;
    }
    const allowedOrderTypes = /* @__PURE__ */ new Set([
      "order_confirmation",
      "order_in_transit",
      "order_delivered",
      "order_on_hold",
      "order_cancelled"
    ]);
    if (!allowedOrderTypes.has(payload.type)) {
      res.status(400).json({ sent: false, error: "Unsupported order notification type." });
      return;
    }
    const adminAllowed = await isCallerAdmin(authResult.token, authResult.raw);
    const callerEmail = (authResult.token.email || "").trim().toLowerCase();
    const targetEmail = payload.toEmail.trim().toLowerCase();
    if (payload.type === "order_confirmation") {
      if (!adminAllowed && (!authResult.token.email_verified || callerEmail !== targetEmail)) {
        res.status(403).json({ sent: false, error: "You can only send order confirmations to your own verified email." });
        return;
      }
    } else if (!adminAllowed) {
      res.status(403).json({ sent: false, error: "Admin privileges required for order status emails." });
      return;
    }
    if (isRateLimited(`order-email:${authResult.token.uid}`, 30, 15 * 60 * 1e3)) {
      res.status(429).json({ sent: false, error: "Too many email requests. Try again shortly." });
      return;
    }
    const cfg = getServerBrevoConfig(req, req.body?.senderOverride, req.body?.branding);
    const result = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: cfg.apiKey,
        senderEmail: cfg.senderEmail,
        senderName: cfg.senderName,
        siteUrl: cfg.siteUrl,
        cdnBase: cfg.cdnBase,
        logoUrl: cfg.logoUrl,
        supportPhone: cfg.supportPhone,
        supportEmail: cfg.supportEmail,
        supportAddress: cfg.supportAddress
      },
      payload
    );
    if (!result.sent) {
      console.warn("[orders/notify]", {
        type: payload.type,
        skipped: Boolean(result.skipped),
        reason: result.reason ? sanitizePublicMessage(result.reason) : "unknown"
      });
    }
    res.json(result);
  });
  app.post("/api/auth/send-welcome", async (req, res) => {
    const authResult = await extractVerifiedToken(req);
    if (!authResult) {
      res.status(401).json({ sent: false, error: "Authentication required." });
      return;
    }
    const userEmail = (authResult.token.email || "").trim();
    if (!isDeliverableCustomerEmail(userEmail)) {
      res.json({ sent: false, skipped: true, reason: "No deliverable email on account." });
      return;
    }
    const now = Date.now();
    const lastSent = welcomeSentCache.get(authResult.token.uid) || 0;
    if (now - lastSent < 24 * 60 * 60 * 1e3) {
      res.json({ sent: false, skipped: true, reason: "Welcome email already sent recently." });
      return;
    }
    const cfg = getServerBrevoConfig(req, req.body?.senderOverride, req.body?.branding);
    if (!cfg.apiKey || !cfg.senderEmail) {
      res.json({ sent: false, skipped: true, reason: "Brevo server email is not configured." });
      return;
    }
    const toName = typeof req.body?.payload?.toName === "string" && req.body.payload.toName.trim().slice(0, 100) || typeof authResult.token.name === "string" && authResult.token.name.trim().slice(0, 100) || "RODROW Shopper";
    welcomeSentCache.set(authResult.token.uid, now);
    const result = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: cfg.apiKey,
        senderEmail: cfg.senderEmail,
        senderName: cfg.senderName,
        siteUrl: cfg.siteUrl,
        cdnBase: cfg.cdnBase,
        logoUrl: cfg.logoUrl,
        supportPhone: cfg.supportPhone,
        supportEmail: cfg.supportEmail,
        supportAddress: cfg.supportAddress
      },
      {
        type: "welcome_notice",
        toEmail: userEmail,
        toName
      }
    );
    if (!result.sent) {
      welcomeSentCache.delete(authResult.token.uid);
      console.warn("[auth/send-welcome]", {
        skipped: Boolean(result.skipped),
        reason: result.reason ? sanitizePublicMessage(result.reason) : "unknown"
      });
    }
    res.json(result);
  });
  app.post("/api/auth/send-security-notice", async (req, res) => {
    const payload = req.body?.payload;
    if (!isValidPayloadObject(payload)) {
      res.status(400).json({ sent: false, error: "Invalid security notice payload." });
      return;
    }
    if (payload.type !== "password_reset_notice" && payload.type !== "email_change_alert") {
      res.status(400).json({ sent: false, error: "Unsupported security notice type." });
      return;
    }
    const ip = req.ip || "unknown";
    const targetEmail = payload.toEmail.trim().toLowerCase();
    if (payload.type === "email_change_alert") {
      const authResult = await extractVerifiedToken(req);
      if (!authResult) {
        res.status(401).json({ sent: false, error: "Authentication required." });
        return;
      }
      if (isRateLimited(`email-change:${authResult.token.uid}`, 6, 15 * 60 * 1e3)) {
        res.status(429).json({ sent: false, error: "Too many requests. Please wait a bit." });
        return;
      }
    } else {
      if (isRateLimited(`pw-notice-ip:${ip}`, 5, 15 * 60 * 1e3) || isRateLimited(`pw-notice-email:${targetEmail}`, 2, 15 * 60 * 1e3)) {
        res.json({ sent: false, skipped: true, reason: "Request throttled." });
        return;
      }
    }
    const cfg = getServerBrevoConfig(req, req.body?.senderOverride, req.body?.branding);
    const result = await sendTransactionalEmail(
      {
        enabled: true,
        apiKey: cfg.apiKey,
        senderEmail: cfg.senderEmail,
        senderName: cfg.senderName,
        siteUrl: cfg.siteUrl,
        cdnBase: cfg.cdnBase,
        logoUrl: cfg.logoUrl,
        supportPhone: cfg.supportPhone,
        supportEmail: cfg.supportEmail,
        supportAddress: cfg.supportAddress
      },
      payload
    );
    res.json(result);
  });
  app.get(["/sitemap.xml", "/api/sitemap"], (req, res) => {
    const proto = req.headers["x-forwarded-proto"] || req.protocol || "https";
    const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost:3000";
    const base = (process.env.APP_URL || `${proto}://${host}`).replace(/\/+$/, "");
    const staticUrls = ["/", "/shop", "/track", "/cart"];
    const productSlugs = [
      "rodrow-pulse-amoled-watch-pro",
      "rodrow-airbuds-anc-s2-wireless",
      "rodrow-metro-20l-commuter-pack",
      "rodrow-midnight-linen-cotton-shirt",
      "rodrow-velocity-knit-sneakers",
      "rodrow-everyday-executive-kit"
    ];
    const allPaths = [...staticUrls, ...productSlugs.map((s) => `/product/${s}`)];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${allPaths.map((p) => `  <url><loc>${base}${p}</loc><changefreq>daily</changefreq></url>`).join("\n")}
</urlset>`;
    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.send(xml);
  });
  app.post("/api/payment/verify-trx", (req, res) => {
    const method = typeof req.body?.paymentMethod === "string" ? req.body.paymentMethod : "";
    const trxId = typeof req.body?.trxId === "string" ? req.body.trxId.trim().toUpperCase() : "";
    const amount = Number(req.body?.amount || 0);
    if (!["bkash", "nagad", "rocket", "upay"].includes(method)) {
      res.status(400).json({ valid: false, error: "Unsupported mobile wallet method." });
      return;
    }
    if (!/^[A-Z0-9]{6,32}$/.test(trxId)) {
      res.status(400).json({ valid: false, error: "Transaction ID must be 6\u201332 alphanumeric characters." });
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ valid: false, error: "Order amount must be positive." });
      return;
    }
    res.json({
      valid: true,
      trxId,
      method,
      verificationMode: "manual_queue"
    });
  });
  let pathaoTokenCache = null;
  let pathaoCitiesCache = null;
  let pathaoStoresCache = null;
  const pathaoZonesCache = /* @__PURE__ */ new Map();
  const pathaoAreasCache = /* @__PURE__ */ new Map();
  const pathaoTrackCache = /* @__PURE__ */ new Map();
  function getServerPathaoConfig() {
    const rawBaseUrl = process.env.PATHAO_BASE_URL || "";
    const resolvedBase = resolvePathaoBaseUrl(rawBaseUrl);
    const clientId = (process.env.PATHAO_CLIENT_ID || "").trim();
    const clientSecret = (process.env.PATHAO_CLIENT_SECRET || "").trim();
    const username = (process.env.PATHAO_USERNAME || "").trim();
    const password = (process.env.PATHAO_PASSWORD || "").trim();
    const rawStoreId = (process.env.PATHAO_STORE_ID || "").trim();
    const parsedStoreId = /^\d+$/.test(rawStoreId) ? Number(rawStoreId) : null;
    const hasClientId = Boolean(clientId);
    const hasClientSecret = Boolean(clientSecret);
    const hasUsername = Boolean(username);
    const hasPassword = Boolean(password);
    const hasStoreId = Boolean(parsedStoreId && parsedStoreId > 0);
    const configured = resolvedBase.valid && hasClientId && hasClientSecret && hasUsername && hasPassword;
    return {
      baseUrl: resolvedBase.baseUrl,
      mode: resolvedBase.mode,
      baseUrlValid: resolvedBase.valid,
      clientId,
      clientSecret,
      username,
      password,
      defaultStoreId: parsedStoreId,
      hasClientId,
      hasClientSecret,
      hasUsername,
      hasPassword,
      hasStoreId,
      configured
    };
  }
  async function requireVerifiedAdmin(req, res) {
    const authResult = await extractVerifiedToken(req);
    if (!authResult) {
      res.status(401).json({ ok: false, error: "Authentication required." });
      return null;
    }
    const adminAllowed = await isCallerAdmin(authResult.token, authResult.raw);
    if (!adminAllowed) {
      res.status(403).json({ ok: false, error: "Verified admin access required." });
      return null;
    }
    return authResult;
  }
  async function getPathaoAccessToken(cfg, forceRefresh = false) {
    if (!cfg.baseUrlValid) {
      return {
        ok: false,
        error: "PATHAO_BASE_URL must be https://api-hermes.pathao.com or https://courier-api-sandbox.pathao.com.",
        status: 400
      };
    }
    if (!cfg.configured) {
      return {
        ok: false,
        error: "Missing Pathao server env vars (PATHAO_CLIENT_ID, PATHAO_CLIENT_SECRET, PATHAO_USERNAME, PATHAO_PASSWORD).",
        status: 400
      };
    }
    const cacheKey = `${cfg.baseUrl}:${cfg.clientId}:${cfg.username}`;
    const now = Date.now();
    if (!forceRefresh && pathaoTokenCache && pathaoTokenCache.cacheKey === cacheKey && pathaoTokenCache.expiresAt > now + 6e4) {
      return { ok: true, token: pathaoTokenCache.accessToken };
    }
    const cachedRefreshToken = pathaoTokenCache && pathaoTokenCache.cacheKey === cacheKey ? pathaoTokenCache.refreshToken : void 0;
    if (cachedRefreshToken) {
      const refreshCtrl = new AbortController();
      const refreshTimer = setTimeout(() => refreshCtrl.abort(), 8e3);
      try {
        const refreshRes = await fetch(`${cfg.baseUrl}/aladdin/api/v1/issue-token`, {
          method: "POST",
          headers: {
            accept: "application/json",
            "content-type": "application/json"
          },
          body: JSON.stringify({
            client_id: cfg.clientId,
            client_secret: cfg.clientSecret,
            grant_type: "refresh_token",
            refresh_token: cachedRefreshToken
          }),
          signal: refreshCtrl.signal
        });
        const refreshBody = await refreshRes.json().catch(() => ({}));
        if (refreshRes.ok && refreshBody.access_token) {
          const expiresInSec = Number(refreshBody.expires_in) || 432e3;
          pathaoTokenCache = {
            accessToken: refreshBody.access_token,
            refreshToken: refreshBody.refresh_token || cachedRefreshToken,
            expiresAt: now + Math.max(300, expiresInSec - 300) * 1e3,
            cacheKey
          };
          return { ok: true, token: refreshBody.access_token };
        }
      } catch {
      } finally {
        clearTimeout(refreshTimer);
      }
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1e4);
    try {
      const tokenRes = await fetch(`${cfg.baseUrl}/aladdin/api/v1/issue-token`, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json"
        },
        body: JSON.stringify({
          client_id: cfg.clientId,
          client_secret: cfg.clientSecret,
          username: cfg.username,
          password: cfg.password,
          grant_type: "password"
        }),
        signal: controller.signal
      });
      const body = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !body.access_token) {
        return {
          ok: false,
          status: tokenRes.status || 502,
          error: sanitizePublicMessage(
            body.message || body.error || `Pathao authentication failed (HTTP ${tokenRes.status}).`
          )
        };
      }
      const expiresInSec = Number(body.expires_in) || 432e3;
      pathaoTokenCache = {
        accessToken: body.access_token,
        refreshToken: body.refresh_token,
        expiresAt: now + Math.max(300, expiresInSec - 300) * 1e3,
        cacheKey
      };
      return { ok: true, token: body.access_token };
    } catch (err) {
      return {
        ok: false,
        status: 502,
        error: err instanceof Error ? err.message : "Unable to connect to Pathao authentication server."
      };
    } finally {
      clearTimeout(timer);
    }
  }
  async function pathaoApiRequest(cfg, endpoint, init, retryOn401 = true) {
    const tokenResult = await getPathaoAccessToken(cfg, false);
    if (!tokenResult.ok) {
      return { ok: false, status: tokenResult.status || 400, error: tokenResult.error };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12e3);
    try {
      const response = await fetch(`${cfg.baseUrl}${endpoint}`, {
        method: init?.method || "GET",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          authorization: `Bearer ${tokenResult.token}`
        },
        ...init?.body !== void 0 ? { body: JSON.stringify(init.body) } : {},
        signal: controller.signal
      });
      if (response.status === 401 && retryOn401) {
        clearTimeout(timer);
        pathaoTokenCache = null;
        const fresh = await getPathaoAccessToken(cfg, true);
        if (!fresh.ok) {
          return { ok: false, status: fresh.status || 401, error: fresh.error };
        }
        return pathaoApiRequest(cfg, endpoint, init, false);
      }
      const json = await response.json().catch(() => ({}));
      if (!response.ok) {
        const flatErrors = json.errors && typeof json.errors === "object" ? Object.values(json.errors).flatMap((v) => Array.isArray(v) ? v : [v]).filter(Boolean).join(" ") : "";
        return {
          ok: false,
          status: response.status,
          error: sanitizePublicMessage(
            flatErrors || json.message || `Pathao returned HTTP ${response.status}.`
          )
        };
      }
      return { ok: true, data: json };
    } catch (err) {
      return {
        ok: false,
        status: 502,
        error: err instanceof Error ? err.message : "Network error calling Pathao API."
      };
    } finally {
      clearTimeout(timer);
    }
  }
  app.get("/api/courier/pathao/status", async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const cfg = getServerPathaoConfig();
    const checkLive = req.query.live === "true";
    let live;
    if (checkLive) {
      const tokenCheck = await getPathaoAccessToken(cfg, true);
      if (!tokenCheck.ok) {
        live = { ok: false, message: tokenCheck.error };
      } else {
        const storesRes = await pathaoApiRequest(
          cfg,
          "/aladdin/api/v1/stores"
        );
        if (!storesRes.ok) {
          live = { ok: false, message: storesRes.error };
        } else {
          const rawOuter = storesRes.data.data;
          const storesList = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
          pathaoStoresCache = { at: Date.now(), mode: cfg.mode, data: storesList };
          live = {
            ok: true,
            message: `Connected to Pathao (${cfg.mode}) \xB7 ${storesList.length} pickup store${storesList.length === 1 ? "" : "s"} found.`,
            storeCount: storesList.length,
            stores: storesList
          };
        }
      }
    }
    res.json({
      apiReachable: true,
      configured: cfg.configured,
      mode: cfg.mode,
      baseUrlValid: cfg.baseUrlValid,
      autoBookOnCheckout: false,
      defaultStoreId: cfg.defaultStoreId,
      envFlags: {
        hasClientId: cfg.hasClientId,
        hasClientSecret: cfg.hasClientSecret,
        hasUsername: cfg.hasUsername,
        hasPassword: cfg.hasPassword,
        hasStoreId: cfg.hasStoreId
      },
      ...live ? { live } : {}
    });
  });
  app.get("/api/courier/pathao/stores", async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const cfg = getServerPathaoConfig();
    const now = Date.now();
    if (pathaoStoresCache && pathaoStoresCache.mode === cfg.mode && now - pathaoStoresCache.at < 5 * 6e4) {
      res.json({ stores: pathaoStoresCache.data });
      return;
    }
    const r = await pathaoApiRequest(
      cfg,
      "/aladdin/api/v1/stores"
    );
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ stores: [], error: r.error });
      return;
    }
    const rawOuter = r.data.data;
    const stores = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoStoresCache = { at: now, mode: cfg.mode, data: stores };
    res.json({ stores });
  });
  app.get("/api/courier/pathao/cities", async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const cfg = getServerPathaoConfig();
    const now = Date.now();
    if (pathaoCitiesCache && pathaoCitiesCache.mode === cfg.mode && now - pathaoCitiesCache.at < 60 * 6e4) {
      res.json({ cities: pathaoCitiesCache.data });
      return;
    }
    const r = await pathaoApiRequest(
      cfg,
      "/aladdin/api/v1/city-list"
    );
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ cities: [], error: r.error });
      return;
    }
    const rawOuter = r.data.data;
    const cities = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoCitiesCache = { at: now, mode: cfg.mode, data: cities };
    res.json({ cities });
  });
  app.get("/api/courier/pathao/zones/:cityId", async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const cityId = Number(req.params.cityId);
    if (!Number.isInteger(cityId) || cityId <= 0) {
      res.status(400).json({ zones: [], error: "Invalid Pathao cityId." });
      return;
    }
    const cfg = getServerPathaoConfig();
    const cacheKey = `${cfg.mode}:${cityId}`;
    const now = Date.now();
    const cached = pathaoZonesCache.get(cacheKey);
    if (cached && now - cached.at < 60 * 6e4) {
      res.json({ zones: cached.data });
      return;
    }
    const r = await pathaoApiRequest(
      cfg,
      `/aladdin/api/v1/cities/${cityId}/zone-list`
    );
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ zones: [], error: r.error });
      return;
    }
    const rawOuter = r.data.data;
    const zones = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoZonesCache.set(cacheKey, { at: now, data: zones });
    res.json({ zones });
  });
  app.get("/api/courier/pathao/areas/:zoneId", async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const zoneId = Number(req.params.zoneId);
    if (!Number.isInteger(zoneId) || zoneId <= 0) {
      res.status(400).json({ areas: [], error: "Invalid Pathao zoneId." });
      return;
    }
    const cfg = getServerPathaoConfig();
    const cacheKey = `${cfg.mode}:${zoneId}`;
    const now = Date.now();
    const cached = pathaoAreasCache.get(cacheKey);
    if (cached && now - cached.at < 60 * 6e4) {
      res.json({ areas: cached.data });
      return;
    }
    const r = await pathaoApiRequest(
      cfg,
      `/aladdin/api/v1/zones/${zoneId}/area-list`
    );
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ areas: [], error: r.error });
      return;
    }
    const rawOuter = r.data.data;
    const areas = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoAreasCache.set(cacheKey, { at: now, data: areas });
    res.json({ areas });
  });
  app.post("/api/courier/pathao/book", async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    if (isRateLimited(`admin-pathao-book:${admin.token.uid}`, 40, 15 * 60 * 1e3)) {
      res.status(429).json({ booked: false, error: "Rate limit reached. Try again in a few minutes." });
      return;
    }
    const cfg = getServerPathaoConfig();
    const body = req.body || {};
    const effectiveStoreId = Number(body.storeId) || cfg.defaultStoreId || 0;
    const validated = buildPathaoOrderPayload({
      storeId: effectiveStoreId,
      merchantOrderId: String(body.merchantOrderId || ""),
      recipientName: String(body.recipientName || ""),
      recipientPhone: String(body.recipientPhone || ""),
      recipientAddress: String(body.recipientAddress || ""),
      recipientCity: body.recipientCity ? Number(body.recipientCity) : void 0,
      recipientZone: body.recipientZone ? Number(body.recipientZone) : void 0,
      recipientArea: body.recipientArea ? Number(body.recipientArea) : void 0,
      deliveryType: Number(body.deliveryType) === 12 ? 12 : 48,
      itemType: Number(body.itemType) === 1 ? 1 : 2,
      itemQuantity: Number(body.itemQuantity || 1),
      itemWeight: Number(body.itemWeight || 0.5),
      itemDescription: typeof body.itemDescription === "string" ? body.itemDescription : void 0,
      specialInstruction: typeof body.specialInstruction === "string" ? body.specialInstruction : void 0,
      amountToCollect: Number(body.amountToCollect || 0)
    });
    if (!validated.ok) {
      res.status(400).json({ booked: false, error: validated.error });
      return;
    }
    const r = await pathaoApiRequest(cfg, "/aladdin/api/v1/orders", {
      method: "POST",
      body: validated.payload
    });
    if (!r.ok) {
      console.warn("[pathao/book]", {
        orderId: validated.payload.merchant_order_id,
        status: r.status,
        error: r.error
      });
      res.status(r.status >= 400 ? r.status : 502).json({ booked: false, error: r.error });
      return;
    }
    const orderData = r.data.data || r.data;
    const consignmentId = orderData?.consignment_id || "";
    if (!consignmentId) {
      res.status(502).json({
        booked: false,
        error: "Pathao accepted the request but did not return a consignment ID."
      });
      return;
    }
    res.json({
      booked: true,
      consignmentId,
      merchantOrderId: orderData?.merchant_order_id || validated.payload.merchant_order_id,
      orderStatus: orderData?.order_status || "Pending",
      deliveryFee: typeof orderData?.delivery_fee === "number" ? orderData.delivery_fee : null
    });
  });
  app.get("/api/courier/pathao/info/:consignmentId", async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const consignmentId = String(req.params.consignmentId || "").trim();
    if (!isValidPathaoConsignmentId(consignmentId)) {
      res.status(400).json({ ok: false, error: "Invalid Pathao consignment ID format." });
      return;
    }
    const cfg = getServerPathaoConfig();
    const r = await pathaoApiRequest(cfg, `/aladdin/api/v1/orders/${encodeURIComponent(consignmentId)}/info`);
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ ok: false, error: r.error });
      return;
    }
    const info = r.data.data || r.data;
    const orderStatus = typeof info.order_status === "string" ? info.order_status : void 0;
    const orderStatusSlug = typeof info.order_status_slug === "string" ? info.order_status_slug : void 0;
    const updatedAt = typeof info.updated_at === "string" ? info.updated_at : void 0;
    const mapped = mapPathaoStatusToPipeline(orderStatusSlug, orderStatus);
    res.json({
      ok: true,
      consignmentId: String(info.consignment_id || consignmentId),
      orderStatus,
      orderStatusSlug,
      updatedAt,
      mapped,
      raw: info
    });
  });
  app.get("/api/courier/pathao/public/track/:consignmentId", async (req, res) => {
    const ip = req.ip || "unknown";
    if (isRateLimited(`pathao-pub-track:${ip}`, 80, 15 * 60 * 1e3)) {
      res.status(429).json({ ok: false, error: "Too many tracking requests. Please wait a moment." });
      return;
    }
    const consignmentId = String(req.params.consignmentId || "").trim();
    if (!isValidPathaoConsignmentId(consignmentId)) {
      res.status(400).json({ ok: false, error: "Invalid Pathao consignment ID." });
      return;
    }
    const cfg = getServerPathaoConfig();
    if (!cfg.configured) {
      res.json({ ok: false, configured: false });
      return;
    }
    const forceRefresh = req.query.refresh === "true";
    const cacheKey = `${cfg.mode}:${consignmentId}`;
    const now = Date.now();
    const cached = pathaoTrackCache.get(cacheKey);
    const cacheMaxAge = forceRefresh ? 12e3 : 45e3;
    if (cached && now - cached.at < cacheMaxAge) {
      res.json({
        ok: true,
        consignmentId: cached.payload.consignmentId,
        orderStatus: cached.payload.orderStatus,
        orderStatusSlug: cached.payload.orderStatusSlug,
        updatedAt: cached.payload.updatedAt,
        ...cached.payload.mapped
      });
      return;
    }
    const r = await pathaoApiRequest(cfg, `/aladdin/api/v1/orders/${encodeURIComponent(consignmentId)}/info`);
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ ok: false, error: r.error });
      return;
    }
    const info = r.data.data || r.data;
    const orderStatus = typeof info.order_status === "string" ? info.order_status : void 0;
    const orderStatusSlug = typeof info.order_status_slug === "string" ? info.order_status_slug : void 0;
    const updatedAt = typeof info.updated_at === "string" ? info.updated_at : void 0;
    const mapped = mapPathaoStatusToPipeline(orderStatusSlug, orderStatus);
    const clean = {
      consignmentId: String(info.consignment_id || consignmentId),
      orderStatus,
      orderStatusSlug,
      updatedAt,
      mapped
    };
    pathaoTrackCache.set(cacheKey, { at: now, payload: clean });
    res.json({
      ok: true,
      consignmentId: clean.consignmentId,
      orderStatus: clean.orderStatus,
      orderStatusSlug: clean.orderStatusSlug,
      updatedAt: clean.updatedAt,
      ...mapped
    });
  });
  app.get("/api/courier/pathao/public/cities", async (req, res) => {
    const ip = req.ip || "unknown";
    if (isRateLimited(`pathao-pub-cities:${ip}`, 120, 15 * 60 * 1e3)) {
      res.status(429).json({ available: false, cities: [] });
      return;
    }
    const cfg = getServerPathaoConfig();
    if (!cfg.configured) {
      res.json({ available: false, cities: [] });
      return;
    }
    const now = Date.now();
    if (pathaoCitiesCache && pathaoCitiesCache.mode === cfg.mode && now - pathaoCitiesCache.at < 60 * 6e4) {
      res.json({ available: true, cities: pathaoCitiesCache.data });
      return;
    }
    const r = await pathaoApiRequest(
      cfg,
      "/aladdin/api/v1/city-list"
    );
    if (!r.ok) {
      res.json({ available: false, cities: [] });
      return;
    }
    const rawOuter = r.data.data;
    const cities = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoCitiesCache = { at: now, mode: cfg.mode, data: cities };
    res.json({ available: cities.length > 0, cities });
  });
  app.get("/api/courier/pathao/public/zones/:cityId", async (req, res) => {
    const ip = req.ip || "unknown";
    if (isRateLimited(`pathao-pub-zones:${ip}`, 200, 15 * 60 * 1e3)) {
      res.status(429).json({ zones: [] });
      return;
    }
    const cityId = Number(req.params.cityId);
    if (!Number.isInteger(cityId) || cityId <= 0) {
      res.status(400).json({ zones: [] });
      return;
    }
    const cfg = getServerPathaoConfig();
    if (!cfg.configured) {
      res.json({ zones: [] });
      return;
    }
    const cacheKey = `${cfg.mode}:${cityId}`;
    const now = Date.now();
    const cached = pathaoZonesCache.get(cacheKey);
    if (cached && now - cached.at < 60 * 6e4) {
      res.json({ zones: cached.data });
      return;
    }
    const r = await pathaoApiRequest(
      cfg,
      `/aladdin/api/v1/cities/${cityId}/zone-list`
    );
    if (!r.ok) {
      res.json({ zones: [] });
      return;
    }
    const rawOuter = r.data.data;
    const zones = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoZonesCache.set(cacheKey, { at: now, data: zones });
    res.json({ zones });
  });
  app.get("/api/courier/pathao/public/areas/:zoneId", async (req, res) => {
    const ip = req.ip || "unknown";
    if (isRateLimited(`pathao-pub-areas:${ip}`, 240, 15 * 60 * 1e3)) {
      res.status(429).json({ areas: [] });
      return;
    }
    const zoneId = Number(req.params.zoneId);
    if (!Number.isInteger(zoneId) || zoneId <= 0) {
      res.status(400).json({ areas: [] });
      return;
    }
    const cfg = getServerPathaoConfig();
    if (!cfg.configured) {
      res.json({ areas: [] });
      return;
    }
    const cacheKey = `${cfg.mode}:${zoneId}`;
    const now = Date.now();
    const cached = pathaoAreasCache.get(cacheKey);
    if (cached && now - cached.at < 60 * 6e4) {
      res.json({ areas: cached.data });
      return;
    }
    const r = await pathaoApiRequest(
      cfg,
      `/aladdin/api/v1/zones/${zoneId}/area-list`
    );
    if (!r.ok) {
      res.json({ areas: [] });
      return;
    }
    const rawOuter = r.data.data;
    const areas = Array.isArray(rawOuter) ? rawOuter : Array.isArray(rawOuter?.data) ? rawOuter.data : [];
    pathaoAreasCache.set(cacheKey, { at: now, data: areas });
    res.json({ areas });
  });
  app.post("/api/courier/pathao/stores", async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    if (isRateLimited(`admin-pathao-store:${admin.token.uid}`, 10, 15 * 60 * 1e3)) {
      res.status(429).json({ created: false, error: "Too many store creation requests." });
      return;
    }
    const cfg = getServerPathaoConfig();
    const body = req.body || {};
    const validated = buildPathaoStorePayload({
      name: String(body.name || ""),
      contactName: String(body.contactName || ""),
      contactNumber: String(body.contactNumber || ""),
      secondaryContact: typeof body.secondaryContact === "string" ? body.secondaryContact : void 0,
      address: String(body.address || ""),
      cityId: Number(body.cityId || 0),
      zoneId: Number(body.zoneId || 0),
      areaId: Number(body.areaId || 0)
    });
    if (!validated.ok) {
      res.status(400).json({ created: false, error: validated.error });
      return;
    }
    const r = await pathaoApiRequest(cfg, "/aladdin/api/v1/stores", {
      method: "POST",
      body: validated.payload
    });
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ created: false, error: r.error });
      return;
    }
    pathaoStoresCache = null;
    res.json({
      created: true,
      message: sanitizePublicMessage(
        r.data.message || "Pickup store submitted to Pathao for activation."
      )
    });
  });
  app.post("/api/courier/pathao/price", async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    const cfg = getServerPathaoConfig();
    const body = req.body || {};
    const validated = buildPathaoPricePayload({
      storeId: Number(body.storeId) || cfg.defaultStoreId || 0,
      itemType: Number(body.itemType) === 1 ? 1 : 2,
      deliveryType: Number(body.deliveryType) === 12 ? 12 : 48,
      itemWeight: Number(body.itemWeight || 0.5),
      recipientCity: Number(body.recipientCity || 0),
      recipientZone: Number(body.recipientZone || 0)
    });
    if (!validated.ok) {
      res.status(400).json({ ok: false, error: validated.error });
      return;
    }
    const r = await pathaoApiRequest(cfg, "/aladdin/api/v1/merchant/price-plan", {
      method: "POST",
      body: validated.payload
    });
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ ok: false, error: r.error });
      return;
    }
    const p = r.data.data || r.data;
    res.json({
      ok: true,
      price: typeof p.price === "number" ? p.price : void 0,
      discount: typeof p.discount === "number" ? p.discount : 0,
      promoDiscount: typeof p.promo_discount === "number" ? p.promo_discount : 0,
      codEnabled: Boolean(p.cod_enabled),
      codPercentage: typeof p.cod_percentage === "number" ? p.cod_percentage : 0,
      finalPrice: typeof p.final_price === "number" ? p.final_price : typeof p.price === "number" ? p.price : void 0
    });
  });
  app.post("/api/courier/pathao/book-bulk", async (req, res) => {
    const admin = await requireVerifiedAdmin(req, res);
    if (!admin) return;
    if (isRateLimited(`admin-pathao-bulk:${admin.token.uid}`, 15, 15 * 60 * 1e3)) {
      res.status(429).json({ accepted: false, error: "Rate limit reached. Please wait a few minutes." });
      return;
    }
    const cfg = getServerPathaoConfig();
    const rawOrders = Array.isArray(req.body?.orders) ? req.body.orders : [];
    if (rawOrders.length === 0 || rawOrders.length > 50) {
      res.status(400).json({ accepted: false, error: "Provide between 1 and 50 orders for Pathao bulk booking." });
      return;
    }
    const validPayloads = [];
    for (const item of rawOrders) {
      const effectiveStoreId = Number(item.storeId) || cfg.defaultStoreId || 0;
      const v = buildPathaoOrderPayload({
        storeId: effectiveStoreId,
        merchantOrderId: String(item.merchantOrderId || ""),
        recipientName: String(item.recipientName || ""),
        recipientPhone: String(item.recipientPhone || ""),
        recipientAddress: String(item.recipientAddress || ""),
        recipientCity: item.recipientCity ? Number(item.recipientCity) : void 0,
        recipientZone: item.recipientZone ? Number(item.recipientZone) : void 0,
        recipientArea: item.recipientArea ? Number(item.recipientArea) : void 0,
        deliveryType: Number(item.deliveryType) === 12 ? 12 : 48,
        itemType: Number(item.itemType) === 1 ? 1 : 2,
        itemQuantity: Number(item.itemQuantity || 1),
        itemWeight: Number(item.itemWeight || 0.5),
        itemDescription: typeof item.itemDescription === "string" ? item.itemDescription : void 0,
        specialInstruction: typeof item.specialInstruction === "string" ? item.specialInstruction : void 0,
        amountToCollect: Number(item.amountToCollect || 0)
      });
      if (!v.ok) {
        res.status(400).json({
          accepted: false,
          error: `Order ${String(item.merchantOrderId || "#")}: ${v.error}`
        });
        return;
      }
      validPayloads.push(v.payload);
    }
    const r = await pathaoApiRequest(cfg, "/aladdin/api/v1/orders/bulk", {
      method: "POST",
      body: { orders: validPayloads }
    });
    if (!r.ok) {
      res.status(r.status >= 400 ? r.status : 502).json({ accepted: false, error: r.error });
      return;
    }
    res.json({
      accepted: true,
      count: validPayloads.length,
      message: sanitizePublicMessage(
        r.data.message || `${validPayloads.length} orders queued with Pathao Courier.`
      )
    });
  });
  app.use((err, _req, res, _next) => {
    const message = err instanceof Error ? err.message : "Internal server error";
    if (!res.headersSent) {
      res.status(500).json({ ok: false, apiReachable: false, error: message });
    }
  });
  return app;
}

// src/vercelEntry.ts
var cachedApp = null;
function getApp() {
  if (!cachedApp) {
    cachedApp = createApiApp();
  }
  return cachedApp;
}
function handler(req, res) {
  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (!settled) {
        settled = true;
        resolve();
      }
    };
    res.once("finish", done);
    res.once("close", done);
    try {
      const parsed = new URL(req.url || "/api/health", "http://localhost");
      const vercelSubPath = parsed.searchParams.get("__vercel_path");
      if (vercelSubPath !== null) {
        parsed.searchParams.delete("__vercel_path");
        const cleanSub = vercelSubPath.replace(/^\/+/, "");
        const qs = parsed.searchParams.toString();
        if (cleanSub === "sitemap" || cleanSub === "sitemap.xml") {
          req.url = `/sitemap.xml${qs ? `?${qs}` : ""}`;
        } else {
          req.url = cleanSub ? `/api/${cleanSub}${qs ? `?${qs}` : ""}` : `/api/health${qs ? `?${qs}` : ""}`;
        }
      } else if (parsed.pathname === "/api/index" || parsed.pathname === "/api") {
        const qs = parsed.searchParams.toString();
        req.url = `/api/health${qs ? `?${qs}` : ""}`;
      } else if (!parsed.pathname.startsWith("/api") && parsed.pathname !== "/sitemap.xml") {
        const qs = parsed.searchParams.toString();
        req.url = `/api${parsed.pathname === "/" ? "/health" : parsed.pathname}${qs ? `?${qs}` : ""}`;
      }
      getApp()(
        req,
        res
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        res.end(JSON.stringify({ ok: false, apiReachable: false, error: msg }));
      }
      done();
    }
  });
}
export {
  handler as default
};
