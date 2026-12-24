import { useState } from 'react';
import { Lock } from 'lucide-react';

const TOKEN_KEY = 'smartcoffee_staff_token';
const USER_KEY = 'smartcoffee_staff_user';

export function getStaffToken() {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function getStaffAuthHeaders() {
  const token = getStaffToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function clearStaffAuth() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  } catch {
    // ігноруємо
  }
}

function readSavedUser() {
  try {
    const raw = sessionStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function hasRequiredRole(user, roleKey) {
  if (!user || !user.role) return false;
  if (!roleKey) return true;
  const normalizedRole = roleKey.toLowerCase();
  if (normalizedRole.includes('admin')) {
    return user.role === 'admin';
  }
  if (normalizedRole.includes('barista')) {
    return user.role === 'barista' || user.role === 'admin';
  }
  return user.role === roleKey || user.role === 'admin';
}

export default function StaffGate({ roleKey, title, children }) {
  const defaultUsername = roleKey?.toLowerCase().includes('admin') ? 'admin' : 'barista';
  const [username, setUsername] = useState(defaultUsername);
  const [pinInput, setPinInput] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [unlocked, setUnlocked] = useState(() => {
    const token = getStaffToken();
    const user = readSavedUser();
    return Boolean(token) && hasRequiredRole(user, roleKey);
  });

  if (unlocked) return children;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.trim(),
          password: pinInput.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token || !data.user) {
        throw new Error(data.message || 'Невірний логін або PIN-код');
      }

      if (!hasRequiredRole(data.user, roleKey)) {
        throw new Error('Недостатньо прав для цього екрана');
      }

      try {
        sessionStorage.setItem(TOKEN_KEY, data.token);
        sessionStorage.setItem(USER_KEY, JSON.stringify(data.user));
      } catch {
        // ігноруємо
      }

      setUnlocked(true);
    } catch (err) {
      setError(err.message || 'Помилка авторизації');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 flex items-center justify-center p-4 font-sans">
      <form
        onSubmit={handleSubmit}
        className="bg-stone-900 border border-stone-800 rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center gap-2 text-amber-400 font-black text-lg">
          <Lock className="w-5 h-5" />
          <span>{title}</span>
        </div>
        <p className="text-xs text-stone-400">
          Увійдіть з обліковим записом персоналу для доступу до екрана.
        </p>
        <input
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="Логін (barista / admin)"
          className="w-full px-4 py-3 rounded-xl bg-stone-950 border border-stone-800 text-sm focus:outline-none focus:border-amber-500"
          required
        />
        <input
          type="password"
          value={pinInput}
          onChange={(e) => setPinInput(e.target.value)}
          placeholder="PIN-код або пароль"
          className="w-full px-4 py-3 rounded-xl bg-stone-950 border border-stone-800 text-sm focus:outline-none focus:border-amber-500"
          required
        />
        {error && <p className="text-xs text-rose-400 font-bold">{error}</p>}
        <button
          type="submit"
          disabled={loading}
          className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-stone-950 font-black py-3 rounded-xl text-sm cursor-pointer"
        >
          {loading ? 'Перевірка...' : 'Увійти'}
        </button>
      </form>
    </div>
  );
}
