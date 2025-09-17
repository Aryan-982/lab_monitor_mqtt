
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const si = require('systeminformation');
const readline = require('readline');
let connectToDatabase, Metric;
try {
    ({ connectToDatabase, Metric } = require('../src/db'));
} catch (err) {
    console.error('[agent] Failed to import DB module:', err);
    process.exit(1);
}


const SAMPLE_SECONDS = 10; // per spec
const BATCH_SECONDS = 60;  // per spec


let LAB_ID = '';
let PC_ID = '';


const BUFFER_FILE = path.join(__dirname, 'metrics_buffer.txt');

function appendSampleToBuffer(sample) {
    try {
        fs.appendFileSync(BUFFER_FILE, JSON.stringify(sample) + '\n');
    } catch (err) {
        console.error('[agent] Failed to write to buffer:', err);
    }
}

function readBufferSamples() {
    if (!fs.existsSync(BUFFER_FILE)) return [];
    const raw = fs.readFileSync(BUFFER_FILE, 'utf8');
    return raw.split('\n').filter(Boolean).map(line => { try { return JSON.parse(line); } catch { return null; } }).filter(Boolean);
}

function clearBuffer() {
    fs.writeFileSync(BUFFER_FILE, '');
}

function average(numbers) {
    if (!numbers.length) return 0;
    return numbers.reduce((a, b) => a + b, 0) / numbers.length;
}

async function collectOnce() {
    try {
        async function getCpuLoadPercent() {
            try {
                let l = await si.currentLoad();
                let value = typeof l.currentload === 'number' ? l.currentload : 0;
                if (!value && Array.isArray(l.cpus) && l.cpus.length) {
                    value = l.cpus.reduce((a,c)=>a+(typeof c.load==='number'?c.load:0),0) / l.cpus.length;
                }
                if (!value) {
                    await new Promise(r=>setTimeout(r,250));
                    l = await si.currentLoad();
                    value = typeof l.currentload === 'number' ? l.currentload : 0;
                    if (!value && Array.isArray(l.cpus) && l.cpus.length) {
                        value = l.cpus.reduce((a,c)=>a+(typeof c.load==='number'?c.load:0),0) / l.cpus.length;
                    }
                }
                return value || 0;
            } catch { return 0; }
        }

        const [cpuLoadPercent, mem, fsSizes, netStats] = await Promise.all([
            getCpuLoadPercent(),
            si.mem().catch(() => ({})),
            si.fsSize().catch(() => ([])),
            si.networkStats().catch(() => ([])),
        ]);

        // Memory percent
        const memUsedPercent = mem && mem.total ? ((mem.active || mem.used) / mem.total) * 100 : 0;
        // Disk percent
        let diskUsedPercent = 0;
        if (Array.isArray(fsSizes) && fsSizes.length) {
            diskUsedPercent = average(fsSizes.map(d => typeof d.use === 'number' ? d.use : (d.used && d.size ? (d.used / d.size) * 100 : 0)));
        }
        // Network percent (relative to 1Gbps = 125000 KB/s, or use iface speed if available)
        let netUsedPercent = 0;
        let netKBps = 0;
        if (Array.isArray(netStats) && netStats.length) {
            netKBps = average(netStats.map(n => ((n.rx_sec || 0) + (n.tx_sec || 0)) / 1024));
            let maxKBps = 125000;
            try {
                const ifaces = await si.networkInterfaces();
                const ifaceSpeeds = ifaces.map(i => i.speed ? i.speed * 125 : 0).filter(Boolean);
                if (ifaceSpeeds.length > 0) maxKBps = Math.max(...ifaceSpeeds);
            } catch {}
            netUsedPercent = maxKBps ? (netKBps / maxKBps) * 100 : 0;
        }
        appendSampleToBuffer({
            pcId: PC_ID,
            labId: LAB_ID,
            timestamp: new Date().toISOString(),
            cpuLoadPercent,
            memUsedPercent,
            diskUsedPercent,
            netUsedPercent,
        });
    } catch (err) {
        console.error('[agent] Error collecting sample:', err);
    }
}

async function flushAveragesToMongo() {
    try {
        const samples = readBufferSamples();
        if (samples.length === 0) return;

        const avgField = (key) => average(samples.map(s => Number(s[key] || 0)));
        try {
            await connectToDatabase();
        } catch (err) {
            console.error('[agent] DB connection error:', err);
            return;
        }
        try {
            await Metric.create({
                pcId: PC_ID,
                labId: LAB_ID,
                timestamp: new Date(),
                sampleCount: samples.length,
                cpuLoadPercent: avgField('cpuLoadPercent'),
                memUsedPercent: avgField('memUsedPercent'),
                diskUsedPercent: avgField('diskUsedPercent'),
                netUsedPercent: avgField('netUsedPercent'),
            });
            clearBuffer();
        } catch (err) {
            console.error('[agent] Error saving to MongoDB:', err);
        }
    } catch (err) {
        console.error('[agent] Error flushing to MongoDB:', err);
    }
}

function askLabAndPc(callback) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('Enter Lab ID: ', (lab) => {
        LAB_ID = lab.trim();
        rl.question('Enter PC ID: ', (pc) => {
            PC_ID = pc.trim();
            rl.close();
            callback();
        });
    });
}

function startAgent() {
    if (!fs.existsSync(BUFFER_FILE)) fs.writeFileSync(BUFFER_FILE, '');
    console.log(`[agent] Starting agent for Lab: ${LAB_ID}, PC: ${PC_ID}`);
    setInterval(() => { collectOnce().catch(()=>{}); }, SAMPLE_SECONDS * 1000);
    setInterval(() => { flushAveragesToMongo().catch(()=>{}); }, BATCH_SECONDS * 1000);
    process.on('SIGINT', async () => { try { await flushAveragesToMongo(); } finally { process.exit(0); } });
}

askLabAndPc(startAgent);
