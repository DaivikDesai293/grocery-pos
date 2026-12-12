import { useState } from 'react';
import api, { getErrorMessage } from '../../api/client';
import Modal from '../Modal';
import { formatMoney, formatDateTime } from '../../utils/format';

/** Shown instead of the checkout until the cashier counts their starting cash. */
export function OpenShiftCard({ onOpened }) {
  const [floatText, setFloatText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setError('');
    const startingFloat = Number(floatText);
    if (floatText === '' || !Number.isFinite(startingFloat) || startingFloat < 0) {
      setError('Enter the cash you are starting the drawer with (0 if empty).');
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post('/shifts', { startingFloat });
      onOpened(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto mt-10 max-w-sm rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
      <h1 className="text-lg font-semibold text-gray-900">Open your shift</h1>
      <p className="mt-1 text-sm text-gray-500">Count the cash in the drawer and enter it. This is your starting float.</p>
      <label htmlFor="float" className="mt-4 block text-sm text-gray-600">
        Starting cash ($)
      </label>
      <input
        id="float"
        autoFocus
        type="number"
        min="0"
        step="0.01"
        value={floatText}
        onChange={(e) => setFloatText(e.target.value)}
        className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-lg"
        placeholder="0.00"
      />
      {error && (
        <div className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}
      <button
        type="submit"
        disabled={busy}
        className="mt-4 w-full rounded-md bg-brand-600 px-4 py-3 text-base font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
      >
        {busy ? 'Opening…' : 'Start shift'}
      </button>
    </form>
  );
}

/** Slim status strip above the checkout: live drawer expectation + shift actions. */
export function ShiftBar({ shift, canSeeExpected, onReprint, onCloseClick, onRefresh }) {
  const s = shift.summary;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm">
      <div className="text-gray-600">
        Shift open since <span className="font-medium text-gray-900">{formatDateTime(shift.openedAt)}</span>
        {canSeeExpected && (
          <>
            {' · '}Drawer should hold <span className="font-semibold text-gray-900">{formatMoney(s.expectedCash)}</span>
            {' · '}Debit/card <span className="font-semibold text-gray-900">{formatMoney(s.cardSales)}</span>
          </>
        )}
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onRefresh}
          className="rounded-md border border-gray-300 px-3 py-1 text-gray-700 hover:bg-gray-50"
        >
          Refresh
        </button>
        <button
          type="button"
          onClick={onReprint}
          className="rounded-md border border-gray-300 px-3 py-1 text-gray-700 hover:bg-gray-50"
        >
          Reprint last receipt
        </button>
        <button
          type="button"
          onClick={onCloseClick}
          className="rounded-md bg-gray-900 px-3 py-1 font-medium text-white hover:bg-gray-800"
        >
          Close shift
        </button>
      </div>
    </div>
  );
}

/** Count the drawer, close the shift, then show how it reconciled. */
export function CloseShiftModal({ shift, onClose, onClosed }) {
  const [countedText, setCountedText] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setError('');
    const countedCash = Number(countedText);
    if (countedText === '' || !Number.isFinite(countedCash) || countedCash < 0) {
      setError('Enter the cash you counted in the drawer.');
      return;
    }
    setBusy(true);
    try {
      const { data } = await api.post(`/shifts/${shift.id}/close`, { countedCash, ...(notes.trim() ? { notes: notes.trim() } : {}) });
      setResult(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    const s = result.summary;
    const statusText =
      s.varianceStatus === 'EXACT' ? 'Drawer balances exactly.' : s.varianceStatus === 'OVER' ? `Over by ${formatMoney(s.variance)}` : `Short by ${formatMoney(Math.abs(s.variance))}`;
    return (
      <Modal title="Shift closed" onClose={() => onClosed(result)}>
        <div className="space-y-1 text-sm">
          <Line label="Starting cash" value={s.startingFloat} />
          <Line label="Cash sales" value={s.cashSales} />
          <Line label="Paid in" value={s.paidIn} />
          <Line label="Paid out (e.g. Lotto paid)" value={-s.paidOut} />
          <Line label="Expected in drawer" value={s.expectedCash} bold />
          <Line label="Counted" value={s.countedCash} bold />
          <div
            className={`mt-2 rounded-md px-3 py-2 font-semibold ${
              s.varianceStatus === 'EXACT' ? 'bg-green-50 text-green-700' : 'bg-amber-50 text-amber-800'
            }`}
          >
            {statusText}
          </div>
          <div className="pt-2 text-gray-600">
            Debit/card received: <span className="font-semibold text-gray-900">{formatMoney(s.cardSales)}</span> — match this to your debit machine&apos;s batch total.
          </div>
        </div>
        <button
          type="button"
          onClick={() => onClosed(result)}
          className="mt-4 w-full rounded-md bg-brand-600 px-4 py-2 font-semibold text-white hover:bg-brand-700"
        >
          Done
        </button>
      </Modal>
    );
  }

  return (
    <Modal title="Close shift" onClose={onClose}>
      <form onSubmit={submit}>
        <p className="text-sm text-gray-500">Count all the cash in the drawer (including the starting cash) and enter the total.</p>
        <label htmlFor="counted" className="mt-3 block text-sm text-gray-600">
          Cash counted ($)
        </label>
        <input
          id="counted"
          autoFocus
          type="number"
          min="0"
          step="0.01"
          value={countedText}
          onChange={(e) => setCountedText(e.target.value)}
          className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-lg"
          placeholder="0.00"
        />
        <label htmlFor="notes" className="mt-3 block text-sm text-gray-600">
          Notes (optional)
        </label>
        <input
          id="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          maxLength={500}
          className="mt-1 w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
        />
        {error && (
          <div className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
            {error}
          </div>
        )}
        <button
          type="submit"
          disabled={busy}
          className="mt-4 w-full rounded-md bg-gray-900 px-4 py-3 text-base font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
        >
          {busy ? 'Closing…' : 'Close shift'}
        </button>
      </form>
    </Modal>
  );
}

function Line({ label, value, bold }) {
  return (
    <div className={`flex justify-between ${bold ? 'font-semibold text-gray-900' : 'text-gray-600'}`}>
      <span>{label}</span>
      <span>{formatMoney(value)}</span>
    </div>
  );
}
