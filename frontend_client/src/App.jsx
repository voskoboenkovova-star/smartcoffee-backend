import { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import {
  Clock, Plus, Minus, Trash2, X, User,
  ShoppingBag, CreditCard, Banknote, AlertCircle, CheckCircle2, Milk,
  Gift, Key, Check, ArrowLeft, Calendar, Timer
} from 'lucide-react';

const SOCKET_URL = 'http://localhost:5000';
const ORDERS_API_URL = `${SOCKET_URL}/api/v1/orders`;
const MENU_API_URL = `${SOCKET_URL}/api/v1/menu`;

const MILK_OPTIONS = [
  { id: 'regular', name: 'Звичайне', price: 0 },
  { id: 'oat', name: 'Вівсяне', price: 15 },
  { id: 'almond', name: 'Мигдалеве', price: 20 },
  { id: 'coconut', name: 'Кокосове', price: 20 },
  { id: 'lactoseFree', name: 'Безлактозне', price: 10 },
];

const MAIN_CATEGORIES = [
  {
    id: 'drinks',
    name: 'Напої',
    image: 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&q=80&w=800',
  },
  {
    id: 'dishes',
    name: 'Страви',
    image: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&q=80&w=800',
  },
];

const SUB_CATEGORIES = {
  drinks: [
    {
      id: 'hot_drinks',
      name: 'Гарячі напої',
      image: 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&q=80&w=800',
    },
    {
      id: 'cold_drinks',
      name: 'Холодні напої',
      image: 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&q=80&w=800',
    },
  ],
  dishes: [
    {
      id: 'desserts',
      name: 'Десерти',
      image: 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&q=80&w=800',
    },
    {
      id: 'lunches',
      name: 'Ланчі',
      image: 'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&q=80&w=800',
    },
  ],
};

const getDefaultScheduledValue = () => {
  const d = new Date(Date.now() + 30 * 60 * 1000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

export default function App() {
  const [currentScreen, setCurrentScreen] = useState('items');
  const [menuStep, setMenuStep] = useState(1);
  const [selectedMainCategory, setSelectedMainCategory] = useState(null);
  const [selectedSubCategory, setSelectedSubCategory] = useState(null);

  const [menuItems, setMenuItems] = useState([]);
  const [toast, setToast] = useState(null);
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [extendingOrderId, setExtendingOrderId] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const notifiedReadyIdsRef = useRef(new Set());

  const showToast = useCallback((type, text) => {
    setToast({ id: Date.now(), type, text });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const requestPushPermissionIfNeeded = async () => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        try {
          await Notification.requestPermission();
        } catch {
          // ігноруємо відмову
        }
      }
    }
  };

  const triggerBrowserNotification = useCallback((title, body) => {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      try {
        new Notification(title, { body });
      } catch {
        // fallback на Toast
      }
    }
  }, []);

  const fetchMenu = useCallback(async () => {
    try {
      const res = await axios.get(MENU_API_URL);
      const data = Array.isArray(res.data)
        ? res.data
        : res.data?.menu || res.data?.data || [];
      setMenuItems(Array.isArray(data) ? data : []);
    } catch {
      showToast('error', 'Не вдалося оновити меню з сервера');
    }
  }, [showToast]);

  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [userOrders, setUserOrders] = useState([]);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await axios.get(ORDERS_API_URL);
      const serverOrders = Array.isArray(res.data)
        ? res.data
        : res.data?.orders || res.data?.data || [];

      const list = Array.isArray(serverOrders) ? serverOrders : [];
      setUserOrders(list);

      list.forEach((ord) => {
        const key = String(ord._id || ord.id);
        const isReady = ord.status === 'ready' || ord.status === 'Готово';
        if (isReady && !notifiedReadyIdsRef.current.has(key)) {
          notifiedReadyIdsRef.current.add(key);
          triggerBrowserNotification(
            'SmartCoffee — Замовлення готове!',
            `Замовлення #${String(ord.id || key).slice(-4)} чекає на видачу.`
          );
          showToast('success', `Замовлення #${String(ord.id || key).slice(-4)} готове до видачі!`);
        }
      });
    } catch {
      showToast('error', 'Не вдалося завантажити список замовлень');
    }
  }, [showToast, triggerBrowserNotification]);

  useEffect(() => {
    let active = true;

    const loadInitial = async () => {
      if (!active) return;
      await Promise.all([fetchMenu(), fetchOrders()]);
    };

    loadInitial();

    const timer = setInterval(() => setNowMs(Date.now()), 1000);
    const pollingInterval = setInterval(() => {
      fetchOrders();
      fetchMenu();
    }, 5000);

    const socket = io(SOCKET_URL, { transports: ['polling'] });
    socket.on('order_status_changed', () => fetchOrders());
    socket.on('order_timer_extended', () => {
      fetchOrders();
      showToast('success', 'Таймер замовлення оновлено (+5 хв)');
    });
    socket.on('menu_updated', (updatedMenu) => {
      if (Array.isArray(updatedMenu)) setMenuItems(updatedMenu);
    });

    return () => {
      active = false;
      clearInterval(timer);
      clearInterval(pollingInterval);
      socket.disconnect();
    };
  }, [fetchMenu, fetchOrders, showToast]);

  const [passwordForm, setPasswordForm] = useState({ oldPassword: '', newPassword: '', confirmPassword: '' });
  const [passwordMsg, setPasswordMsg] = useState({ type: '', text: '' });

  const [cart, setCart] = useState([]);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [selectedItemForModal, setSelectedItemForModal] = useState(null);
  const [modalSize, setModalSize] = useState('small');
  const [selectedMilk, setSelectedMilk] = useState(MILK_OPTIONS[0]);
  const [modalQuantity, setModalQuantity] = useState(1);

  const [isCheckoutModalOpen, setIsCheckoutModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('card');
  const [orderType, setOrderType] = useState('now');
  const [scheduledFor, setScheduledFor] = useState(getDefaultScheduledValue);
  const [orderComment, setOrderComment] = useState('');
  const [orderSuccess, setOrderSuccess] = useState(false);
  const [lastOrderNumber, setLastOrderNumber] = useState('');

  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authForm, setAuthForm] = useState({ name: '', password: '' });

  const handleSelectMainCategory = (catId) => {
    setSelectedMainCategory(catId);
    setMenuStep(2);
  };

  const handleSelectSubCategory = (subId) => {
    setSelectedSubCategory(subId);
    setMenuStep(3);
  };

  const handleGoBackMenu = () => {
    if (menuStep === 3) {
      setSelectedSubCategory(null);
      setMenuStep(2);
    } else if (menuStep === 2) {
      setSelectedMainCategory(null);
      setMenuStep(1);
    }
  };

  const resetMenuToHome = () => {
    setCurrentScreen('items');
    setMenuStep(1);
    setSelectedMainCategory(null);
    setSelectedSubCategory(null);
  };

  const isOrderBelongsToUser = (order, user) => {
    if (!order || !user) return false;
    const userId = user._id || user.id;
    const orderUserId = order.userId || order.user?._id || order.user?.id || order.user;
    if (userId && orderUserId && String(userId) === String(orderUserId)) return true;

    const orderUserName = order.userName || order.customerName || order.user?.name || order.name;
    if (user.name && orderUserName && String(user.name).trim().toLowerCase() === String(orderUserName).trim().toLowerCase()) {
      return true;
    }
    return !orderUserId && !orderUserName;
  };

  const getSizeLabel = (sizeKey) => {
    const labels = { small: 'Малий (S)', medium: 'Середній (M)', large: 'Великий (L)' };
    return labels[sizeKey] || sizeKey;
  };

  const getOrderTimer = (order) => {
    const isReadyStatus = order.status === 'ready' || order.status === 'completed' || order.status === 'done' || order.status === 'Готово';

    if (!isReadyStatus && !order.completedAt) {
      return { status: 'Готується', timeString: '15:00', isReady: false, isExpired: false };
    }

    const expireMs = order.timerExpireAt
      ? new Date(order.timerExpireAt).getTime()
      : (order.completedAt ? new Date(order.completedAt).getTime() : nowMs) + 15 * 60 * 1000;

    const remainingSeconds = Math.floor((expireMs - nowMs) / 1000);

    if (remainingSeconds <= 0) {
      return { status: 'Завершено', timeString: '00:00', isReady: true, isExpired: true };
    }

    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    const timeString = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

    return { status: 'Готово! Заберіть', timeString, isReady: true, isExpired: false };
  };

  const handleExtendTimer = async (order) => {
    const orderId = order._id || order.id;
    if (!orderId || extendingOrderId) return;

    setExtendingOrderId(orderId);
    try {
      await axios.post(`${ORDERS_API_URL}/${orderId}/extend`, { minutes: 5 });
      showToast('success', 'Таймер продовжено на +5 хвилин');
      await fetchOrders();
    } catch (err) {
      showToast('error', err.response?.data?.error || 'Не вдалося продовжити таймер');
    } finally {
      setExtendingOrderId(null);
    }
  };

  const handleStartOrderItem = (item) => {
    setSelectedItemForModal(item);
    setModalSize(item.prices ? Object.keys(item.prices)[0] : 'small');
    setSelectedMilk(MILK_OPTIONS[0]);
    setModalQuantity(1);
  };

  const addToCart = (item, size, milk, isFreeBonus = false, quantity = 1) => {
    const basePrice = item.prices ? item.prices[size] : item.price;
    const isDrink = item.category === 'drinks' || item.category === 'hot_drinks' || item.category === 'cold_drinks';
    const itemPrice = isFreeBonus ? 0 : (Number(basePrice) || 0) + (milk && isDrink ? milk.price : 0);
    const cartItemId = `${item._id || item.id}-${size}-${milk?.id || 'none'}-${isFreeBonus}`;

    setCart((prevCart) => {
      const existing = prevCart.find((i) => i.cartItemId === cartItemId);
      if (existing) {
        return prevCart.map((i) =>
          i.cartItemId === cartItemId ? { ...i, quantity: i.quantity + quantity } : i
        );
      }
      return [
        ...prevCart,
        {
          cartItemId,
          id: item._id || item.id,
          name: item.name,
          size,
          milkName: isDrink ? (milk ? milk.name : '') : '',
          price: itemPrice,
          quantity,
          isFreeBonus,
        },
      ];
    });

    showToast('success', `Додано до кошика: ${item.name}`);
    setSelectedItemForModal(null);
  };

  const handleClaimBonus = () => {
    if (!currentUser || (currentUser.purchaseCount || 0) < 10) return;

    const bonusItem = menuItems.find((i) => i.category === 'drinks' || i.subCategory === 'hot_drinks') || menuItems[0];
    if (bonusItem) {
      addToCart(bonusItem, 'small', MILK_OPTIONS[0], true, 1);
    }

    const updatedUser = {
      ...currentUser,
      purchaseCount: currentUser.purchaseCount - 10,
    };
    setCurrentUser(updatedUser);
    localStorage.setItem('user', JSON.stringify(updatedUser));
    setIsCartOpen(true);
  };

  const updateQuantity = (cartItemId, delta) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.cartItemId === cartItemId) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const removeFromCart = (cartItemId) => {
    setCart((prev) => prev.filter((item) => item.cartItemId !== cartItemId));
  };

  const calculateTotal = () => cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const totalCartItemsCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleOpenCheckout = () => {
    if (!currentUser) {
      setIsCartOpen(false);
      setShowAuthModal(true);
      return;
    }
    setIsCartOpen(false);
    setIsCheckoutModalOpen(true);
  };

  const handleFinalOrderSubmit = async () => {
    if (isSubmittingOrder) return;
    if (orderType === 'scheduled' && !scheduledFor) {
      showToast('error', 'Оберіть дату та час отримання замовлення');
      return;
    }

    setIsSubmittingOrder(true);
    await requestPushPermissionIfNeeded();

    const payload = {
      userId: currentUser._id || currentUser.id,
      userName: currentUser.name,
      customerName: currentUser.name,
      items: cart,
      orderType,
      scheduledFor: orderType === 'scheduled' ? scheduledFor : null,
      paymentMethod,
      comment: orderComment,
      totalPrice: calculateTotal(),
    };

    try {
      const res = await axios.post(ORDERS_API_URL, payload);
      const created = res.data?.data || res.data;

      const updatedUser = {
        ...currentUser,
        purchaseCount: (currentUser.purchaseCount || 0) + totalCartItemsCount,
      };
      setCurrentUser(updatedUser);
      localStorage.setItem('user', JSON.stringify(updatedUser));

      setLastOrderNumber(String(created?.id || '').slice(-4) || 'NEW');
      setCart([]);
      setOrderComment('');
      setOrderType('now');
      setIsCheckoutModalOpen(false);
      setOrderSuccess(true);
      showToast('success', 'Замовлення успішно надіслано баристі!');
      await fetchOrders();
    } catch (err) {
      showToast('error', err.response?.data?.error || 'Помилка відправки замовлення. Спробуйте ще раз.');
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('user');
    setCurrentUser(null);
    resetMenuToHome();
  };

  const handleAuthSubmit = (e) => {
    e.preventDefault();
    if (!authForm.name.trim() || !authForm.password.trim()) {
      setAuthError("Заповніть всі поля");
      return;
    }

    const mockUser = {
      _id: 'user_' + Date.now(),
      name: authForm.name.trim(),
      password: authForm.password,
      purchaseCount: 0,
    };

    localStorage.setItem('user', JSON.stringify(mockUser));
    setCurrentUser(mockUser);
    setShowAuthModal(false);
    setAuthError('');
    setAuthForm({ name: '', password: '' });
    showToast('success', `Вітаємо, ${mockUser.name}!`);
  };

  const handleChangePassword = (e) => {
    e.preventDefault();
    if (!passwordForm.oldPassword || !passwordForm.newPassword || !passwordForm.confirmPassword) {
      setPasswordMsg({ type: 'error', text: 'Заповніть усі поля' });
      return;
    }
    if (currentUser.password && passwordForm.oldPassword !== currentUser.password) {
      setPasswordMsg({ type: 'error', text: 'Невірний поточний пароль' });
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordMsg({ type: 'error', text: 'Нові паролі не збігаються' });
      return;
    }

    const updatedUser = { ...currentUser, password: passwordForm.newPassword };
    setCurrentUser(updatedUser);
    localStorage.setItem('user', JSON.stringify(updatedUser));
    setPasswordMsg({ type: 'success', text: 'Пароль успішно змінено!' });
    setPasswordForm({ oldPassword: '', newPassword: '', confirmPassword: '' });
  };

  const filteredMenuItems = menuItems.filter((item) => {
    if (!selectedMainCategory) return true;
    const itemCat = item.category || item.type;
    const isDrink = itemCat === 'drinks' || itemCat === 'hot_drinks' || itemCat === 'cold_drinks';
    const isDish = itemCat === 'dishes' || itemCat === 'food' || itemCat === 'desserts' || itemCat === 'lunches';

    if (selectedMainCategory === 'drinks' && !isDrink) return false;
    if (selectedMainCategory === 'dishes' && !isDish) return false;

    if (selectedSubCategory) {
      const itemSub = item.subCategory || item.subCategoryName || item.category;
      if (itemSub && itemSub !== selectedSubCategory) {
        if (!['hot_drinks', 'cold_drinks', 'desserts', 'lunches'].includes(itemSub)) {
          return true;
        }
        return false;
      }
    }
    return true;
  });

  const myOrders = userOrders.filter((o) => isOrderBelongsToUser(o, currentUser));

  return (
    <div className="min-h-screen overflow-x-clip bg-stone-100 text-stone-900 pb-28 font-sans">
      {toast && (
        <div
          className={`fixed top-4 right-4 left-4 sm:left-auto z-[100] px-4 py-3 rounded-2xl text-white text-sm font-bold shadow-xl flex items-center gap-2 ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span className="truncate">{toast.text}</span>
        </div>
      )}

      <header className="bg-white border-b border-stone-200 sticky top-0 z-30 shadow-sm">
        <div className="max-w-5xl mx-auto px-3 sm:px-4 py-2.5 flex flex-wrap sm:flex-nowrap justify-between items-center gap-2 min-w-0">
          <h1
            onClick={resetMenuToHome}
            className="text-lg sm:text-2xl font-black text-amber-950 cursor-pointer tracking-tight whitespace-nowrap shrink-0"
          >
            Coffee &amp; Food
          </h1>

          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 overflow-x-auto py-0.5">
            <button
              onClick={resetMenuToHome}
              className={`min-h-[40px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-2xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                currentScreen === 'items' ? 'bg-amber-500 text-stone-950 shadow' : 'text-stone-600 hover:bg-stone-100'
              }`}
            >
              Меню
            </button>

            {currentUser ? (
              <>
                <button
                  onClick={() => {
                    fetchOrders();
                    setCurrentScreen('orders');
                  }}
                  className={`min-h-[40px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-2xl text-xs sm:text-sm font-bold transition-all relative whitespace-nowrap shrink-0 cursor-pointer ${
                    currentScreen === 'orders' ? 'bg-amber-500 text-stone-950 shadow' : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  Замовлення
                  {myOrders.length > 0 && (
                    <span className="ml-1 px-1.5 py-0.5 bg-stone-900 text-amber-400 text-[10px] rounded-full font-black">
                      {myOrders.length}
                    </span>
                  )}
                </button>
                <button
                  onClick={() => setCurrentScreen('account')}
                  className={`min-h-[40px] sm:min-h-[44px] px-3 sm:px-4 py-1.5 sm:py-2 rounded-2xl text-xs sm:text-sm font-bold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    currentScreen === 'account' ? 'bg-amber-500 text-stone-950 shadow' : 'text-stone-600 hover:bg-stone-100'
                  }`}
                >
                  Кабінет
                </button>
              </>
            ) : (
              <button
                onClick={() => setShowAuthModal(true)}
                className="min-h-[40px] sm:min-h-[44px] bg-amber-500 hover:bg-amber-400 text-stone-950 px-3 sm:px-4 py-1.5 sm:py-2 rounded-2xl text-xs sm:text-sm font-black transition shadow whitespace-nowrap shrink-0 cursor-pointer"
              >
                Увійти
              </button>
            )}

            <button
              onClick={() => setIsCartOpen(true)}
              aria-label="Відкрити кошик"
              className="min-h-[40px] min-w-[40px] sm:min-h-[44px] sm:min-w-[44px] bg-stone-900 text-white p-2 sm:p-2.5 rounded-2xl relative hover:bg-stone-800 transition shrink-0 shadow-md flex items-center justify-center cursor-pointer"
            >
              <ShoppingBag className="w-5 h-5 text-amber-400" />
              {totalCartItemsCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-amber-500 text-stone-950 font-black text-xs w-5 h-5 rounded-full flex items-center justify-center border-2 border-white">
                  {totalCartItemsCount}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 sm:p-6 min-w-0">
        {currentScreen === 'items' && (
          <div className="space-y-6">
            {menuStep > 1 && (
              <button
                onClick={handleGoBackMenu}
                className="min-h-[44px] flex items-center gap-2 text-stone-700 font-extrabold bg-white px-5 py-2.5 rounded-2xl border border-stone-200 shadow-sm hover:bg-stone-50 transition active:scale-95 cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5 text-amber-600" />
                <span>Назад</span>
              </button>
            )}

            {menuStep === 1 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
                {MAIN_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => handleSelectMainCategory(cat.id)}
                    className="group relative h-80 rounded-3xl overflow-hidden shadow-lg hover:shadow-2xl transition-all duration-300 text-left border border-stone-200 cursor-pointer"
                  >
                    <img
                      src={cat.image}
                      alt={cat.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/40 to-transparent flex items-end p-8">
                      <span className="text-4xl font-black text-white tracking-wide group-hover:text-amber-400 transition-colors">
                        {cat.name}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {menuStep === 2 && selectedMainCategory && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4">
                {SUB_CATEGORIES[selectedMainCategory].map((sub) => (
                  <button
                    key={sub.id}
                    onClick={() => handleSelectSubCategory(sub.id)}
                    className="group relative h-80 rounded-3xl overflow-hidden shadow-lg hover:shadow-2xl transition-all duration-300 text-left border border-stone-200 cursor-pointer"
                  >
                    <img
                      src={sub.image}
                      alt={sub.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/40 to-transparent flex items-end p-8">
                      <span className="text-3xl font-black text-white tracking-wide group-hover:text-amber-400 transition-colors">
                        {sub.name}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {menuStep === 3 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                {filteredMenuItems.length === 0 ? (
                  <div className="col-span-full bg-white rounded-3xl p-12 text-center border border-stone-200 space-y-2">
                    <p className="text-stone-500 font-bold">В цій категорії поки немає товарів.</p>
                  </div>
                ) : (
                  filteredMenuItems.map((item) => {
                    const isAvailable =
                      item.isAvailable !== false &&
                      ((item.category !== 'dishes' && item.category !== 'food') || (item.stock ?? 1) > 0);
                    const itemPriceDisplay = item.prices
                      ? typeof item.prices === 'object'
                        ? `від ${item.prices.small || Object.values(item.prices)[0]} ₴`
                        : `${item.prices} ₴`
                      : `${item.price || 0} ₴`;

                    return (
                      <div
                        key={item._id || item.id}
                        className={`bg-white rounded-3xl overflow-hidden shadow-sm border border-stone-200 transition-all flex flex-col justify-between hover:shadow-xl ${
                          !isAvailable ? 'opacity-60 grayscale-[30%]' : ''
                        }`}
                      >
                        <div>
                          <div className="aspect-[4/3] overflow-hidden relative group bg-stone-100">
                            {item.image ? (
                              <img
                                src={item.image}
                                alt={item.name}
                                className="w-full h-full object-cover transition duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-stone-400 font-bold">
                                Без фото
                              </div>
                            )}
                            {!isAvailable && (
                              <div className="absolute inset-0 bg-stone-950/60 flex items-center justify-center">
                                <span className="bg-rose-600 text-white text-xs font-black px-4 py-2 rounded-2xl uppercase tracking-wider shadow-lg">
                                  Немає в наявності
                                </span>
                              </div>
                            )}
                            <span className="absolute bottom-4 right-4 bg-stone-900/90 text-amber-400 px-5 py-2 rounded-full font-black text-lg backdrop-blur-md shadow-md">
                              {itemPriceDisplay}
                            </span>
                          </div>

                          <div className="p-6 space-y-2">
                            <h3 className="font-black text-2xl text-stone-900 leading-tight">{item.name}</h3>
                            <p className="text-stone-500 text-sm leading-relaxed">{item.description}</p>
                            {(item.category === 'dishes' || item.category === 'food') && isAvailable && (
                              <p className="text-xs text-amber-700 font-bold pt-1">В наявності: {item.stock ?? 0} шт.</p>
                            )}
                          </div>
                        </div>

                        <div className="p-6 pt-0">
                          <button
                            disabled={!isAvailable}
                            onClick={() => handleStartOrderItem(item)}
                            className={`min-h-[48px] w-full font-black py-4 px-5 rounded-2xl flex items-center justify-center gap-2 shadow-md transition-all text-base ${
                              isAvailable
                                ? 'bg-amber-500 hover:bg-amber-400 text-stone-950 cursor-pointer'
                                : 'bg-stone-200 text-stone-400 cursor-not-allowed'
                            }`}
                          >
                            <Plus className="w-5 h-5" />
                            {isAvailable ? 'Замовити' : 'Закінчилось'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        )}

        {currentScreen === 'orders' && currentUser && (
          <div className="space-y-6 max-w-2xl mx-auto">
            <h2 className="text-2xl font-black text-stone-900 flex items-center gap-2">
              <Clock className="w-6 h-6 text-amber-600" /> Мої замовлення
            </h2>

            {myOrders.length === 0 ? (
              <div className="bg-white rounded-3xl p-8 text-center border border-stone-200 space-y-3">
                <p className="text-stone-500 font-medium">У вас поки немає оформлених замовлень.</p>
              </div>
            ) : (
              <div className="space-y-4">
                {myOrders.map((ord, idx) => {
                  const timerInfo = getOrderTimer(ord);
                  const orderId = ord._id || ord.id || idx;
                  const items = Array.isArray(ord.items) ? ord.items : [];

                  return (
                    <div key={orderId} className="bg-white rounded-3xl p-6 shadow-sm border border-stone-200 space-y-4">
                      <div className="flex justify-between items-start gap-3 border-b pb-3 border-stone-100">
                        <div className="min-w-0">
                          <span className="text-xs text-stone-400 font-bold uppercase block">Замовлення</span>
                          <span className="text-2xl font-black text-amber-950">#{String(ord.id || orderId).slice(-4)}</span>
                          {ord.orderType === 'scheduled' && ord.scheduledFor && (
                            <span className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-amber-800 bg-amber-50 px-2.5 py-1 rounded-xl border border-amber-200">
                              <Calendar className="w-3.5 h-3.5" /> На час: {ord.scheduledFor.replace('T', ' ')}
                            </span>
                          )}
                        </div>
                        <div className="text-right space-y-1.5 shrink-0">
                          <span
                            className={`inline-block px-3 py-1 rounded-full text-xs font-black shadow-sm ${
                              timerInfo.isReady
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                : 'bg-amber-100 text-amber-950 border border-amber-300'
                            }`}
                          >
                            {timerInfo.status}
                          </span>

                          {timerInfo.isReady && !timerInfo.isExpired && (
                            <>
                              <div className="text-xl font-black text-emerald-600 tracking-wider font-mono">
                                {timerInfo.timeString}
                              </div>
                              <button
                                disabled={extendingOrderId === orderId}
                                onClick={() => handleExtendTimer(ord)}
                                className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-amber-400 text-xs font-bold transition cursor-pointer"
                              >
                                <Timer className="w-3.5 h-3.5" />
                                {extendingOrderId === orderId ? 'Оновлення...' : '+5 хв'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5 divide-y divide-stone-50">
                        {items.map((it, i) => (
                          <div key={i} className="flex justify-between gap-2 text-sm py-1.5">
                            <span className="font-semibold text-stone-800 min-w-0 break-words">
                              {it.name} {it.size && `(${getSizeLabel(it.size).split(' ')[0]})`} {it.milkName}
                              <span className="text-stone-400 font-normal"> x{it.quantity || 1}</span>
                            </span>
                            <span className="font-bold text-stone-900 shrink-0">
                              {it.isFreeBonus ? '0 ₴' : `${(it.price || 0) * (it.quantity || 1)} ₴`}
                            </span>
                          </div>
                        ))}
                      </div>

                      {ord.comment && (
                        <p className="text-xs text-stone-500 bg-stone-50 p-3 rounded-2xl border border-stone-100 break-words">
                          <strong>Коментар:</strong> {ord.comment}
                        </p>
                      )}

                      <div className="flex justify-between items-center pt-2 border-t border-stone-100 text-xs text-stone-500">
                        <span>
                          Оплата: <strong className="text-stone-800">{ord.paymentMethod === 'card' ? 'Карткою' : 'Готівкою'}</strong>
                        </span>
                        <span className="text-lg font-black text-amber-950">
                          Разом: {ord.totalAmount || ord.totalPrice || 0} ₴
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {currentScreen === 'account' && currentUser && (
          <div className="space-y-6 max-w-xl mx-auto">
            <div className="bg-white rounded-3xl p-6 shadow-sm border border-stone-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-4 min-w-0">
                <div className="bg-amber-100 p-4 rounded-full text-amber-700 shrink-0">
                  <User className="w-8 h-8" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-2xl font-black text-stone-900 truncate">{currentUser.name}</h3>
                  <p className="text-xs text-stone-400 font-semibold">Клієнт кав&apos;ярні</p>
                </div>
              </div>

              <button
                onClick={handleLogout}
                className="min-h-[44px] px-4 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold rounded-xl border border-rose-200 text-xs transition shrink-0 cursor-pointer"
              >
                Вийти
              </button>
            </div>

            <div className="bg-white rounded-3xl p-6 shadow-sm border border-stone-200 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gift className="w-6 h-6 text-amber-600 shrink-0" />
                  <h4 className="text-lg font-black text-stone-900">Програма лояльності</h4>
                </div>
                <span className="text-sm font-black text-amber-700 bg-amber-50 px-3 py-1 rounded-full border border-amber-200 shrink-0">
                  {currentUser.purchaseCount || 0} / 10 позицій
                </span>
              </div>

              <div className="space-y-1.5">
                <div className="w-full bg-stone-100 h-4 rounded-full overflow-hidden p-0.5 border border-stone-200">
                  <div
                    className="bg-amber-500 h-full rounded-full transition-all duration-500"
                    style={{ width: `${Math.min(100, ((currentUser.purchaseCount || 0) % 10) * 10)}%` }}
                  />
                </div>
                <p className="text-xs text-stone-500 font-medium text-right">
                  Залишилось придбати: <strong className="text-amber-800">{10 - ((currentUser.purchaseCount || 0) % 10)} позицій</strong> до бонусу
                </p>
              </div>

              {(currentUser.purchaseCount || 0) >= 10 ? (
                <button
                  onClick={handleClaimBonus}
                  className="min-h-[44px] w-full py-3 bg-stone-950 hover:bg-stone-800 text-white font-black rounded-xl text-sm transition shadow cursor-pointer"
                >
                  Забрати безкоштовний кавовий бонус
                </button>
              ) : (
                <p className="text-xs text-stone-500 bg-stone-50 p-3 rounded-xl border border-stone-100">
                  Накопичуйте 10 куплених позицій і отримуйте <strong>будь-яку каву в подарунок!</strong>
                </p>
              )}
            </div>

            <div className="bg-white rounded-3xl p-6 shadow-sm border border-stone-200 space-y-4">
              <div className="flex items-center gap-2 border-b border-stone-100 pb-3">
                <Key className="w-5 h-5 text-amber-600" />
                <h4 className="text-lg font-black text-stone-900">Зміна пароля</h4>
              </div>

              {passwordMsg.text && (
                <div
                  className={`p-3 rounded-xl text-xs font-bold flex items-center gap-2 border ${
                    passwordMsg.type === 'error'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  }`}
                >
                  {passwordMsg.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
                  <span>{passwordMsg.text}</span>
                </div>
              )}

              <form onSubmit={handleChangePassword} className="space-y-3">
                <input
                  type="password"
                  placeholder="Поточний пароль"
                  value={passwordForm.oldPassword}
                  onChange={(e) => setPasswordForm({ ...passwordForm, oldPassword: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                />
                <input
                  type="password"
                  placeholder="Новий пароль"
                  value={passwordForm.newPassword}
                  onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                />
                <input
                  type="password"
                  placeholder="Підтвердіть новий пароль"
                  value={passwordForm.confirmPassword}
                  onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                  className="w-full px-4 py-2.5 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
                />
                <button
                  type="submit"
                  className="min-h-[44px] w-full bg-stone-900 hover:bg-stone-800 text-white font-bold py-3 rounded-xl text-sm transition shadow cursor-pointer"
                >
                  Оновити пароль
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {selectedItemForModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl max-w-md w-full min-w-0 max-h-[90dvh] overflow-y-auto p-4 sm:p-6 space-y-5 shadow-2xl relative">
            <button
              onClick={() => setSelectedItemForModal(null)}
              className="min-h-[44px] min-w-[44px] absolute top-3 right-3 text-stone-400 hover:text-stone-600 flex items-center justify-center rounded-full hover:bg-stone-100 cursor-pointer"
            >
              <X className="w-6 h-6" />
            </button>

            <div className="flex gap-3.5 items-center border-b border-stone-100 pb-4 pr-10 min-w-0">
              <img
                src={selectedItemForModal.image}
                alt={selectedItemForModal.name}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover shadow-sm shrink-0"
              />
              <div className="min-w-0">
                <h3 className="font-black text-lg sm:text-xl text-stone-900 truncate">{selectedItemForModal.name}</h3>
                <p className="text-xs text-stone-500 leading-snug">{selectedItemForModal.description}</p>
              </div>
            </div>

            {selectedItemForModal.prices && typeof selectedItemForModal.prices === 'object' && (
              <div className="space-y-2">
                <label className="text-xs font-bold text-stone-500 uppercase">Розмір</label>
                <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                  {Object.keys(selectedItemForModal.prices).map((sz) => (
                    <button
                      key={sz}
                      onClick={() => setModalSize(sz)}
                      className={`py-2.5 px-2 rounded-2xl border text-[11px] sm:text-xs font-bold transition flex flex-col items-center gap-1 min-w-0 cursor-pointer ${
                        modalSize === sz
                          ? 'border-amber-500 bg-amber-50 text-amber-900 shadow-sm'
                          : 'border-stone-200 text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      <span className="truncate w-full text-center">{getSizeLabel(sz)}</span>
                      <span className="text-[11px] text-stone-400">{selectedItemForModal.prices[sz]} ₴</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {(selectedItemForModal.category === 'drinks' || selectedItemForModal.category === 'hot_drinks' || selectedItemForModal.category === 'cold_drinks') && (
              <div className="space-y-2">
                <label className="text-xs font-bold text-stone-500 uppercase flex items-center gap-1">
                  <Milk className="w-4 h-4 text-amber-600" /> Молоко
                </label>
                <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1">
                  {MILK_OPTIONS.map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setSelectedMilk(m)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-semibold text-left transition flex justify-between items-center gap-1 min-w-0 cursor-pointer ${
                        selectedMilk.id === m.id
                          ? 'border-amber-500 bg-amber-50 text-amber-900 font-bold shadow-sm'
                          : 'border-stone-200 text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      <span className="truncate">{m.name}</span>
                      <span className="text-[10px] text-stone-400 font-normal shrink-0">{m.price > 0 ? `+${m.price}₴` : ''}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-2">
              <div className="flex items-center gap-2 bg-stone-100 rounded-2xl p-1.5 shrink-0">
                <button
                  onClick={() => setModalQuantity(Math.max(1, modalQuantity - 1))}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white flex items-center justify-center text-stone-700 shadow-sm cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="font-black text-base w-5 text-center">{modalQuantity}</span>
                <button
                  onClick={() => setModalQuantity(modalQuantity + 1)}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white flex items-center justify-center text-stone-700 shadow-sm cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                onClick={() => addToCart(selectedItemForModal, modalSize, selectedMilk, false, modalQuantity)}
                className="min-h-[48px] flex-1 bg-amber-500 hover:bg-amber-400 text-stone-950 font-black px-4 sm:px-6 py-3.5 rounded-2xl shadow-md transition text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Додати</span>
                <span>•</span>
                <span>
                  {((selectedItemForModal.prices ? selectedItemForModal.prices[modalSize] || 0 : selectedItemForModal.price || 0) +
                    ((selectedItemForModal.category === 'drinks' || selectedItemForModal.category === 'hot_drinks' || selectedItemForModal.category === 'cold_drinks')
                      ? selectedMilk.price
                      : 0)) *
                    modalQuantity}{' '}
                  ₴
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isCartOpen && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex justify-end">
          <div className="bg-white w-full max-w-md h-full min-w-0 overflow-hidden flex flex-col justify-between p-4 sm:p-6 shadow-2xl">
            <div className="min-w-0 flex-1 flex flex-col">
              <div className="flex justify-between items-center border-b border-stone-100 pb-4 mb-4">
                <h3 className="text-xl font-black text-stone-900 flex items-center gap-2">
                  <ShoppingBag className="w-5 h-5 text-amber-600" /> Кошик
                </h3>
                <button onClick={() => setIsCartOpen(false)} className="text-stone-400 hover:text-stone-600 p-1 cursor-pointer">
                  <X className="w-6 h-6" />
                </button>
              </div>

              {cart.length === 0 ? (
                <div className="text-center py-12 text-stone-400 space-y-2">
                  <ShoppingBag className="w-12 h-12 mx-auto stroke-1" />
                  <p className="text-sm font-medium">Ваш кошик порожній</p>
                </div>
              ) : (
                <div className="space-y-3 flex-1 overflow-y-auto pr-1 min-w-0">
                  {cart.map((item) => (
                    <div key={item.cartItemId} className="flex justify-between items-center gap-2 bg-stone-50 p-3 rounded-2xl border border-stone-100 min-w-0">
                      <div className="space-y-0.5 min-w-0 flex-1">
                        <h4 className="font-bold text-sm text-stone-900 truncate">{item.name}</h4>
                        <p className="text-[11px] text-stone-500 truncate">
                          {item.size && getSizeLabel(item.size).split(' ')[0]} {item.milkName}
                        </p>
                        <p className="text-xs font-black text-amber-700">
                          {item.isFreeBonus ? 'Безкоштовно' : `${item.price * item.quantity} ₴`}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="flex items-center gap-1 bg-white border border-stone-200 rounded-xl p-1">
                          <button
                            onClick={() => updateQuantity(item.cartItemId, -1)}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-600 hover:bg-stone-100 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="text-xs font-bold w-4 text-center">{item.quantity}</span>
                          <button
                            onClick={() => updateQuantity(item.cartItemId, 1)}
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-stone-600 hover:bg-stone-100 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <button
                          onClick={() => removeFromCart(item.cartItemId)}
                          className="text-stone-400 hover:text-rose-600 p-1 shrink-0 cursor-pointer"
                          aria-label="Видалити позицію"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {cart.length > 0 && (
              <div className="border-t border-stone-100 pt-4 mt-4 space-y-4 shrink-0">
                <div className="flex justify-between items-center text-lg font-black text-stone-900">
                  <span>До сплати:</span>
                  <span className="text-amber-600 shrink-0">{calculateTotal()} ₴</span>
                </div>
                <button
                  onClick={handleOpenCheckout}
                  className="min-h-[48px] w-full bg-amber-500 hover:bg-amber-400 text-stone-950 font-black py-4 rounded-2xl shadow transition text-center text-base cursor-pointer"
                >
                  Оформити замовлення
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {isCheckoutModalOpen && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-3xl max-w-md w-full min-w-0 max-h-[90dvh] overflow-y-auto p-4 sm:p-6 space-y-5 shadow-2xl relative">
            <button
              onClick={() => setIsCheckoutModalOpen(false)}
              className="absolute top-4 right-4 text-stone-400 hover:text-stone-600 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-xl font-black text-stone-900 pr-8">Деталі замовлення</h3>

            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-stone-500 uppercase">Час отримання</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setOrderType('now')}
                    className={`min-h-[44px] py-2.5 px-3 rounded-2xl border text-xs font-bold transition cursor-pointer ${
                      orderType === 'now' ? 'border-amber-500 bg-amber-50 text-amber-950' : 'border-stone-200 text-stone-600'
                    }`}
                  >
                    Зараз
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrderType('scheduled')}
                    className={`min-h-[44px] py-2.5 px-3 rounded-2xl border text-xs font-bold transition cursor-pointer ${
                      orderType === 'scheduled' ? 'border-amber-500 bg-amber-50 text-amber-950' : 'border-stone-200 text-stone-600'
                    }`}
                  >
                    Обрати час
                  </button>
                </div>
                {orderType === 'scheduled' && (
                  <input
                    type="datetime-local"
                    value={scheduledFor}
                    onChange={(e) => setScheduledFor(e.target.value)}
                    className="w-full min-w-0 p-3 text-sm rounded-2xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                  />
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-stone-500 uppercase">Спосіб оплати</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('card')}
                    className={`min-h-[44px] py-3 px-3 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                      paymentMethod === 'card' ? 'border-amber-500 bg-amber-50 text-amber-950' : 'border-stone-200 text-stone-600'
                    }`}
                  >
                    <CreditCard className="w-4 h-4 text-amber-600 shrink-0" /> Карткою
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('cash')}
                    className={`min-h-[44px] py-3 px-3 rounded-2xl border text-xs font-bold flex items-center justify-center gap-2 transition cursor-pointer ${
                      paymentMethod === 'cash' ? 'border-amber-500 bg-amber-50 text-amber-950' : 'border-stone-200 text-stone-600'
                    }`}
                  >
                    <Banknote className="w-4 h-4 text-amber-600 shrink-0" /> Готівкою
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-stone-500 uppercase">Коментар до замовлення</label>
                <textarea
                  rows="3"
                  placeholder="Наприклад: без цукру..."
                  value={orderComment}
                  onChange={(e) => setOrderComment(e.target.value)}
                  className="w-full min-w-0 p-3 text-sm rounded-2xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="bg-stone-50 p-4 rounded-2xl space-y-1">
                <div className="flex justify-between text-xs text-stone-500">
                  <span>Позицій:</span>
                  <span>{totalCartItemsCount} шт.</span>
                </div>
                <div className="flex justify-between text-base font-black text-stone-900 pt-1 border-t border-stone-200/60">
                  <span>Разом:</span>
                  <span className="text-amber-600">{calculateTotal()} ₴</span>
                </div>
              </div>

              <button
                disabled={isSubmittingOrder}
                onClick={handleFinalOrderSubmit}
                className="min-h-[48px] w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-stone-950 font-black py-4 rounded-2xl shadow transition cursor-pointer"
              >
                {isSubmittingOrder ? 'Надсилання...' : 'Підтвердити замовлення'}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full min-w-0 p-6 space-y-4 shadow-2xl relative">
            <button
              onClick={() => setShowAuthModal(false)}
              className="absolute top-4 right-4 text-stone-400 hover:text-stone-600 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-xl font-black text-stone-900 text-center">Вхід в акаунт</h3>

            {authError && (
              <div className="bg-rose-50 text-rose-700 text-xs p-3 rounded-xl border border-rose-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-3">
              <input
                type="text"
                placeholder="Ім'я"
                value={authForm.name}
                onChange={(e) => setAuthForm({ ...authForm, name: e.target.value })}
                className="w-full px-4 py-3 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
              />
              <input
                type="password"
                placeholder="Пароль"
                value={authForm.password}
                onChange={(e) => setAuthForm({ ...authForm, password: e.target.value })}
                className="w-full px-4 py-3 rounded-xl border border-stone-200 focus:outline-none focus:ring-2 focus:ring-amber-500 text-sm"
              />
              <button
                type="submit"
                className="min-h-[44px] w-full bg-amber-500 hover:bg-amber-400 text-stone-950 font-black py-3.5 rounded-xl text-sm transition shadow cursor-pointer"
              >
                Увійти
              </button>
            </form>
          </div>
        </div>
      )}

      {orderSuccess && (
        <div className="fixed inset-0 z-50 bg-stone-950/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full min-w-0 p-6 text-center space-y-4 shadow-2xl">
            <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <div className="space-y-1">
              <h3 className="text-2xl font-black text-stone-900">Замовлення прийнято!</h3>
              <p className="text-xs text-stone-500">Номер замовлення:</p>
              <p className="text-3xl font-black text-amber-600">#{lastOrderNumber}</p>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Таймер на 15 хвилин запуститься, як тільки бариста позначить замовлення як готове.
            </p>
            <button
              onClick={() => {
                setOrderSuccess(false);
                setCurrentScreen('orders');
              }}
              className="min-h-[44px] w-full bg-stone-900 hover:bg-stone-800 text-white font-bold py-3.5 rounded-2xl text-sm transition cursor-pointer"
            >
              Перейти до замовлень
            </button>
          </div>
        </div>
      )}
    </div>
  );
}