const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const issuedBookSchema = new Schema(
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
    issueDate: {
      type: Date,
      default: Date.now,
    },
    dueDate: {
      type: Date,
      required: true,
    },
    returnDate: Date,
    status: {
      type: String,
      enum: ["issued", "return_requested", "returned"],
      default: "issued",
    },
    fine: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true, collection: "issued_books" }
);

const IssuedBook = mongoose.model("IssuedBook", issuedBookSchema);
module.exports = IssuedBook;
