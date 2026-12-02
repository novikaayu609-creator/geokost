// GeoKost Admin Logic: CRUD Form, Peta Mini Coordinate Picker, Tabel Manajemen

const DEFAULT_UBB = {
  nama_kampus: 'Universitas Bangka Belitung (Kampus Terpadu Balunijuk)',
  latitude: -2.073611,
  longitude: 106.077222,
};

const adminState = {
  kampus: DEFAULT_UBB,
  kosList: [],
  pemilikList: [],
  pemilikMode: 'existing', // 'existing' | 'new'
  deleteTargetId: null,
  map: null,
  pickerMarker: null,
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatRupiah(amount) {
  const num = Number(amount) || 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(num);
}

function showToast(message, isError = false) {
  const banner = document.getElementById('toast-banner');
  const msgEl = document.getElementById('toast-message');
  msgEl.textContent = message;
  banner.className = isError
    ? 'mb-5 px-4 py-3 rounded-lg border text-sm font-medium flex items-center justify-between gap-3 bg-red-50 border-red-200 text-red-800'
    : 'mb-5 px-4 py-3 rounded-lg border text-sm font-medium flex items-center justify-between gap-3 bg-emerald-50 border-emerald-200 text-emerald-800';
  banner.classList.remove('hidden');
}

function hideToast() {
  document.getElementById('toast-banner').classList.add('hidden');
}

function createPinIcon(variant) {
  const svg =
    variant === 'kampus'
      ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2"><path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c3 3 9 3 12 0v-5"/></svg>`
      : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>`;

  return L.divIcon({
    className: 'gk-pin-wrapper',
    html: `<div class="gk-pin ${variant === 'kampus' ? 'gk-pin-kampus' : 'gk-pin-picker'}">${svg}</div>`,
    iconSize: variant === 'kampus' ? [40, 40] : [34, 34],
    iconAnchor: variant === 'kampus' ? [20, 40] : [17, 34],
  });
}

// Inisialisasi Peta Mini Picker
function initAdminMap() {
  const startLat = Number(adminState.kampus.latitude);
  const startLng = Number(adminState.kampus.longitude);

  adminState.map = L.map('admin-map', {
    center: [startLat, startLng],
    zoom: 15,
  });

  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  }).addTo(adminState.map);

  // Marker Kampus Referensi
  L.marker([startLat, startLng], {
    icon: createPinIcon('kampus'),
    interactive: true,
  })
    .addTo(adminState.map)
    .bindTooltip('Kampus Terpadu UBB Balunijuk', { direction: 'top' });

  // Marker Picker Kos (Draggable)
  adminState.pickerMarker = L.marker([startLat, startLng], {
    icon: createPinIcon('picker'),
    draggable: true,
  }).addTo(adminState.map);

  adminState.pickerMarker.on('dragend', () => {
    const pos = adminState.pickerMarker.getLatLng();
    setCoordinateInputs(pos.lat, pos.lng);
  });

  adminState.map.on('click', (e) => {
    setCoordinateInputs(e.latlng.lat, e.latlng.lng);
    adminState.pickerMarker.setLatLng(e.latlng);
  });
}

function setCoordinateInputs(lat, lng) {
  document.getElementById('input-lat').value = Number(lat).toFixed(8);
  document.getElementById('input-lng').value = Number(lng).toFixed(8);
}

function syncMapFromInputs() {
  const lat = Number(document.getElementById('input-lat').value);
  const lng = Number(document.getElementById('input-lng').value);
  if (Number.isFinite(lat) && Number.isFinite(lng) && adminState.pickerMarker && adminState.map) {
    adminState.pickerMarker.setLatLng([lat, lng]);
    adminState.map.panTo([lat, lng]);
  }
}

// Toggle Mode Pemilik (Terdaftar vs Baru)
function setPemilikMode(mode) {
  adminState.pemilikMode = mode;
  const btnExisting = document.getElementById('mode-pemilik-existing');
  const btnNew = document.getElementById('mode-pemilik-new');
  const boxExisting = document.getElementById('existing-pemilik-box');
  const boxNew = document.getElementById('new-pemilik-box');

  if (mode === 'existing') {
    btnExisting.className = 'px-2.5 py-1 text-xs font-semibold rounded bg-white text-blue-700 shadow-sm';
    btnNew.className = 'px-2.5 py-1 text-xs font-medium rounded text-slate-600 hover:text-slate-900';
    boxExisting.classList.remove('hidden');
    boxNew.classList.add('hidden');
  } else {
    btnNew.className = 'px-2.5 py-1 text-xs font-semibold rounded bg-white text-blue-700 shadow-sm';
    btnExisting.className = 'px-2.5 py-1 text-xs font-medium rounded text-slate-600 hover:text-slate-900';
    boxNew.classList.remove('hidden');
    boxExisting.classList.add('hidden');
  }
}

async function loadPemilikOptions() {
  try {
    const res = await fetch('/api/pemilik');
    const json = await res.json();
    if (!json.success) return;
    adminState.pemilikList = json.data;

    const select = document.getElementById('input-pemilik-id');
    if (json.data.length === 0) {
      select.innerHTML = '<option value="">Belum ada pemilik — pilih Pemilik Baru</option>';
      return;
    }

    select.innerHTML = json.data
      .map(
        (p) =>
          `<option value="${Number(p.pemilik_id)}">${escapeHtml(p.nama_pemilik)} (${escapeHtml(
            p.nomor_telepon
          )})</option>`
      )
      .join('');
  } catch (err) {
    console.error('Gagal memuat pemilik:', err);
  }
}

async function loadAdminKosTable() {
  try {
    const res = await fetch('/api/kos');
    const json = await res.json();
    if (!json.success) throw new Error(json.message);

    adminState.kosList = json.data;
    updateAdminStats();
    renderAdminTable();
  } catch (err) {
    console.error('Gagal memuat data kos:', err);
    showToast('Gagal memuat daftar kos dari server.', true);
  }
}

function updateAdminStats() {
  const total = adminState.kosList.length;
  const tersedia = adminState.kosList.filter((k) => k.status === 'Tersedia').length;
  const penuh = total - tersedia;

  document.getElementById('admin-total').textContent = total;
  document.getElementById('admin-tersedia').textContent = tersedia;
  document.getElementById('admin-penuh').textContent = penuh;
}

function renderAdminTable() {
  const tbody = document.getElementById('admin-table-body');
  const query = document.getElementById('admin-search').value.trim().toLowerCase();

  const filtered = adminState.kosList.filter((k) => {
    if (!query) return true;
    return (
      k.nama_kos.toLowerCase().includes(query) ||
      k.alamat.toLowerCase().includes(query) ||
      k.nama_pemilik.toLowerCase().includes(query)
    );
  });

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" class="py-8 text-center text-xs text-slate-500">
          Tidak ada data kos yang cocok.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered
    .map((kos) => {
      const isTersedia = kos.status === 'Tersedia';
      const badgeCls = isTersedia
        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
        : 'bg-slate-100 text-slate-600 border-slate-200';

      return `
        <tr class="hover:bg-slate-50/80 transition-colors">
          <td class="py-3 px-4 align-top">
            <div class="font-semibold text-slate-900">${escapeHtml(kos.nama_kos)}</div>
            <div class="text-xs text-slate-500 mt-0.5">${escapeHtml(kos.alamat)}</div>
            <div class="text-[11px] text-slate-500 mt-1">
              ${escapeHtml(kos.tipe_kamar)} &middot; KM ${escapeHtml(kos.kamar_mandi)} &middot; Pemilik: ${escapeHtml(
        kos.nama_pemilik
      )}
            </div>
          </td>
          <td class="py-3 px-3 text-right align-top font-mono-num text-xs font-semibold text-slate-900 whitespace-nowrap">
            ${formatRupiah(kos.harga_bulanan)}
          </td>
          <td class="py-3 px-3 text-right align-top font-mono-num text-xs text-slate-700 whitespace-nowrap">
            ${Number(kos.jarak_km).toFixed(2)} km
          </td>
          <td class="py-3 px-3 align-top">
            <button
              type="button"
              data-toggle-status="${Number(kos.kos_id)}"
              data-current-status="${escapeHtml(kos.status)}"
              title="Klik untuk ubah status ketersediaan"
              class="btn-toggle-status px-2.5 py-1 text-xs font-semibold rounded border transition-colors whitespace-nowrap ${badgeCls} hover:opacity-85"
            >
              ${escapeHtml(kos.status)}
            </button>
          </td>
          <td class="py-3 px-4 text-right align-top whitespace-nowrap">
            <div class="inline-flex items-center gap-1.5">
              <button
                type="button"
                data-edit-id="${Number(kos.kos_id)}"
                class="btn-edit-kos px-2.5 py-1 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md transition-colors"
              >
                Edit
              </button>
              <button
                type="button"
                data-delete-id="${Number(kos.kos_id)}"
                data-delete-name="${escapeHtml(kos.nama_kos)}"
                class="btn-delete-kos px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md transition-colors"
              >
                Hapus
              </button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');

  // Quick Status Toggle
  tbody.querySelectorAll('.btn-toggle-status').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number(btn.getAttribute('data-toggle-status'));
      const current = btn.getAttribute('data-current-status');
      const nextStatus = current === 'Tersedia' ? 'Penuh' : 'Tersedia';
      await quickToggleStatus(id, nextStatus);
    });
  });

  // Edit Action
  tbody.querySelectorAll('.btn-edit-kos').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-edit-id'));
      startEditKos(id);
    });
  });

  // Delete Action
  tbody.querySelectorAll('.btn-delete-kos').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number(btn.getAttribute('data-delete-id'));
      const name = btn.getAttribute('data-delete-name');
      openDeleteModal(id, name);
    });
  });
}

async function quickToggleStatus(kosId, nextStatus) {
  try {
    const res = await fetch(`/api/kos/${kosId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    const json = await res.json();
    if (!json.success) throw new Error(json.message);

    showToast(json.message);
    await loadAdminKosTable();
  } catch (err) {
    showToast(err.message || 'Gagal mengubah status.', true);
  }
}

function startEditKos(kosId) {
  const kos = adminState.kosList.find((k) => Number(k.kos_id) === Number(kosId));
  if (!kos) return;

  document.getElementById('edit-kos-id').value = kos.kos_id;
  document.getElementById('form-title').textContent = `Edit Data Kos #${kos.kos_id}`;
  document.getElementById('btn-submit-kos').textContent = 'Perbarui Data Kos';
  document.getElementById('btn-cancel-edit').classList.remove('hidden');

  setPemilikMode('existing');
  document.getElementById('input-pemilik-id').value = kos.pemilik_id;
  document.getElementById('input-nama-kos').value = kos.nama_kos;
  document.getElementById('input-harga').value = kos.harga_bulanan;
  document.getElementById('input-tipe').value = kos.tipe_kamar;
  document.getElementById('input-km').value = kos.kamar_mandi;
  document.getElementById('input-wifi').value = kos.wifi;
  document.getElementById('input-parkir').value = kos.parkir;
  document.getElementById('input-status').value = kos.status;
  document.getElementById('input-alamat').value = kos.alamat;

  setCoordinateInputs(kos.latitude, kos.longitude);
  syncMapFromInputs();

  document.getElementById('form-kos-panel').scrollIntoView({ behavior: 'smooth' });
}

function resetFormToCreate() {
  document.getElementById('edit-kos-id').value = '';
  document.getElementById('form-title').textContent = 'Tambah Kos Baru';
  document.getElementById('btn-submit-kos').textContent = 'Simpan Data Kos';
  document.getElementById('btn-cancel-edit').classList.add('hidden');
  document.getElementById('kos-form').reset();
  setPemilikMode('existing');

  setCoordinateInputs(adminState.kampus.latitude, adminState.kampus.longitude);
  syncMapFromInputs();
}

async function handleFormSubmit(e) {
  e.preventDefault();
  hideToast();

  const editId = document.getElementById('edit-kos-id').value;
  const payload = {
    nama_kos: document.getElementById('input-nama-kos').value.trim(),
    harga_bulanan: Number(document.getElementById('input-harga').value),
    tipe_kamar: document.getElementById('input-tipe').value,
    kamar_mandi: document.getElementById('input-km').value,
    wifi: document.getElementById('input-wifi').value,
    parkir: document.getElementById('input-parkir').value,
    status: document.getElementById('input-status').value,
    alamat: document.getElementById('input-alamat').value.trim(),
    latitude: Number(document.getElementById('input-lat').value),
    longitude: Number(document.getElementById('input-lng').value),
  };

  if (adminState.pemilikMode === 'existing') {
    payload.pemilik_id = Number(document.getElementById('input-pemilik-id').value);
  } else {
    payload.nama_pemilik = document.getElementById('input-nama-pemilik').value.trim();
    payload.nomor_telepon = document.getElementById('input-nomor-telepon').value.trim();
  }

  const url = editId ? `/api/kos/${editId}` : '/api/kos';
  const method = editId ? 'PUT' : 'POST';

  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    if (!json.success) {
      throw new Error(json.message || 'Validasi gagal.');
    }

    showToast(json.message);
    resetFormToCreate();
    await loadPemilikOptions();
    await loadAdminKosTable();
  } catch (err) {
    showToast(err.message || 'Gagal menyimpan data kos.', true);
  }
}

function openDeleteModal(kosId, kosName) {
  adminState.deleteTargetId = kosId;
  document.getElementById(
    'delete-modal-desc'
  ).textContent = `Apakah Anda yakin ingin menghapus "${kosName}"? Data ini akan dihapus permanen dari sistem.`;
  document.getElementById('delete-modal').classList.remove('hidden');
}

function closeDeleteModal() {
  adminState.deleteTargetId = null;
  document.getElementById('delete-modal').classList.add('hidden');
}

async function confirmDeleteKos() {
  if (!adminState.deleteTargetId) return;
  const id = adminState.deleteTargetId;
  closeDeleteModal();

  try {
    const res = await fetch(`/api/kos/${id}`, { method: 'DELETE' });
    const json = await res.json();
    if (!json.success) throw new Error(json.message);

    showToast(json.message);
    if (document.getElementById('edit-kos-id').value === String(id)) {
      resetFormToCreate();
    }
    await loadAdminKosTable();
  } catch (err) {
    showToast(err.message || 'Gagal menghapus data kos.', true);
  }
}

async function initAdmin() {
  try {
    const kampusRes = await fetch('/api/kampus');
    const kampusJson = await kampusRes.json();
    if (kampusJson.success && kampusJson.data.length > 0) {
      adminState.kampus = kampusJson.data[0];
    }
  } catch (err) {
    console.warn('Menggunakan koordinat default UBB:', err);
  }

  initAdminMap();
  setCoordinateInputs(adminState.kampus.latitude, adminState.kampus.longitude);

  await loadPemilikOptions();
  await loadAdminKosTable();

  document.getElementById('mode-pemilik-existing').addEventListener('click', () => {
    setPemilikMode('existing');
  });
  document.getElementById('mode-pemilik-new').addEventListener('click', () => {
    setPemilikMode('new');
  });

  document.getElementById('btn-center-ubb').addEventListener('click', () => {
    setCoordinateInputs(adminState.kampus.latitude, adminState.kampus.longitude);
    syncMapFromInputs();
  });

  document.getElementById('input-lat').addEventListener('change', syncMapFromInputs);
  document.getElementById('input-lng').addEventListener('change', syncMapFromInputs);

  document.getElementById('kos-form').addEventListener('submit', handleFormSubmit);
  document.getElementById('btn-cancel-edit').addEventListener('click', resetFormToCreate);
  document.getElementById('admin-search').addEventListener('input', renderAdminTable);
  document.getElementById('toast-close').addEventListener('click', hideToast);

  document.getElementById('btn-cancel-delete').addEventListener('click', closeDeleteModal);
  document.getElementById('btn-confirm-delete').addEventListener('click', confirmDeleteKos);
  document.getElementById('btn-logout').addEventListener('click', async () => {
    const button = document.getElementById('btn-logout');
    button.disabled = true;
    try {
      const response = await fetch('/api/logout', { method: 'POST' });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Gagal logout.');
      }
      window.location.replace('/');
    } catch (error) {
      button.disabled = false;
      showToast(error.message || 'Gagal logout.', true);
    }
  });
  document.getElementById('delete-modal').addEventListener('click', (e) => {
    if (e.target.id === 'delete-modal') closeDeleteModal();
  });
}

document.addEventListener('DOMContentLoaded', initAdmin);
