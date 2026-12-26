/** Numéro au format wa.me : 8 chiffres = numéro tunisien. */
export function whatsappUrl(n: string) {
  const d = n.replace(/\D/g, '').replace(/^00/, '');
  return `https://wa.me/${d.length === 8 ? '216' + d : d}`;
}
export const validPhone = (n: string) => n.replace(/\D/g, '').length >= 8;
