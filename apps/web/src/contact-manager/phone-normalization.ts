/** Normalize a human-entered phone number for external handoffs. */
export function normalizePhoneNumber(value: string, defaultCountryCode = '+49') {
  const raw = value.trim();
  if (!raw) return '';
  const digits = raw.replace(/[^\d+]/g, '');
  if (digits.startsWith('00')) return `+${digits.slice(2).replace(/\D/g, '')}`;
  if (digits.startsWith('+')) return `+${digits.slice(1).replace(/\D/g, '')}`;
  const country = defaultCountryCode.replace(/\D/g, '');
  const national = digits.replace(/\D/g, '').replace(/^0+/, '');
  return national ? `+${country}${national}` : '';
}
