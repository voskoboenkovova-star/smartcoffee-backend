import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { io } from 'socket.io-client';
import {
  CheckCircle, Clock, ShoppingBag, Coffee,
  LayoutGrid, Check, X, RefreshCw, ArrowLeft, Calendar, AlertCircle, CheckCircle2, Lock
} from 'lucide-react';
import { getStaffAuthHeaders } from './StaffGate';

const ORDERS_API_URL = '/api/v1/orders';
const MENU_API_URL = '/api/v1/menu';
const EARLY_READY_BUFFER_MS = 3 * 60 * 1000;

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

const getScheduledLockInfo = (order, nowMs) => {
  if (order?.orderType !== 'scheduled' || !order?.scheduledFor) {
    return { isLocked: false, remainingText: '', unlockTimeText: '' };
  }

  const scheduledMs = new Date(order.scheduledFor).getTime();
  if (Number.isNaN(scheduledMs)) {
    return { isLocked: false, remainingText: '', unlockTimeText: '' };
  }

  const earliestReadyMs = scheduledMs - EARLY_READY_BUFFER_MS;
  if (nowMs >= earliestReadyMs) {
    return { isLocked: false, remainingText: '', unlockTimeText: '' };
  }

  const remainingSec = Math.ceil((earliestReadyMs - nowMs) / 1000);
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const unlockDate = new Date(earliestReadyMs);
  const unlockTimeText = unlockDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return {
    isLocked: true,
    remainingText: `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`,
    unlockTimeText,
  };
};

export default function BaristaScreen() {
  const [activeTab, setActiveTab] = useState('orders');
  const [orders, setOrders] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [toast, setToast] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const [menuStep, setMenuStep] = useState(1);
  const [selectedMainCategory, setSelectedMainCategory] = useState(null);
  const [selectedSubCategory, setSelectedSubCategory] = useState(null);

  const showToast = useCallback((type, text) => setToast({ id: Date.now(), type, text }), []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    const clock = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(clock);
  }, []);

  const fetchOrders = useCallback(async () => {
    try {
      const res = await axios.get(ORDERS_API_URL);
      const list = Array.isArray(res.data) ? res.data : res.data?.orders || res.data?.data || [];
      const sorted = [...list].sort(
        (a, b) => new Date(b.createdAt || Date.now()) - new Date(a.createdAt || Date.now())
      );
      setOrders(sorted);
    } catch {
      showToast('error', 'Не вдалося отримати замовлення з сервера');
    }
  }, [showToast]);

  const fetchMenu = useCallback(async () => {
    try {
      const res = await axios.get(MENU_API_URL);
      const data = Array.isArray(res.data) ? res.data : res.data?.menu || res.data?.data || [];
      setMenuItems(data);
    } catch {
      showToast('error', 'Не вдалося завантажити меню');
    }
  }, [showToast]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      if (!active) return;
      await Promise.all([fetchOrders(), fetchMenu()]);
    };
    load();

    const interval = setInterval(() => {
      fetchOrders();
      fetchMenu();
    }, 5000);

    const socket = io({ path: '/socket.io', transports: ['websocket', 'polling'] });
    socket.on('new_order_to_kds', (newOrd) => {
      showToast('success', `Нове замовлення #${String(newOrd?.id || '').slice(-4)}`);
      fetchOrders();
    });
    socket.on('order_status_changed', () => fetchOrders());
    socket.on('order_timer_extended', (ord) => {
      showToast('success', `Клієнт продовжив таймер для #${String(ord?.id || '').slice(-4)} (+5 хв)`);
      fetchOrders();
    });
    socket.on('menu_updated', (updated) => {
      if (Array.isArray(updated)) setMenuItems(updated);
    });

    return () => {
      active = false;
      clearInterval(interval);
      socket.disconnect();
    };
  }, [fetchOrders, fetchMenu, showToast]);

  const handleOrderStatusChange = async (order, newStatus) => {
    const orderId = order._id || order.id;
    if (!orderId || busyOrderId) return;

    if (newStatus === 'ready') {
      const lockInfo = getScheduledLockInfo(order, Date.now());
      if (lockInfo.isLocked) {
        showToast(
          'error',
          `Зарано: позначити як готове можна з ${lockInfo.unlockTimeText} (за 3 хв до часу видачі)`
        );
        return;
      }
    }

    setBusyOrderId(orderId);
    const completedAtIso = new Date().toISOString();

    try {
      await axios.patch(
        `${ORDERS_API_URL}/${orderId}/status`,
        {
          status: newStatus,
          completedAt: newStatus === 'ready' ? completedAtIso : undefined,
        },
        { headers: getStaffAuthHeaders() }
      );
      showToast('success', 'Статус замовлення оновлено');
      await fetchOrders();
    } catch (err) {
      showToast('error', err.response?.data?.error || 'Не вдалося оновити статус замовлення');
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleToggleAvailable = async (item) => {
    const itemId = item._id || item.id;
    const newStatus = item.isAvailable === false;

    try {
      await axios.patch(
        `${MENU_API_URL}/${itemId}`,
        { isAvailable: newStatus },
        { headers: getStaffAuthHeaders() }
      );
      showToast('success', newStatus ? 'Позицію увімкнено' : 'Позицію вимкнено');
      await fetchMenu();
    } catch (err) {
      showToast('error', err.response?.data?.error || 'Помилка зміни наявності');
    }
  };

  const handleStockChange = async (item, newStock) => {
    const stockVal = Number(newStock);
    if (Number.isNaN(stockVal) || stockVal < 0) return;
    const itemId = item._id || item.id;

    try {
      await axios.patch(
        `${MENU_API_URL}/${itemId}`,
        {
          stock: stockVal,
          isAvailable: stockVal > 0,
        },
        { headers: getStaffAuthHeaders() }
      );
      await fetchMenu();
    } catch {
      showToast('error', 'Помилка оновлення залишку');
    }
  };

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

  const handleManualRefresh = async () => {
    setIsRefreshing(true);
    await Promise.all([fetchOrders(), fetchMenu()]);
    setTimeout(() => setIsRefreshing(false), 400);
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

  const activeOrdersCount = orders.filter(
    (o) => o.status !== 'completed' && o.status !== 'done' && o.status !== 'ready'
  ).length;

  return (
    <div className="min-h-screen bg-stone-950 text-stone-100 p-4 md:p-8 font-sans" translate="no">
      {toast && (
        <div
          className={`fixed top-5 right-5 z-[100] px-4 py-3 rounded-2xl text-white text-sm font-bold shadow-xl flex items-center gap-2 ${
            toast.type === 'error' ? 'bg-rose-600' : 'bg-emerald-600'
          }`}
        >
          {toast.type === 'error' ? <AlertCircle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{toast.text}</span>
        </div>
      )}

      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b border-stone-800 pb-4 gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-amber-500/10 border border-amber-500/20 rounded-2xl">
              <Coffee className="w-6 h-6 text-amber-500" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl md:text-2xl font-black text-amber-500 tracking-tight">Екран Баристи</h1>
                <button
                  onClick={handleManualRefresh}
                  title="Оновити дані"
                  className="p-1.5 text-stone-400 hover:text-amber-400 transition bg-stone-900 rounded-xl border border-stone-800 cursor-pointer"
                >
                  <RefreshCw className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`} />
                </button>
              </div>
              <p className="text-stone-400 text-xs">Прийом замовлень та керування наявністю</p>
            </div>
          </div>

          <div className="flex bg-stone-900 border border-stone-800 p-1 rounded-2xl w-full sm:w-auto">
            <button
              onClick={() => setActiveTab('orders')}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeTab === 'orders' ? 'bg-amber-500 text-stone-950 shadow-md' : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <ShoppingBag className="w-4 h-4" />
              Замовлення ({activeOrdersCount})
            </button>
            <button
              onClick={() => setActiveTab('menu')}
              className={`flex-1 sm:flex-none flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                activeTab === 'menu' ? 'bg-amber-500 text-stone-950 shadow-md' : 'text-stone-400 hover:text-stone-200'
              }`}
            >
              <LayoutGrid className="w-4 h-4" /> Меню / Наявність
            </button>
          </div>
        </div>

        {activeTab === 'orders' && (
          <div className="space-y-4">
            <h2 className="text-lg font-black text-stone-200 flex items-center gap-2">
              <Clock className="w-5 h-5 text-amber-500" /> Активні замовлення
            </h2>

            {orders.length === 0 ? (
              <div className="bg-stone-900 border border-stone-800 rounded-3xl p-12 text-center space-y-3">
                <ShoppingBag className="w-10 h-10 text-stone-600 mx-auto" />
                <p className="text-stone-400 font-bold text-sm">Немає нових замовлень</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {orders.map((order, idx) => {
                  const items = Array.isArray(order.items) ? order.items : [];
                  const orderId = order._id || order.id || idx;
                  const displayId = String(order.id || orderId).slice(-4);
                  const isReady = order.status === 'ready' || order.status === 'completed' || order.status === 'done';
                  const isScheduled = order.orderType === 'scheduled' && order.scheduledFor;
                  const lockInfo = getScheduledLockInfo(order, nowMs);

                  return (
                    <div
                      key={orderId}
                      className={`bg-stone-900 border p-5 rounded-3xl flex flex-col justify-between space-y-4 transition ${
                        isReady
                          ? 'border-emerald-500/30 opacity-75'
                          : isScheduled
                          ? 'border-amber-400 shadow-lg ring-1 ring-amber-400/40'
                          : 'border-amber-500/30 shadow-lg'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex justify-between items-center border-b border-stone-800 pb-3">
                          <div>
                            <span className="font-black text-amber-400 text-base">Замовлення #{displayId}</span>
                            {(order.userName || order.customerName) && (
                              <span className="text-xs text-stone-400 block font-semibold">
                                Клієнт: {order.userName || order.customerName}
                              </span>
                            )}
                            {isScheduled && (
                              <span className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 bg-amber-500/15 px-2 py-0.5 rounded-lg border border-amber-500/30">
                                <Calendar className="w-3 h-3" /> Відкладене: {order.scheduledFor.replace('T', ' ')}
                              </span>
                            )}
                          </div>
                          <span
                            className={`text-[10px] px-2.5 py-1 rounded-xl font-bold uppercase ${
                              isReady ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'
                            }`}
                          >
                            {isReady ? 'Готово' : 'Готується'}
                          </span>
                        </div>

                        <div className="space-y-2">
                          {items.map((item, i) => (
                            <div key={i} className="flex justify-between items-center text-xs">
                              <span className="font-bold text-stone-200">
                                {item.name} {item.size ? `(${item.size})` : ''} x{item.quantity || 1}
                                {item.isFreeBonus && <span className="text-amber-400 ml-1">(Бонус)</span>}
                              </span>
                              {item.milkName && (
                                <span className="text-[10px] text-amber-400 bg-stone-950 px-2 py-0.5 rounded-lg border border-stone-800">
                                  {item.milkName}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>

                        {order.comment && (
                          <div className="text-[11px] text-stone-400 bg-stone-950/80 p-2.5 rounded-xl border border-stone-800">
                            <strong className="text-amber-500">Коментар:</strong> {order.comment}
                          </div>
                        )}
                      </div>

                      <div className="pt-2 border-t border-stone-800 flex flex-col gap-2">
                        <div className="flex justify-between items-center">
                          <div>
                            <div className="font-black text-sm text-stone-100">
                              {order.totalAmount || order.totalPrice || 0} ₴
                            </div>
                            <div className="text-[10px] text-stone-500">
                              Оплата: {order.paymentMethod === 'card' ? 'Карткою' : 'Готівкою'}
                            </div>
                          </div>

                          {!isReady && (
                            <button
                              disabled={busyOrderId === orderId || lockInfo.isLocked}
                              onClick={() => handleOrderStatusChange(order, 'ready')}
                              className={`font-black px-4 py-2.5 rounded-xl text-xs flex items-center gap-1.5 transition ${
                                lockInfo.isLocked
                                  ? 'bg-stone-800 text-stone-500 border border-stone-700 cursor-not-allowed'
                                  : 'bg-emerald-500 hover:bg-emerald-400 disabled:opacity-60 text-stone-950 cursor-pointer'
                              }`}
                            >
                              {lockInfo.isLocked ? <Lock className="w-4 h-4" /> : <CheckCircle className="w-4 h-4" />}
                              {busyOrderId === orderId
                                ? 'Оновлення...'
                                : lockInfo.isLocked
                                ? `Доступно за ${lockInfo.remainingText}`
                                : 'Позначити як Готово'}
                            </button>
                          )}
                        </div>

                        {!isReady && lockInfo.isLocked && (
                          <p className="text-[11px] text-amber-300/90">
                            Відкладене замовлення можна позначити готовим не раніше ніж за 3 хв до видачі (з {lockInfo.unlockTimeText}).
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'menu' && (
          <div className="space-y-6">
            {menuStep > 1 && (
              <button
                onClick={handleGoBackMenu}
                className="flex items-center gap-2 text-stone-200 font-extrabold bg-stone-900 px-5 py-2.5 rounded-2xl border border-stone-800 hover:bg-stone-800 transition cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5 text-amber-500" />
                <span>Назад</span>
              </button>
            )}

            {menuStep === 1 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                {MAIN_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    onClick={() => handleSelectMainCategory(cat.id)}
                    className="group relative h-80 rounded-3xl overflow-hidden shadow-lg text-left border border-stone-800 cursor-pointer"
                  >
                    <img src={cat.image} alt={cat.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-80" />
                    <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/40 to-transparent flex items-end p-8">
                      <span className="text-4xl font-black text-white group-hover:text-amber-400 transition-colors">{cat.name}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {menuStep === 2 && selectedMainCategory && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                {SUB_CATEGORIES[selectedMainCategory].map((sub) => (
                  <button
                    key={sub.id}
                    onClick={() => handleSelectSubCategory(sub.id)}
                    className="group relative h-80 rounded-3xl overflow-hidden shadow-lg text-left border border-stone-800 cursor-pointer"
                  >
                    <img src={sub.image} alt={sub.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 opacity-80" />
                    <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/40 to-transparent flex items-end p-8">
                      <span className="text-3xl font-black text-white group-hover:text-amber-400 transition-colors">{sub.name}</span>
                    </div>
                  </button>
                ))}
              </div>
            )}

            {menuStep === 3 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
                {filteredMenuItems.map((item) => {
                  const itemId = item._id || item.id;
                  const isAvailable = item.isAvailable !== false;
                  const cat = item.category || item.type;
                  const isFood = cat === 'food' || cat === 'dishes' || cat === 'desserts' || cat === 'lunches';

                  return (
                    <div
                      key={itemId}
                      className={`bg-stone-900 rounded-3xl overflow-hidden border flex flex-col justify-between ${
                        !isAvailable ? 'border-rose-900/50 bg-stone-900/60' : 'border-stone-800'
                      }`}
                    >
                      <div>
                        <div className="aspect-[4/3] overflow-hidden relative bg-stone-950">
                          <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                          <span className="absolute bottom-4 right-4 bg-stone-950/90 text-amber-400 px-5 py-2 rounded-full font-black text-lg border border-stone-800">
                            {item.prices ? `від ${item.prices.small || 0} ₴` : `${item.price || 0} ₴`}
                          </span>
                        </div>
                        <div className="p-6 space-y-3">
                          <h3 className="font-black text-2xl text-stone-100">{item.name}</h3>
                          <p className="text-stone-400 text-sm">{item.description}</p>
                          {isFood && (
                            <div className="flex items-center gap-2 pt-1 border-t border-stone-800/80">
                              <span className="text-xs text-stone-400 font-bold">Залишок:</span>
                              <input
                                type="number"
                                min="0"
                                value={item.stock ?? 0}
                                onChange={(e) => handleStockChange(item, e.target.value)}
                                className="w-16 px-2 py-1 bg-stone-950 border border-stone-700 rounded-xl text-center text-sm font-black text-amber-400"
                              />
                              <span className="text-xs text-stone-500 font-bold">шт.</span>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="p-6 pt-0">
                        <button
                          onClick={() => handleToggleAvailable(item)}
                          className={`min-h-[48px] w-full font-black py-4 px-5 rounded-2xl flex items-center justify-center gap-2 text-base cursor-pointer ${
                            isAvailable
                              ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                              : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                          }`}
                        >
                          {isAvailable ? <Check className="w-5 h-5" /> : <X className="w-5 h-5" />}
                          <span>{isAvailable ? 'В наявності' : 'Немає в наявності'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
