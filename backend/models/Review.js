const mongoose = require('mongoose');

/**
 * A customer's review of a product. One per customer per product.
 * Only "approved" reviews are public; an admin moves reviews between states.
 */
const reviewSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    // Public display name captured at submission, e.g. "Ayesha K."
    authorName: { type: String, required: true, trim: true, maxlength: 60 },
    rating: {
      type: Number,
      required: [true, 'Please choose a star rating'],
      min: [1, 'Rating must be between 1 and 5'],
      max: [5, 'Rating must be between 1 and 5'],
      validate: { validator: Number.isInteger, message: 'Rating must be a whole number of stars' }
    },
    title: { type: String, trim: true, default: '', maxlength: [100, 'Title must be 100 characters or fewer'] },
    comment: {
      type: String,
      trim: true,
      required: [true, 'Please write a short review'],
      minlength: [10, 'Please write at least 10 characters'],
      maxlength: [1500, 'Review must be 1500 characters or fewer']
    },
    status: { type: String, enum: ['pending', 'approved', 'hidden'], default: 'pending' },
    // True when this customer has a delivered order containing the product.
    verifiedPurchase: { type: Boolean, default: false }
  },
  { timestamps: true }
);

reviewSchema.index({ product: 1, user: 1 }, { unique: true });
reviewSchema.index({ product: 1, status: 1, createdAt: -1 });
reviewSchema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model('Review', reviewSchema);
