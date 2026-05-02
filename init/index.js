const mongoose = require('mongoose');
const data = require('./data.js');
const Listing = require('../models/listing.js');

const MONGO_URL = 'mongodb://localhost:27017/MMIT';

main()
.then(() => {
    console.log('Connected to MongoDB');
})
.catch((err) => console.error('Error connecting to MongoDB:', err));

async function main() {
    await mongoose.connect(MONGO_URL);
}
const initDB = async () => { 
    await Listing.deleteMany({});
    await Listing.insertMany(data.sampleListings);
    console.log('Database initialized with sample data');
    
};
initDB();