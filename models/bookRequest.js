const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const bookRequestSchema = new Schema(
  {
    user: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    book: {
      type: Schema.Types.ObjectId,
      ref: "Listing",
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "returned"],
      default: "pending",
    },
  },
  { timestamps: true, collection: "requests" }
);

const BookRequest = mongoose.model("BookRequest", bookRequestSchema);
module.exports = BookRequest;
