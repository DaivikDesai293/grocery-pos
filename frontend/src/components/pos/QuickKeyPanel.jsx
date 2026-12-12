import { useEffect, useState } from 'react';
import api from '../../api/client';
import { formatMoney } from '../../utils/format';

/**
 * The configurable department buttons ("Lotto Sold", "Lotto Paid", "Gift Card"…).
 * Which buttons exist is set in the Back Office; this just draws them.
 *  - SALE_LINE keys add an amount to the current sale.
 *  - TILL_PAYOUT keys take cash out of the drawer (not part of a sale).
 */
export default function QuickKeyPanel({ onPress }) {
  const [keys, setKeys] = useState([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api
      .get('/quick-keys')
      .then(({ data }) => setKeys(data))
      .catch(() => setFailed(true));
  }, []);

  if (failed) {
    return <p className="mt-3 text-xs text-gray-400">Quick keys could not be loaded.</p>;
  }
  if (keys.length === 0) return null;

  return (
    <div className="mt-4">
      <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">Quick keys</h2>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4">
        {keys.map((key) => {
          const payout = key.action === 'TILL_PAYOUT';
          const color = key.color || (payout ? '#b45309' : '#16a34a');
          return (
            <button
              key={key.id}
              type="button"
              onClick={() => onPress(key)}
              style={{ backgroundColor: color }}
              className="rounded-lg px-3 py-4 text-left text-sm font-semibold text-white shadow-sm hover:opacity-90 active:opacity-80"
            >
              <div>{key.label}</div>
              <div className="mt-0.5 text-xs font-normal opacity-90">
                {payout ? 'Cash out · ' : ''}
                {key.fixedAmount != null ? formatMoney(key.fixedAmount) : 'Enter amount'}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
