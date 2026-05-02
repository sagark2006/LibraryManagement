const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const challengeSchema = new Schema(
  {
    title: { type: String, required: true },
    description: { type: String, required: true },
    month: { type: Number, required: true },
    year: { type: Number, required: true },
    targetCount: { type: Number, required: true },
    rewardPoints: { type: Number, default: 10 },
    metricType: {
      type: String,
      enum: ["books_read", "new_category"],
      required: true,
    },
    active: { type: Boolean, default: true },
  },
  { timestamps: true, collection: "challenges" }
);

module.exports = mongoose.model("Challenge", challengeSchema);
