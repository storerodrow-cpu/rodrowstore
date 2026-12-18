const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toBanglaDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => BN_DIGITS[Number(d)] || d);
}

export function formatBDT(amount: number, useBanglaDigits = false): string {
  const formatted = `৳${Math.round(amount).toLocaleString('en-US')}`;
  return useBanglaDigits ? toBanglaDigits(formatted) : formatted;
}

export function formatNumberLocale(value: number, useBanglaDigits = false): string {
  return useBanglaDigits ? toBanglaDigits(value) : String(value);
}

export function formatShortDate(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function generateOrderNumber(): string {
  const suffix = Math.floor(100000 + Math.random() * 900000);
  return `RDR-${suffix}`;
}

export const BD_DISTRICTS: string[] = [
  'Dhaka',
  'Chattogram',
  'Sylhet',
  'Rajshahi',
  'Khulna',
  'Barishal',
  'Rangpur',
  'Mymensingh',
  'Gazipur',
  'Narayanganj',
  'Cumilla',
  'Bogura',
  "Cox's Bazar",
  'Jashore',
  'Feni',
  'Tangail',
  'Narsingdi',
  'Pabna',
  'Kushtia',
  'Dinajpur',
  'Jamalpur',
  'Moulvibazar',
  'Habiganj',
  'Patuakhali',
];
