import { Boxes, Globe, Lightbulb, Megaphone, MessagesSquare, Package, Server, Wrench } from 'lucide-react';

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const money = (n) => inr.format(Number(n) || 0);

export const withGst = (price, rate) => (Number(price) || 0) * (1 + (Number(rate) || 0) / 100);
export const isBundle = (p) => Boolean(p?.bundleItems?.length);

/**
 * A quote replaces a bundle with its items at their own prices, and leaves out hidden ones.
 * So a bundle has no price of its own: this is what its items add up to.
 */
export function bundleTotal(items, all) {
  const parts = (items || []).map((it) => ({ qty: Number(it.qty) || 1, p: all.find((x) => x.id === it.productId) })).filter(({ p }) => p);
  const sum = (f) => parts.filter(({ p }) => p.active).reduce((n, { qty, p }) => n + qty * f(p), 0);
  return { price: sum((p) => p.unitPrice), withGst: sum((p) => withGst(p.unitPrice, p.gstRate)), hidden: parts.filter(({ p }) => !p.active).map(({ p }) => p.name) };
}

/** Icon and tint per kind, the same in the list, the form and the price books. */
export const lookOf = (p) => (isBundle(p) ? { icon: Boxes, tint: 'sand' } : p?.kind === 'product' ? { icon: Package, tint: 'sky' } : { icon: Wrench, tint: 'accent' });
export const kindOf = (p) => (isBundle(p) ? 'Bundle' : p?.kind === 'product' ? 'Product' : 'Service');

/** "Nos" is the GST word for a plain count; nobody says "per Nos". */
export const perUnit = (unit) => (!unit || /^nos$/i.test(unit) ? '' : `per ${unit}`);

/** Digits and one decimal point, so a pasted "₹45,000" still works. */
export const digits = (v) => {
  const [whole, ...rest] = String(v).replace(/[^\d.]/g, '').split('.');
  return rest.length ? `${whole}.${rest.join('')}` : whole;
};

export const pctError = (v) => (String(v ?? '').trim() !== '' && !(Number(v) >= 0 && Number(v) <= 100) ? 'Use a number from 0 to 100' : '');
export const pctValue = (v) => (String(v ?? '').trim() === '' ? null : Number(v));

/** Common things to sell, with their usual tax code. Only the price is left to fill in. */
export const STARTERS = [
  { icon: Globe, tint: 'sky', name: 'Website design', hsnSac: '998314', unit: 'project', description: 'Design and build of a website' },
  { icon: MessagesSquare, tint: 'rose', name: 'Social media management', hsnSac: '998361', unit: 'month', description: 'Posts, replies and a monthly report' },
  { icon: Megaphone, tint: 'accent', name: 'Ads management', hsnSac: '998361', unit: 'month', description: 'Setting up and running paid campaigns' },
  { icon: Server, tint: 'sage', name: 'Hosting and maintenance', hsnSac: '998315', unit: 'month', description: 'Hosting, updates and backups' },
  { icon: Lightbulb, tint: 'sand', name: 'Consulting', hsnSac: '998311', unit: 'hour', description: 'Advice and planning sessions' },
].map((s) => ({ kind: 'service', gstRate: 18, ...s }));
