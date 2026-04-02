const GOOGLE_SCRIPT_URL = "https://script.google.com/macros/s/AKfycbxe9oG4gr-S5xQXvy9xgEnPhO4BaEg7I0t0eULdpjp3vDKagQ8bziiJWjjWLCOXXlrY/exec";
let currentTab = "Advance";
let cacheData = { Beginner: null, Advance: null };
let isLoading = false;
let autoRefreshInterval = null;

const dynamicContainer = document.getElementById("dynamicContent");
const refreshBtn = document.getElementById("refreshBtn");
const tabBeginner = document.getElementById("tabBeginner");
const tabAdvance = document.getElementById("tabAdvance");

function updateClock() {
    const now = new Date();
    const options = { timeZone: 'Asia/Jakarta', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' };
    document.getElementById("wibClock").innerText = now.toLocaleTimeString('id-ID', options);
}
setInterval(updateClock, 1000);
updateClock();

// Mengembalikan: { type: 'number', value } atau { type: 'out' } atau { type: 'empty' }
function parseScore(value) {
    if (value === undefined || value === null) return { type: 'empty' };
    let str = String(value).trim().toLowerCase();
    if (str === "") return { type: 'empty' };
    if (str === "out") return { type: 'out' };
    let normalized = str.replace(/,/g, '.');
    let num = parseFloat(normalized);
    if (isNaN(num)) return { type: 'empty' };
    return { type: 'number', value: num };
}

// Hitung Best Average: 
// - Jika salah satu OUT, pakai nilai penalti (11/6) untuk hitung rata-rata
// - Jika KEDUA skor OUT, kembalikan null agar tampil "—"
function computeBestAverage(score1Obj, score2Obj, outValue) {
    // Jika keduanya OUT, return null untuk display "-"
    if (score1Obj.type === 'out' && score2Obj.type === 'out') {
        return null;
    }

    let num1 = null, num2 = null;
    if (score1Obj.type === 'number') num1 = score1Obj.value;
    else if (score1Obj.type === 'out') num1 = outValue;

    if (score2Obj.type === 'number') num2 = score2Obj.value;
    else if (score2Obj.type === 'out') num2 = outValue;

    let valid = [];
    if (num1 !== null) valid.push(num1);
    if (num2 !== null) valid.push(num2);
    if (valid.length === 0) return null;

    let sum = valid.reduce((a, b) => a + b, 0);
    return sum / valid.length;
}

// Hitung nilai untuk peringkat:
// PRIORITAS 1: Skor terkecil dari Skor 1 dan Skor 2 (yang terisi/numeric)
// PRIORITAS 2: Jika sama, gunakan Best Average (lebih rendah menang)
// Jika semua OUT/empty, return Infinity
function computeRankScore(score1Obj, score2Obj, bestAvg) {
    let numericValues = [];
    if (score1Obj.type === 'number') numericValues.push(score1Obj.value);
    if (score2Obj.type === 'number') numericValues.push(score2Obj.value);

    // Jika tidak ada nilai numeric (keduanya OUT/empty), return Infinity
    if (numericValues.length === 0) {
        return [Infinity, Infinity];
    }

    // Ambil skor terkecil dari yang terisi
    let lowestScore = Math.min(...numericValues);

    // Return array [lowestScore, bestAvg] untuk sorting multi-kriteria
    // Best Average pakai Infinity jika null
    return [lowestScore, bestAvg !== null ? bestAvg : Infinity];
}

function splitParticipants(rows, tabName) {
    const outValue = (tabName === "Beginner") ? 11 : 6;
    const scored = [];
    const notYet = [];

    for (let row of rows) {
        const skor1Raw = row["Skor 1 (jarak m)"] !== undefined ? row["Skor 1 (jarak m)"] : "";
        const skor2Raw = row["Skor 2 (Jarak m)"] !== undefined ? row["Skor 2 (Jarak m)"] : "";
        const score1 = parseScore(skor1Raw);
        const score2 = parseScore(skor2Raw);

        // Jika kedua skor kosong (empty) -> standby
        if (score1.type === 'empty' && score2.type === 'empty') {
            notYet.push({
                noRoket: row["No(Roket)"] || "-",
                nama: row["Nama"] || "-",
                sekolah: row["Sekolah"] || "-",
                status: "Belum/Proses Melakukan Peluncuran"
            });
        } else {
            const bestAvg = computeBestAverage(score1, score2, outValue);
            const rankScore = computeRankScore(score1, score2, bestAvg);
            scored.push({
                noRoket: row["No(Roket)"] || "-",
                nama: row["Nama"] || "-",
                sekolah: row["Sekolah"] || "-",
                skor1Raw: skor1Raw,
                skor2Raw: skor2Raw,
                bestAverage: bestAvg,
                rankScore: rankScore
            });
        }
    }

    // Urutkan dengan multi-kriteria:
    // 1. Skor terkecil (ascending)
    // 2. Best Average (ascending) - sebagai tiebreaker
    scored.sort((a, b) => {
        // Bandingkan skor terkecil dulu
        let aLowest = Array.isArray(a.rankScore) ? a.rankScore[0] : a.rankScore;
        let bLowest = Array.isArray(b.rankScore) ? b.rankScore[0] : b.rankScore;

        if (aLowest !== bLowest) {
            return aLowest - bLowest;
        }

        // Jika sama, bandingkan Best Average
        let aAvg = Array.isArray(a.rankScore) ? a.rankScore[1] : (a.bestAverage !== null ? a.bestAverage : Infinity);
        let bAvg = Array.isArray(b.rankScore) ? b.rankScore[1] : (b.bestAverage !== null ? b.bestAverage : Infinity);

        return aAvg - bAvg;
    });

    // Beri peringkat dengan handling nilai sama
    let rank = 1;
    for (let i = 0; i < scored.length; i++) {
        if (i > 0) {
            let prevLowest = Array.isArray(scored[i - 1].rankScore) ? scored[i - 1].rankScore[0] : scored[i - 1].rankScore;
            let currLowest = Array.isArray(scored[i].rankScore) ? scored[i].rankScore[0] : scored[i].rankScore;
            let prevAvg = Array.isArray(scored[i - 1].rankScore) ? scored[i - 1].rankScore[1] : (scored[i - 1].bestAverage !== null ? scored[i - 1].bestAverage : Infinity);
            let currAvg = Array.isArray(scored[i].rankScore) ? scored[i].rankScore[1] : (scored[i].bestAverage !== null ? scored[i].bestAverage : Infinity);

            // Jika skor terkecil DAN best average sama, maka rank sama
            if (Math.abs(currLowest - prevLowest) < 0.0001 && Math.abs(currAvg - prevAvg) < 0.0001) {
                scored[i].rank = scored[i - 1].rank;
            } else {
                scored[i].rank = rank;
            }
        } else {
            scored[i].rank = rank;
        }
        rank++;
    }
    return { scored, notYet };
}

function escapeHtml(str) {
    if (!str) return "";
    return String(str).replace(/[&<>]/g, function (m) {
        if (m === '&') return '&amp;';
        if (m === '<') return '&lt;';
        if (m === '>') return '&gt;';
        return m;
    });
}

function renderDashboard(sheetName, dataRows) {
    if (!dataRows || dataRows.length === 0) {
        dynamicContainer.innerHTML = `<div class="card-modern text-center p-5"><i class="bi bi-database-slash fs-1 text-secondary"></i><p class="mt-3">Tidak ada data di sheet <strong>${escapeHtml(sheetName)}</strong><br>Pastikan kolom: No(Roket), Nama, Sekolah, Skor 1 (jarak m), Skor 2 (Jarak m)</p></div>`;
        return;
    }

    const { scored, notYet } = splitParticipants(dataRows, sheetName);

    let html = `<div class="card-modern"><div class="card-header-custom">SKOR PELUNCURAN</div><div class="table-responsive"><table class="table table-futuristic"><thead><tr><th>NO (ROKET)</th><th>NAMA</th><th>SEKOLAH</th><th>SKOR 1 (m)</th><th>SKOR 2 (m)</th><th>BEST AVERAGE</th><th>PERINGKAT</th></tr></thead><tbody>`;

    if (scored.length === 0) {
        html += `<tr><td colspan="7" class="empty-message">✨ Belum ada peserta yang mencatat skor ✨</td></tr>`;
    } else {
        for (let p of scored) {
            let skor1Display = (p.skor1Raw === "" || p.skor1Raw === null) ? "—" : p.skor1Raw;
            let skor2Display = (p.skor2Raw === "" || p.skor2Raw === null) ? "—" : p.skor2Raw;
            if (String(skor1Display).toLowerCase() === "out") skor1Display = `<span class="badge-out">OUT</span>`;
            if (String(skor2Display).toLowerCase() === "out") skor2Display = `<span class="badge-out">OUT</span>`;

            // Tampilkan Best Average: jika null (kedua skor OUT) maka "—", jika ada maka format 2 desimal
            let bestAvgDisplay = (p.bestAverage !== null) ? p.bestAverage.toFixed(2) : "—";
            let rankHtml = (p.rank === 1) ? `<span class="rank-badge rank-1">🏆 #1</span>` : `<span class="rank-badge">#${p.rank}</span>`;

            html += `<tr>
                            <td><strong>${escapeHtml(p.noRoket)}</strong></td>
                            <td>${escapeHtml(p.nama)}</td>
                            <td>${escapeHtml(p.sekolah)}</td>
                            <td>${skor1Display}</td>
                            <td>${skor2Display}</td>
                            <td><strong>${bestAvgDisplay}</strong></td>
                            <td>${rankHtml}</td>
                         </tr>`;
        }
    }
    html += `</tbody></table></div></div>`;

    // Tabel standby
    html += `<div class="card-modern mt-4"><div class="card-header-custom">PESERTA STANDBY</div><div class="table-responsive"><table class="table table-futuristic"><thead><tr><th>NO (ROKET)</th><th>NAMA</th><th>SEKOLAH</th><th>STATUS</th></tr></thead><tbody>`;
    if (notYet.length === 0) {
        html += `<tr><td colspan="4" class="empty-message">🚀 Semua peserta sudah melakukan peluncuran! 🚀</td></tr>`;
    } else {
        for (let item of notYet) {
            html += `<tr>
                            <td><strong>${escapeHtml(item.noRoket)}</strong></td>
                            <td>${escapeHtml(item.nama)}</td>
                            <td>${escapeHtml(item.sekolah)}</td>
                            <td><span class="status-badge"><i class="bi bi-clock"></i> ${escapeHtml(item.status)}</span></td>
                         </tr>`;
        }
    }
    html += `</tbody></table></div></div>`;
    dynamicContainer.innerHTML = html;
}

async function fetchSheetData(sheetName) {
    const url = `${GOOGLE_SCRIPT_URL}?sheet=${encodeURIComponent(sheetName)}&_=${Date.now()}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error("Format data tidak valid");
    return data;
}

async function loadAndRender(forceRefresh = false, showLoading = true) {
    if (isLoading) return;
    isLoading = true;
    if (showLoading) {
        dynamicContainer.innerHTML = `<div class="card-modern loading-spinner"><div class="spinner-border text-primary"></div><p class="mt-2">Memperbarui data ${currentTab}...</p></div>`;
    }
    try {
        if (forceRefresh || !cacheData[currentTab]) {
            cacheData[currentTab] = await fetchSheetData(currentTab);
        }
        renderDashboard(currentTab, cacheData[currentTab]);
    } catch (err) {
        console.error(err);
        if (showLoading) {
            dynamicContainer.innerHTML = `<div class="card-modern text-center p-4 text-danger"><i class="bi bi-bug-fill fs-1"></i><h5 class="mt-3">Gagal mengambil data</h5><p>${escapeHtml(err.message)}</p><button class="btn btn-outline-primary mt-2" id="retryBtn"><i class="bi bi-arrow-repeat"></i> Coba Lagi</button></div>`;
            document.getElementById("retryBtn")?.addEventListener("click", () => loadAndRender(true, true));
        }
    } finally { isLoading = false; }
}

async function autoRefresh() {
    if (isLoading) return;
    try {
        const fresh = await fetchSheetData(currentTab);
        cacheData[currentTab] = fresh;
        const activeTabText = document.querySelector(".tab-btn.active")?.innerText.toUpperCase();
        if ((currentTab === "Beginner" && activeTabText === "BEGINNER") || (currentTab === "Advance" && activeTabText === "ADVANCE")) {
            renderDashboard(currentTab, fresh);
        }
    } catch (err) { console.warn("Auto-refresh gagal:", err); }
}

function switchTab(tabName) {
    if (tabName === currentTab) return;
    currentTab = tabName;
    if (tabName === "Beginner") {
        tabBeginner.classList.add("active");
        tabAdvance.classList.remove("active");
    } else {
        tabAdvance.classList.add("active");
        tabBeginner.classList.remove("active");
    }
    if (cacheData[currentTab]) renderDashboard(currentTab, cacheData[currentTab]);
    else loadAndRender(false, true);
}

refreshBtn.addEventListener("click", () => { cacheData[currentTab] = null; loadAndRender(true, true); });
tabBeginner.addEventListener("click", () => switchTab("Beginner"));
tabAdvance.addEventListener("click", () => switchTab("Advance"));

// Mobile sidebar
const hamburgerBtn = document.getElementById("hamburgerBtn");
const mobileSidebar = document.getElementById("mobileSidebar");
const sidebarOverlay = document.getElementById("sidebarOverlay");
const closeSidebarBtn = document.getElementById("closeSidebarBtn");
const mobileRefreshBtn = document.getElementById("mobileRefreshBtn");
const sidebarTabBtns = document.querySelectorAll(".sidebar-tab-btn");
const wibClock2 = document.getElementById("wibClock2");
function updateSidebarClock() {
    const now = new Date();
    const options = { timeZone: 'Asia/Jakarta', hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' };
    if (wibClock2) wibClock2.innerText = now.toLocaleTimeString('id-ID', options);
}
setInterval(updateSidebarClock, 1000);
updateSidebarClock();
function openSidebar() { mobileSidebar.classList.add("active"); sidebarOverlay.classList.add("active"); document.body.style.overflow = "hidden"; }
function closeSidebar() { mobileSidebar.classList.remove("active"); sidebarOverlay.classList.remove("active"); document.body.style.overflow = "auto"; }
hamburgerBtn.addEventListener("click", openSidebar);
closeSidebarBtn.addEventListener("click", closeSidebar);
sidebarOverlay.addEventListener("click", closeSidebar);
sidebarTabBtns.forEach(btn => {
    btn.addEventListener("click", function () {
        const tabName = this.dataset.tab === "beginner" ? "Beginner" : "Advance";
        sidebarTabBtns.forEach(b => b.classList.remove("active"));
        this.classList.add("active");
        if (tabName === "Beginner") { tabBeginner.classList.add("active"); tabAdvance.classList.remove("active"); }
        else { tabAdvance.classList.add("active"); tabBeginner.classList.remove("active"); }
        switchTab(tabName);
        closeSidebar();
    });
});
mobileRefreshBtn.addEventListener("click", () => { cacheData[currentTab] = null; loadAndRender(true, true); });

(async () => {
    await loadAndRender(true, true);
    if (autoRefreshInterval) clearInterval(autoRefreshInterval);
    autoRefreshInterval = setInterval(autoRefresh, 10000);
})();