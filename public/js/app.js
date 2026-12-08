// GeoKost Frontend Logic: Peta Interaktif, Filter, Jarak Spasial, Compare, WhatsApp

const KOS_IMAGES = [
  '/images/kos-melati-unsplash.jpg',
  '/images/kos-wisma-unsplash.jpg',
  '/images/kos-pondok-unsplash.jpg',
  '/src/assets/images/kos_modern_exterior_1796142775512.jpg',
  '/src/assets/images/kos_courtyard_building_1796142776287.jpg',
  '/src/assets/images/kos_bedroom_interior_1796142774472.jpg',
];
const WHATSAPP_CONTACT = '6287794283649';

const DEFAULT_UBB = {
  nama_kampus: 'Universitas Bangka Belitung (Kampus Terpadu Balunijuk)',
  alamat: 'Jl. Raya Balunijuk, Merawang, Kab. Bangka',
  latitude: -2.073611,
  longitude: 106.077222,
};

const state = {
  kampus: DEFAULT_UBB,
  allKos: [],
  apiKos: [],
  filteredKos: [],
  compareIds: [],
  activeTipe: 'Semua',
  map: null,
  markersLayer: null,
  markersById: new Map(),
  radiusCircle: null,
  routePolyline: null,
  zonesLayer: null,
  poiLayer: null,
  typeChart: null,
  zoneChart: null,
  currentDetailKos: null,
  routeRequestId: 0,
  favoriteIds: new Set(),
  user: null,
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

function formatRating(kos) {
  const average = Number(kos.rating_avg) || 0;
  const count = Number(kos.rating_count) || 0;
  const stars = Math.round(average);
  return count ? `${'★'.repeat(stars)}${'☆'.repeat(5 - stars)} ${average.toFixed(1)} (${count})` : '☆☆☆☆☆ Belum ada ulasan';
}

function calculateSphereDistanceKm(lat1, lon1, lat2, lon2) {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const value =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6370.986 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function formatMinutes(minutes) {
  const safeMinutes = Math.max(1, Math.round(minutes));
  if (safeMinutes < 60) return `~${safeMinutes} menit`;
  const hours = Math.floor(safeMinutes / 60);
  const remainder = safeMinutes % 60;
  return remainder ? `~${hours} jam ${remainder} menit` : `~${hours} jam`;
}

// Utility: Pilih foto lokal berdasarkan kos_id
function getKosPhoto(kosId) {
  const index = Math.abs((Number(kosId) || 1) - 1) % KOS_IMAGES.length;
  return KOS_IMAGES[index];
}

// Utility: Buat URL WhatsApp aman
function buildWhatsAppUrl(kos) {
  const text = `Halo, saya ingin melihat ${kos.nama_kos} yang saya pilih di GeoKost. Boleh dibantu untuk jadwal kunjungan? Harga: Rp ${Number(
    kos.harga_bulanan
  ).toLocaleString('id-ID')}/bulan. Lokasi: ${kos.alamat}.`;
  return `https://wa.me/${WHATSAPP_CONTACT}?text=${encodeURIComponent(text)}`;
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
  state.zonesLayer = L.layerGroup().addTo(state.map);
  state.poiLayer = L.layerGroup();
  renderZones();
  renderPois();
  L.control.layers(null, {
    'Zonasi Area Kos': state.zonesLayer,
    'Fasilitas Mahasiswa': state.poiLayer,
  }, { collapsed: true }).addTo(state.map);
  renderCampusLayer(null);
}

// Render Marker UBB & Lingkaran Radius
function renderCampusLayer(radiusMeters = null) {
  if (!state.map) return;

  if (state.campusMarker) {
    state.map.removeLayer(state.campusMarker);
  }
  if (state.radiusCircle) {
    state.map.removeLayer(state.radiusCircle);
  }

  const lat = Number(state.kampus.latitude);
  const lng = Number(state.kampus.longitude);

  if (radiusMeters) {
    state.radiusCircle = L.circle([lat, lng], {
      color: '#1d4ed8',
      fillColor: '#3b82f6',
      fillOpacity: 0.1,
      weight: 2,
      radius: radiusMeters,
    }).addTo(state.map);
  }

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

function renderZones() {
  const zones = [
    {
      name: 'Zona Ring 1 (Gerbang Utama Balunijuk)',
      color: '#2563eb',
      points: [[-2.0698, 106.0748], [-2.0692, 106.0798], [-2.0754, 106.0803], [-2.0762, 106.0753]],
    },
    {
      name: 'Zona Gang Melati & Damai',
      color: '#059669',
      points: [[-2.0658, 106.0710], [-2.0650, 106.0760], [-2.0710, 106.0772], [-2.0720, 106.0720]],
    },
    {
      name: 'Zona Dusun Balunijuk Lama / Merawang',
      color: '#d97706',
      points: [[-2.0808, 106.0660], [-2.0800, 106.0710], [-2.0875, 106.0720], [-2.0885, 106.0670]],
    },
  ];
  zones.forEach((zone) => {
    L.polygon(zone.points, {
      color: zone.color,
      fillColor: zone.color,
      fillOpacity: 0.12,
      weight: 2,
    }).bindPopup(`<strong>${escapeHtml(zone.name)}</strong><br><span class="text-xs">Batas zonasi bersifat indikatif.</span>`)
      .addTo(state.zonesLayer);
  });
}

function renderPois() {
  const places = [
    { name: 'Warung Makan / Kantin Balunijuk', type: 'Kuliner', icon: '🍜', point: [-2.0725, 106.0790] },
    { name: 'Laundry Area Balunijuk', type: 'Laundry', icon: '🧺', point: [-2.0760, 106.0802] },
    { name: 'Minimarket Area Kampus', type: 'Minimarket', icon: '🛒', point: [-2.0707, 106.0744] },
    { name: 'Masjid Area Balunijuk', type: 'Masjid', icon: '☪', point: [-2.0780, 106.0728] },
    { name: 'Fotokopi / ATK Area Kampus', type: 'Fotokopi & ATK', icon: '📚', point: [-2.0742, 106.0760] },
  ];
  places.forEach((place) => {
    const icon = L.divIcon({
      className: 'gk-poi-wrapper',
      html: `<span class="gk-poi-icon" aria-hidden="true">${place.icon}</span>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
    L.marker(place.point, { icon })
      .bindPopup(`<strong>${escapeHtml(place.name)}</strong><br><span class="text-xs">${escapeHtml(place.type)} · titik perkiraan area Balunijuk</span>`)
      .addTo(state.poiLayer);
  });
}

// OSRM public server provides driving routes; travel times use indicative average speeds.
async function showDistanceRoute(kosId) {
  const kos = state.allKos.find((k) => Number(k.kos_id) === Number(kosId));
  if (!kos || !state.map) return;

  clearDistanceRoute();
  const requestId = ++state.routeRequestId;
  const routeBanner = document.getElementById('route-banner');
  const routeTitle = document.getElementById('route-banner-title');
  const routeDetail = document.getElementById('route-banner-detail');
  const clearBtn = document.getElementById('btn-clear-route');

  routeTitle.textContent = `Mencari rute jalan: ${kos.nama_kos}`;
  routeDetail.textContent = 'Menghubungkan ke layanan rute OpenStreetMap…';
  routeBanner.classList.remove('hidden');
  clearBtn.classList.remove('hidden');
  try {
    const origin = `${Number(kos.longitude)},${Number(kos.latitude)}`;
    const destination = `${Number(state.kampus.longitude)},${Number(state.kampus.latitude)}`;
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${origin};${destination}?overview=full&geometries=geojson&steps=false`
    );
    if (!response.ok) throw new Error(`Layanan rute merespons HTTP ${response.status}.`);
    const result = await response.json();
    if (result.code !== 'Ok' || !result.routes || !result.routes.length) {
      throw new Error('Rute jalan tidak ditemukan untuk lokasi ini.');
    }
    if (requestId !== state.routeRequestId) return;

    const route = result.routes[0];
    state.routePolyline = L.geoJSON(route.geometry, {
      style: { color: '#b91c1c', weight: 5, opacity: 0.9 },
    }).addTo(state.map);
    state.map.fitBounds(state.routePolyline.getBounds(), { padding: [56, 56], maxZoom: 16 });
    const distanceKm = route.distance / 1000;
    const motorcycle = formatMinutes((distanceKm / 25) * 60);
    const walking = formatMinutes((distanceKm / 4.5) * 60);
    routeTitle.textContent = `Rute jalan ke UBB: ${kos.nama_kos}`;
    routeDetail.textContent = `${distanceKm.toFixed(2)} km · Motor ${motorcycle} · Jalan kaki ${walking} (estimasi)`;
  } catch (error) {
    if (requestId !== state.routeRequestId) return;
    console.error('Gagal mengambil rute OSRM:', error);
    routeTitle.textContent = 'Rute jalan tidak tersedia';
    routeDetail.textContent = `${error.message} Periksa koneksi internet lalu coba lagi.`;
  }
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
          <div class="mt-1 text-xs font-semibold text-amber-600">${escapeHtml(formatRating(kos))}</div>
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
              Jadwalkan Kunjungan via WhatsApp
            </a>
            <button
              type="button"
              data-route-kos-id="${Number(kos.kos_id)}"
              class="btn-popup-route w-full py-1.5 px-3 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors"
            >
              Lihat Rute ke UBB
            </button>
          </div>
        </div>
      </div>
    `;

    marker.bindPopup(popupHtml);
    marker.on('click', () => showDistanceRoute(kos.kos_id));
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
  document.getElementById('filter-result-count').textContent = `Menampilkan ${kosList.length} kos`;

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
      const isFavorite = state.favoriteIds.has(Number(kos.kos_id));
      const ratingAverage = Number(kos.rating_avg) || 0;
      const ratingCount = Number(kos.rating_count) || 0;
      const ratingStars = Math.round(ratingAverage);
      const latestReviewComment = String(kos.latest_review_comment || '').trim();
      const latestReviewName = String(kos.latest_review_name || '').trim();
      const hasReviewPreview = Object.prototype.hasOwnProperty.call(kos, 'latest_review_comment');
      const reviewPreviewError = Boolean(kos.latest_review_error);
      const categoryClass = {
        Putra: 'gk-type-putra',
        Putri: 'gk-type-putri',
        Campur: 'gk-type-campur',
      }[kos.tipe_kamar] || 'gk-type-campur';

      return `
        <article class="kos-card bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col hover:border-blue-300 transition-all duration-300">
          <div class="kos-card-media h-44 w-full kos-img-fallback relative overflow-hidden">
            <img
              src="${escapeHtml(photoUrl)}"
              alt="${escapeHtml(kos.nama_kos)}"
              referrerpolicy="no-referrer"
              onerror="this.style.display='none'"
              class="w-full h-full object-cover"
            />
            <div class="kos-img-overlay" aria-hidden="true"></div>
            <span class="gk-type-badge ${categoryClass}">${escapeHtml(kos.tipe_kamar)}</span>
          </div>

          <div class="kos-card-content p-4 flex-1 flex flex-col">
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="font-medium text-slate-500">
                ${escapeHtml(kos.tipe_kamar)} &middot; KM ${escapeHtml(kos.kamar_mandi)}
              </span>
              <span class="gk-status-badge font-semibold ${isTersedia ? 'text-emerald-700' : 'text-slate-500'}">
                ${escapeHtml(kos.status)}
              </span>
            </div>

            <div class="mt-1.5 flex items-start justify-between gap-2">
              <h3 class="font-display text-base font-bold text-slate-900 leading-snug">${escapeHtml(kos.nama_kos)}</h3>
              <button type="button" data-favorite-id="${Number(kos.kos_id)}" aria-pressed="${isFavorite}" aria-label="${isFavorite ? 'Hapus dari' : 'Tambah ke'} favorit" class="btn-favorite shrink-0 rounded-md px-2 text-xl leading-none ${isFavorite ? 'text-rose-600' : 'text-slate-400 hover:text-rose-500'}">${isFavorite ? '♥' : '♡'}</button>
            </div>
            <div class="gk-card-review">
              <div class="gk-card-rating" aria-label="${escapeHtml(formatRating(kos))}">
                <span class="gk-card-rating-stars" aria-hidden="true">${'★'.repeat(ratingStars)}${'☆'.repeat(5 - ratingStars)}</span>
                <strong>${ratingCount ? ratingAverage.toFixed(1) : 'Belum ada rating'}</strong>
                ${ratingCount ? `<span class="gk-card-review-count">(${ratingCount} ulasan)</span>` : ''}
              </div>
              <button
                type="button"
                data-detail-id="${Number(kos.kos_id)}"
                aria-label="Baca dan tulis ulasan untuk ${escapeHtml(kos.nama_kos)}"
                class="btn-open-detail"
              >
                Baca &amp; tulis ulasan
              </button>
            </div>
            <div class="gk-review-preview">
              ${
                latestReviewComment
                  ? `<p>&ldquo;${escapeHtml(latestReviewComment)}&rdquo;</p><span>Ulasan dari ${escapeHtml(latestReviewName || 'Penghuni')}</span>`
                  : reviewPreviewError
                    ? '<p>Cuplikan ulasan tidak dapat dimuat. Buka detail untuk mencoba lagi.</p>'
                    : hasReviewPreview
                      ? '<p>Belum ada ulasan. Jadilah yang pertama berbagi pengalaman.</p>'
                      : '<p>Memuat cuplikan ulasan...</p>'
              }
            </div>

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
              <div class="gk-distance-pill font-mono-num text-xs font-semibold text-slate-700">
                <span aria-hidden="true">📍</span> ${Number(kos.jarak_km).toFixed(2)} km dari UBB
              </div>
            </div>

            <div class="mt-2.5 text-xs text-slate-600">
              WiFi ${escapeHtml(kos.wifi)} &middot; Parkir ${escapeHtml(kos.parkir)} &middot; Pemilik: ${escapeHtml(
        kos.nama_pemilik
      )}
            </div>

            <div class="gk-card-actions mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <div class="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-focus-kos="${Number(kos.kos_id)}"
                  class="btn-lihat-peta px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors whitespace-nowrap"
                >
                  Lihat Peta
                </button>
                <button type="button" data-route-card="${Number(kos.kos_id)}" class="btn-route-card px-2.5 py-1.5 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg whitespace-nowrap">Rute ke UBB</button>
                <a
                  href="${escapeHtml(waUrl)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
                >
                  Jadwalkan Kunjungan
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

  grid.querySelectorAll('.btn-route-card').forEach((btn) => {
    btn.addEventListener('click', () => showDistanceRoute(Number(btn.getAttribute('data-route-card'))));
  });

  grid.querySelectorAll('.btn-open-detail').forEach((btn) => {
    btn.addEventListener('click', () => openKosDetail(Number(btn.getAttribute('data-detail-id'))));
  });

  grid.querySelectorAll('.btn-favorite').forEach((btn) => {
    btn.addEventListener('click', () => {
      void toggleFavorite(Number(btn.getAttribute('data-favorite-id')));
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

async function loadFavorites() {
  const response = await fetch('/api/favorit');
  const result = await response.json();
  if (!response.ok || !result.success) {
    throw new Error(result.message || 'Gagal memuat favorit.');
  }
  state.favoriteIds = new Set(result.data.map(Number).filter(Number.isInteger));
}

async function toggleFavorite(kosId) {
  if (state.user?.role !== 'mahasiswa') {
    if (!state.user) {
      window.location.assign('/login.html');
    } else {
      window.alert('Fitur favorit hanya tersedia untuk akun mahasiswa.');
    }
    return;
  }

  try {
    const response = await fetch('/api/favorit/toggle', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kos_id: kosId }),
    });
    const result = await response.json();
    if (!response.ok || !result.success) {
      throw new Error(result.message || 'Gagal memperbarui favorit.');
    }
    state.favoriteIds = new Set(result.data.map(Number).filter(Number.isInteger));
    applyClientFilters();
  } catch (error) {
    console.error('Favorit tidak dapat diperbarui:', error);
    window.alert(error.message || 'Favorit tidak dapat diperbarui.');
  }
}

function renderAuthActions() {
  const actions = document.getElementById('nav-auth-actions');
  const favoritesControl = document.getElementById('filter-favorites-control');
  const footerAdminLink = document.getElementById('footer-admin-link');
  const firstName = state.user?.nama_lengkap?.trim().split(/\s+/)[0] || '';

  if (state.user?.role === 'mahasiswa') {
    actions.innerHTML = `
      <span class="inline max-w-[54px] truncate text-[10px] font-semibold text-slate-600 sm:max-w-28 sm:text-xs">Halo, ${escapeHtml(firstName)}</span>
      <button id="btn-nav-logout" type="button" class="inline-flex items-center px-2 py-2 text-xs font-semibold text-red-700 border border-red-200 rounded-xl hover:bg-red-50 transition-colors sm:px-3 sm:text-sm">Logout</button>`;
    footerAdminLink.classList.add('hidden');
    favoritesControl.classList.remove('hidden');
  } else if (state.user?.role === 'admin') {
    actions.innerHTML = `
      <a href="/admin.html" class="inline-flex items-center px-2 py-2 text-[10px] font-semibold text-blue-700 border border-blue-200 rounded-xl hover:bg-blue-50 transition-colors whitespace-nowrap sm:px-3 sm:text-sm">Dashboard Admin</a>
      <button id="btn-nav-logout" type="button" class="inline-flex items-center px-2 py-2 text-xs font-semibold text-red-700 border border-red-200 rounded-xl hover:bg-red-50 transition-colors sm:px-3 sm:text-sm">Logout</button>`;
    footerAdminLink.classList.remove('hidden');
    favoritesControl.classList.add('hidden');
    document.getElementById('filter-favorites').checked = false;
  } else {
    actions.innerHTML = `
      <a href="/login.html" class="inline-flex items-center px-3 py-2 text-sm font-semibold text-blue-700 border border-blue-200 rounded-xl hover:bg-blue-50 transition-colors">Masuk</a>
      <a href="/register.html" class="inline-flex items-center px-3 py-2 text-sm font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 transition-colors">Daftar</a>`;
    footerAdminLink.classList.add('hidden');
    favoritesControl.classList.add('hidden');
    document.getElementById('filter-favorites').checked = false;
  }

  const logoutButton = document.getElementById('btn-nav-logout');
  if (logoutButton) {
    logoutButton.addEventListener('click', async () => {
      logoutButton.disabled = true;
      try {
        const response = await fetch('/api/logout', { method: 'POST' });
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error(result.message || 'Gagal logout.');
        }
        window.location.reload();
      } catch (error) {
        logoutButton.disabled = false;
        console.error('Logout gagal:', error);
        window.alert(error.message || 'Gagal logout.');
      }
    });
  }
}

async function initializeAuth() {
  const response = await fetch('/api/auth/check');
  if (response.status === 401) {
    state.user = null;
    renderAuthActions();
    return;
  }
  const result = await response.json();
  if (!response.ok || !result.success) {
    throw new Error(result.message || 'Gagal memeriksa sesi akun.');
  }
  state.user = result.user;
  renderAuthActions();
  if (state.user.role === 'mahasiswa') await loadFavorites();
}

function applyClientFilters(rows = state.apiKos) {
  const radiusKm = Number(document.getElementById('filter-jarak').value);
  const onlyFavorites = document.getElementById('filter-favorites').checked;
  const sortBy = document.getElementById('filter-sort').value;
  let visible = rows.filter((kos) => {
    if (radiusKm) {
      const straightDistance = calculateSphereDistanceKm(
        Number(kos.latitude),
        Number(kos.longitude),
        Number(state.kampus.latitude),
        Number(state.kampus.longitude)
      );
      if (straightDistance > radiusKm) return false;
    }
    return !onlyFavorites || state.favoriteIds.has(Number(kos.kos_id));
  });

  const sorters = {
    distance: (a, b) => Number(a.jarak_km) - Number(b.jarak_km),
    'price-asc': (a, b) => Number(a.harga_bulanan) - Number(b.harga_bulanan),
    'price-desc': (a, b) => Number(b.harga_bulanan) - Number(a.harga_bulanan),
    rating: (a, b) => Number(b.rating_avg) - Number(a.rating_avg) || Number(b.rating_count) - Number(a.rating_count),
  };
  visible = [...visible].sort(sorters[sortBy] || sorters.distance);
  state.filteredKos = visible;
  renderMapMarkers(visible);
  renderKosCards(visible);
}

function setReviewMessage(text, isError = false) {
  const element = document.getElementById('review-message');
  element.textContent = text;
  element.className = `text-xs ${isError ? 'text-red-700' : 'text-emerald-700'}`;
}

function updateSplitBill(kos) {
  const occupants = Number(document.getElementById('split-occupants').value) || 1;
  const monthly = Number(kos.harga_bulanan);
  const periods = [
    { label: '1 bulan', months: 1 },
    { label: '6 bulan / 1 semester', months: 6 },
    { label: '1 tahun', months: 12 },
  ];
  document.getElementById('split-bill-results').innerHTML = periods.map(({ label, months }) => {
    const total = monthly * months;
    const perPerson = occupants === 2 ? `<span class="block text-xs text-blue-700">Patungan: ${formatRupiah(total / 2)} / orang</span>` : '';
    return `<div class="flex items-start justify-between gap-3 border-b border-slate-100 pb-2"><span class="text-slate-600">${label}</span><span class="text-right font-semibold text-slate-900">${formatRupiah(total)}${perPerson}</span></div>`;
  }).join('');
}

function renderReviews(reviews, summary) {
  const reviewList = document.getElementById('review-list');
  const average = Number(summary.rating_avg) || 0;
  const count = Number(summary.rating_count) || 0;
  document.getElementById('review-summary').textContent = count
    ? `${'★'.repeat(Math.round(average))}${'☆'.repeat(5 - Math.round(average))} ${average.toFixed(1)} dari 5 · ${count} ulasan`
    : 'Belum ada ulasan untuk kos ini.';
  if (!reviews.length) {
    reviewList.innerHTML = '<p class="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">Jadilah penghuni pertama yang memberikan ulasan.</p>';
    return;
  }
  reviewList.innerHTML = reviews.map((review) => {
    const date = new Date(review.created_at);
    const dateLabel = Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString('id-ID', { dateStyle: 'medium' });
    return `<article class="rounded-lg border border-slate-200 p-3"><div class="flex items-center justify-between gap-2"><strong class="text-sm text-slate-900">${escapeHtml(review.nama_pengulas)}</strong><span class="text-xs text-slate-500">${escapeHtml(dateLabel)}</span></div><div class="mt-1 text-sm text-amber-500" aria-label="Rating ${Number(review.rating)} dari 5">${'★'.repeat(Number(review.rating))}${'☆'.repeat(5 - Number(review.rating))}</div><p class="mt-1 whitespace-pre-wrap text-xs leading-relaxed text-slate-600">${escapeHtml(review.komentar)}</p></article>`;
  }).join('');
}

async function fetchKosReviews(kosId) {
  const response = await fetch(`/api/kos/${kosId}/ulasan`);
  const result = await response.json();
  if (!response.ok || !result.success) throw new Error(result.message || 'Gagal memuat ulasan.');
  return result;
}

function updateLatestReviewPreview(kosId, preview) {
  const update = (kos) => Number(kos.kos_id) === kosId ? { ...kos, ...preview } : kos;
  state.allKos = state.allKos.map(update);
  state.apiKos = state.apiKos.map(update);
}

async function loadReviewPreviews(kosList) {
  const missingPreviews = kosList.filter(
    (kos) => !Object.prototype.hasOwnProperty.call(kos, 'latest_review_comment')
  );
  if (!missingPreviews.length) return;

  await Promise.all(missingPreviews.map(async (kos) => {
    const kosId = Number(kos.kos_id);
    try {
      const result = await fetchKosReviews(kosId);
      const latestReview = result.data[0];
      updateLatestReviewPreview(kosId, {
        latest_review_name: latestReview?.nama_pengulas || '',
        latest_review_rating: latestReview?.rating || 0,
        latest_review_comment: latestReview?.komentar || '',
        latest_review_error: false,
      });
    } catch (error) {
      console.error(`Gagal memuat cuplikan ulasan kos ${kosId}:`, error);
      updateLatestReviewPreview(kosId, {
        latest_review_name: '',
        latest_review_rating: 0,
        latest_review_comment: '',
        latest_review_error: true,
      });
    }
  }));
  applyClientFilters();
}

async function openKosDetail(kosId) {
  const kos = state.allKos.find((item) => Number(item.kos_id) === kosId);
  if (!kos) return;
  state.currentDetailKos = kos;
  document.getElementById('detail-title').textContent = kos.nama_kos;
  document.getElementById('detail-address').textContent = kos.alamat || 'Alamat belum tersedia';
  document.getElementById('detail-summary').innerHTML = `
    <div class="text-lg font-bold text-blue-800">${formatRupiah(kos.harga_bulanan)}<span class="text-xs font-normal text-slate-500"> / bulan</span></div>
    <p class="mt-2 text-xs text-slate-600">${escapeHtml(kos.tipe_kamar)} · KM ${escapeHtml(kos.kamar_mandi)} · WiFi ${escapeHtml(kos.wifi)} · Parkir ${escapeHtml(kos.parkir)}</p>
    <p class="mt-1 text-xs text-slate-600">${Number(kos.jarak_km).toFixed(2)} km jarak lurus ke UBB · Status ${escapeHtml(kos.status)}</p>`;
  updateSplitBill(kos);
  document.getElementById('review-list').innerHTML = '<p class="text-xs text-slate-500">Memuat ulasan…</p>';
  document.getElementById('review-message').classList.add('hidden');
  const reviewName = document.getElementById('review-name');
  if (state.user?.role === 'mahasiswa') {
    reviewName.value = state.user.nama_lengkap;
    reviewName.readOnly = true;
  } else {
    reviewName.value = '';
    reviewName.readOnly = false;
  }
  document.getElementById('detail-modal').classList.remove('hidden');
  try {
    const result = await fetchKosReviews(kosId);
    renderReviews(result.data, result.summary);
  } catch (error) {
    console.error('Gagal memuat ulasan kos:', error);
    document.getElementById('review-list').innerHTML = `<p class="text-xs text-red-700">${escapeHtml(error.message)}</p>`;
  }
}

function closeKosDetail() {
  document.getElementById('detail-modal').classList.add('hidden');
  state.currentDetailKos = null;
}

async function submitReview(event) {
  event.preventDefault();
  if (!state.currentDetailKos) return;
  const kosId = Number(state.currentDetailKos.kos_id);
  const button = document.getElementById('btn-submit-review');
  button.disabled = true;
  setReviewMessage('Mengirim ulasan…');
  try {
    const response = await fetch(`/api/kos/${kosId}/ulasan`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nama_pengulas: document.getElementById('review-name').value.trim(),
        rating: Number(document.getElementById('review-rating').value),
        komentar: document.getElementById('review-comment').value.trim(),
      }),
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.message || 'Gagal mengirim ulasan.');
    document.getElementById('review-comment').value = '';
    const reviewsResult = await fetchKosReviews(kosId);
    renderReviews(reviewsResult.data, reviewsResult.summary);
    state.allKos = state.allKos.map((kos) => Number(kos.kos_id) === kosId
      ? {
          ...kos,
          ...reviewsResult.summary,
          latest_review_name: reviewsResult.data[0]?.nama_pengulas || '',
          latest_review_rating: reviewsResult.data[0]?.rating || 0,
          latest_review_comment: reviewsResult.data[0]?.komentar || '',
        }
      : kos);
    state.apiKos = state.apiKos.map((kos) => Number(kos.kos_id) === kosId
      ? {
          ...kos,
          ...reviewsResult.summary,
          latest_review_name: reviewsResult.data[0]?.nama_pengulas || '',
          latest_review_rating: reviewsResult.data[0]?.rating || 0,
          latest_review_comment: reviewsResult.data[0]?.komentar || '',
        }
      : kos);
    state.currentDetailKos = state.allKos.find((kos) => Number(kos.kos_id) === kosId);
    applyClientFilters();
    setReviewMessage('Ulasan berhasil dikirim.');
  } catch (error) {
    setReviewMessage(error.message, true);
  } finally {
    button.disabled = false;
  }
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
      label: 'Rating Penghuni',
      render: (k) => `<span class="font-semibold text-amber-600">${escapeHtml(formatRating(k))}</span>`,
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
          Jadwalkan Kunjungan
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

function getKosZone(kos) {
  const address = String(kos.alamat || '').toLowerCase();
  const distance = Number(kos.jarak_km);
  if (address.includes('gang melati') || address.includes('gang. damai')) return 'Gang Melati & Damai';
  if (address.includes('dusun balunijuk lama') || distance > 1.4) return 'Dusun Lama / Merawang';
  if (distance <= 0.6) return 'Ring 1 UBB';
  return 'Gang Melati & Damai';
}

function updateAnalytics(allData) {
  const types = ['Putra', 'Putri', 'Campur'];
  const typeCounts = types.map((type) => allData.filter((kos) => kos.tipe_kamar === type).length);
  const zoneNames = ['Ring 1 UBB', 'Gang Melati & Damai', 'Dusun Lama / Merawang'];
  const zoneAverages = zoneNames.map((zone) => {
    const matches = allData.filter((kos) => getKosZone(kos) === zone);
    return matches.length
      ? matches.reduce((total, kos) => total + Number(kos.harga_bulanan), 0) / matches.length
      : 0;
  });

  if (typeof Chart === 'undefined') {
    document.getElementById('chart-types').insertAdjacentHTML('afterend', '<p class="text-xs text-slate-500">Grafik tidak tersedia karena pustaka Chart.js gagal dimuat.</p>');
    document.getElementById('chart-zones').insertAdjacentHTML('afterend', '<p class="text-xs text-slate-500">Grafik tidak tersedia karena pustaka Chart.js gagal dimuat.</p>');
    return;
  }
  if (state.typeChart) state.typeChart.destroy();
  if (state.zoneChart) state.zoneChart.destroy();
  state.typeChart = new Chart(document.getElementById('chart-types'), {
    type: 'doughnut',
    data: {
      labels: types,
      datasets: [{ data: typeCounts, backgroundColor: ['#2563eb', '#db2777', '#059669'], borderWidth: 2 }],
    },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: 'bottom' } } },
  });
  state.zoneChart = new Chart(document.getElementById('chart-zones'), {
    type: 'bar',
    data: {
      labels: zoneNames,
      datasets: [{
        label: 'Rata-rata harga / bulan',
        data: zoneAverages,
        backgroundColor: ['#2563eb', '#059669', '#d97706'],
        borderRadius: 6,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: (context) => formatRupiah(context.parsed.y) } },
      },
      scales: { y: { beginAtZero: true, ticks: { callback: (value) => `Rp ${Number(value).toLocaleString('id-ID')}` } } },
    },
  });
}

function setTheme(isDark) {
  document.body.classList.toggle('dark-mode', isDark);
  const button = document.getElementById('btn-theme-toggle');
  button.setAttribute('aria-pressed', String(isDark));
  button.setAttribute('aria-label', isDark ? 'Aktifkan mode terang' : 'Aktifkan mode gelap');
  document.getElementById('theme-icon').textContent = isDark ? '☀' : '☾';
  document.getElementById('theme-label').textContent = isDark ? 'Mode terang' : 'Mode gelap';
  try {
    localStorage.setItem('geokost:dark-mode', String(isDark));
  } catch (error) {
    console.error('Preferensi tema tidak dapat disimpan:', error);
  }
}

function updateAdditionalFilterCount() {
  const activeCount = ['filter-km', 'filter-wifi', 'filter-parkir'].filter(
    (id) => document.getElementById(id).value !== 'Semua'
  ).length;
  const badge = document.getElementById('filter-more-count');
  badge.textContent = String(activeCount);
  badge.hidden = activeCount === 0;
}

// Fetch Data Kos dengan Filter API
async function fetchFilteredKos() {
  const params = new URLSearchParams();

  const search = document.getElementById('filter-search').value.trim();
  const maxHarga = document.getElementById('filter-harga').value;
  const maxJarak = document.getElementById('filter-jarak').value;
  const kamarMandi = document.getElementById('filter-km').value;
  const wifi = document.getElementById('filter-wifi').value;
  const parkir = document.getElementById('filter-parkir').value;
  const onlyTersedia = document.getElementById('filter-tersedia').checked;

  if (search) params.set('search', search);
  if (maxHarga) params.set('max_harga', maxHarga);
  if (maxJarak) params.set('max_jarak', maxJarak);
  if (state.activeTipe !== 'Semua') params.set('tipe_kamar', state.activeTipe);
  if (kamarMandi !== 'Semua') params.set('kamar_mandi', kamarMandi);
  if (wifi !== 'Semua') params.set('wifi', wifi);
  if (parkir !== 'Semua') params.set('parkir', parkir);
  if (onlyTersedia) params.set('status', 'Tersedia');

  // Perbarui lingkaran radius pada peta sesuai filter jarak
  const radiusMeters = maxJarak ? Number(maxJarak) * 1000 : null;
  renderCampusLayer(radiusMeters);

  try {
    const res = await fetch(`/api/kos?${params.toString()}`);
    const json = await res.json();
    if (!json.success) throw new Error(json.message || 'Gagal memuat data');

    state.apiKos = json.data.map((kos) => {
      const cachedKos = state.allKos.find((item) => Number(item.kos_id) === Number(kos.kos_id));
      if (!cachedKos || !Object.prototype.hasOwnProperty.call(cachedKos, 'latest_review_comment')) {
        return kos;
      }
      return {
        ...kos,
        latest_review_name: cachedKos.latest_review_name,
        latest_review_rating: cachedKos.latest_review_rating,
        latest_review_comment: cachedKos.latest_review_comment,
        latest_review_error: cachedKos.latest_review_error,
      };
    });
    applyClientFilters();
  } catch (err) {
    console.error('Error fetchFilteredKos:', err);
    document.getElementById('result-summary').textContent =
      'Terjadi kendala saat mengambil data kos dari server.';
    document.getElementById('filter-result-count').textContent = 'Data kos belum tersedia';
  }
}

// Reset Semua Filter
function resetFilters() {
  document.getElementById('filter-search').value = '';
  document.getElementById('filter-harga').value = '';
  document.getElementById('filter-jarak').value = '';
  document.getElementById('filter-km').value = 'Semua';
  document.getElementById('filter-wifi').value = 'Semua';
  document.getElementById('filter-parkir').value = 'Semua';
  document.getElementById('filter-favorites').checked = false;
  document.getElementById('filter-sort').value = 'distance';
  document.getElementById('filter-tersedia').checked = false;
  state.activeTipe = 'Semua';
  updateAdditionalFilterCount();
  document.getElementById('filter-more-details').open = false;

  document.querySelectorAll('.tipe-btn').forEach((btn) => {
    const isAll = btn.getAttribute('data-tipe') === 'Semua';
    btn.setAttribute('aria-pressed', String(isAll));
  });

  clearDistanceRoute();
  fetchFilteredKos();
}

// Bootstrap Halaman Utama
async function initApp() {
  renderAuthActions();
  try {
    await initializeAuth();
  } catch (error) {
    console.error('Gagal memeriksa sesi atau memuat favorit:', error);
  }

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
      updateHeaderStats(state.allKos);
      updateAnalytics(state.allKos);
      state.apiKos = allJson.data;
      applyClientFilters();
      loadReviewPreviews(state.allKos);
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

  ['filter-harga', 'filter-jarak', 'filter-km', 'filter-wifi', 'filter-parkir', 'filter-tersedia'].forEach(
    (id) => {
      document.getElementById(id).addEventListener('change', fetchFilteredKos);
    }
  );
  ['filter-km', 'filter-wifi', 'filter-parkir'].forEach((id) => {
    document.getElementById(id).addEventListener('change', updateAdditionalFilterCount);
  });
  updateAdditionalFilterCount();
  document.getElementById('filter-favorites').addEventListener('change', applyClientFilters);
  document.getElementById('filter-sort').addEventListener('change', applyClientFilters);
  document.getElementById('btn-theme-toggle').addEventListener('click', () => {
    setTheme(!document.body.classList.contains('dark-mode'));
  });
  try {
    setTheme(localStorage.getItem('geokost:dark-mode') === 'true');
  } catch (error) {
    console.warn('Preferensi mode gelap tidak dapat dibaca:', error);
  }
  document.getElementById('split-occupants').addEventListener('change', () => {
    if (state.currentDetailKos) updateSplitBill(state.currentDetailKos);
  });
  document.getElementById('review-form').addEventListener('submit', submitReview);
  document.getElementById('btn-close-detail').addEventListener('click', closeKosDetail);
  document.getElementById('detail-modal').addEventListener('click', (event) => {
    if (event.target.id === 'detail-modal') closeKosDetail();
  });

  document.querySelectorAll('.tipe-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.activeTipe = btn.getAttribute('data-tipe');
      document.querySelectorAll('.tipe-btn').forEach((b) => {
        b.setAttribute('aria-pressed', String(b === btn));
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
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      closeKosDetail();
      document.getElementById('compare-modal').classList.add('hidden');
    }
  });
  document.getElementById('compare-modal').addEventListener('click', (e) => {
    if (e.target.id === 'compare-modal') {
      document.getElementById('compare-modal').classList.add('hidden');
    }
  });
}

document.addEventListener('DOMContentLoaded', initApp);
