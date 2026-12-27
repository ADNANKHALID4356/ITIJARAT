/**
 * Recalculate every product's sold units from delivered orders (services/salesCounter.js).
 *
 *   node scripts/recompute-sales.js            # dry run: list what would change
 *   node scripts/recompute-sales.js --apply    # write the changes
 *
 * Safe to run any number of times: counts are recalculated, never added to.
 * The app also does this by itself (every 5 minutes for changed orders, daily for all).
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const { recalculateAll } = require('../services/salesCounter');

const apply = process.argv.includes('--apply');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const { products, changes, changed } = await recalculateAll({ dryRun: !apply });
  console.log(`${products} products checked, ${changes.length} ${apply ? 'updated' : 'would change'}.`);
  for (const c of changes.slice(0, 200)) {
    console.log(`  ${String(c.title).slice(0, 50).padEnd(50)} delivered ${String(c.beforeAuto).padStart(5)} -> ${String(c.auto).padStart(5)}   shown ${String(c.before).padStart(5)} -> ${String(c.total).padStart(5)}${c.manual ? `  (incl. ${c.manual} manual)` : ''}`);
  }
  if (changes.length > 200) console.log(`  ... and ${changes.length - 200} more`);
  if (!apply && changes.length) console.log('\nRun again with --apply to write these changes.');
  if (apply) console.log(`Done: ${changed} products written.`);
  await mongoose.disconnect();
})().catch(async (err) => {
  console.error('Failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
