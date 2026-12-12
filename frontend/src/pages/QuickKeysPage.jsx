import { useCallback, useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api/client';
import { formatMoney } from '../utils/format';

const ACTION_LABELS = {
  SALE_LINE: 'Adds to the sale (e.g. Lotto Sold)',
  TILL_PAYOUT: 'Cash out of drawer (e.g. Lotto Paid)',
};

export default function QuickKeysPage() {
  const [departments, setDepartments] = useState([]);
  const [keys, setKeys] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, k] = await Promise.all([
        api.get('/departments', { params: { includeInactive: true } }),
        api.get('/quick-keys', { params: { includeInactive: true } }),
      ]);
      setDepartments(d.data);
      setKeys(k.data);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function run(fn, okMessage) {
    setError('');
    setMessage('');
    try {
      await fn();
      if (okMessage) setMessage(okMessage);
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  /** One click to create the usual lottery setup. Skips anything that already exists. */
  function addLottoPreset() {
    return run(async () => {
      let lotto = departments.find((d) => d.name.toLowerCase() === 'lotto');
      if (!lotto) {
        ({ data: lotto } = await api.post('/departments', { name: 'Lotto', taxable: false }));
      }
      const have = new Set(keys.map((k) => k.label.toLowerCase()));
      if (!have.has('lotto sold')) {
        await api.post('/quick-keys', { label: 'Lotto Sold', departmentId: lotto.id, action: 'SALE_LINE', color: '#16a34a', sortOrder: 1 });
      }
      if (!have.has('lotto paid')) {
        await api.post('/quick-keys', { label: 'Lotto Paid', departmentId: lotto.id, action: 'TILL_PAYOUT', color: '#b45309', sortOrder: 2 });
      }
    }, 'Lotto Sold and Lotto Paid keys are ready.');
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Quick keys &amp; departments</h1>
          <p className="text-sm text-gray-500">
            Buttons on the checkout screen for things without a barcode. A cashier taps the key and types the amount.
          </p>
        </div>
        <button
          type="button"
          onClick={addLottoPreset}
          className="rounded-md border border-brand-600 px-3 py-2 text-sm font-medium text-brand-700 hover:bg-brand-50"
        >
          Add Lotto Sold / Lotto Paid keys
        </button>
      </div>

      {message && <div className="rounded-md bg-green-50 px-3 py-2 text-sm text-green-700">{message}</div>}
      {error && (
        <div className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}

      <DepartmentsSection departments={departments} run={run} />
      <KeysSection keys={keys} departments={departments} run={run} />
    </div>
  );
}

function DepartmentsSection({ departments, run }) {
  const [name, setName] = useState('');
  const [taxable, setTaxable] = useState(false);

  function add(e) {
    e.preventDefault();
    run(async () => {
      await api.post('/departments', { name: name.trim(), taxable });
      setName('');
      setTaxable(false);
    });
  }

  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">Departments</h2>
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
            <tr>
              <th className="px-4 py-2">Name</th>
              <th className="px-4 py-2">Tax</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {departments.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-4 text-center text-gray-400">
                  No departments yet.
                </td>
              </tr>
            )}
            {departments.map((d) => (
              <tr key={d.id} className={d.active ? '' : 'text-gray-400'}>
                <td className="px-4 py-2 font-medium">{d.name}</td>
                <td className="px-4 py-2">{d.taxable ? 'Taxable (HST)' : 'No tax'}</td>
                <td className="px-4 py-2">{d.active ? 'Active' : 'Inactive'}</td>
                <td className="px-4 py-2 text-right">
                  <button
                    type="button"
                    className="text-brand-700 hover:underline"
                    onClick={() => run(() => api.patch(`/departments/${d.id}`, { active: !d.active }))}
                  >
                    {d.active ? 'Deactivate' : 'Activate'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form onSubmit={add} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="text-sm text-gray-600">
          Name
          <input
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 block w-48 rounded-md border border-gray-300 px-3 py-2 text-sm"
          />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-gray-600">
          <input type="checkbox" checked={taxable} onChange={(e) => setTaxable(e.target.checked)} />
          Charge HST (uses the tax rate in Settings)
        </label>
        <button type="submit" className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700">
          Add department
        </button>
      </form>
    </section>
  );
}

function KeysSection({ keys, departments, run }) {
  const activeDepts = departments.filter((d) => d.active);
  const [label, setLabel] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [action, setAction] = useState('SALE_LINE');
  const [fixedAmount, setFixedAmount] = useState('');
  const [color, setColor] = useState('#16a34a');
  const [sortOrder, setSortOrder] = useState('0');

  function add(e) {
    e.preventDefault();
    run(async () => {
      await api.post('/quick-keys', {
        label: label.trim(),
        departmentId: departmentId || activeDepts[0]?.id,
        action,
        fixedAmount: fixedAmount === '' ? null : Number(fixedAmount),
        color,
        sortOrder: Number(sortOrder) || 0,
      });
      setLabel('');
      setFixedAmount('');
    });
  }

  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">Quick keys</h2>
      <div className="overflow-hidden rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
            <tr>
              <th className="px-4 py-2">Key</th>
              <th className="px-4 py-2">Department</th>
              <th className="px-4 py-2">Does</th>
              <th className="px-4 py-2">Amount</th>
              <th className="px-4 py-2">Order</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {keys.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-4 text-center text-gray-400">
                  No quick keys yet — add the Lotto keys with the button above, or create your own below.
                </td>
              </tr>
            )}
            {keys.map((k) => (
              <tr key={k.id} className={k.active ? '' : 'text-gray-400'}>
                <td className="px-4 py-2 font-medium">
                  <span className="mr-2 inline-block h-3 w-3 rounded-full align-middle" style={{ backgroundColor: k.color || '#9ca3af' }} />
                  {k.label}
                </td>
                <td className="px-4 py-2">{k.department?.name}</td>
                <td className="px-4 py-2">{k.action === 'SALE_LINE' ? 'Sale line' : 'Cash payout'}</td>
                <td className="px-4 py-2">{k.fixedAmount != null ? formatMoney(k.fixedAmount) : 'Cashier types it'}</td>
                <td className="px-4 py-2">{k.sortOrder}</td>
                <td className="whitespace-nowrap px-4 py-2 text-right">
                  <button
                    type="button"
                    className="mr-3 text-brand-700 hover:underline"
                    onClick={() => run(() => api.patch(`/quick-keys/${k.id}`, { active: !k.active }))}
                  >
                    {k.active ? 'Hide' : 'Show'}
                  </button>
                  <button
                    type="button"
                    className="text-red-600 hover:underline"
                    onClick={() => {
                      if (window.confirm(`Delete the "${k.label}" key?`)) run(() => api.delete(`/quick-keys/${k.id}`));
                    }}
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form onSubmit={add} className="mt-3 grid grid-cols-1 gap-3 rounded-lg border border-gray-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-sm text-gray-600">
          Button label
          <input required value={label} onChange={(e) => setLabel(e.target.value)} maxLength={40} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
        </label>
        <label className="text-sm text-gray-600">
          Department
          <select
            value={departmentId || activeDepts[0]?.id || ''}
            onChange={(e) => setDepartmentId(e.target.value)}
            className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm"
          >
            {activeDepts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-gray-600">
          What it does
          <select value={action} onChange={(e) => setAction(e.target.value)} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm">
            {Object.entries(ACTION_LABELS).map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-gray-600">
          Fixed amount (blank = cashier types it)
          <input type="number" min="0" step="0.01" value={fixedAmount} onChange={(e) => setFixedAmount(e.target.value)} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
        </label>
        <label className="text-sm text-gray-600">
          Colour
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="mt-1 block h-10 w-full rounded-md border border-gray-300" />
        </label>
        <label className="text-sm text-gray-600">
          Order (small number shows first)
          <input type="number" step="1" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm" />
        </label>
        <div className="sm:col-span-2 lg:col-span-3">
          <button
            type="submit"
            disabled={activeDepts.length === 0}
            className="rounded-md bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            Add quick key
          </button>
          {activeDepts.length === 0 && <span className="ml-3 text-sm text-gray-500">Add a department first.</span>}
        </div>
      </form>
    </section>
  );
}
