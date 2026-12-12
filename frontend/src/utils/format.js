// Canadian store: dollars formatted for en-CA ("$1,234.50"). The `currency`
// argument stays so existing call sites don't change.
export function formatMoney(amount, currency = 'CAD') {
  return new Intl.NumberFormat('en-CA', { style: 'currency', currency }).format(Number(amount) || 0);
}

export function formatDate(dateInput) {
  return new Date(dateInput).toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDateTime(dateInput) {
  return new Date(dateInput).toLocaleString('en-CA', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatQuantity(qty, unit) {
  const n = Number(qty);
  const isFractionalUnit = unit === 'kg' || unit === 'lb';
  return isFractionalUnit ? n.toFixed(n % 1 === 0 ? 0 : 2) : String(Math.round(n));
}
