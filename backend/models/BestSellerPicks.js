const mongoose = require('mongoose');

/** Products an admin always wants in the homepage "Best Sellers" row (single document). */
module.exports = mongoose.model(
  'BestSellerPicks',
  new mongoose.Schema(
    { products: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }] },
    { timestamps: true }
  )
);
