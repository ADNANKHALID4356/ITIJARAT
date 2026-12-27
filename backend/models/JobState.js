const mongoose = require('mongoose');

/** Small per-job bookkeeping, e.g. "orders were synced up to this time". One document per job. */
const jobStateSchema = new mongoose.Schema(
  {
    _id: { type: String }, // job name
    lastRunAt: { type: Date }
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.model('JobState', jobStateSchema);
