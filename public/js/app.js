// GeoKost Frontend Logic: Peta Interaktif, Filter, Jarak Spasial, Compare, WhatsApp

const KOS_IMAGES = [
  '/src/assets/images/kos_modern_exterior_1796142775512.jpg',
  '/src/assets/images/kos_bedroom_interior_1796142774472.jpg',
  '/src/assets/images/kos_courtyard_building_1796142776287.jpg',
];

const DEFAULT_UBB = {
  nama_kampus: 'Universitas Bangka Belitung (Kampus Terpadu Balunijuk)',
  alamat: 'Jl. Raya Balunijuk, Merawang, Kab. Bangka',
  latitude: -2.073611,
  longitude: 106.077222,
};

const state = {
  kampus: DEFAULT_UBB,
  allKos: [],
  filteredKos: [],
  compareIds: [],
  activeTipe: 'Semua',
  map: null,
  markersLayer: null,
  markersById: new Map(),
  radiusCircle: null,
  routePolyline: null,
};

// Utility: Escape HTML untuk keamanan XSS
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Utility: Format Rupiah
function formatRupiah(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(num);
}

// Utility: Pilih foto lokal berdasarkan kos_id
function getKosPhoto(kosId) {
  const index = Math.abs((Number(kosId) || 1) - 1) % KOS_IMAGES.length;
  return KOS_IMAGES[index];
}

// Utility: Buat URL WhatsApp aman
function buildWhatsAppUrl(kos) {
  const digits = String(kos.nomor_telepon || '').replace(/\D/g, '');
  const safeDigits = digits.startsWith('0')
    ? '62' + digits.slice(1)
    : digits || '6281200000000';
  const text = `Halo Bapak/Ibu ${kos.nama_pemilik}, saya tertarik dengan ${kos.nama_kos} di GeoKost (Rp ${Number(
    kos.harga_bulanan
  ).toLocaleString('id-ID')}/bulan). Apakah kamar masih tersedia?`;
  return `https://wa.me/${safeDigits}?text=${encodeURIComponent(text)}`;
}

// Buat Custom Leaflet DivIcon
function createPinIcon(variant) {
  const iconSvg =
    variant === 'kampus'
      ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`
      : `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`;

  const classMap = {
    kampus: 'gk-pin gk-pin-kampus',
    tersedia: 'gk-pin gk-pin-tersedia',
    penuh: 'gk-pin gk-pin-penuh',
  };

  return L.divIcon({
    className: 'gk-pin-wrapper',
    html: `<div class="${classMap[variant] || 'gk-pin gk-pin-tersedia'}">${iconSvg}</div>`,
    iconSize: variant === 'kampus' ? [40, 40] : [34, 34],
    iconAnchor: variant === 'kampus' ? [20, 40] : [17, 34],
    popupAnchor: [0, -34],
  });
}

// Inisialisasi Peta Leaflet
function initMap() {
  state.map = L.map('map', {
    center: [state.kampus.latitude, state.kampus.longitude],
    zoom: 15,
    scrollWheelZoom: true,
  });

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap contributors',
  }).addTo(state.map);

  state.markersLayer = L.layerGroup().addTo(state.map);
  renderCampusLayer(1000);
}

// Render Marker UBB & Lingkaran Radius
function renderCampusLayer(radiusMeters = 1000) {
  if (!state.map) return;

  if (state.campusMarker) {
    state.map.removeLayer(state.campusMarker);
  }
  if (state.radiusCircle) {
    state.map.removeLayer(state.radiusCircle);
  }

  const lat = Number(state.kampus.latitude);
  const lng = Number(state.kampus.longitude);

  state.radiusCircle = L.circle([lat, lng], {
    color: '#1d4ed8',
    fillColor: '#3b82f6',
    fillOpacity: 0.06,
    weight: 1.5,
    dashArray: '6, 6',
    radius: radiusMeters,
  }).addTo(state.map);

  state.campusMarker = L.marker([lat, lng], {
    icon: createPinIcon('kampus'),
    zIndexOffset: 1000,
  }).addTo(state.map);

  state.campusMarker.bindPopup(`
    <div class="p-3.5">
      <div class="text-xs font-semibold text-red-700 mb-1">Titik Pusat Kampus</div>
      <div class="font-display font-bold text-sm text-slate-900">${escapeHtml(
        state.kampus.nama_kampus
      )}</div>
      <div class="text-xs text-slate-600 mt-1">${escapeHtml(state.kampus.alamat)}</div>
      <div class="mt-2 pt-2 border-t border-slate-100 text-[11px] font-mono-num text-slate-500">
        ${lat.toFixed(6)}, ${lng.toFixed(6)}
      </div>
    </div>
  `);
}

// Gambar Garis Rute / Jarak Langsung ke UBB
function showDistanceRoute(kosId) {
  const kos = state.allKos.find((k) => Number(k.kos_id) === Number(kosId));
  if (!kos || !state.map) return;

  clearDistanceRoute();

  const kosCoords = [Number(kos.latitude), Number(kos.longitude)];
  const campusCoords = [Number(state.kampus.latitude), Number(state.kampus.longitude)];

  state.routePolyline = L.polyline([campusCoords, kosCoords], {
    color: '#b91c1c',
    weight: 3.5,
    opacity: 0.85,
    dashArray: '8, 6',
  }).addTo(state.map);

  state.map.fitBounds(state.routePolyline.getBounds(), {
    padding: [56, 56],
    maxZoom: 16,
  });

  const routeBanner = document.getElementById('route-banner');
  const routeTitle = document.getElementById('route-banner-title');
  const routeDetail = document.getElementById('route-banner-detail');
  const clearBtn = document.getElementById('btn-clear-route');

  routeTitle.textContent = `Garis Jarak: ${kos.nama_kos}`;
  routeDetail.textContent = `${Number(kos.jarak_km).toFixed(2)} km dari Kampus Terpadu UBB Balunijuk`;
  routeBanner.classList.remove('hidden');
  clearBtn.classList.remove('hidden');
}

function clearDistanceRoute() {
  if (state.routePolyline && state.map) {
    state.map.removeLayer(state.routePolyline);
    state.routePolyline = null;
  }
  document.getElementById('route-banner').classList.add('hidden');
  document.getElementById('btn-clear-route').classList.add('hidden');
}

// Render Marker Kos di Peta
function renderMapMarkers(kosList) {
  if (!state.markersLayer) return;
  state.markersLayer.clearLayers();
  state.markersById.clear();

  kosList.forEach((kos) => {
    const isTersedia = kos.status === 'Tersedia';
    const marker = L.marker([Number(kos.latitude), Number(kos.longitude)], {
      icon: createPinIcon(isTersedia ? 'tersedia' : 'penuh'),
    });

    const photoUrl = getKosPhoto(kos.kos_id);
    const waUrl = buildWhatsAppUrl(kos);
    const statusBadgeClass = isTersedia
      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
      : 'text-slate-600 bg-slate-100 border-slate-200';

    const popupHtml = `
      <div class="bg-white">
        <div class="h-32 w-full kos-img-fallback overflow-hidden relative">
          <img
            src="${escapeHtml(photoUrl)}"
            alt="${escapeHtml(kos.nama_kos)}"
            referrerpolicy="no-referrer"
            onerror="this.style.display='none'"
            class="w-full h-full object-cover"
          />
        </div>
        <div class="p-3.5">
          <div class="flex items-start justify-between gap-2">
            <h4 class="font-display font-bold text-sm text-slate-900 leading-snug">
              ${escapeHtml(kos.nama_kos)}
            </h4>
            <span class="px-2 py-0.5 text-[11px] font-semibold rounded border shrink-0 ${statusBadgeClass}">
              ${escapeHtml(kos.status)}
            </span>
          </div>
          <div class="mt-1.5 flex items-baseline justify-between">
            <span class="font-mono-num text-sm font-bold text-blue-700">
              ${formatRupiah(kos.harga_bulanan)}<span class="text-xs font-normal text-slate-500">/bln</span>
            </span>
            <span class="font-mono-num text-xs font-semibold text-slate-700">
              ${Number(kos.jarak_km).toFixed(2)} km dari UBB
            </span>
          </div>
          <div class="mt-2 text-xs text-slate-600">
            ${escapeHtml(kos.tipe_kamar)} &middot; KM ${escapeHtml(kos.kamar_mandi)} &middot; WiFi ${escapeHtml(
      kos.wifi
    )} &middot; Parkir ${escapeHtml(kos.parkir)}
          </div>
          <div class="mt-3 grid grid-cols-1 gap-2">
            <a
              href="${escapeHtml(waUrl)}"
              target="_blank"
              rel="noopener noreferrer"
              class="block w-full text-center py-2 px-3 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors"
            >
              Hubungi Pemilik (WhatsApp)
            </a>
            <button
              type="button"
              data-route-kos-id="${Number(kos.kos_id)}"
              class="btn-popup-route w-full py-1.5 px-3 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors"
            >
              Tampilkan Rute / Garis Jarak
            </button>
          </div>
        </div>
      </div>
    `;

    marker.bindPopup(popupHtml);
    marker.on('popupopen', () => {
      const popupEl = marker.getPopup().getElement();
      if (!popupEl) return;
      const routeBtn = popupEl.querySelector('.btn-popup-route');
      if (routeBtn) {
        routeBtn.addEventListener('click', () => {
          showDistanceRoute(kos.kos_id);
        });
      }
    });

    marker.addTo(state.markersLayer);
    state.markersById.set(Number(kos.kos_id), marker);
  });
}

// Render Daftar Kartu Kos
function renderKosCards(kosList) {
  const grid = document.getElementById('kos-grid');
  const emptyState = document.getElementById('empty-state');
  const summary = document.getElementById('result-summary');

  summary.textContent = `Menampilkan ${kosList.length} kos di sekitar Kampus Terpadu UBB Balunijuk`;

  if (kosList.length === 0) {
    grid.innerHTML = '';
    emptyState.classList.remove('hidden');
    return;
  }

  emptyState.classList.add('hidden');

  grid.innerHTML = kosList
    .map((kos) => {
      const isTersedia = kos.status === 'Tersedia';
      const isCompared = state.compareIds.includes(Number(kos.kos_id));
      const photoUrl = getKosPhoto(kos.kos_id);
      const waUrl = buildWhatsAppUrl(kos);

      return `
        <article class="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col hover:border-blue-300 transition-colors">
          <div class="h-44 w-full kos-img-fallback relative overflow-hidden">
            <img
              src="${escapeHtml(photoUrl)}"
              alt="${escapeHtml(kos.nama_kos)}"
              referrerpolicy="no-referrer"
              onerror="this.style.display='none'"
              class="w-full h-full object-cover"
            />
          </div>

          <div class="p-4 flex-1 flex flex-col">
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="font-medium text-slate-500">
                ${escapeHtml(kos.tipe_kamar)} &middot; KM ${escapeHtml(kos.kamar_mandi)}
              </span>
              <span class="font-semibold ${isTersedia ? 'text-emerald-700' : 'text-slate-500'}">
                ${escapeHtml(kos.status)}
              </span>
            </div>

            <h3 class="mt-1.5 font-display text-base font-bold text-slate-900 leading-snug">
              ${escapeHtml(kos.nama_kos)}
            </h3>

            <p class="mt-1 text-xs text-slate-500 line-clamp-1">
              ${escapeHtml(kos.alamat)}
            </p>

            <div class="mt-3 pt-3 border-t border-slate-100 flex items-baseline justify-between gap-2">
              <div>
                <span class="font-mono-num text-lg font-bold text-blue-700">
                  ${formatRupiah(kos.harga_bulanan)}
                </span>
                <span class="text-xs text-slate-500">/bulan</span>
              </div>
              <div class="font-mono-num text-xs font-semibold text-slate-700">
                ${Number(kos.jarak_km).toFixed(2)} km ke UBB
              </div>
            </div>

            <div class="mt-2.5 text-xs text-slate-600">
              WiFi ${escapeHtml(kos.wifi)} &middot; Parkir ${escapeHtml(kos.parkir)} &middot; Pemilik: ${escapeHtml(
        kos.nama_pemilik
      )}
            </div>

            <div class="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  data-focus-kos="${Number(kos.kos_id)}"
                  class="btn-lihat-peta px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  Lihat di Peta
                </button>
                <a
                  href="${escapeHtml(waUrl)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  WhatsApp
                </a>
              </div>

              <label class="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer select-none">
                <input
                  type="checkbox"
                  data-compare-id="${Number(kos.kos_id)}"
                  ${isCompared ? 'checked' : ''}
                  class="chk-compare w-4 h-4 text-blue-700 rounded border-slate-300 focus:ring-blue-600"
                />
                <span>Bandingkan</span>
              </label>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  // Bind "Lihat di Peta" buttons
  grid.querySelectorAll('.btn-lihat-peta').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-focus-kos'));
      focusKosOnMap(id);
    });
  });

  // Bind "Bandingkan" checkboxes
  grid.querySelectorAll('.chk-compare').forEach((chk) => {
    chk.addEventListener('change', () => {
      const id = Number(chk.getAttribute('data-compare-id'));
      toggleCompareSelection(id, chk);
    });
  });
}

// Zoom ke marker di peta & buka popup
function focusKosOnMap(kosId) {
  const marker = state.markersById.get(Number(kosId));
  if (!marker || !state.map) return;

  document.getElementById('peta-section').scrollIntoView({
    behavior: 'smooth',
    block: 'center',
  });

  state.map.setView(marker.getLatLng(), 16, { animate: true });
  setTimeout(() => {
    marker.openPopup();
  }, 250);
}

// Manajemen Pilihan Perbandingan (Maks 3 kos)
function toggleCompareSelection(kosId, checkboxEl) {
  const exists = state.compareIds.includes(kosId);
  if (exists) {
    state.compareIds = state.compareIds.filter((id) => id !== kosId);
  } else {
    if (state.compareIds.length >= 3) {
      checkboxEl.checked = false;
      const namesEl = document.getElementById('compare-names');
      namesEl.textContent = 'Maksimal 3 kos dapat dibandingkan sekaligus.';
      return;
    }
    state.compareIds.push(kosId);
  }
  updateCompareBar();
}

function updateCompareBar() {
  const bar = document.getElementById('compare-bar');
  const countEl = document.getElementById('compare-count');
  const namesEl = document.getElementById('compare-names');
  const openBtn = document.getElementById('btn-open-compare');

  if (state.compareIds.length < 2) {
    if (state.compareIds.length === 0) {
      bar.classList.add('hidden');
      return;
    }
    bar.classList.remove('hidden');
    countEl.textContent = String(state.compareIds.length);
    const chosen = state.allKos.find((k) => Number(k.kos_id) === state.compareIds[0]);
    namesEl.textContent = `${chosen ? chosen.nama_kos : '1 kos'} dipilih — pilih 1 kos lagi untuk membandingkan`;
    openBtn.disabled = true;
    openBtn.classList.add('opacity-50', 'cursor-not-allowed');
    return;
  }

  bar.classList.remove('hidden');
  countEl.textContent = String(state.compareIds.length);
  const selectedKos = state.compareIds
    .map((id) => state.allKos.find((k) => Number(k.kos_id) === id))
    .filter(Boolean);
  namesEl.textContent = selectedKos.map((k) => k.nama_kos).join(' vs ');
  openBtn.disabled = false;
  openBtn.classList.remove('opacity-50', 'cursor-not-allowed');
}

function openCompareModal() {
  if (state.compareIds.length < 2) return;
  const selected = state.compareIds
    .map((id) => state.allKos.find((k) => Number(k.kos_id) === id))
    .filter(Boolean);

  const tbody = document.getElementById('compare-table-body');
  const colWidth = selected.length === 2 ? 'w-1/3' : 'w-1/4';

  const rows = [
    {
      label: 'Hunian Kos',
      render: (k) => `
        <div class="font-display font-bold text-slate-900">${escapeHtml(k.nama_kos)}</div>
        <div class="text-xs text-slate-500 mt-0.5">${escapeHtml(k.alamat)}</div>
      `,
    },
    {
      label: 'Harga Bulanan',
      render: (k) =>
        `<span class="font-mono-num font-bold text-blue-700">${formatRupiah(
          k.harga_bulanan
        )}</span><span class="text-xs text-slate-500">/bln</span>`,
    },
    {
      label: 'Jarak ke Kampus UBB',
      render: (k) =>
        `<span class="font-mono-num font-semibold text-slate-900">${Number(
          k.jarak_km
        ).toFixed(2)} km</span>`,
    },
    {
      label: 'Tipe Kamar',
      render: (k) => escapeHtml(k.tipe_kamar),
    },
    {
      label: 'Kamar Mandi',
      render: (k) => `Kamar Mandi ${escapeHtml(k.kamar_mandi)}`,
    },
    {
      label: 'WiFi',
      render: (k) => escapeHtml(k.wifi),
    },
    {
      label: 'Parkir',
      render: (k) => escapeHtml(k.parkir),
    },
    {
      label: 'Status',
      render: (k) =>
        `<span class="font-semibold ${
          k.status === 'Tersedia' ? 'text-emerald-700' : 'text-slate-500'
        }">${escapeHtml(k.status)}</span>`,
    },
    {
      label: 'Kontak Pemilik',
      render: (k) => `
        <div class="text-xs text-slate-600 mb-1.5">${escapeHtml(k.nama_pemilik)}</div>
        <a
          href="${escapeHtml(buildWhatsAppUrl(k))}"
          target="_blank"
          rel="noopener noreferrer"
          class="inline-block px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
        >
          Hubungi WhatsApp
        </a>
      `,
    },
  ];

  tbody.innerHTML = rows
    .map(
      (row) => `
      <tr>
        <th class="py-3 pr-4 font-semibold text-xs text-slate-500 align-top whitespace-nowrap bg-slate-50/60 px-3 w-40">
          ${row.label}
        </th>
        ${selected
          .map(
            (k) => `
          <td class="py-3 px-4 align-top ${colWidth} text-slate-800">
            ${row.render(k)}
          </td>
        `
          )
          .join('')}
      </tr>
    `
    )
    .join('');

  document.getElementById('compare-modal').classList.remove('hidden');
}

// Update Statistik Header
function updateHeaderStats(allData) {
  const total = allData.length;
  const tersedia = allData.filter((k) => k.status === 'Tersedia').length;
  const distances = allData.map((k) => Number(k.jarak_km)).filter(Number.isFinite);
  const prices = allData.map((k) => Number(k.harga_bulanan)).filter(Number.isFinite);

  document.getElementById('stat-total').textContent = `${total} Kos`;
  document.getElementById('stat-tersedia').textContent = `${tersedia} Unit`;
  document.getElementById('stat-terdekat').textContent =
    distances.length > 0 ? `${Math.min(...distances).toFixed(2)} km` : '-';
  document.getElementById('stat-termurah').textContent =
    prices.length > 0 ? formatRupiah(Math.min(...prices)) : '-';
}

// Fetch Data Kos dengan Filter API
async function fetchFilteredKos() {
  const params = new URLSearchParams();

  const search = document.getElementById('filter-search').value.trim();
  const maxHarga = document.getElementById('filter-harga').value;
  const maxJarak = document.getElementById('filter-jarak').value;
  const kamarMandi = document.getElementById('filter-km').value;
  const wifi = document.getElementById('filter-wifi').value;
  const onlyTersedia = document.getElementById('filter-tersedia').checked;

  if (search) params.set('search', search);
  if (maxHarga) params.set('max_harga', maxHarga);
  if (maxJarak) params.set('max_jarak', maxJarak);
  if (state.activeTipe !== 'Semua') params.set('tipe_kamar', state.activeTipe);
  if (kamarMandi !== 'Semua') params.set('kamar_mandi', kamarMandi);
  if (wifi !== 'Semua') params.set('wifi', wifi);
  if (onlyTersedia) params.set('status', 'Tersedia');

  // Perbarui lingkaran radius pada peta sesuai filter jarak
  const radiusMeters = maxJarak ? Number(maxJarak) * 1000 : 1000;
  renderCampusLayer(radiusMeters);

  try {
    const res = await fetch(`/api/kos?${params.toString()}`);
    const json = await res.json();
    if (!json.success) throw new Error(json.message || 'Gagal memuat data');

    state.filteredKos = json.data;
    renderMapMarkers(state.filteredKos);
    renderKosCards(state.filteredKos);
  } catch (err) {
    console.error('Error fetchFilteredKos:', err);
    document.getElementById('result-summary').textContent =
      'Terjadi kendala saat mengambil data kos dari server.';
  }
}

// Reset Semua Filter
function resetFilters() {
  document.getElementById('filter-search').value = '';
  document.getElementById('filter-harga').value = '';
  document.getElementById('filter-jarak').value = '';
  document.getElementById('filter-km').value = 'Semua';
  document.getElementById('filter-wifi').value = 'Semua';
  document.getElementById('filter-tersedia').checked = false;
  state.activeTipe = 'Semua';

  document.querySelectorAll('.tipe-btn').forEach((btn) => {
    const isAll = btn.getAttribute('data-tipe') === 'Semua';
    btn.className = isAll
      ? 'tipe-btn px-3 py-1.5 text-xs font-semibold rounded-md bg-white text-blue-700 shadow-sm transition-colors whitespace-nowrap shrink-0'
      : 'tipe-btn px-3 py-1.5 text-xs font-medium rounded-md text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0';
  });

  clearDistanceRoute();
  fetchFilteredKos();
}

// Bootstrap Halaman Utama
async function initApp() {
  try {
    const kampusRes = await fetch('/api/kampus');
    const kampusJson = await kampusRes.json();
    if (kampusJson.success && kampusJson.data.length > 0) {
      state.kampus = kampusJson.data[0];
    }
  } catch (err) {
    console.warn('Menggunakan koordinat default UBB:', err);
  }

  initMap();

  try {
    const allRes = await fetch('/api/kos');
    const allJson = await allRes.json();
    if (allJson.success) {
      state.allKos = allJson.data;
      state.filteredKos = allJson.data;
      updateHeaderStats(state.allKos);
      renderMapMarkers(state.filteredKos);
      renderKosCards(state.filteredKos);
    }
  } catch (err) {
    console.error('Gagal memuat data awal kos:', err);
  }

  // Event Listeners Filter
  let searchTimer = null;
  document.getElementById('filter-search').addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(fetchFilteredKos, 220);
  });

  ['filter-harga', 'filter-jarak', 'filter-km', 'filter-wifi', 'filter-tersedia'].forEach(
    (id) => {
      document.getElementById(id).addEventListener('change', fetchFilteredKos);
    }
  );

  document.querySelectorAll('.tipe-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTipe = btn.getAttribute('data-tipe');
      document.querySelectorAll('.tipe-btn').forEach((b) => {
        const active = b === btn;
        b.className = active
          ? 'tipe-btn px-3 py-1.5 text-xs font-semibold rounded-md bg-white text-blue-700 shadow-sm transition-colors whitespace-nowrap shrink-0'
          : 'tipe-btn px-3 py-1.5 text-xs font-medium rounded-md text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0';
      });
      fetchFilteredKos();
    });
  });

  document.getElementById('btn-reset-filter').addEventListener('click', resetFilters);
  document.getElementById('btn-empty-reset').addEventListener('click', resetFilters);
  document.getElementById('btn-clear-route').addEventListener('click', clearDistanceRoute);

  // Compare Events
  document.getElementById('btn-clear-compare').addEventListener('click', () => {
    state.compareIds = [];
    document.querySelectorAll('.chk-compare').forEach((c) => {
      c.checked = false;
    });
    updateCompareBar();
  });

  document.getElementById('btn-open-compare').addEventListener('click', openCompareModal);
  document.getElementById('btn-close-compare').addEventListener('click', () => {
    document.getElementById('compare-modal').classList.add('hidden');
  });
  document.getElementById('compare-modal').addEventListener('click', (e) => {
    if (e.target.id === 'compare-modal') {
      document.getElementById('compare-modal').classList.add('hidden');
    }
  });
}

document.addEventListener('DOMContentLoaded', initApp);
