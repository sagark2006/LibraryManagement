const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const userSchema = new Schema({
  username: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true,
    trim: true,
  },
  department: {
    type: String,
    enum: ["AIDS", "CS", "Mechanical", "Civil", "RoAI"],
    required: true,
  },
  rollNo: {
    type: String,
    required: true,
    uppercase: true,
    match: /^[A-Z]{3}\d{2}$/,
  },
  idNo: {
    type: String,
    required: true,
    minlength: 8,
    maxlength: 8,
  },
  mobileNumber: {
    type: String,
    required: true,
    match: /^\d{10}$/,
  },
  parentMobileNumber: {
    type: String,
    required: true,
    match: /^\d{10}$/,
  },
  passwordHash: {
    type: String,
    required: true,
  },
  role: {
    type: String,
    enum: ["admin", "student"],
    default: "student",
  },
});

const User = mongoose.model("User", userSchema);
module.exports = User;
