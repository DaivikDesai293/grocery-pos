import { useCallback, useEffect, useState } from 'react';
import api, { getErrorMessage } from '../api/client';
import { formatMoney, formatDateTime } from '../utils/format';

const todayLocal = () => new Date().toLocaleDateString('en-CA'); // YYYY-MM-DD

/**
 * End-of-day sheet in the Onway Mart layout: sales → department sales →
 * non-add departments (Lotto) → payments → drawer. Print it or "Save as PDF"
 * from the browser's print dialog.
 */
export default function EndOfDayPage() {
  const [date, setDate] = useState(todayLocal());
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data } = await api.get('/reports/end-of-day', { params: { date } });
      setReport(data);
    } catch (err) {
      setReport(null);
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [date]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-gray-900">End of day</h1>
          <p className="text-sm text-gray-500">Everything for one business day, ready to check against the till and the debit machine.</p>
        </div>
        <div className="flex items-end gap-2">
          <label className="text-sm text-gray-600">
            Day
            <input
              type="date"
              value={date}
              max={todayLocal()}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="mt-1 block rounded-md border border-gray-300 px-3 py-2 text-sm"
            />
          </label>
          <button type="button" onClick={load} className="rounded-md border border-gray-300 px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
            Refresh
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!report}
            className="rounded-md bg-gray-900 px-3 py-2 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
          >
            Print / Save PDF
          </button>
        </div>
      </div>

      {error && (
        <div className="no-print rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </div>
      )}
      {loading && !report && <div className="text-gray-400">Loading…</div>}

      {report && <Sheet r={report} />}
    </div>
  );
}

function Sheet({ r }) {
  const s = r.sales;
  const t = r.till;
  return (
    <div className="print-area mx-auto max-w-3xl space-y-6 rounded-lg border border-gray-200 bg-white p-6 text-sm">
      <div className="flex items-baseline justify-between border-b border-gray-200 pb-3">
        <h2 className="text-lg font-bold text-gray-900">End-of-day report</h2>
        <div className="text-gray-600">{r.date}</div>
      </div>

      {t.openShifts > 0 && (
        <div className="rounded-md bg-amber-50 px-3 py-2 text-amber-800">
          {t.openShifts} shift{t.openShifts > 1 ? 's are' : ' is'} still open — close {t.openShifts > 1 ? 'them' : 'it'} so the drawer counts are final.
        </div>
      )}

      <Section title="Sales">
        <Row label={`Gross sales (${s.count} sale${s.count === 1 ? '' : 's'}, before tax)`} value={s.grossSales} />
        <Row label="   of which store merchandise" value={s.merchandiseSales} muted />
        <Row label="   of which lotto / non-add keys" value={s.nonAddSales} muted />
        <Row label="Discounts" value={-s.discounts} />
        <Row label="HST collected" value={s.hst} />
        <Row label="Total collected" value={s.totalCollected} bold />
        {s.voidedCount > 0 && <Row label={`Voided (${s.voidedCount}) — not included above`} value={s.voidedTotal} muted />}
      </Section>

      <Section title="Department sales (before tax)">
        {r.departmentSales.length === 0 && <Empty />}
        {r.departmentSales.map((d) => (
          <Row key={d.name} label={`${d.name} (${d.quantity} sold)`} value={d.amount} />
        ))}
        <Row label="Total merchandise" value={s.merchandiseSales} bold />
      </Section>

      <Section title="Non-add departments">
        {r.nonAddDepartments.length === 0 && <Empty />}
        {r.nonAddDepartments.map((d) => (
          <div key={d.name} className="py-1">
            <div className="font-medium text-gray-900">{d.name}</div>
            <Row label="   Sold" value={d.sold} />
            <Row label="   Paid out" value={-d.paidOut} />
            <Row label="   Net" value={d.net} bold />
          </div>
        ))}
      </Section>

      <Section title="Payments received">
        <Row label={`Cash (${r.payments.cash.count})`} value={r.payments.cash.amount} />
        <Row label={`Debit / card (${r.payments.debitCard.count}) — match your debit machine`} value={r.payments.debitCard.amount} />
        {r.payments.other.count > 0 && <Row label={`Other (${r.payments.other.count})`} value={r.payments.other.amount} />}
        <Row label="Total" value={s.totalCollected} bold />
      </Section>

      <Section title="Cash drawer">
        <Row label="Cash paid out (e.g. Lotto Paid)" value={-t.paidOut} />
        <Row label="Cash paid in" value={t.paidIn} />
        <Row label="Expected in drawer (all shifts)" value={t.expectedCash} bold />
        <Row label="Counted (closed shifts)" value={t.countedCash} />
        <Row label={t.variance === 0 ? 'Balanced' : t.variance > 0 ? 'Over' : 'Short'} value={t.variance} bold />

        {t.shifts.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-gray-500">
                <tr>
                  <th className="py-1 pr-2">Cashier</th>
                  <th className="py-1 pr-2">Opened</th>
                  <th className="py-1 pr-2 text-right">Float</th>
                  <th className="py-1 pr-2 text-right">Cash sales</th>
                  <th className="py-1 pr-2 text-right">Expected</th>
                  <th className="py-1 pr-2 text-right">Counted</th>
                  <th className="py-1 text-right">Diff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {t.shifts.map((sh) => (
                  <tr key={sh.id}>
                    <td className="py-1 pr-2">{sh.cashier}</td>
                    <td className="py-1 pr-2">{formatDateTime(sh.openedAt)}</td>
                    <td className="py-1 pr-2 text-right">{formatMoney(sh.startingFloat)}</td>
                    <td className="py-1 pr-2 text-right">{formatMoney(sh.cashSales)}</td>
                    <td className="py-1 pr-2 text-right">{formatMoney(sh.expectedCash)}</td>
                    <td className="py-1 pr-2 text-right">{sh.status === 'OPEN' ? 'open' : formatMoney(sh.countedCash)}</td>
                    <td className="py-1 text-right">{sh.status === 'OPEN' ? '—' : formatMoney(sh.variance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <section>
      <h3 className="mb-1 border-b border-gray-200 pb-1 text-xs font-semibold uppercase tracking-wide text-gray-500">{title}</h3>
      <div>{children}</div>
    </section>
  );
}

function Row({ label, value, bold, muted }) {
  return (
    <div className={`flex justify-between whitespace-pre py-0.5 ${bold ? 'font-semibold text-gray-900' : muted ? 'text-gray-400' : 'text-gray-700'}`}>
      <span>{label}</span>
      <span>{formatMoney(value)}</span>
    </div>
  );
}

function Empty() {
  return <div className="py-1 text-gray-400">None today.</div>;
}
