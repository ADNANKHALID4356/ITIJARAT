/**
 * Storefront address of a category or subcategory page, e.g.
 * "Marble & Onyx Homeware" -> /category-group/marble-onyx-homeware.
 * Kept in its own module so the header and footer can use it without loading
 * homepage code. Must match backend/utils/categoryUrl.js.
 */
export const categoryUrl = (name = '') =>
  `/category-group/${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}`;
