async function fetchJSON(url) {
	const res = await fetch(url);
	if (!res.ok) throw new Error('Request failed');
	return await res.json();
}

function toDataset(name, color, extractor) {
	return (data) => ({
		label: name,
		data: data.map(extractor),
		borderColor: color,
		backgroundColor: color + '33',
		pointRadius: 0,
		tension: 0.2,
	});
}

function renderLineChart(ctx, labels, datasets) {
	return new Chart(ctx, {
		type: 'line',
		data: { labels, datasets },
		options: {
			responsive: true,
			scales: { x: { ticks: { autoSkip: true, maxTicksLimit: 10 } }, y: { beginAtZero: true } },
			plugins: { legend: { position: 'bottom' } },
		},
	});
}

let miniCharts = {};


async function loadLabsList() {
	const labs = await fetchJSON('/api/labs');
	const ul = document.getElementById('labList');
	if (!ul) return;
	ul.innerHTML = '';
	if (!labs.length) {
		ul.innerHTML = '<li style="color:#888;padding:8px;">No labs found</li>';
		return;
	}
	labs.forEach((l) => {
		const li = document.createElement('li');
		li.innerHTML = `<a class="lab-link" href="#">
			<div class="lab-icon">${l.slice(0,2).toUpperCase()}</div>
			<div class="lab-text"><span class="lab-name">${l}</span><span class="lab-sub">View PCs</span></div>
			<div class="lab-cta">Open ›</div>
		</a>`;
		li.querySelector('a').addEventListener('click', (e) => {
			e.preventDefault();
			window.location.href = `/lab.html?labId=${encodeURIComponent(l)}`;
		});
		ul.appendChild(li);
	});
}

function formatAvg(avg) {
	if (!avg) return 'No data';
	return `CPU ${avg.cpuLoadPercent.toFixed(1)}% · Mem ${avg.memUsedPercent.toFixed(1)}% · Disk ${avg.diskUsedPercent.toFixed(1)}% · Net ${avg.netUsedPercent.toFixed(1)}%`;
}

function ensureChart(key, ctx, labels, data, color, label) {
	const existing = miniCharts[key];
	if (existing) {
		existing.data.labels = labels;
		existing.data.datasets[0].data = data;
		existing.update();
		return existing;
	}
	const chart = new Chart(ctx, {
		type: 'line',
		data: { labels, datasets: [{ label, data, borderColor: color, backgroundColor: color + '33', pointRadius: 0, tension: 0.2 }] },
		options: { responsive: true, plugins: { legend: { display: false } }, scales: { x: { display: false }, y: { display: false } } }
	});
	miniCharts[key] = chart;
	return chart;
}

async function renderLabSection(labId) {
	const title = document.getElementById('labTitle');
	if (title) title.textContent = `Lab: ${labId}`;
	const [series, avg] = await Promise.all([
		fetchJSON(`/api/lab/series?labId=${encodeURIComponent(labId)}&limit=200`),
		fetchJSON(`/api/avg/lab?labId=${encodeURIComponent(labId)}&limit=200`),
	]);
	const avgEl = document.getElementById('labAvg');
	if (avgEl) avgEl.textContent = formatAvg(avg);
	const labels = series.map((d) => new Date(d.timestamp).toLocaleTimeString());
	if (document.getElementById('labCpu')) ensureChart('labCpu', document.getElementById('labCpu').getContext('2d'), labels, series.map(d=>d.cpuLoadPercent), '#ef4444', 'CPU %');
	if (document.getElementById('labMem')) ensureChart('labMem', document.getElementById('labMem').getContext('2d'), labels, series.map(d=>d.memUsedPercent), '#22c55e', 'Mem %');
	if (document.getElementById('labDisk')) ensureChart('labDisk', document.getElementById('labDisk').getContext('2d'), labels, series.map(d=>d.diskUsedPercent), '#3b82f6', 'Disk %');
	if (document.getElementById('labNet')) ensureChart('labNet', document.getElementById('labNet').getContext('2d'), labels, series.map(d=>d.netUsedPercent), '#06b6d4', 'Net %');
}

async function renderPcGrid(labId) {
	const container = document.getElementById('pcGrid');
	if (!container) return;
	container.innerHTML = '';
	const pcs = await fetchJSON(`/api/labs/${encodeURIComponent(labId)}/pcs`);
	const limit = 120;
	for (const pcId of pcs) {
		const card = document.createElement('div');
		card.className = 'pc-card';
		card.innerHTML = `
			<div class="pc-header">
				<div class="pc-id"><span class="dot"></span><strong>${pcId}</strong></div>
				<div class="pc-avg" id="avg-${pcId}"></div>
			</div>
			<div class="mini-grid">
				<canvas id="${pcId}-cpu"></canvas>
				<canvas id="${pcId}-mem"></canvas>
				<canvas id="${pcId}-disk"></canvas>
				<canvas id="${pcId}-net"></canvas>
			</div>
		`;
		container.appendChild(card);

		(async () => {
			const [series, avg] = await Promise.all([
				fetchJSON(`/api/series?pcId=${encodeURIComponent(pcId)}&limit=${limit}`),
				fetchJSON(`/api/avg/pc?pcId=${encodeURIComponent(pcId)}&limit=${limit}`),
			]);
			const labels = series.map((d) => new Date(d.timestamp).toLocaleTimeString());
			document.getElementById(`avg-${pcId}`).textContent = formatAvg(avg);
			ensureChart(`${pcId}-cpu`, document.getElementById(`${pcId}-cpu`).getContext('2d'), labels, series.map(d=>d.cpuLoadPercent), '#ef4444', 'CPU %');
			ensureChart(`${pcId}-mem`, document.getElementById(`${pcId}-mem`).getContext('2d'), labels, series.map(d=>d.memUsedPercent), '#22c55e', 'Mem %');
			ensureChart(`${pcId}-disk`, document.getElementById(`${pcId}-disk`).getContext('2d'), labels, series.map(d=>d.diskUsedPercent), '#3b82f6', 'Disk %');
			ensureChart(`${pcId}-net`, document.getElementById(`${pcId}-net`).getContext('2d'), labels, series.map(d=>d.netUsedPercent), '#06b6d4', 'Net %');
		})().catch(console.error);
	}
}


function getQueryParam(name) {
	const params = new URLSearchParams(window.location.search);
	return params.get(name);
}

async function refreshAll() {
	const labId = getQueryParam('labId') || 'lab-1';
	await Promise.all([
		renderLabSection(labId),
		renderPcGrid(labId),
	]);
}


document.addEventListener('DOMContentLoaded', () => {
	loadLabsList().catch(console.error);
});


