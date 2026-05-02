const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const userChallengeSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    challenge: {
      type: Schema.Types.ObjectId,
      ref: "Challenge",
      required: true,
    },
    progressCount: {
      type: Number,
      default: 0,
    },
    categoriesExplored: [String],
    completed: {
      type: Boolean,
      default: false,
    },
    completedAt: Date,
  },
  { timestamps: true, collection: "user_challenges" }
);

userChallengeSchema.index({ user: 1, challenge: 1 }, { unique: true });

module.exports = mongoose.model("UserChallenge", userChallengeSchema);
