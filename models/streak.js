const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const streakSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },
    currentStreak: {
      type: Number,
      default: 0,
    },
    maxStreak: {
      type: Number,
      default: 0,
    },
    lastActiveDate: Date,
    totalReadingMinutes: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true, collection: "streak" }
);

module.exports = mongoose.model("Streak", streakSchema);
