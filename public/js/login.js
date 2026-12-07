(() => {
  const form = document.getElementById('login-form');
  const message = document.getElementById('login-error');
  const notice = document.getElementById('login-success');
  const submit = document.getElementById('submit-login');
  const adminLogin = new URLSearchParams(window.location.search).get('role') === 'admin';

  if (adminLogin) {
    document.title = 'Login Admin — GeoKost';
    document.getElementById('login-context').textContent = 'Area Pengelola';
    document.getElementById('login-title').textContent = 'Login Admin';
    document.getElementById('login-description').textContent = 'Masuk dengan akun administrator untuk mengelola data kos.';
    document.getElementById('register-prompt').classList.add('hidden');
    document.getElementById('admin-login-link').classList.add('hidden');
    submit.textContent = 'Masuk sebagai Admin';
  }

  const redirectForRole = (role) => {
    window.location.replace(role === 'admin' ? '/admin.html' : '/');
  };

  if (new URLSearchParams(window.location.search).get('registered') === '1') {
    notice.textContent = 'Pendaftaran berhasil. Silakan masuk dengan akun baru Anda.';
    notice.classList.remove('hidden');
  }

  fetch('/api/auth/check')
    .then(async (response) => {
      if (!response.ok) return;
      const result = await response.json();
      if (result.success) {
        if (adminLogin && result.user.role !== 'admin') {
          message.textContent = 'Sesi aktif bukan akun admin. Masukkan kredensial administrator untuk melanjutkan.';
          message.classList.remove('hidden');
          return;
        }
        redirectForRole(result.user.role);
      }
    })
    .catch((error) => console.error('Gagal memeriksa sesi login:', error));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.classList.add('hidden');
    submit.disabled = true;
    submit.textContent = 'Memeriksa akun…';
    try {
      const response = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: document.getElementById('username').value.trim(),
          password: document.getElementById('password').value,
          required_role: adminLogin ? 'admin' : undefined,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Username atau password salah.');
      }
      window.location.replace(result.redirect_url || (result.user.role === 'admin' ? '/admin.html' : '/'));
    } catch (error) {
      message.textContent = error.message || 'Login gagal. Silakan coba kembali.';
      message.classList.remove('hidden');
      document.getElementById('password').value = '';
      document.getElementById('password').focus();
    } finally {
      submit.disabled = false;
      submit.textContent = adminLogin ? 'Masuk sebagai Admin' : 'Masuk ke GeoKost';
    }
  });
})();
