import { useState } from 'react';
import Modal from '../Modal';
import { formatMoney } from '../../utils/format';

/**
 * Touch/keyboard amount entry for quick keys ("Lotto Sold" → type $20.00).
 * You can type on a real keyboard or tap the on-screen keys; Enter confirms.
 */
export default function AmountKeypad({ title, hint, confirmLabel = 'Add', onConfirm, onClose }) {
  const [text, setText] = useState('');

  function press(key) {
    setText((prev) => {
      if (key === 'back') return prev.slice(0, -1);
      if (key === 'clear') return '';
      if (key === '.') return prev.includes('.') ? prev : (prev || '0') + '.';
      const next = prev + key;
      // max two decimals, and keep it a sane length
      if (/\.\d{3,}$/.test(next) || next.length > 9) return prev;
      return next;
    });
  }

  const amount = Number(text);
  const valid = Number.isFinite(amount) && amount > 0;

  function submit() {
    if (valid) onConfirm(amount);
  }

  return (
    <Modal title={title} onClose={onClose}>
      {hint && <p className="mb-2 text-sm text-gray-500">{hint}</p>}
      <input
        autoFocus
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          const v = e.target.value;
          if (/^\d{0,7}(\.\d{0,2})?$/.test(v)) setText(v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            submit();
          }
        }}
        placeholder="0.00"
        className="w-full rounded-lg border border-gray-300 px-4 py-3 text-right text-3xl font-semibold focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500"
        aria-label="Amount"
      />
      <div className="mt-1 text-right text-sm text-gray-500">{valid ? formatMoney(amount) : ' '}</div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'back'].map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => press(k)}
            className="rounded-lg border border-gray-300 bg-white py-4 text-xl font-semibold text-gray-800 hover:bg-gray-50 active:bg-gray-100"
          >
            {k === 'back' ? '⌫' : k}
          </button>
        ))}
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => press('clear')}
          className="rounded-lg border border-gray-300 px-4 py-3 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          Clear
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={!valid}
          className="flex-1 rounded-lg bg-brand-600 px-4 py-3 text-base font-semibold text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {confirmLabel}
          {valid ? ` ${formatMoney(amount)}` : ''}
        </button>
      </div>
    </Modal>
  );
}
