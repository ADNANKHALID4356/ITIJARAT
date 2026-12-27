import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import API from '../api';
import { categoryUrl } from '../utils/categoryUrl';

/**
 * Main categories with their subcategories, for menus and pickers.
 *
 * Uses /api/categories under the same React Query key as the footer and the
 * categories page, so it costs no extra request. Built from the data, never a
 * fixed list: hidden categories are left out, each category appears once, and
 * both levels are sorted by name. Each entry carries its storefront url.
 */
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
const parentId = (cat) => cat.parentCategory?._id || cat.parentCategory || null;

export const useCategoryTree = () => {
  const { data, isPending, isError } = useQuery({
    queryKey: ['categories'],
    queryFn: async () => (await API.get('/categories')).data,
    staleTime: 5 * 60 * 1000
  });
  const tree = useMemo(() => {
    const seen = new Set();
    const list = (Array.isArray(data) ? data : []).filter((cat) => {
      if (!cat?._id || !cat.name || cat.isActive === false || seen.has(cat._id)) return false;
      seen.add(cat._id);
      return true;
    });
    return list
      .filter((cat) => !parentId(cat))
      .sort(byName)
      .map((main) => ({
        ...main,
        url: categoryUrl(main.name),
        subs: list.filter((cat) => parentId(cat) === main._id).sort(byName).map((sub) => ({ ...sub, url: categoryUrl(sub.name) }))
      }));
  }, [data]);
  return { tree, isPending, isError };
};
