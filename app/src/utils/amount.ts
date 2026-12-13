/** `1,000.50`: commas group, the dot is the decimal point. */
const ENGLISH_GROUPED = /^\d{1,3}(,\d{3})+\.\d+$/
/** `1.000` or `12.345.678`: how this app prints large numbers. */
const DOT_GROUPED = /^[1-9]\d{0,2}(\.\d{3})+$/

/** Reads typed or pasted text as a plain decimal amount with at most `decimals` places. */
export function sanitizeAmount(text: string, decimals: number): string {
  let value = text.replace(/[^\d.,]/g, '')
  if (ENGLISH_GROUPED.test(value)) value = value.replace(/,/g, '')
  else if (value.includes(',')) value = value.replace(/\./g, '').replace(/,/g, '.')
  else if (DOT_GROUPED.test(value)) value = value.replace(/\./g, '')

  const [whole, ...rest] = value.split('.')
  const digits = whole.replace(/^0+(?=\d)/, '').slice(0, 12)
  return rest.length > 0 ? `${digits || '0'}.${rest.join('').slice(0, decimals)}` : digits
}
