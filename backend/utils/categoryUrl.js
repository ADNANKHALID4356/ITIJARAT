/**
 * Storefront address of a category or subcategory page. Must match
 * categoryUrl() in frontend/src/components/home/HomeSections.jsx, which the
 * navigation menu and homepage sections use.
 */
const categorySlug = (name = '') =>
  String(name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const categoryUrl = (name) => {
  const slug = categorySlug(name);
  return slug ? `/category-group/${slug}` : '';
};

module.exports = { categorySlug, categoryUrl };
