const mongoose = require('mongoose');
const Schema = mongoose.Schema;

const listingSchema = new Schema({
    title : {
        type : String,
        required : true
    },
    description : String,
    Author : String,
    Category : String,
    Availability : String,
    Shelf : String,
    Copies : Number,
    pdfUrl: String,
}, { collection: "books" });

const Listing = mongoose.model('Listing', listingSchema);
module.exports = Listing;
