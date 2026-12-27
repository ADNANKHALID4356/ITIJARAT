/**
 * Fields a product form may never set directly.
 *
 * Product write paths copy the request body into the update, so without this
 * a vendor could post rating=5 or a made-up sales figure for their own product.
 * - COMPUTED_FIELDS are derived elsewhere: rating/reviewCount from approved
 *   reviews (services/reviewService), sales from orders (services/salesCounter).
 *   The admin's manual sales figure has its own audited endpoint.
 * - Vendors additionally may not move a product to another vendor or set its
 *   approval state.
 * Stripping them from the final update also stops a stale copy of the product
 * (the vendor update starts from the stored document) from overwriting values
 * that changed while the form was open.
 */
const COMPUTED_FIELDS = [
  'rating', 'reviewCount',
  'salesCount', 'autoSalesCount', 'manualSalesCount', 'manualSalesLog', 'salesCountUpdatedAt'
];
const VENDOR_BLOCKED_FIELDS = ['vendor', 'approvalStatus', 'createdAt'];

const omit = (data, fields) => {
  if (data && typeof data === 'object') fields.forEach((field) => { delete data[field]; });
  return data;
};

/** Admin product create/update. */
const stripComputedFields = (data) => omit(data, COMPUTED_FIELDS);

/** Vendor product create/update. */
const stripVendorProtectedFields = (data) => omit(data, [...COMPUTED_FIELDS, ...VENDOR_BLOCKED_FIELDS]);

module.exports = { COMPUTED_FIELDS, VENDOR_BLOCKED_FIELDS, stripComputedFields, stripVendorProtectedFields };
