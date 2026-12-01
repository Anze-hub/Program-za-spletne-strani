'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import clsx from 'clsx';
import { Download, ExternalLink, Loader2, Monitor, Pencil, Plus, RefreshCw, Save, Smartphone, Sparkles, Trash2, X } from 'lucide-react';
import { api } from '@/components/api';
import { SITE_STYLES, type SiteStyle } from '@/lib/constants';
import { renderSite } from '@/lib/generator/render';
import { countPlaceholders, type SiteContent } from '@/lib/generator/content';

const STYLE_INFO: Record<SiteStyle, string> = {
  modern: 'Clean gradients, bold type',
  minimalist: 'Lots of whitespace, mono',
  luxury: 'Dark, serif, gold accents',
  corporate: 'Trustworthy navy, structured',
  creative: 'Playful colours, rounded',
};

export function GeneratorStudio({
  options, business, sites, current, defaultStyle, aiConfigured, preferAi,
}: {
  options: Array<{ id: string; name: string; municipality: string | null; score: number | null }>;
  business: any | null;
  sites: any[];
  current: any | null;
  defaultStyle: SiteStyle;
  aiConfigured: boolean;
  preferAi: boolean;
}) {
  const router = useRouter();
  const [style, setStyle] = useState<SiteStyle>(current?.style ?? defaultStyle);
  const [mode, setMode] = useState<'auto' | 'ai' | 'template'>(aiConfigured && preferAi ? 'ai' : 'template');
  const [lang, setLang] = useState<'sl' | 'en'>('sl');
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [content, setContent] = useState<SiteContent | null>(current?.content ?? null);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setContent(current?.content ?? null);
    setStyle(current?.style ?? defaultStyle);
    setDirty(false);
  }, [current?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const html = useMemo(() => (content ? renderSite(content, style, current?.variant ?? 0) : ''), [content, style, current?.variant]);
  const placeholders = useMemo(() => (content ? countPlaceholders(content) : []), [content]);

  async function generate() {
    if (!business) return;
    setBusy('gen');
    setMsg(null);
    try {
      const r = await api<{ id: string; generator: string }>('/api/generator', { body: { businessId: business.id, style, mode, language: lang } });
      router.push(`/generator?business=${business.id}&site=${r.id}`);
      router.refresh();
      setMsg({ tone: 'ok', text: r.generator === 'ai' ? 'New AI draft generated.' : 'New draft generated from verified data (template mode).' });
    } catch (e: any) {
      setMsg({ tone: 'err', text: e.message });
    } finally {
      setBusy(null);
    }
  }

  async function save(status?: 'saved') {
    if (!current || !content) return;
    setBusy('save');
    setMsg(null);
    try {
      await api(`/api/generator/${current.id}`, { method: 'PATCH', body: { content, style, ...(status ? { status } : {}) } });
      setDirty(false);
      setMsg({ tone: 'ok', text: status ? 'Website saved.' : 'Changes saved.' });
      router.refresh();
    } catch (e: any) {
      setMsg({ tone: 'err', text: e.message });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!current || !window.confirm('Delete this draft?')) return;
    await api(`/api/generator/${current.id}`, { method: 'DELETE' });
    router.push(`/generator?business=${business.id}`);
    router.refresh();
  }

  const upd = (patch: Partial<SiteContent>) => {
    setContent((c) => (c ? { ...c, ...patch } : c));
    setDirty(true);
  };

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[340px_1fr]">
      <div className="space-y-4">
        <section className="card space-y-4 p-5">
          <div>
            <label className="label">Business</label>
            <select className="input" value={business?.id ?? ''} onChange={(e) => e.target.value && router.push(`/generator?business=${e.target.value}`)}>
              <option value="">Select a business…</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>{o.name}{o.municipality ? ` (${o.municipality})` : ''}{o.score != null ? ` · ${o.score}` : ''}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label">Visual style</label>
            <div className="grid grid-cols-1 gap-1.5">
              {SITE_STYLES.map((s) => (
                <button key={s} type="button" onClick={() => { setStyle(s); if (content) setDirty(true); }} className={clsx('flex items-center justify-between rounded-lg border px-3 py-2 text-left text-sm transition', style === s ? 'border-brand-500/60 bg-brand-500/10 text-white' : 'border-white/10 text-ink-300 hover:border-white/20')}>
                  <span className="capitalize">{s}</span>
                  <span className="text-[11px] text-ink-400">{STYLE_INFO[s]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label">Copy</label>
              <select className="input" value={mode} onChange={(e) => setMode(e.target.value as any)}>
                <option value="ai" disabled={!aiConfigured}>AI-written{aiConfigured ? '' : ' (no key)'}</option>
                <option value="template">Template (verified data only)</option>
              </select>
            </div>
            <div>
              <label className="label">Language</label>
              <select className="input" value={lang} onChange={(e) => setLang(e.target.value as any)} disabled={mode === 'template'}>
                <option value="sl">Slovenian</option>
                <option value="en">English</option>
              </select>
            </div>
          </div>
          <button className="btn-primary w-full" disabled={!business || !!busy} onClick={generate}>
            {busy === 'gen' ? <Loader2 size={16} className="animate-spin" /> : current ? <RefreshCw size={16} /> : <Sparkles size={16} />}
            {current ? 'Regenerate design' : 'Generate website'}
          </button>
          {busy === 'gen' && mode === 'ai' && <p className="text-xs text-ink-400">Writing copy with AI. Contact details are filled from the verified record only.</p>}
          {msg && <p className={`text-sm ${msg.tone === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>{msg.text}</p>}
        </section>

        {business && (
          <section className="card p-5">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Versions</h3>
              <span className="text-xs text-ink-400">{sites.length}</span>
            </div>
            {sites.length ? (
              <ul className="space-y-1">
                {sites.map((s) => (
                  <li key={s.id}>
                    <button onClick={() => router.push(`/generator?business=${business.id}&site=${s.id}`)} className={clsx('flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs', current?.id === s.id ? 'bg-white/[0.06] text-white' : 'text-ink-300 hover:bg-white/[0.03]')}>
                      <span className="capitalize">{s.style} · {s.generator === 'ai' ? 'AI' : 'template'}</span>
                      <span className={s.status === 'saved' ? 'text-emerald-300' : 'text-ink-500'}>{s.status === 'saved' ? 'Saved' : new Date(s.created_at).toLocaleDateString('en-GB')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-2 text-xs text-ink-400"><Plus size={13} /> No drafts yet for this business.</p>
            )}
          </section>
        )}
      </div>

      <div className="min-w-0 space-y-4">
        {!business ? (
          <section className="card flex min-h-[420px] items-center justify-center p-10 text-center text-sm text-ink-400">Select a business to generate a website preview.</section>
        ) : !content ? (
          <section className="card flex min-h-[420px] flex-col items-center justify-center gap-2 p-10 text-center">
            <Sparkles className="text-brand-300" />
            <p className="text-sm text-white">No preview yet for {business.name}</p>
            <p className="text-xs text-ink-400">Choose a style and click Generate website.</p>
          </section>
        ) : (
          <>
            <section className="card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.05] px-4 py-2.5">
                <div className="flex items-center gap-1 rounded-lg bg-ink-850 p-1">
                  <button className={clsx('rounded-md px-2.5 py-1 text-xs', device === 'desktop' ? 'bg-white/10 text-white' : 'text-ink-400')} onClick={() => setDevice('desktop')}><Monitor size={14} className="inline" /> Desktop</button>
                  <button className={clsx('rounded-md px-2.5 py-1 text-xs', device === 'mobile' ? 'bg-white/10 text-white' : 'text-ink-400')} onClick={() => setDevice('mobile')}><Smartphone size={14} className="inline" /> Mobile</button>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {placeholders.length > 0 && <span className="chip bg-amber-500/10 text-amber-200 ring-amber-500/30" title={placeholders.join(', ')}>{placeholders.length} placeholder(s) to fill</span>}
                  {current?.status === 'saved' && !dirty && <span className="chip bg-emerald-500/10 text-emerald-300 ring-emerald-500/30">Saved</span>}
                  <button className="btn-ghost px-2 py-1 text-xs" onClick={() => setEditing((e) => !e)}><Pencil size={14} /> Edit text</button>
                  <button className="btn-secondary px-2.5 py-1 text-xs" disabled={busy === 'save'} onClick={() => save('saved')}>{busy === 'save' ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save website</button>
                  <a className="btn-ghost px-2 py-1 text-xs" href={`/api/generator/${current.id}/html`} target="_blank" rel="noopener noreferrer" title="Open saved version"><ExternalLink size={14} /></a>
                  <a className="btn-ghost px-2 py-1 text-xs" href={`/api/generator/${current.id}/html?download=1`} title="Download HTML"><Download size={14} /></a>
                  <button className="btn-ghost px-2 py-1 text-xs text-rose-300" onClick={remove} aria-label="Delete draft"><Trash2 size={14} /></button>
                </div>
              </div>
              <div className="flex justify-center bg-[repeating-linear-gradient(45deg,#0b0f1a,#0b0f1a_10px,#0d1220_10px,#0d1220_20px)] p-4">
                <iframe
                  title="Website preview"
                  sandbox=""
                  srcDoc={html}
                  className={clsx('rounded-lg border border-white/10 bg-white shadow-2xl transition-all duration-300', device === 'mobile' ? 'h-[760px] w-[390px]' : 'h-[760px] w-full')}
                />
              </div>
              {dirty && (
                <div className="flex items-center justify-between border-t border-white/[0.05] bg-amber-500/[0.06] px-4 py-2 text-xs text-amber-100">
                  Unsaved changes
                  <button className="btn-secondary px-2 py-1 text-xs" onClick={() => save()}>Save changes</button>
                </div>
              )}
            </section>

            {editing && content && (
              <section className="card p-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-white">Edit text</h3>
                  <button className="btn-ghost px-2" onClick={() => setEditing(false)} aria-label="Close editor"><X size={16} /></button>
                </div>
                <p className="mb-4 text-xs text-ink-400">Text in [[double brackets]] is a placeholder shown highlighted in the preview. Replace it only with information you have verified with the business.</p>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <Field label="Tagline" value={content.tagline} onChange={(v) => upd({ tagline: v })} />
                  <Field label="Hero title" value={content.heroTitle} onChange={(v) => upd({ heroTitle: v })} />
                  <Field label="Hero subtitle" value={content.heroSubtitle} onChange={(v) => upd({ heroSubtitle: v })} area className="md:col-span-2" />
                  <Field label="About title" value={content.aboutTitle} onChange={(v) => upd({ aboutTitle: v })} />
                  <Field label="Button label" value={content.ctaLabel} onChange={(v) => upd({ ctaLabel: v })} />
                  <Field label="About text" value={content.about} onChange={(v) => upd({ about: v })} area className="md:col-span-2" />
                  <Field label="Services title" value={content.servicesTitle} onChange={(v) => upd({ servicesTitle: v })} />
                  <Field label="Contact title" value={content.contactTitle} onChange={(v) => upd({ contactTitle: v })} />
                </div>
                <div className="mt-4">
                  <div className="label">Services</div>
                  <div className="space-y-2">
                    {content.services.map((s, i) => (
                      <div key={i} className="grid grid-cols-1 gap-2 rounded-lg border border-white/[0.06] p-2 md:grid-cols-[1fr_2fr_auto]">
                        <input className="input" value={s.title} maxLength={150} onChange={(e) => upd({ services: content.services.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                        <input className="input" value={s.description} maxLength={600} onChange={(e) => upd({ services: content.services.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)) })} />
                        <button className="btn-ghost px-2" onClick={() => upd({ services: content.services.filter((_, j) => j !== i) })} aria-label="Remove service"><Trash2 size={14} /></button>
                      </div>
                    ))}
                    {content.services.length < 12 && (
                      <button className="btn-ghost text-xs" onClick={() => upd({ services: [...content.services, { title: '[[Service]]', description: '[[Description]]' }] })}><Plus size={14} /> Add service</button>
                    )}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
                  <Field label="Contact intro" value={content.contactIntro} onChange={(v) => upd({ contactIntro: v })} className="md:col-span-2" />
                  <Field label="Address" value={content.contact.address} onChange={(v) => upd({ contact: { ...content.contact, address: v } })} />
                  <Field label="Phone" value={content.contact.phone} onChange={(v) => upd({ contact: { ...content.contact, phone: v } })} />
                  <Field label="Email" value={content.contact.email} onChange={(v) => upd({ contact: { ...content.contact, email: v } })} />
                  <Field label="Opening hours" value={content.contact.hours} onChange={(v) => upd({ contact: { ...content.contact, hours: v } })} />
                  <Field label="Footer" value={content.footerNote} onChange={(v) => upd({ footerNote: v })} className="md:col-span-2" />
                </div>
                <div className="mt-4 flex justify-end">
                  <button className="btn-primary" disabled={!dirty || busy === 'save'} onClick={() => save()}>{busy === 'save' && <Loader2 size={14} className="animate-spin" />} Save changes</button>
                </div>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function Field({ label, value, onChange, area, className }: { label: string; value: string; onChange: (v: string) => void; area?: boolean; className?: string }) {
  return (
    <div className={className}>
      <label className="label">{label}</label>
      {area ? (
        <textarea className="input min-h-[90px]" value={value} maxLength={3000} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className="input" value={value} maxLength={300} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}
