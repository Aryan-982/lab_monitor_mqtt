require('dotenv').config();
const path = require('path');
const express = require('express');
const cors = require('cors');
const { connectToDatabase, Metric } = require('./file_db');

const PORT = Number(process.env.PORT || 8080);

async function main() {
	await connectToDatabase();

	const app = express();
	
	// Configure security headers
	app.use((req, res, next) => {
		res.setHeader('Content-Security-Policy', "default-src 'self' https://cdn.jsdelivr.net; script-src 'self' https://cdn.jsdelivr.net 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; style-src-elem 'self' https://cdnjs.cloudflare.com https://cdn.jsdelivr.net; font-src 'self' https://cdnjs.cloudflare.com; connect-src 'self' https://cdn.jsdelivr.net");
		next();
	});

	app.use(cors());
	app.use(express.json());

	// Serve static dashboard with proper caching
	app.use('/', express.static(path.join(__dirname, '..', 'public'), {
		etag: true,
		lastModified: true,
		setHeaders: (res, filePath) => {
			if (filePath.endsWith('.html') || filePath.endsWith('.js') || filePath.endsWith('.css')) {
				res.setHeader('Cache-Control', 'no-cache');
			} else {
				res.setHeader('Cache-Control', 'max-age=31536000');
			}
		}
	}));

	// Health
	app.get('/api/health', (_req, res) => res.json({ ok: true }));

	// Labs list
	app.get('/api/labs', async (_req, res) => {
		const labs = await Metric.distinct('labId');
		labs.sort();
		res.json(labs);
	});

	// PCs in lab
	app.get('/api/labs/:labId/pcs', async (req, res) => {
		const { labId } = req.params;
		const pcs = await Metric.distinct('pcId', { labId });
		pcs.sort();
		res.json(pcs);
	});

	// Latest N metrics for a PC
	app.get('/api/series', async (req, res) => {
		const pcId = req.query.pcId;
		const limit = Math.min(Number(req.query.limit || 100), 1000);
		if (!pcId) return res.status(400).json({ error: 'pcId required' });
		const docs = await Metric.find({ pcId }).sort({ timestamp: -1 }).limit(limit).lean();
		res.json(docs.reverse());
	});

	// Average snapshot for a PC (over last N docs)
	app.get('/api/avg/pc', async (req, res) => {
		const pcId = req.query.pcId;
		const limit = Math.min(Number(req.query.limit || 50), 1000);
		if (!pcId) return res.status(400).json({ error: 'pcId required' });
		const docs = await Metric.find({ pcId }).sort({ timestamp: -1 }).limit(limit).lean();
		if (!docs.length) return res.json(null);
		const avg = (arr) => arr.reduce((a,b)=>a+b,0) / arr.length;
		res.json({
			pcId,
			count: docs.length,
			timestamp: docs[0].timestamp,
			cpuLoadPercent: avg(docs.map(d=>d.cpuLoadPercent)),
			memUsedPercent: avg(docs.map(d=>d.memUsedPercent)),
			diskUsedPercent: avg(docs.map(d=>d.diskUsedPercent)),
			netUsedPercent: avg(docs.map(d=>d.netUsedPercent)),
			netKBps: avg(docs.map(d=>d.netKBps || 0)),
			uptimeSeconds: docs[0].uptimeSeconds || 0,
		});
	});

	// Aggregated series for a lab (average across PCs per 10s window)
	app.get('/api/lab/series', async (req, res) => {
		const labId = req.query.labId;
		const limit = Math.min(Number(req.query.limit || 100), 1000);
		if (!labId) return res.status(400).json({ error: 'labId required' });
		const pipeline = [
			{ $match: { labId } },
			{ $sort: { timestamp: -1 } },
			{ $limit: limit },
			{ $addFields: { bucket: { $toDate: { $subtract: [ { $toLong: '$timestamp' }, { $mod: [ { $toLong: '$timestamp' }, 10000 ] } ] } } } },
			{ $group: {
				_id: '$bucket',
				count: { $sum: 1 },
				cpuLoadPercent: { $avg: '$cpuLoadPercent' },
				memUsedPercent: { $avg: '$memUsedPercent' },
				diskUsedPercent: { $avg: '$diskUsedPercent' },
				netUsedPercent: { $avg: '$netUsedPercent' },
				timestamp: { $first: '$bucket' },
			}},
			{ $sort: { timestamp: 1 } },
		];
		const docs = await Metric.aggregate(pipeline);
		res.json(docs);
	});

	// Average snapshot for a lab (over last N docs)
	app.get('/api/avg/lab', async (req, res) => {
		const labId = req.query.labId;
		const limit = Math.min(Number(req.query.limit || 100), 5000);
		if (!labId) return res.status(400).json({ error: 'labId required' });
		const docs = await Metric.find({ labId }).sort({ timestamp: -1 }).limit(limit).lean();
		if (!docs.length) return res.json(null);
		const avg = (arr) => arr.reduce((a,b)=>a+b,0) / arr.length;
		res.json({
			labId,
			count: docs.length,
			timestamp: docs[0].timestamp,
			cpuLoadPercent: avg(docs.map(d=>d.cpuLoadPercent)),
			memUsedPercent: avg(docs.map(d=>d.memUsedPercent)),
			diskUsedPercent: avg(docs.map(d=>d.diskUsedPercent)),
			netUsedPercent: avg(docs.map(d=>d.netUsedPercent)),
			netKBps: avg(docs.map(d=>d.netKBps || 0)),
			uptimeSeconds: docs[0].uptimeSeconds || 0,
		});
	});

	app.listen(PORT, () => {
		console.log(`Server listening on http://localhost:${PORT}`);
	});
}

main().catch((err) => {
	console.error('Fatal error starting server:', err);
	process.exit(1);
});


