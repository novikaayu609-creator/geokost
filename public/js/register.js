(() => {
  const form = document.getElementById('register-form');
  const message = document.getElementById('register-error');
  const submit = document.getElementById('submit-register');

  fetch('/api/auth/check')
    .then(async (response) => {
      if (!response.ok) return;
      const result = await response.json();
      if (result.success) {
        window.location.replace(result.user.role === 'admin' ? '/admin.html' : '/');
      }
    })
    .catch((error) => console.error('Gagal memeriksa sesi pendaftaran:', error));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.classList.add('hidden');
    submit.disabled = true;
    submit.textContent = 'Membuat akun…';
    try {
      const response = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama_lengkap: document.getElementById('register-name').value.trim(),
          username: document.getElementById('register-username').value.trim(),
          password: document.getElementById('register-password').value,
          password_confirm: document.getElementById('register-confirm-password').value,
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        throw new Error(result.message || 'Pendaftaran gagal. Silakan coba kembali.');
      }
      window.location.replace('/login.html?registered=1');
    } catch (error) {
      message.textContent = error.message || 'Pendaftaran gagal. Silakan coba kembali.';
      message.classList.remove('hidden');
      document.getElementById('register-password').value = '';
      document.getElementById('register-confirm-password').value = '';
      document.getElementById('register-password').focus();
    } finally {
      submit.disabled = false;
      submit.textContent = 'Daftar sebagai Mahasiswa';
    }
  });
})();
