require('dotenv').config();

const mongoose = require('mongoose');

const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI;
let isConnected = false;

async function connectToDatabase() {
    if (isConnected) return mongoose.connection;
    if (!mongoUri) {
        throw new Error('MONGODB_URI (or MONGO_URI) environment variable is not set. Please check your .env file.');
    }
    mongoose.set('strictQuery', true);
    try {
        await mongoose.connect(mongoUri, {
            serverSelectionTimeoutMS: 5000
        });
        console.log('Successfully connected to MongoDB Atlas');
        isConnected = true;
        return mongoose.connection;
    } catch (error) {
        console.error('Error connecting to MongoDB Atlas:', error.message);
        throw error;
    }
}

const metricSchema = new mongoose.Schema(
	{
		pcId: { type: String, index: true, required: true },
		labId: { type: String, index: true, required: true },
		timestamp: { type: Date, index: true, required: true },
		sampleCount: { type: Number, default: 10 },
		cpuLoadPercent: { type: Number, required: true },
		memUsedPercent: { type: Number, required: true },
		diskUsedPercent: { type: Number, required: true },
		netUsedPercent: { type: Number, required: true },
	},
	{ versionKey: false }
);

metricSchema.index({ labId: 1, timestamp: -1 });
metricSchema.index({ pcId: 1, timestamp: -1 });

const Metric = mongoose.model('Metric', metricSchema);

module.exports = {
	connectToDatabase,
	Metric,
};


