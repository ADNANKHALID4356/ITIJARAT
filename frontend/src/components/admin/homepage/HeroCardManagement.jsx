import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import {
  PlusIcon,
  PencilIcon,
  TrashIcon,
  EyeIcon,
  EyeSlashIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  PhotoIcon,
  XMarkIcon
} from '@heroicons/react/24/outline';
import API from '../../../api';
import LazyImage from '../../LazyImage';
import { useCategoryTree } from '../../../hooks/useCategoryTree';

/**
 * Admin: homepage hero cards (3:4 portrait cards with a top-left heading).
 * Previews reuse the storefront .hc-card styles, so what you see here is
 * exactly what customers see.
 */

const ENDPOINT = '/homepage/hero-cards';
const HEADING_MAX = 80;
const LINK_MAX = 300;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif'];
const LINK_PATTERN = /^(\/(?!\/)\S*|https?:\/\/\S+)$/i;

const EMPTY_FORM = { heading: '', link: '', category: '', subCategory: '', isActive: true };

const CardPreview = ({ image, heading, dimmed = false }) => (
  <div className={`hc-card w-full ${dimmed ? 'opacity-50 grayscale' : ''}`}>
    {image ? (
      image.startsWith('blob:')
        ? <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover" />
        : <LazyImage src={image} alt="" className="absolute inset-0 h-full w-full object-cover" />
    ) : (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-gray-400">
        <PhotoIcon className="h-10 w-10" />
        <span className="text-xs">3:4 image</span>
      </div>
    )}
    <span className="hc-card__scrim" aria-hidden="true" />
    <p className="hc-card__heading" style={{ fontSize: '1.35rem' }}>{heading || 'Your heading here'}</p>
  </div>
);

const HeroCardManagement = () => {
  // Same category data as the storefront menu (one cached request)
  const { tree: categoryTree, isPending: categoriesLoading } = useCategoryTree();
  const categoryName = useMemo(() => {
    const names = new Map();
    categoryTree.forEach((main) => {
      names.set(main._id, main.name);
      main.subs.forEach((sub) => names.set(sub._id, `${main.name} › ${sub.name}`));
    });
    return names;
  }, [categoryTree]);
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const [editing, setEditing] = useState(null); // null = closed, {} = new, card = edit
  const [form, setForm] = useState(EMPTY_FORM);
  const [file, setFile] = useState(null);
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef(null);

  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);

  const load = useCallback(async () => {
    try {
      const { data } = await API.get(ENDPOINT);
      setCards(data.cards || []);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not load hero cards');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openEditor = (card = null) => {
    setEditing(card || {});
    setForm(card ? {
      heading: card.heading,
      link: card.link || '',
      category: card.category || '',
      subCategory: card.subCategory || '',
      isActive: card.isActive !== false
    } : EMPTY_FORM);
    setFile(null);
  };

  const closeEditor = () => {
    if (saving) return;
    setEditing(null);
    setFile(null);
  };

  useEffect(() => {
    if (!editing) return undefined;
    const onKey = (e) => e.key === 'Escape' && closeEditor();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const onPickFile = (e) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    if (!ACCEPTED_TYPES.includes(picked.type)) {
      toast.error('Please choose a JPG, PNG, WebP, AVIF or GIF image');
      return;
    }
    if (picked.size > MAX_FILE_BYTES) {
      toast.error('Image must be 8 MB or smaller');
      return;
    }
    setFile(picked);
  };

  const isNew = editing && !editing._id;
  const heading = form.heading.trim();
  const link = form.link.trim();
  const usesCategory = form.category !== '';
  const linkInvalid = !usesCategory && link !== '' && !LINK_PATTERN.test(link);
  const chosenMain = categoryTree.find((main) => main._id === form.category);
  const chosenSub = chosenMain?.subs.find((sub) => sub._id === form.subCategory);
  const categoryLink = chosenSub?.url || chosenMain?.url || '';
  const canSave = heading.length > 0 && !linkInvalid && (!isNew || file) && !saving;

  const save = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    const body = new FormData();
    body.append('heading', heading);
    // A category decides the link (kept in step with renames by the server)
    body.append('category', form.category);
    body.append('subCategory', form.category ? form.subCategory : '');
    body.append('link', usesCategory ? '' : link);
    body.append('isActive', String(form.isActive));
    if (file) body.append('image', file);

    setSaving(true);
    try {
      if (isNew) {
        await API.post(ENDPOINT, body, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Hero card added');
      } else {
        await API.put(`${ENDPOINT}/${editing._id}`, body, { headers: { 'Content-Type': 'multipart/form-data' } });
        toast.success('Hero card updated');
      }
      setEditing(null);
      setFile(null);
      await load();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not save the card');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (card) => {
    setBusyId(card._id);
    try {
      await API.put(`${ENDPOINT}/${card._id}`, { isActive: !(card.isActive !== false) });
      setCards((list) => list.map((c) => (c._id === card._id ? { ...c, isActive: !(c.isActive !== false) } : c)));
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not update the card');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (card) => {
    if (!window.confirm(`Delete the hero card "${card.heading}"? This cannot be undone.`)) return;
    setBusyId(card._id);
    try {
      await API.delete(`${ENDPOINT}/${card._id}`);
      setCards((list) => list.filter((c) => c._id !== card._id));
      toast.success('Hero card deleted');
    } catch (err) {
      toast.error(err.response?.data?.message || 'Could not delete the card');
    } finally {
      setBusyId(null);
    }
  };

  const move = async (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= cards.length) return;
    const previous = cards;
    const next = [...cards];
    [next[index], next[target]] = [next[target], next[index]];
    setCards(next);
    try {
      await API.put(`${ENDPOINT}/reorder`, { orderedIds: next.map((c) => c._id) });
    } catch (err) {
      setCards(previous);
      toast.error(err.response?.data?.message || 'Could not save the new order');
    }
  };

  const liveCount = cards.filter((c) => c.isActive !== false).length;
  const iconBtn = 'inline-flex h-8 w-8 items-center justify-center rounded-md border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 hover:text-gray-900 disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Hero Cards</h2>
          <p className="mt-1 max-w-2xl text-sm text-gray-600">
            Portrait cards at the top of the homepage. They advance one card per second, in the order shown here.
            Use a 3:4 image of at least 900&nbsp;×&nbsp;1200&nbsp;px and keep the top-left area calm so the heading stays readable.
            {cards.length > 0 && liveCount === 0 && (
              <span className="mt-1 block font-medium text-amber-700">
                No card is live, so the homepage shows the banner slider instead.
              </span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => openEditor()}
          disabled={cards.length >= 20}
          className="inline-flex items-center gap-2 rounded-md bg-[#5B1830] px-4 py-2 text-sm font-medium text-white hover:bg-[#4a1327] disabled:opacity-50"
        >
          <PlusIcon className="h-5 w-5" /> Add card
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {Array.from({ length: 5 }, (_, i) => <div key={i} className="hc-card animate-pulse" />)}
        </div>
      ) : cards.length === 0 ? (
        <div className="rounded-lg border-2 border-dashed border-gray-300 p-10 text-center">
          <PhotoIcon className="mx-auto h-10 w-10 text-gray-400" />
          <p className="mt-2 text-sm text-gray-600">No hero cards yet. The homepage is showing the banner slider.</p>
          <button type="button" onClick={() => openEditor()} className="mt-4 text-sm font-medium text-[#5B1830] hover:underline">
            Add your first card
          </button>
        </div>
      ) : (
        <ol className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {cards.map((card, index) => {
            const live = card.isActive !== false;
            const busy = busyId === card._id;
            return (
              <li key={card._id} className="flex flex-col gap-2">
                <div className="relative">
                  <CardPreview image={card.image} heading={card.heading} dimmed={!live} />
                  <span className={`absolute bottom-2 left-2 z-10 rounded-full px-2 py-0.5 text-xs font-medium ${live ? 'bg-green-100 text-green-800' : 'bg-gray-200 text-gray-700'}`}>
                    {index + 1} · {live ? 'Live' : 'Hidden'}
                  </span>
                </div>
                {(() => {
                  const target = card.category ? (categoryName.get(card.subCategory) || categoryName.get(card.category) || 'Category removed') : (card.link || 'No link');
                  return <p className="truncate text-xs text-gray-500" title={target}>{target}</p>;
                })()}
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" className={iconBtn} onClick={() => move(index, -1)} disabled={index === 0 || busy} aria-label="Move earlier" title="Move earlier">
                    <ChevronLeftIcon className="h-4 w-4" />
                  </button>
                  <button type="button" className={iconBtn} onClick={() => move(index, 1)} disabled={index === cards.length - 1 || busy} aria-label="Move later" title="Move later">
                    <ChevronRightIcon className="h-4 w-4" />
                  </button>
                  <button type="button" className={iconBtn} onClick={() => openEditor(card)} disabled={busy} aria-label="Edit" title="Edit">
                    <PencilIcon className="h-4 w-4" />
                  </button>
                  <button type="button" className={iconBtn} onClick={() => toggleActive(card)} disabled={busy} aria-label={live ? 'Hide' : 'Show'} title={live ? 'Hide from homepage' : 'Show on homepage'}>
                    {live ? <EyeSlashIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
                  </button>
                  <button type="button" className={`${iconBtn} hover:text-red-600`} onClick={() => remove(card)} disabled={busy} aria-label="Delete" title="Delete">
                    <TrashIcon className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onMouseDown={closeEditor}>
          <form
            role="dialog"
            aria-modal="true"
            aria-labelledby="hero-card-editor-title"
            onSubmit={save}
            onMouseDown={(e) => e.stopPropagation()}
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-lg bg-white shadow-xl"
          >
            <div className="flex items-center justify-between border-b px-6 py-4">
              <h3 id="hero-card-editor-title" className="text-lg font-semibold text-gray-900">
                {isNew ? 'Add hero card' : 'Edit hero card'}
              </h3>
              <button type="button" onClick={closeEditor} className="text-gray-400 hover:text-gray-600" aria-label="Close">
                <XMarkIcon className="h-6 w-6" />
              </button>
            </div>

            <div className="grid gap-6 p-6 sm:grid-cols-[220px_1fr]">
              <div>
                <CardPreview image={previewUrl || editing.image} heading={heading} />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-3 w-full rounded-md border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  {previewUrl || editing.image ? 'Change image' : 'Choose image'}
                </button>
                <input ref={fileInputRef} type="file" accept={ACCEPTED_TYPES.join(',')} className="hidden" onChange={onPickFile} />
                <p className="mt-2 text-xs text-gray-500">3:4 portrait, at least 900 × 1200 px. JPG, PNG, WebP or AVIF, up to 8 MB.</p>
              </div>

              <div className="space-y-5">
                <div>
                  <label htmlFor="hc-heading" className="block text-sm font-medium text-gray-700">Heading</label>
                  <input
                    id="hc-heading"
                    type="text"
                    value={form.heading}
                    maxLength={HEADING_MAX}
                    onChange={(e) => setForm((f) => ({ ...f, heading: e.target.value }))}
                    placeholder="e.g. Timepieces for every occasion"
                    className="mt-1 block w-full rounded-md border border-gray-300 px-3 py-2 text-sm focus:border-[#5B1830] focus:outline-none focus:ring-1 focus:ring-[#5B1830]"
                    autoFocus
                    required
                  />
                  <p className="mt-1 text-xs text-gray-500">
                    Short and punchy works best (2 to 5 words). {form.heading.length}/{HEADING_MAX}
                  </p>
                </div>

                <fieldset className="grid gap-3 sm:grid-cols-2">
                  <legend className="mb-1 text-sm font-medium text-gray-700">Opens <span className="font-normal text-gray-500">(optional)</span></legend>
                  <div>
                    <label htmlFor="hc-category" className="block text-xs font-medium text-gray-600">Category</label>
                    <select
                      id="hc-category"
                      value={form.category}
                      disabled={categoriesLoading}
                      onChange={(e) => setForm((f) => ({ ...f, category: e.target.value, subCategory: '' }))}
                      className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#5B1830] focus:outline-none focus:ring-1 focus:ring-[#5B1830] disabled:bg-gray-50 disabled:text-gray-400"
                    >
                      <option value="">{categoriesLoading ? 'Loading…' : 'No category'}</option>
                      {categoryTree.map((main) => <option key={main._id} value={main._id}>{main.name}</option>)}
                      {form.category && !chosenMain && !categoriesLoading && <option value={form.category}>(removed category)</option>}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="hc-subcategory" className="block text-xs font-medium text-gray-600">Subcategory</label>
                    <select
                      id="hc-subcategory"
                      value={form.subCategory}
                      disabled={!chosenMain || chosenMain.subs.length === 0}
                      onChange={(e) => setForm((f) => ({ ...f, subCategory: e.target.value }))}
                      className="mt-1 block w-full rounded-md border border-gray-300 bg-white px-3 py-2 text-sm focus:border-[#5B1830] focus:outline-none focus:ring-1 focus:ring-[#5B1830] disabled:bg-gray-50 disabled:text-gray-400"
                    >
                      <option value="">{!chosenMain ? 'Choose a category first' : chosenMain.subs.length ? `All of ${chosenMain.name}` : 'No subcategories'}</option>
                      {chosenMain?.subs.map((sub) => <option key={sub._id} value={sub._id}>{sub.name}</option>)}
                    </select>
                  </div>
                  <p className="text-xs text-gray-500 sm:col-span-2">
                    {usesCategory
                      ? <>The card opens <span className="font-mono">{categoryLink || 'the chosen category'}</span>, in the same tab. Renaming the category keeps it working.</>
                      : 'Pick the category page the card opens, or enter a custom link below.'}
                  </p>
                </fieldset>

                <div hidden={usesCategory}>
                  <label htmlFor="hc-link" className="block text-sm font-medium text-gray-700">
                    Custom link <span className="font-normal text-gray-500">(optional)</span>
                  </label>
                  <input
                    id="hc-link"
                    type="text"
                    value={form.link}
                    maxLength={LINK_MAX}
                    onChange={(e) => setForm((f) => ({ ...f, link: e.target.value }))}
                    placeholder="/category-group/watches"
                    aria-invalid={linkInvalid}
                    className={`mt-1 block w-full rounded-md border px-3 py-2 text-sm focus:outline-none focus:ring-1 ${linkInvalid ? 'border-red-400 focus:ring-red-400' : 'border-gray-300 focus:border-[#5B1830] focus:ring-[#5B1830]'}`}
                  />
                  <p className={`mt-1 text-xs ${linkInvalid ? 'text-red-600' : 'text-gray-500'}`}>
                    {linkInvalid
                      ? 'Use a site path starting with "/" or a full https:// address.'
                      : 'Where the card goes when clicked, e.g. a category page. Leave empty for no link.'}
                  </p>
                </div>

                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                    className="h-4 w-4 rounded border-gray-300 text-[#5B1830] focus:ring-[#5B1830]"
                  />
                  <span className="text-sm text-gray-700">Show on homepage</span>
                </label>
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t bg-gray-50 px-6 py-4">
              <button type="button" onClick={closeEditor} disabled={saving} className="rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50">
                Cancel
              </button>
              <button type="submit" disabled={!canSave} className="rounded-md bg-[#5B1830] px-4 py-2 text-sm font-medium text-white hover:bg-[#4a1327] disabled:cursor-not-allowed disabled:opacity-50">
                {saving ? 'Saving…' : isNew ? 'Add card' : 'Save changes'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default HeroCardManagement;
