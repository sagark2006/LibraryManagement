const express = require("express");
const ejsMate = require("ejs-mate");
const app = express();
const mongoose = require("mongoose");
const multer = require("multer");
const path = require("path");
const methodOverride = require("method-override");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const ejs = require("ejs");

const Listing = require("./models/listing.js");
const User = require("./models/user.js");
const BookRequest = require("./models/bookRequest.js");
const IssuedBook = require("./models/issuedBook.js");
const Streak = require("./models/streak.js");
const Point = require("./models/point.js");
const Review = require("./models/review.js");
const Challenge = require("./models/challenge.js");
const UserChallenge = require("./models/userChallenge.js");

const ADMIN_LOGIN_PASSWORD = process.env.ADMIN_LOGIN_PASSWORD || "king@123";
const MONGO_URL = "mongodb://localhost:27017/MMIT";
const upload = multer({ dest: path.join(__dirname, "public", "uploads") });

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.engine("ejs", ejsMate);
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(methodOverride("_method"));
app.use(express.static(path.join(__dirname, "/public")));
app.use(
  session({
    secret: "mmitlibrarysecret",
    resave: false,
    saveUninitialized: false,
  })
);

app.use((req, res, next) => {
  res.locals.currentUser = req.session.user || null;
  next();
});

function asObjectId(id) {
  return new mongoose.Types.ObjectId(id);
}

function calculateFine(dueDate, returnDate = new Date()) {
  const oneDay = 1000 * 60 * 60 * 24;
  const overdueDays = Math.ceil((returnDate - dueDate) / oneDay);
  return overdueDays > 0 ? overdueDays * 5 : 0;
}

function getLevelByPoints(points) {
  if (points >= 30) return "Master";
  if (points >= 10) return "Scholar";
  if (points >= 5) return "Reader";
  return "Beginner";
}

async function getOrCreatePoint(userId) {
  let point = await Point.findOne({ user: userId });
  if (!point) point = await Point.create({ user: userId, totalPoints: 0 });
  return point;
}

async function updateMonthlyChallenges(userId, bookCategory, eventType) {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const challenges = await Challenge.find({ month, year, active: true });
  for (const challenge of challenges) {
    let uc = await UserChallenge.findOne({ user: userId, challenge: challenge._id });
    if (!uc) {
      uc = await UserChallenge.create({ user: userId, challenge: challenge._id, categoriesExplored: [] });
    }
    if (uc.completed) continue;

    if (challenge.metricType === "books_read" && eventType === "return") {
      uc.progressCount += 1;
    }
    if (challenge.metricType === "new_category" && eventType === "issue" && bookCategory) {
      if (!uc.categoriesExplored.includes(bookCategory)) uc.categoriesExplored.push(bookCategory);
      uc.progressCount = uc.categoriesExplored.length;
    }
    if (uc.progressCount >= challenge.targetCount) {
      uc.completed = true;
      uc.completedAt = new Date();
      const point = await getOrCreatePoint(userId);
      point.totalPoints += challenge.rewardPoints;
      await point.save();
    }
    await uc.save();
  }
}

async function ensureMonthlyChallenges() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();
  const count = await Challenge.countDocuments({ month, year });
  if (count > 0) return;
  await Challenge.insertMany([
    {
      title: "Read 2 books this month",
      description: "Complete returns for 2 books this month.",
      month,
      year,
      targetCount: 2,
      rewardPoints: 20,
      metricType: "books_read",
      active: true,
    },
    {
      title: "Explore new category",
      description: "Issue books from 2 different categories this month.",
      month,
      year,
      targetCount: 2,
      rewardPoints: 15,
      metricType: "new_category",
      active: true,
    },
  ]);
}

function requireLogin(req, res, next) {
  if (!req.session.user) return res.status(401).send("Please login first.");
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.user) return res.status(401).send("Please login first.");
  if (req.session.user.role !== "admin") return res.status(403).send("Only admins can perform this action.");
  next();
}

async function main() {
  try {
    await mongoose.connect(MONGO_URL);
    await ensureMonthlyChallenges();
    console.log("Connected to MongoDB");
  } catch (err) {
    console.error(err);
  }
}
main();

app.get("/", async (req, res) => {
  const mostIssued = await IssuedBook.aggregate([
    { $group: { _id: "$book", issues: { $sum: 1 } } },
    { $sort: { issues: -1 } },
    { $limit: 1 },
  ]);
  let bookOfTheDay = null;
  if (mostIssued[0]?._id) bookOfTheDay = await Listing.findById(mostIssued[0]._id);

  const departmentRanking = await IssuedBook.aggregate([
    { $lookup: { from: "users", localField: "user", foreignField: "_id", as: "userDoc" } },
    { $unwind: "$userDoc" },
    { $group: { _id: "$userDoc.department", totalIssued: { $sum: 1 } } },
    { $sort: { totalIssued: -1 } },
  ]);
  res.render("listings/home.ejs", { bookOfTheDay, departmentRanking });
});

app.get("/signup", (req, res) => res.render("users/signup.ejs"));

app.post("/signup", async (req, res) => {
  try {
    const {
      username,
      email,
      department,
      roll_no,
      id_no,
      mobile_number,
      parent_mobile_number,
      password,
    } = req.body;

    const allowedEmailRegex = /^[a-zA-Z0-9._%+-]+\.2[3-6]@mmit\.edu\.in$/;
    if (!allowedEmailRegex.test(email)) return res.status(400).send("Email must end with .23/.24/.25/.26@mmit.edu.in");
    if (!/^[A-Z]{3}\d{2}$/.test((roll_no || "").toUpperCase())) return res.status(400).send("Roll number must be like SEA22.");
    if (!/^.{8}$/.test(id_no || "")) return res.status(400).send("ID number must be exactly 8 characters.");
    if (!/^\d{10}$/.test(mobile_number || "")) return res.status(400).send("Mobile number must be 10 digits.");
    if (!/^\d{10}$/.test(parent_mobile_number || "")) return res.status(400).send("Parent mobile number must be 10 digits.");

    const existingUser = await User.findOne({ $or: [{ username }, { email }] });
    if (existingUser) return res.status(400).send("Username or email already exists.");

    const passwordHash = await bcrypt.hash(password, 12);
    const newUser = new User({
      username,
      email,
      department,
      rollNo: roll_no.toUpperCase(),
      idNo: id_no,
      mobileNumber: mobile_number,
      parentMobileNumber: parent_mobile_number,
      passwordHash,
      role: "student",
    });
    await newUser.save();
    await Point.create({ user: newUser._id, totalPoints: 0 });
    await Streak.create({ user: newUser._id });

    req.session.user = { id: newUser._id, username: newUser.username, role: newUser.role };
    res.redirect("/dashboard");
  } catch (err) {
    console.error(err);
    res.status(500).send("Unable to sign up right now.");
  }
});

app.get("/login", (req, res) => res.render("users/login.ejs"));

app.post("/login", async (req, res) => {
  try {
    const { role, email, password } = req.body;
    if (role === "admin") {
      if (password !== ADMIN_LOGIN_PASSWORD) return res.status(401).send("Invalid admin password.");
      req.session.user = { id: "admin", username: "Admin", role: "admin" };
      return res.redirect("/admin");
    }

    const user = await User.findOne({ email });
    if (!user) return res.status(401).send("Invalid email or password.");
    const isValidPassword = await bcrypt.compare(password, user.passwordHash);
    if (!isValidPassword) return res.status(401).send("Invalid email or password.");
    req.session.user = { id: user._id, username: user.username, role: user.role };
    res.redirect("/dashboard");
  } catch (err) {
    console.error(err);
    res.status(500).send("Unable to login right now.");
  }
});

app.post("/logout", (req, res) => req.session.destroy(() => res.redirect("/")));

app.get("/dashboard", requireLogin, async (req, res) => {
  if (req.session.user.role === "admin") return res.redirect("/admin");

  const userId = asObjectId(req.session.user.id);
  const student = await User.findById(userId);
  const streak = (await Streak.findOne({ user: userId })) || { currentStreak: 0, totalReadingMinutes: 0 };
  const points = (await getOrCreatePoint(userId)).totalPoints;
  const level = getLevelByPoints(points);

  const totalBooksData = await Listing.aggregate([{ $group: { _id: null, total: { $sum: "$Copies" } } }]);
  const issuedActive = await IssuedBook.find({ user: userId, status: { $in: ["issued", "return_requested"] } });
  const dueBooksCount = issuedActive.filter((entry) => new Date(entry.dueDate) < new Date()).length;
  const totalFine = issuedActive.reduce((sum, entry) => sum + calculateFine(new Date(entry.dueDate)), 0);

  const leaderboardRows = await User.aggregate([
    { $match: { role: "student" } },
    {
      $lookup: {
        from: "points",
        localField: "_id",
        foreignField: "user",
        as: "pointDoc",
      },
    },
    { $unwind: { path: "$pointDoc", preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: "streak",
        localField: "_id",
        foreignField: "user",
        as: "streakDoc",
      },
    },
    { $unwind: { path: "$streakDoc", preserveNullAndEmptyArrays: true } },
    {
      $lookup: {
        from: "issued_books",
        localField: "_id",
        foreignField: "user",
        as: "issuedDocs",
      },
    },
    {
      $project: {
        username: 1,
        totalPoints: { $ifNull: ["$pointDoc.totalPoints", 0] },
        readingMinutes: { $ifNull: ["$streakDoc.totalReadingMinutes", 0] },
        booksIssued: { $size: "$issuedDocs" },
      },
    },
    { $sort: { totalPoints: -1, readingMinutes: -1, booksIssued: -1 } },
  ]);
  const top10 = leaderboardRows.slice(0, 10);
  const rank = leaderboardRows.findIndex((row) => row.username === student.username) + 1;

  const currentMonthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const myMonthlyCount = await IssuedBook.countDocuments({ user: userId, createdAt: { $gte: currentMonthStart } });
  const allMonthly = await IssuedBook.aggregate([
    { $match: { createdAt: { $gte: currentMonthStart } } },
    { $group: { _id: "$user", count: { $sum: 1 } } },
  ]);
  const lowerOrEqual = allMonthly.filter((r) => r.count <= myMonthlyCount).length;
  const betterThan = allMonthly.length ? Math.round((lowerOrEqual / allMonthly.length) * 100) : 100;

  const totalRead = await IssuedBook.countDocuments({ user: userId, status: "returned" });
  const favCat = await IssuedBook.aggregate([
    { $match: { user: userId, status: "returned" } },
    { $lookup: { from: "books", localField: "book", foreignField: "_id", as: "bookDoc" } },
    { $unwind: "$bookDoc" },
    { $group: { _id: "$bookDoc.Category", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: 1 },
  ]);

  const deptChart = await IssuedBook.aggregate([
    { $lookup: { from: "users", localField: "user", foreignField: "_id", as: "userDoc" } },
    { $unwind: "$userDoc" },
    { $group: { _id: "$userDoc.department", total: { $sum: 1 } } },
    { $sort: { total: -1 } },
  ]);
  const bookChart = await IssuedBook.aggregate([
    { $group: { _id: "$book", total: { $sum: 1 } } },
    { $sort: { total: -1 } },
    { $limit: 8 },
    { $lookup: { from: "books", localField: "_id", foreignField: "_id", as: "bookDoc" } },
    { $unwind: "$bookDoc" },
    { $project: { _id: 0, title: "$bookDoc.title", total: 1 } },
  ]);

  const now = new Date();
  const challenges = await Challenge.find({ month: now.getMonth() + 1, year: now.getFullYear(), active: true });
  const challengeProgress = await UserChallenge.find({ user: userId }).populate("challenge");

  res.render("users/dashboard.ejs", {
    student,
    totalBooks: totalBooksData[0]?.total || 0,
    issuedCount: issuedActive.length,
    dueBooksCount,
    totalFine,
    streak: streak.currentStreak || 0,
    points,
    level,
    rank,
    top10,
    totalRead,
    favoriteCategory: favCat[0]?._id || "N/A",
    myMonthlyCount,
    betterThan,
    deptChart,
    bookChart,
    challenges,
    challengeProgress,
  });
});

app.get("/admin", requireAdmin, async (req, res) => {
  const totalBooks = await Listing.aggregate([{ $group: { _id: null, total: { $sum: "$Copies" } } }]);
  const pendingRequests = await BookRequest.countDocuments({ status: "pending" });
  const activeIssued = await IssuedBook.countDocuments({ status: { $in: ["issued", "return_requested"] } });
  const students = await User.find({ role: "student" }).sort({ username: 1 });

  const deptChart = await IssuedBook.aggregate([
    { $lookup: { from: "users", localField: "user", foreignField: "_id", as: "userDoc" } },
    { $unwind: "$userDoc" },
    { $group: { _id: "$userDoc.department", total: { $sum: 1 } } },
    { $sort: { total: -1 } },
  ]);
  const bookChart = await IssuedBook.aggregate([
    { $group: { _id: "$book", total: { $sum: 1 } } },
    { $sort: { total: -1 } },
    { $limit: 8 },
    { $lookup: { from: "books", localField: "_id", foreignField: "_id", as: "bookDoc" } },
    { $unwind: "$bookDoc" },
    { $project: { _id: 0, title: "$bookDoc.title", total: 1 } },
  ]);

  res.render("admin/panel.ejs", {
    totalBooks: totalBooks[0]?.total || 0,
    pendingRequests,
    activeIssued,
    students,
    deptChart,
    bookChart,
  });
});

app.get("/listings", requireLogin, async (req, res) => {
  const { search = "", category = "" } = req.query;
  const query = {};
  if (search.trim()) {
    query.$or = [
      { title: { $regex: search.trim(), $options: "i" } },
      { Author: { $regex: search.trim(), $options: "i" } },
    ];
  }
  if (category.trim()) query.Category = category.trim();
  const allListings = await Listing.find(query);
  const categories = await Listing.distinct("Category");
  res.render("listings/index.ejs", { allListings, search, category, categories });
});

app.get("/surprise", requireLogin, async (req, res) => {
  const [book] = await Listing.aggregate([{ $sample: { size: 1 } }]);
  if (!book) return res.redirect("/listings");
  return res.redirect(`/listings/${book._id}`);
});

app.get("/listings/new", requireAdmin, (req, res) => res.render("listings/new.ejs"));

app.post("/listings", requireAdmin, upload.single("pdf"), async (req, res) => {
  const payload = req.body.listing || {};
  if (req.file) payload.pdfUrl = `/uploads/${req.file.filename}`;
  const newListing = new Listing(payload);
  await newListing.save();
  res.redirect("/listings");
});

app.get("/listings/:id", requireLogin, async (req, res) => {
  const { id } = req.params;
  const listing = await Listing.findById(id);
  if (!listing) return res.status(404).send("Book not found.");

  let existingRequest = null;
  let activeIssue = null;
  if (req.session.user.role === "student") {
    const userId = asObjectId(req.session.user.id);
    existingRequest = await BookRequest.findOne({ user: userId, book: listing._id, status: "pending" });
    activeIssue = await IssuedBook.findOne({ user: userId, book: listing._id, status: { $in: ["issued", "return_requested"] } });
  }
  const reviews = await Review.find({ book: listing._id }).populate("user").sort({ createdAt: -1 });
  res.render("listings/show.ejs", { listing, existingRequest, activeIssue, reviews });
});

app.get("/books/:id/read", requireLogin, async (req, res) => {
  const { id } = req.params;
  const listing = await Listing.findById(id);
  if (!listing || !listing.pdfUrl) return res.status(404).send("PDF not available for this book.");
  if (req.session.user.role === "student") {
    const userId = asObjectId(req.session.user.id);
    let streak = await Streak.findOne({ user: userId });
    if (!streak) streak = await Streak.create({ user: userId });
    const today = new Date();
    const onlyDate = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const last = streak.lastActiveDate ? new Date(streak.lastActiveDate) : null;
    const lastDate = last ? new Date(last.getFullYear(), last.getMonth(), last.getDate()) : null;
    if (!lastDate) streak.currentStreak = 1;
    else {
      const diffDays = Math.round((onlyDate - lastDate) / (1000 * 60 * 60 * 24));
      if (diffDays === 1) streak.currentStreak += 1;
      else if (diffDays > 1) streak.currentStreak = 1;
    }
    streak.maxStreak = Math.max(streak.maxStreak || 0, streak.currentStreak || 0);
    streak.totalReadingMinutes = (streak.totalReadingMinutes || 0) + 15;
    streak.lastActiveDate = new Date();
    await streak.save();
  }
  res.render("listings/read.ejs", { listing });
});

app.post("/listings/:id/reviews", requireLogin, async (req, res) => {
  if (req.session.user.role !== "student") return res.status(403).send("Only students can review.");
  const { id } = req.params;
  const { comment } = req.body;
  if (!comment || !comment.trim()) return res.redirect(`/listings/${id}`);
  const userId = asObjectId(req.session.user.id);
  await Review.create({ user: userId, book: id, comment: comment.trim() });
  const point = await getOrCreatePoint(userId);
  point.totalPoints += 5;
  await point.save();
  res.redirect(`/listings/${id}`);
});

app.post("/reviews/:id/like", requireLogin, async (req, res) => {
  if (req.session.user.role !== "student") return res.status(403).send("Only students can like.");
  const userId = asObjectId(req.session.user.id);
  const review = await Review.findById(req.params.id);
  if (!review) return res.redirect("/listings");
  const idx = review.likes.findIndex((id) => id.toString() === userId.toString());
  if (idx === -1) review.likes.push(userId);
  else review.likes.splice(idx, 1);
  await review.save();
  res.redirect(`/listings/${review.book}`);
});

app.get("/listings/:id/edit", requireAdmin, async (req, res) => {
  const listing = await Listing.findById(req.params.id);
  res.render("listings/edit.ejs", { listing });
});

app.put("/listings/:id", requireAdmin, upload.single("pdf"), async (req, res) => {
  const payload = req.body.listing || {};
  if (req.file) payload.pdfUrl = `/uploads/${req.file.filename}`;
  await Listing.findByIdAndUpdate(req.params.id, payload);
  res.redirect("/listings");
});

app.delete("/listings/:id", requireAdmin, async (req, res) => {
  await Listing.findByIdAndDelete(req.params.id);
  res.redirect("/listings");
});

app.post("/listings/:id/request", requireLogin, async (req, res) => {
  if (req.session.user.role !== "student") return res.status(403).send("Only students can request books.");
  const userId = asObjectId(req.session.user.id);
  const book = await Listing.findById(req.params.id);
  if (!book) return res.status(404).send("Book not found.");
  if ((book.Copies || 0) <= 0) return res.status(400).send("This book is currently not available.");
  const existingPending = await BookRequest.findOne({ user: userId, book: book._id, status: "pending" });
  if (!existingPending) await BookRequest.create({ user: userId, book: book._id, status: "pending" });
  res.redirect("/my-books");
});

app.get("/my-books", requireLogin, async (req, res) => {
  if (req.session.user.role !== "student") return res.redirect("/admin");
  const userId = asObjectId(req.session.user.id);
  const issuedBooks = await IssuedBook.find({ user: userId }).populate("book").sort({ createdAt: -1 });
  const requests = await BookRequest.find({ user: userId }).populate("book").sort({ createdAt: -1 });
  const enrichedIssuedBooks = issuedBooks.map((entry) => ({
    ...entry.toObject(),
    liveFine: entry.status === "returned" ? entry.fine : calculateFine(new Date(entry.dueDate)),
  }));
  res.render("users/myBooks.ejs", { issuedBooks: enrichedIssuedBooks, requests });
});

app.post("/my-books/:id/return", requireLogin, async (req, res) => {
  if (req.session.user.role !== "student") return res.status(403).send("Only students can request returns.");
  const userId = asObjectId(req.session.user.id);
  await IssuedBook.findOneAndUpdate({ _id: req.params.id, user: userId, status: "issued" }, { status: "return_requested" });
  res.redirect("/my-books");
});

app.get("/profile", requireLogin, async (req, res) => {
  if (req.session.user.role === "admin") return res.render("users/profile.ejs", { profileUser: null });
  const profileUser = await User.findById(req.session.user.id);
  res.render("users/profile.ejs", { profileUser });
});

app.get("/admin/requests", requireAdmin, async (req, res) => {
  const requests = await BookRequest.find({ status: { $in: ["pending", "approved", "rejected"] } })
    .populate("user")
    .populate("book")
    .sort({ createdAt: -1 });
  res.render("admin/requests.ejs", { requests });
});

app.post("/admin/requests/:id/approve", requireAdmin, async (req, res) => {
  const request = await BookRequest.findById(req.params.id).populate("book").populate("user");
  if (!request || request.status !== "pending") return res.redirect("/admin/requests");
  if ((request.book.Copies || 0) <= 0) {
    request.status = "rejected";
    await request.save();
    return res.redirect("/admin/requests");
  }

  const issueDate = new Date();
  const dueDate = new Date(issueDate);
  dueDate.setDate(dueDate.getDate() + 7);
  await IssuedBook.create({ user: request.user._id, book: request.book._id, issueDate, dueDate, status: "issued" });
  request.status = "approved";
  await request.save();

  request.book.Copies = Math.max(0, (request.book.Copies || 0) - 1);
  request.book.Availability = request.book.Copies > 0 ? "Available" : "Issued";
  await request.book.save();

  const point = await getOrCreatePoint(request.user._id);
  point.totalPoints += 10;
  await point.save();
  await updateMonthlyChallenges(request.user._id, request.book.Category, "issue");
  res.redirect("/admin/requests");
});

app.post("/admin/requests/:id/reject", requireAdmin, async (req, res) => {
  await BookRequest.findByIdAndUpdate(req.params.id, { status: "rejected" });
  res.redirect("/admin/requests");
});

app.get("/admin/issued", requireAdmin, async (req, res) => {
  const issuedBooks = await IssuedBook.find({ status: { $in: ["issued", "return_requested"] } }).populate("user").populate("book").sort({ createdAt: -1 });
  const rows = issuedBooks.map((entry) => ({ ...entry.toObject(), liveFine: calculateFine(new Date(entry.dueDate)) }));
  res.render("admin/issued.ejs", { issuedBooks: rows });
});

app.post("/admin/issued/:id/confirm-return", requireAdmin, async (req, res) => {
  const issued = await IssuedBook.findById(req.params.id).populate("book");
  if (!issued || issued.status === "returned") return res.redirect("/admin/issued");
  const returnDate = new Date();
  const fine = calculateFine(new Date(issued.dueDate), returnDate);
  issued.returnDate = returnDate;
  issued.fine = fine;
  issued.status = "returned";
  await issued.save();

  issued.book.Copies = (issued.book.Copies || 0) + 1;
  issued.book.Availability = "Available";
  await issued.book.save();

  await BookRequest.findOneAndUpdate(
    { user: issued.user, book: issued.book._id, status: "approved" },
    { status: "returned" },
    { sort: { createdAt: -1 } }
  );

  const point = await getOrCreatePoint(issued.user);
  if (fine === 0) point.totalPoints += 20;
  await point.save();
  await updateMonthlyChallenges(issued.user, issued.book.Category, "return");
  res.redirect("/admin/issued");
});

app.listen(3000, () => {
  console.log("Server running on port 3000");
});