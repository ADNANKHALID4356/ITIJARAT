/**
 * Adds SAMPLE reviews (not from real customers) so the review screens can be
 * seen locally, and picks four best sellers if none are chosen yet.
 *
 *   npm run seed:reviews               # add
 *   npm run seed:reviews -- --remove   # delete the sample reviews and accounts
 *
 * Safety: only runs against a database on this computer and never with
 * NODE_ENV=production. Publishing invented reviews on a live shop misleads
 * customers.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const crypto = require('crypto');
const mongoose = require('mongoose');
const User = require('../models/User');
const Product = require('../models/Product');
const Review = require('../models/Review');
const BestSellerPicks = require('../models/BestSellerPicks');
const { refreshProductRating, publicName } = require('../services/reviewService');

const PEOPLE = ['Sample Ayesha', 'Sample Bilal', 'Sample Hina', 'Sample Omar', 'Sample Sana'];
const emailFor = (i) => `sample.reviewer${i + 1}@example.org`;
const TEXTS = [
  [5, 'Better than expected', 'The quality is excellent and it looks exactly like the photos.'],
  [4, 'Good value', 'Well made for the price. Packaging could be a little stronger.'],
  [5, '', 'Arrived in perfect condition. Would happily order again.'],
  [3, 'Decent', 'It does the job, but the colour is slightly different from the picture.'],
  [4, 'Happy with it', 'Solid finish and comfortable to use every day.'],
  [5, 'Lovely gift', 'Bought this for a family member and they are very pleased with it.'],
];

const fail = (message) => { throw new Error(message); };

async function main() {
  if (process.env.NODE_ENV === 'production') fail('Refusing to run with NODE_ENV=production.');
  const uri = process.env.MONGODB_URI || '';
  if (!/^mongodb:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?\/[^,]*$/.test(uri)) fail('Refusing to run: MONGODB_URI is not a database on this computer.');
  await mongoose.connect(uri);

  const emails = PEOPLE.map((_, i) => emailFor(i));
  const existing = await User.find({ email: { $in: emails } }).select('_id').lean();
  const ids = existing.map((u) => u._id);
  const touched = await Review.distinct('product', { user: { $in: ids } });
  await Review.deleteMany({ user: { $in: ids } });

  if (process.argv.includes('--remove')) {
    await User.deleteMany({ _id: { $in: ids } });
    await Promise.all(touched.map(refreshProductRating));
    console.log('Sample reviews and accounts removed.');
    return;
  }

  const users = [];
  for (let i = 0; i < PEOPLE.length; i++) {
    users.push(await User.findOne({ email: emails[i] })
      || await new User({ name: PEOPLE[i], email: emails[i], password: crypto.randomBytes(24).toString('hex') }).save());
  }

  const products = await Product.find({ isActive: true }).sort({ createdAt: -1 }).select('_id').lean();
  const docs = [];
  products.forEach((p, i) => {
    // Every fifth product has no reviews, so that state is visible too.
    if (i % 5 === 4) return;
    for (let n = 0; n < 1 + (i % PEOPLE.length); n++) {
      const [rating, title, comment] = TEXTS[(i + n) % TEXTS.length];
      const createdAt = new Date(Date.now() - (1 + ((i * 7 + n * 11) % 60)) * 864e5);
      docs.push({
        product: p._id, user: users[n]._id, authorName: publicName(users[n]), rating, title, comment,
        status: i % 9 === 0 && n === 0 ? 'pending' : 'approved', createdAt, updatedAt: createdAt,
      });
    }
  });
  await Review.insertMany(docs);
  await Promise.all([...touched, ...products.map((p) => p._id)].map(refreshProductRating));
  console.log(`${docs.length} sample reviews added.`);

  if (!(await BestSellerPicks.exists({ 'products.0': { $exists: true } }))) {
    const picks = products.filter((_, i) => i % 7 === 2).slice(0, 6).map((p) => p._id);
    await BestSellerPicks.findOneAndUpdate({}, { products: picks }, { upsert: true });
    console.log(`${picks.length} best-seller picks added.`);
  }
  console.log('Restart the backend (or wait up to an hour) to see them on the homepage.');
}

main()
  .catch((err) => { console.error(`✖ ${err.message}`); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
