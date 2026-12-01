'use client';

import { useState } from 'react';
import { Calculator } from 'lucide-react';
import { fmtMoney } from '@/components/ui';

export function RevenueCalculator({ pricing, openLeads, historicalWinRate }: { pricing: { basePrice: number; perPage: number; monthlyMaintenance: number; defaultDealValue: number; currency: string }; openLeads: number; historicalWinRate: number | null }) {
  const [leads, setLeads] = useState(String(Math.min(openLeads, 100) || 20));
  const [contactRate, setContactRate] = useState('60');
  const [winRate, setWinRate] = useState(historicalWinRate != null ? String(Math.round(historicalWinRate * 100)) : '15');
  const [price, setPrice] = useState(String(pricing.defaultDealValue));
  const [monthly, setMonthly] = useState(String(pricing.monthlyMaintenance));
  const [maintenanceShare, setMaintenanceShare] = useState('50');

  const n = (s: string) => Math.max(0, Number(s) || 0);
  const clients = n(leads) * (n(contactRate) / 100) * (n(winRate) / 100);
  const oneTime = clients * n(price);
  const recurringYear = clients * (n(maintenanceShare) / 100) * n(monthly) * 12;

  const field = (label: string, v: string, set: (s: string) => void, suffix?: string) => (
    <div>
      <label className="label">{label}</label>
      <div className="relative">
        <input className="input pr-10" type="number" min={0} value={v} onChange={(e) => set(e.target.value)} />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-400">{suffix}</span>}
      </div>
    </div>
  );

  return (
    <section className="card">
      <header className="border-b border-white/[0.05] px-5 py-3.5">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-white"><Calculator size={15} className="text-brand-300" /> Revenue calculator</h2>
        <p className="mt-0.5 text-xs text-ink-400">A planning tool with your own assumptions. It is not a forecast. {historicalWinRate != null && `Your actual win rate so far is ${Math.round(historicalWinRate * 100)}%.`}</p>
      </header>
      <div className="grid grid-cols-1 gap-6 p-5 lg:grid-cols-[2fr_1fr]">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {field('Leads to work', leads, setLeads)}
          {field('Contact rate', contactRate, setContactRate, '%')}
          {field('Win rate', winRate, setWinRate, '%')}
          {field('Average website price', price, setPrice, pricing.currency)}
          {field('Maintenance / month', monthly, setMonthly, pricing.currency)}
          {field('Clients taking maintenance', maintenanceShare, setMaintenanceShare, '%')}
        </div>
        <div className="space-y-3 rounded-xl border border-white/[0.06] bg-gradient-to-b from-brand-500/10 to-transparent p-4">
          <div className="flex justify-between text-sm"><span className="text-ink-300">Expected clients</span><span className="font-semibold text-white">{clients.toFixed(1)}</span></div>
          <div className="flex justify-between text-sm"><span className="text-ink-300">One-time revenue</span><span className="font-semibold text-white">{fmtMoney(oneTime, pricing.currency)}</span></div>
          <div className="flex justify-between text-sm"><span className="text-ink-300">Recurring (12 months)</span><span className="font-semibold text-white">{fmtMoney(recurringYear, pricing.currency)}</span></div>
          <div className="border-t border-white/10 pt-3">
            <div className="text-xs text-ink-400">First-year total</div>
            <div className="text-2xl font-semibold text-emerald-300">{fmtMoney(oneTime + recurringYear, pricing.currency)}</div>
          </div>
        </div>
      </div>
    </section>
  );
}
