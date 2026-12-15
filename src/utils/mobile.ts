export function normalizeIndianMobile(value: string): string | null {
  const digits = value.replace(/\D/g, '')
  const localDigits =
    digits.length === 12 && digits.startsWith('91')
      ? digits.slice(2)
      : digits.startsWith('0') && digits.length === 11
        ? digits.slice(1)
        : digits

  if (!/^[6-9]\d{9}$/.test(localDigits)) {
    return null
  }

  return `+91${localDigits}`
}
