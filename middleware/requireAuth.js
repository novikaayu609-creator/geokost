export function requireAuth(req, res, next) {
  if (req.session && req.session.user) return next();

  if (req.originalUrl.startsWith('/api/')) {
    return res.status(401).json({
      success: false,
      message: 'Sesi login diperlukan untuk melakukan tindakan ini.',
    });
  }
  return res.redirect('/login.html');
}

export function requireRole(role) {
  return (req, res, next) => {
    if (!req.session || !req.session.user) {
      if (req.originalUrl.startsWith('/api/')) {
        return res.status(401).json({
          success: false,
          message: 'Sesi login diperlukan untuk melakukan tindakan ini.',
        });
      }
      return res.redirect(role === 'admin' ? '/login.html?role=admin' : '/login.html');
    }

    if (req.session.user.role !== role) {
      if (req.originalUrl.startsWith('/api/')) {
        return res.status(403).json({
          success: false,
          message: 'Akun Anda tidak memiliki izin untuk tindakan ini.',
        });
      }
      return res.redirect('/');
    }

    return next();
  };
}
