const BASE = import.meta.env.VITE_API_URL || 'http://localhost:8080';

function getToken() {
  return localStorage.getItem('token');
}

async function request(method, path, body, isFormData = false) {
  const token = getToken();
  const headers = {};
  if (token) headers['Authorization'] = `Bearer ${token}`;
  if (body && !isFormData) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: isFormData ? body : body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw Object.assign(new Error(err.message || 'Request failed'), { status: res.status, data: err });
  }

  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

const get  = (path)        => request('GET',    path);
const post = (path, body)  => request('POST',   path, body);
const put  = (path, body)  => request('PUT',    path, body);
const patch= (path, body)  => request('PATCH',  path, body);
const del  = (path)        => request('DELETE', path);

// ── Auth ──────────────────────────────────────────────────────────────────────
export const auth = {
  tailorSignup: (data)  => post('/api/auth/tailor/signup',   data),
  customerSignup:(data) => post('/api/auth/customer/signup', data),
  login:        (data)  => post('/api/auth/login',           data),
  changePassword:(data) => post('/api/auth/change-password', data),
  me:           ()      => get('/api/me'),
  updateProfile:(data)  => post('/api/me/profile',           data),
};

// ── Marketplace — Tailor discovery ────────────────────────────────────────────
export const tailors = {
  list:    (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return get(`/api/tailors${q ? `?${q}` : ''}`);
  },
  profile: (id)  => get(`/api/tailors/${id}`),
  qrUrl:   (id)  => `${BASE}/api/tailors/${id}/qr`,
  gallery: (id)  => get(`/api/tailors/${id}/gallery`),
  reviews: (id)  => get(`/api/tailors/${id}/reviews`),
  postReview: (id, data) => post(`/api/tailors/${id}/reviews`, data),
};

// ── My Tailors (watchlist) ────────────────────────────────────────────────────
export const myTailors = {
  list:   ()   => get('/api/my-tailors'),
  save:   (id) => post(`/api/my-tailors/${id}`),
  remove: (id) => del(`/api/my-tailors/${id}`),
};

// ── Gallery ───────────────────────────────────────────────────────────────────
export const gallery = {
  mine:   (category) => get(`/api/gallery${category ? `?category=${category}` : ''}`),
  global: ()         => get('/api/global-gallery'),
  upload: (formData) => request('POST', '/api/gallery', formData, true),
  delete: (id)       => del(`/api/gallery/${id}`),
};

// ── Orders ────────────────────────────────────────────────────────────────────
export const orders = {
  list:         ()                => get('/api/orders'),
  get:          (id)              => get(`/api/orders/${id}`),
  create:       (data)            => post('/api/orders', data),
  onboard:      (data)            => post('/api/orders/onboard', data),
  updateStatus: (id, data)        => patch(`/api/orders/${id}/status`, data),
  progress:     (id)              => get(`/api/orders/${id}/progress`),
  addProgress:  (id, data)        => post(`/api/orders/${id}/progress`, data),
  // Price negotiation
  setPrice:     (id, price)       => post(`/api/orders/${id}/set-price`,    { price }),
  acceptPrice:  (id)              => post(`/api/orders/${id}/accept-price`),
  rejectPrice:  (id)              => post(`/api/orders/${id}/reject-price`),
  // Cash clearance
  clearCash:    (id)              => post(`/api/orders/${id}/clear-cash`),
};

// ── Messages ──────────────────────────────────────────────────────────────────
export const messages = {
  list:  (orderId)        => get(`/api/orders/${orderId}/messages`),
  send:  (orderId, body)  => post(`/api/orders/${orderId}/messages`, { body }),
  sendVoice: (orderId, formData) =>
    request('POST', `/api/orders/${orderId}/messages/voice`, formData, true),
};

// ── Notifications ─────────────────────────────────────────────────────────────
export const notifications = {
  list:    ()   => get('/api/notifications'),
  markRead:(id) => patch(`/api/notifications/${id}/read`),
};

// ── Payments ──────────────────────────────────────────────────────────────────
export const payments = {
  list:       (orderId) => get(`/api/orders/${orderId}/payments`),
  initialize: (orderId) => post(`/api/orders/${orderId}/payments/initialize`),
  verify:     (orderId, reference) => post(`/api/orders/${orderId}/payments/verify`, { reference }),
  report:     (months = 12) => get(`/api/payments/report?months=${months}`),
  pubkey:     () => get('/api/payments/pubkey'),
};

// ── Tailor ────────────────────────────────────────────────────────────────────
export const tailor = {
  analytics:  ()   => get('/api/tailor/analytics'),
  hideProfile:()   => post('/api/tailor/privacy/hide'),
  showProfile:()   => post('/api/tailor/privacy/show'),
  deactivate: ()   => post('/api/tailor/privacy/deactivate'),
};

// ── Admin ─────────────────────────────────────────────────────────────────────
export const admin = {
  users:           (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return get(`/api/admin/users${q ? `?${q}` : ''}`);
  },
  getUser:         (id)  => get(`/api/admin/users/${id}`),
  deleteUser:      (id)  => del(`/api/admin/users/${id}`),
  activateUser:    (id)  => patch(`/api/admin/users/${id}/activate`),
  deactivateUser:  (id)  => patch(`/api/admin/users/${id}/deactivate`),
  deleteGallery:   (id)  => del(`/api/admin/gallery/${id}`),
  deleteReview:    (id)  => del(`/api/admin/reviews/${id}`),
};

// ── Customers ─────────────────────────────────────────────────────────────────
export const customers = {
  list:             ()           => get('/api/customers'),
  get:              (id)         => get(`/api/customers/${id}`),
  getMeasurements:  (id)         => get(`/api/customers/${id}/measurements`),
  updateMeasurements:(id, data)  => put(`/api/customers/${id}/measurements`, data),
  myMeasurements:   ()           => get('/api/me/measurements'),
  updateMyMeasurements:(data)    => put('/api/me/measurements', data),
};
