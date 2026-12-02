(() => {
  const form = document.getElementById('login-form');
  const message = document.getElementById('login-error');
  const notice = document.getElementById('login-success');
  const submit = document.getElementById('submit-login');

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
      if (result.success) redirectForRole(result.user.role);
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
      submit.textContent = 'Masuk ke GeoKost';
    }
  });
})();
