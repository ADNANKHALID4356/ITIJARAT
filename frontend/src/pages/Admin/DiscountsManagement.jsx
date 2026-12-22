import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Percent, Plus, X, AlertCircle, CheckCircle } from 'lucide-react';
import { useAdminAuth } from '../../contexts/AdminAuthContext';

const STATUS_STYLE = {
  live: 'bg-green-50 text-green-800 border-green-200',
  scheduled: 'bg-blue-50 text-blue-800 border-blue-200',
  paused: 'bg-amber-50 text-amber-800 border-amber-200',
  ended: 'bg-gray-100 text-gray-600 border-gray-200',
};
const STATUS_LABEL = { live: 'Live', scheduled: 'Scheduled', paused: 'Paused', ended: 'Ended' };

// <input type="datetime-local"> works in local time without seconds
const toLocalInput = (d) => {
  const date = new Date(d);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const fromLocalInput = (v) => new Date(v).toISOString();
const when = (d) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const offText = (p) => (p.type === 'percent' ? `${p.value}% off` : `PKR ${Number(p.value).toLocaleString('en-PK')} off each item`);

const emptyForm = () => ({
  name: '', type: 'percent', value: '', appliesTo: 'all', categories: [], products: [], includeVendorProducts: false,
  startsAt: toLocalInput(Date.now()), endsAt: toLocalInput(Date.now() + 7 * 864e5),
});

const field = 'mt-1 h-10 w-full rounded-lg border border-gray-300 px-3 text-sm';

/** Create or edit one campaign; shows how many products it will reach. */
const DiscountForm = ({ api, initial, categories, onSaved, onCancel }) => {
  const [form, setForm] = useState(initial);
  const [productQuery, setProductQuery] = useState('');
  const [found, setFound] = useState([]);
  const [reach, setReach] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const scopeBody = { appliesTo: form.appliesTo, categories: form.categories, products: form.products.map((p) => p._id), includeVendorProducts: form.includeVendorProducts };
  const scopeKey = JSON.stringify(scopeBody);
  useEffect(() => {
    const t = setTimeout(() => {
      api.previewPromotion(JSON.parse(scopeKey)).then((r) => setReach(r.data.data.products)).catch(() => setReach(null));
    }, 300);
    return () => clearTimeout(t);
  }, [api, scopeKey]);

  useEffect(() => {
    if (productQuery.trim().length < 2) { setFound([]); return undefined; }
    const t = setTimeout(() => {
      api.searchProducts(productQuery.trim()).then((r) => setFound(r.data.products || [])).catch(() => setFound([]));
    }, 250);
    return () => clearTimeout(t);
  }, [api, productQuery]);

  const submit = async (e) => {
    e.preventDefault();
    setError('');
    const value = Number(form.value);
    if (!form.name.trim()) return setError('Give the discount a name customers will see, for example "Eid sale".');
    if (!(value > 0) || (form.type === 'percent' && value > 90)) return setError(form.type === 'percent' ? 'Enter a percentage from 1 to 90.' : 'Enter the rupees to take off each item.');
    setSaving(true);
    try {
      const body = { ...scopeBody, name: form.name.trim(), type: form.type, value, startsAt: fromLocalInput(form.startsAt), endsAt: fromLocalInput(form.endsAt) };
      const res = form._id ? await api.updatePromotion(form._id, body) : await api.createPromotion(body);
      onSaved(res.data.data, res.data.sync);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save the discount.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="bg-white rounded-xl border border-gray-200 p-6 space-y-5" aria-label={form._id ? 'Edit discount' : 'New discount'}>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-bold text-gray-900">{form._id ? 'Edit discount' : 'New discount'}</h2>
        <button type="button" onClick={onCancel} aria-label="Close" className="p-1 text-gray-500 hover:text-gray-800"><X className="w-5 h-5" /></button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block text-sm font-medium text-gray-700 sm:col-span-2">Name (shown to customers)
          <input value={form.name} onChange={(e) => set('name', e.target.value)} maxLength={80} placeholder="Eid sale" className={field} />
        </label>
        <fieldset className="text-sm">
          <legend className="font-medium text-gray-700">Discount</legend>
          <div className="mt-1 flex gap-2">
            <select aria-label="Discount type" value={form.type} onChange={(e) => set('type', e.target.value)} className="h-10 rounded-lg border border-gray-300 px-2">
              <option value="percent">Percent off</option>
              <option value="fixed">Rupees off</option>
            </select>
            <input aria-label={form.type === 'percent' ? 'Percent' : 'Rupees'} inputMode="numeric" value={form.value} onChange={(e) => set('value', e.target.value.replace(/[^\d]/g, ''))} placeholder={form.type === 'percent' ? '15' : '500'} className="h-10 w-28 rounded-lg border border-gray-300 px-3" />
            <span className="self-center text-gray-500">{form.type === 'percent' ? '%' : 'PKR'}</span>
          </div>
        </fieldset>
        <div />
        <label className="block text-sm font-medium text-gray-700">Starts
          <input type="datetime-local" value={form.startsAt} onChange={(e) => set('startsAt', e.target.value)} className={field} />
        </label>
        <label className="block text-sm font-medium text-gray-700">Ends
          <input type="datetime-local" value={form.endsAt} onChange={(e) => set('endsAt', e.target.value)} className={field} />
        </label>
      </div>

      <fieldset className="text-sm space-y-2">
        <legend className="font-medium text-gray-700">Applies to</legend>
        {[['all', 'The whole shop'], ['categories', 'Chosen categories'], ['products', 'Chosen products']].map(([v, label]) => (
          <label key={v} className="mr-5 inline-flex items-center gap-2"><input type="radio" name="appliesTo" checked={form.appliesTo === v} onChange={() => set('appliesTo', v)} />{label}</label>
        ))}
        {form.appliesTo === 'categories' && (
          <div className="flex flex-wrap gap-2 pt-1">
            {categories.map((c) => (
              <label key={c._id} className={`cursor-pointer rounded-full border px-3 py-1 ${form.categories.includes(c._id) ? 'border-blue-600 bg-blue-50 text-blue-800' : 'border-gray-300'}`}>
                <input type="checkbox" className="sr-only" checked={form.categories.includes(c._id)} onChange={(e) => set('categories', e.target.checked ? [...form.categories, c._id] : form.categories.filter((x) => x !== c._id))} />
                {c.name}
              </label>
            ))}
          </div>
        )}
        {form.appliesTo === 'products' && (
          <div className="space-y-2 pt-1">
            <div className="flex flex-wrap gap-2">
              {form.products.map((p) => (
                <span key={p._id} className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-3 py-1 text-blue-800">
                  {p.title}
                  <button type="button" aria-label={`Remove ${p.title}`} onClick={() => set('products', form.products.filter((x) => x._id !== p._id))}><X className="w-3.5 h-3.5" /></button>
                </span>
              ))}
            </div>
            <input value={productQuery} onChange={(e) => setProductQuery(e.target.value)} placeholder="Search products to add" aria-label="Search products to add" className={`${field} max-w-md`} />
            {found.length > 0 && (
              <ul className="max-w-md divide-y rounded-lg border border-gray-200">
                {found.filter((p) => !form.products.some((x) => x._id === p._id)).map((p) => (
                  <li key={p._id}>
                    <button type="button" onClick={() => { set('products', [...form.products, { _id: p._id, title: p.title }]); setProductQuery(''); }} className="flex w-full justify-between px-3 py-2 text-left hover:bg-gray-50">
                      <span>{p.title}</span><span className="text-gray-500">PKR {Number(p.price).toLocaleString('en-PK')}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        <label className="flex items-center gap-2 pt-1"><input type="checkbox" checked={form.includeVendorProducts} onChange={(e) => set('includeVendorProducts', e.target.checked)} />Include products listed by sellers (agree it with them first)</label>
      </fieldset>

      <p className="text-sm text-gray-600" role="status">{reach === null ? '' : `Reaches ${reach} product${reach === 1 ? '' : 's'}. When two discounts cover a product, the bigger saving is used.`}</p>
      {error && <p role="alert" className="flex items-center gap-2 text-sm text-red-700"><AlertCircle className="w-4 h-4" aria-hidden="true" />{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={saving} className="px-4 py-2 rounded-lg bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50">{saving ? 'Saving…' : 'Save discount'}</button>
        <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg text-sm font-semibold text-gray-700 hover:bg-gray-100">Cancel</button>
      </div>
    </form>
  );
};

const DiscountsManagement = () => {
  const { adminAPI } = useAdminAuth();
  // The context builds a new API object on each render; the first one is enough
  const api = useRef(adminAPI).current;
  const [list, setList] = useState(null);
  const [categories, setCategories] = useState([]);
  const [editing, setEditing] = useState(null);
  const [message, setMessage] = useState({ type: '', text: '' });

  const load = useCallback(async () => {
    try {
      const res = await api.getPromotions();
      setList(res.data.data);
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Could not load discounts.' });
    }
  }, [api]);

  useEffect(() => {
    load();
    api.getCategories().then((r) => setCategories(Array.isArray(r.data) ? r.data : (r.data.categories || r.data.data || []))).catch(() => {});
  }, [api, load]);

  const saved = (promo, sync) => {
    setEditing(null);
    setMessage({ type: 'success', text: `"${promo.name}" saved (${STATUS_LABEL[promo.status].toLowerCase()}). ${sync?.changed ? `${sync.changed} product price${sync.changed === 1 ? '' : 's'} updated.` : ''}` });
    load();
  };

  const act = async (promo, change, text) => {
    try {
      const res = change === 'delete' ? await api.deletePromotion(promo._id) : await api.updatePromotion(promo._id, change);
      setMessage({ type: 'success', text: res.data.message || text });
      load();
    } catch (err) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Could not change the discount.' });
    }
  };

  const edit = (p) => setEditing({
    _id: p._id, name: p.name, type: p.type, value: String(p.value), appliesTo: p.appliesTo,
    categories: (p.categories || []).map((c) => c._id || c), products: (p.products || []).map((x) => ({ _id: x._id, title: x.title })),
    includeVendorProducts: p.includeVendorProducts, startsAt: toLocalInput(p.startsAt), endsAt: toLocalInput(p.endsAt),
  });

  const scopeText = (p) => (p.appliesTo === 'all' ? 'Whole shop'
    : p.appliesTo === 'categories' ? `Categories: ${(p.categories || []).map((c) => c.name).join(', ')}`
      : `${(p.products || []).length} chosen product${(p.products || []).length === 1 ? '' : 's'}`);

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-rose-50 text-rose-700 rounded-lg"><Percent className="w-6 h-6" aria-hidden="true" /></div>
          <div>
            <h1 className="text-xl font-bold text-gray-900">Discounts</h1>
            <p className="text-sm text-gray-500">Sale prices start and stop on time. Regular prices come back automatically when a discount ends, is paused or deleted.</p>
          </div>
        </div>
        {!editing && <button type="button" onClick={() => setEditing(emptyForm())} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700"><Plus className="w-4 h-4" aria-hidden="true" />New discount</button>}
      </div>

      {message.text && (
        <p role={message.type === 'error' ? 'alert' : 'status'} className={`flex items-center gap-2 rounded-lg border p-3 text-sm font-medium ${message.type === 'error' ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-800'}`}>
          {message.type === 'error' ? <AlertCircle className="w-5 h-5" aria-hidden="true" /> : <CheckCircle className="w-5 h-5" aria-hidden="true" />}{message.text}
        </p>
      )}

      {editing && <DiscountForm key={editing._id || 'new'} api={api} initial={editing} categories={categories} onSaved={saved} onCancel={() => setEditing(null)} />}

      {!list && <p className="text-gray-500">Loading…</p>}
      {list && list.length === 0 && !editing && <p className="bg-white rounded-xl border border-gray-200 p-8 text-center text-gray-500">No discounts yet. Create one to put products on sale.</p>}
      {list && list.length > 0 && (
        <ul className="space-y-3">
          {list.map((p) => (
            <li key={p._id} className="bg-white rounded-xl border border-gray-200 p-5 flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-gray-900">{p.name}</p>
                  <span className={`text-xs px-2 py-0.5 rounded-full border font-semibold ${STATUS_STYLE[p.status]}`}>{STATUS_LABEL[p.status]}</span>
                </div>
                <p className="text-sm text-gray-800">{offText(p)} · {scopeText(p)}{p.includeVendorProducts ? ' · incl. seller products' : ''}</p>
                <p className="text-xs text-gray-500">{when(p.startsAt)} – {when(p.endsAt)}{p.status === 'live' ? ` · ${p.productsOnSale} product${p.productsOnSale === 1 ? '' : 's'} on sale now` : ''}</p>
              </div>
              <div className="flex flex-wrap gap-2 text-sm">
                {p.status !== 'ended' && <button type="button" onClick={() => edit(p)} className="px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50">Edit</button>}
                {p.status === 'paused' && <button type="button" onClick={() => act(p, { isActive: true }, 'Discount resumed')} className="px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50">Resume</button>}
                {['live', 'scheduled'].includes(p.status) && <button type="button" onClick={() => act(p, { isActive: false }, 'Discount paused; regular prices restored')} className="px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50">Pause</button>}
                {p.status === 'live' && <button type="button" onClick={() => act(p, { endsAt: new Date().toISOString() }, 'Discount ended; regular prices restored')} className="px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50">End now</button>}
                <button type="button" onClick={() => window.confirm(`Delete "${p.name}"? Regular prices are restored.`) && act(p, 'delete')} className="px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50">Delete</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default DiscountsManagement;
