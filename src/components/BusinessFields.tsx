'use client';

import { INDUSTRIES, REGIONS, ALL_MUNICIPALITIES } from '@/lib/slovenia';

export interface BusinessForm {
  name: string;
  registration_number: string;
  tax_number: string;
  industry: string;
  industry_code: string;
  activity_description: string;
  address: string;
  postal_code: string;
  city: string;
  municipality: string;
  region: string;
  phone: string;
  email: string;
  website_url: string;
  social_url: string;
}

export const emptyBusiness: BusinessForm = {
  name: '', registration_number: '', tax_number: '', industry: '', industry_code: '', activity_description: '', address: '', postal_code: '',
  city: '', municipality: '', region: '', phone: '', email: '', website_url: '', social_url: '',
};

export function toForm(b: Record<string, any>): BusinessForm {
  const out = { ...emptyBusiness };
  for (const k of Object.keys(out) as (keyof BusinessForm)[]) out[k] = b[k] ?? '';
  return out;
}

export function BusinessFields({ value: v, onChange }: { value: BusinessForm; onChange: (v: BusinessForm) => void }) {
  const set = (k: keyof BusinessForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => onChange({ ...v, [k]: e.target.value });
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <label className="label">Business name *</label>
        <input className="input" required minLength={2} maxLength={250} value={v.name} onChange={set('name')} />
      </div>
      <div>
        <label className="label">Registration number (matična št.)</label>
        <input className="input" maxLength={20} value={v.registration_number} onChange={set('registration_number')} />
      </div>
      <div>
        <label className="label">Tax number (davčna št.)</label>
        <input className="input" maxLength={20} value={v.tax_number} onChange={set('tax_number')} />
      </div>
      <div>
        <label className="label">Industry</label>
        <select className="input" value={v.industry} onChange={set('industry')}>
          <option value="">Unclassified</option>
          {INDUSTRIES.map((i) => <option key={i.key} value={i.key}>{i.label}</option>)}
        </select>
      </div>
      <div>
        <label className="label">SKD code</label>
        <input className="input" maxLength={20} value={v.industry_code} onChange={set('industry_code')} placeholder="e.g. 56.101" />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Registered activity</label>
        <input className="input" maxLength={300} value={v.activity_description} onChange={set('activity_description')} />
      </div>
      <div className="sm:col-span-2">
        <label className="label">Address</label>
        <input className="input" maxLength={250} value={v.address} onChange={set('address')} />
      </div>
      <div>
        <label className="label">Postal code</label>
        <input className="input" maxLength={20} value={v.postal_code} onChange={set('postal_code')} />
      </div>
      <div>
        <label className="label">City</label>
        <input className="input" maxLength={120} value={v.city} onChange={set('city')} />
      </div>
      <div>
        <label className="label">Municipality</label>
        <input className="input" list="bf-municipalities" maxLength={120} value={v.municipality} onChange={set('municipality')} />
        <datalist id="bf-municipalities">{ALL_MUNICIPALITIES.map((m) => <option key={m} value={m} />)}</datalist>
      </div>
      <div>
        <label className="label">Region</label>
        <select className="input" value={v.region} onChange={set('region')}>
          <option value="">Auto from municipality</option>
          {REGIONS.map((r) => <option key={r.key} value={r.name}>{r.name}</option>)}
        </select>
      </div>
      <div>
        <label className="label">Phone</label>
        <input className="input" maxLength={60} value={v.phone} onChange={set('phone')} />
      </div>
      <div>
        <label className="label">Email</label>
        <input className="input" type="email" maxLength={200} value={v.email} onChange={set('email')} />
      </div>
      <div>
        <label className="label">Website URL</label>
        <input className="input" maxLength={500} value={v.website_url} onChange={set('website_url')} placeholder="https://" />
      </div>
      <div>
        <label className="label">Social profile</label>
        <input className="input" maxLength={500} value={v.social_url} onChange={set('social_url')} placeholder="https://facebook.com/…" />
      </div>
    </div>
  );
}
