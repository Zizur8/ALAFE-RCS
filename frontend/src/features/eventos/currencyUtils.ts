export function isUsdMxnPair(currencyA: string, currencyB: string): boolean {
  return (currencyA === 'USD' && currencyB === 'MXN') || (currencyA === 'MXN' && currencyB === 'USD')
}

export function normalizeDecimalInput(value: string, maxDecimals: number): string | null {
  if (!/^\d*(?:\.\d*)?$/.test(value)) return null
  const hasDecimal = value.includes('.')
  const [integerPart = '', decimalPart = ''] = value.split('.')
  if (decimalPart.length > maxDecimals) return null
  if (!value) return ''

  const normalizedInteger = integerPart.replace(/^0+(?=\d)/, '') || '0'
  return `${normalizedInteger}${hasDecimal ? `.${decimalPart}` : ''}`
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
