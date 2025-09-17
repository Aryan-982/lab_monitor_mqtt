
async function fetchJSON(url) {
	const res = await fetch(url);
	if (!res.ok) throw new Error('Request failed');
	return await res.json();
}

function getQueryParam(name) {
	const params = new URLSearchParams(location.search);
	return params.get(name);
}

function highlightSelectedLab(labId) {
	document.querySelectorAll('.lab-link').forEach(link => {
		if (link.href.includes(`labId=${encodeURIComponent(labId)}`)) {
			link.classList.add('active');
		} else {
			link.classList.remove('active');
		}
	});
}

async function loadLabsSidebar(selectedLabId) {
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
		li.innerHTML = `<a class="lab-link${l===selectedLabId?' active':''}" href="/lab.html?labId=${encodeURIComponent(l)}">
			<div class="lab-icon">${l.slice(0,2).toUpperCase()}</div>
			<div class="lab-text"><span class="lab-name">${l}</span><span class="lab-sub">View PCs</span></div>
			<div class="lab-cta">Open ›</div>
		</a>`;
		ul.appendChild(li);
	});
	highlightSelectedLab(selectedLabId);
}

function getQueryParam(name) {
	const params = new URLSearchParams(location.search);
	return params.get(name);
}

function formatAvg(avg) {
	if (!avg) return 'No data';
	return `CPU ${avg.cpuLoadPercent.toFixed(1)}% · Mem ${avg.memUsedPercent.toFixed(1)}% · Disk ${avg.diskUsedPercent.toFixed(1)}% · Net ${avg.netUsedPercent.toFixed(1)}%`;
}

let charts = {};
function ensureChart(key, ctx, labels, data, color, label) {
	if (charts[key]) {
		charts[key].data.labels = labels;
		charts[key].data.datasets[0].data = data;
		charts[key].update();
		return charts[key];
	}
	const gradient = ctx.createLinearGradient(0, 0, 0, 140);
	gradient.addColorStop(0, color + '66');
	gradient.addColorStop(1, color + '00');
	charts[key] = new Chart(ctx, {
		type: 'line',
		data: { labels, datasets: [{ label, data, borderColor: color, backgroundColor: gradient, pointRadius: 0, borderWidth: 2, tension: 0.35, fill: true }] },
		options: {
			responsive: true,
			plugins: { legend: { display: false }, tooltip: { mode: 'index', intersect: false } },
			scales: {
				x: { display: false, grid: { display: false } },
				y: { display: false, grid: { color: 'rgba(203,213,225,.3)', drawBorder: false } }
			},
			elements: { line: { borderCapStyle: 'round' } }
		}
	});
	return charts[key];
}


async function loadLab() {
	const labId = getQueryParam('labId') || 'lab-1';
	document.getElementById('labTitle').textContent = `Lab: ${labId}`;
	await loadLabsSidebar(labId);
	let pcs = [];
	try {
		pcs = await fetchJSON(`/api/labs/${encodeURIComponent(labId)}/pcs`);
	} catch (e) {
		pcs = [];
	}
	const grid = document.getElementById('pcGrid');
	grid.innerHTML = '';
	if (!pcs.length) {
		grid.innerHTML = '<div style="color:#888;padding:16px;">No PCs found in this lab.</div>';
	}
	pcs.forEach((pcId) => {
		const card = document.createElement('div');
		card.className = 'pc-card';
		card.innerHTML = `<div class="pc-header"><div class="pc-id"><span class="dot"></span><strong>${pcId}</strong></div></div>`;
		card.addEventListener('click', () => loadPcStats(pcId));
		grid.appendChild(card);
	});
	await loadLabOverview(labId);
}


async function loadPcStats(pcId) {
	const limit = 120;
	let series = [], avg = null;
	try {
		[series, avg] = await Promise.all([
			fetchJSON(`/api/series?pcId=${encodeURIComponent(pcId)}&limit=${limit}`),
			fetchJSON(`/api/avg/pc?pcId=${encodeURIComponent(pcId)}&limit=${limit}`)
		]);
	} catch (e) {
		series = [];
		avg = null;
	}
	const stats = document.getElementById('pcStats');
	if (!series || series.length === 0) {
		stats.style.display = 'none';
		return;
	}
	stats.style.display = 'block';
	document.getElementById('pcTitle').textContent = `PC: ${pcId}`;
	document.getElementById('pcAvg').textContent = formatAvg(avg);
    const toNum = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
    const labels = series.map(d => new Date(d.timestamp).toLocaleTimeString());
    ensureChart('pcCpu', document.getElementById('pcCpu').getContext('2d'), labels, series.map(d=>toNum(d.cpuLoadPercent)), '#ef4444', 'CPU %');
    ensureChart('pcMem', document.getElementById('pcMem').getContext('2d'), labels, series.map(d=>toNum(d.memUsedPercent)), '#22c55e', 'Mem %');
    ensureChart('pcDisk', document.getElementById('pcDisk').getContext('2d'), labels, series.map(d=>toNum(d.diskUsedPercent)), '#3b82f6', 'Disk %');
    ensureChart('pcNet', document.getElementById('pcNet').getContext('2d'), labels, series.map(d=>toNum(d.netUsedPercent)), '#06b6d4', 'Net %');
}

// Removed placeholder generators; only live data


async function loadLabOverview(labId) {
	const limit = 200;
	let series = [], avg = null;
	try {
		[series, avg] = await Promise.all([
			fetchJSON(`/api/lab/series?labId=${encodeURIComponent(labId)}&limit=${limit}`),
			fetchJSON(`/api/avg/lab?labId=${encodeURIComponent(labId)}&limit=${limit}`),
		]);
	} catch (e) {
		series = [];
		avg = null;
	}
	if (!series || series.length === 0) {
		document.getElementById('labOverview').innerHTML += '<div style="color:#888;padding:16px;">No stats found for this lab.</div>';
		return;
	}
    const toNum = (v) => Number.isFinite(Number(v)) ? Number(v) : 0;
    const labels = series.map(d => new Date(d.timestamp).toLocaleTimeString());
    ensureChart('labCpu', document.getElementById('labCpu').getContext('2d'), labels, series.map(d=>toNum(d.cpuLoadPercent)), '#ef4444', 'CPU %');
    ensureChart('labMem', document.getElementById('labMem').getContext('2d'), labels, series.map(d=>toNum(d.memUsedPercent)), '#22c55e', 'Mem %');
    ensureChart('labDisk', document.getElementById('labDisk').getContext('2d'), labels, series.map(d=>toNum(d.diskUsedPercent)), '#3b82f6', 'Disk %');
    ensureChart('labNet', document.getElementById('labNet').getContext('2d'), labels, series.map(d=>toNum(d.netUsedPercent)), '#06b6d4', 'Net %');
	if (avg) document.getElementById('labAvg').textContent = formatAvg(avg);
}


document.addEventListener('DOMContentLoaded', () => {
    loadLab().then(() => {
        setInterval(() => {
            const labId = getQueryParam('labId') || 'lab-1';
            loadLabOverview(labId).catch(()=>{});
        }, 5000);
    }).catch(console.error);
});


