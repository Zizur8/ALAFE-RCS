export function isUsdMxnPair(currencyA: string, currencyB: string): boolean {
  return (currencyA === 'USD' && currencyB === 'MXN') || (currencyA === 'MXN' && currencyB === 'USD')
}

export function normalizeDecimalInput(value: string, maxDecimals: number): string | null {
  const text = value.trim()
  if (!text) return ''
  if (!/^(?:\d+(?:[.,]\d*)?|[.,]\d+)$/.test(text)) return null

  // A comma followed by three digits can represent a thousands group.
  if (/^[1-9]\d{0,2},\d{3}$/.test(text)) return null

  const parts = text.split(/[.,]/)
  const [integerPart = '', decimalPart = ''] = parts
  if (decimalPart.length > maxDecimals) return null
  const hasDecimal = parts.length === 2

  const normalizedInteger = integerPart.replace(/^0+(?=\d)/, '') || '0'
  return `${normalizedInteger}${hasDecimal ? `.${decimalPart}` : ''}`
}

export function parseDecimalInput(value: string, maxDecimals: number): number {
  const normalized = normalizeDecimalInput(value, maxDecimals)
  const number = normalized ? Number(normalized) : Number.NaN
  return Number.isFinite(number) ? number : Number.NaN
}

export function decimalInputError(maxDecimals: number): string {
  return `Usa punto o coma decimal y hasta ${maxDecimals} decimales. Evita separadores de miles. Si el valor es ambiguo, usa punto decimal.`
}

export function calculateEquivalent(
  amount: number,
  movementCurrency: string,
  agendaCurrency: string,
  exchangeRate: number,
): number {
  if (!Number.isFinite(amount)) return 0
  if (movementCurrency === agendaCurrency) return roundCurrency(amount)
  if (!Number.isFinite(exchangeRate) || exchangeRate <= 0) return 0
  const converted = agendaCurrency === 'USD' && movementCurrency === 'MXN'
    ? amount / exchangeRate
    : amount * exchangeRate
  return Number.isFinite(converted) ? roundCurrency(converted) : 0
}

export function roundCurrency(amount: number): number {
  return Math.round((amount + Number.EPSILON) * 100) / 100
}

export function formatCurrencyAmount(amount: number, currencyCode: string): string {
  return `${currencyCode} ${new Intl.NumberFormat('es-MX', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)}`
}

export function exchangeHelpText(movementCurrency: string, agendaCurrency: string, usdMxnRate: number): string {
  if (isUsdMxnPair(movementCurrency, agendaCurrency)) {
    return `Cotización USD/MXN: 1 USD = ${new Intl.NumberFormat('es-MX', { maximumFractionDigits: 4 }).format(usdMxnRate)} MXN.`
  }
  return `Captura la cotización aplicada: 1 ${movementCurrency} = X ${agendaCurrency}.`
}

export function exchangeQuote(movementCurrency: string, agendaCurrency: string, exchangeRate: number): string {
  if (isUsdMxnPair(movementCurrency, agendaCurrency)) {
    return `1 USD = ${exchangeRate.toFixed(4)} MXN`
  }
  return `1 ${movementCurrency} = ${exchangeRate.toFixed(4)} ${agendaCurrency}`
}
