const mongoose = require('mongoose');

const siteSettingsSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      required: true,
      unique: true,
      default: 'site_branding'
    },
    headerLogo: {
      type: String,
      default: ''
    },
    footerLogo: {
      type: String,
      default: ''
    },
    favicon: {
      type: String,
      default: ''
    },
    // Checkout options the admin controls (see services/checkoutSettings.js)
    // Pay before dispatch by bank transfer or mobile wallet, with a receipt
    advancePayment: {
      enabled: { type: Boolean, default: true }
    },
    cashOnDelivery: {
      enabled: { type: Boolean, default: false },
      // Highest order total (PKR) that may be paid on delivery; 0 means no limit
      maxOrderTotal: { type: Number, default: 0, min: 0 }
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Admin',
      default: null
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model('SiteSettings', siteSettingsSchema);

