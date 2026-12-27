const mongoose = require('mongoose');

/**
 * Homepage hero card: a 3:4 portrait image with a short heading, shown in
 * the auto-advancing card carousel at the top of the homepage.
 */

// Internal paths ("/category-group/watches") or absolute http(s) URLs only.
const LINK_PATTERN = /^(\/(?!\/)[^\s]*|https?:\/\/[^\s]+)$/i;

const heroCardSchema = new mongoose.Schema(
  {
    heading: {
      type: String,
      required: [true, 'Heading is required'],
      trim: true,
      maxlength: [80, 'Heading must be 80 characters or fewer']
    },
    image: {
      // Public path, e.g. /uploads/hero-cards/hero-1712345678-123.jpg
      type: String,
      required: [true, 'Image is required']
    },
    link: {
      type: String,
      trim: true,
      default: '',
      maxlength: [300, 'Link must be 300 characters or fewer'],
      validate: {
        validator: (v) => !v || LINK_PATTERN.test(v),
        message: 'Link must be a site path starting with "/" or a full http(s) URL'
      }
    },
    // Optional category (and subcategory of it) the card opens. When set, the
    // storefront builds the link from the category's current name, so renames
    // keep working; `link` then holds that address for older readers.
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: undefined },
    subCategory: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', default: undefined },
    isActive: { type: Boolean, default: true },
    displayOrder: { type: Number, default: 0 }
  },
  { timestamps: true }
);

heroCardSchema.index({ isActive: 1, displayOrder: 1 });

module.exports = mongoose.model('HeroCard', heroCardSchema);
