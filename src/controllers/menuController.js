let menuIdCounter = 10;

let menuItems = [
  {
    id: 1,
    name: 'Еспресо',
    description: 'Класичний насичений шот свіжозмеленої арабіки.',
    image: 'https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?auto=format&fit=crop&q=80&w=800',
    category: 'drinks',
    subCategory: 'hot_drinks',
    prices: { small: 45, medium: 55, large: 65 },
    price: 45,
    stock: null,
    isAvailable: true,
    hasMilkOptions: true,
  },
  {
    id: 2,
    name: 'Капучино',
    description: 'Еспресо з оксамитовою молочною піною.',
    image: 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&q=80&w=800',
    category: 'drinks',
    subCategory: 'hot_drinks',
    prices: { small: 65, medium: 78, large: 92 },
    price: 65,
    stock: null,
    isAvailable: true,
    hasMilkOptions: true,
  },
  {
    id: 3,
    name: 'Айс Лате',
    description: 'Охолоджене молоко, лід та подвійний еспресо.',
    image: 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&q=80&w=800',
    category: 'drinks',
    subCategory: 'cold_drinks',
    prices: { small: 75, medium: 88, large: 102 },
    price: 75,
    stock: null,
    isAvailable: true,
    hasMilkOptions: true,
  },
  {
    id: 4,
    name: 'Чизкейк Нью-Йорк',
    description: 'Ніжний вершковий десерт на пісочній основі.',
    image: 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&q=80&w=800',
    category: 'food',
    subCategory: 'desserts',
    prices: null,
    price: 110,
    stock: 8,
    isAvailable: true,
    hasMilkOptions: false,
  },
  {
    id: 5,
    name: 'Крем-суп гарбузовий',
    description: 'Теплий ланч із гарбуза, вершків та гарбузового насіння.',
    image: 'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&q=80&w=800',
    category: 'food',
    subCategory: 'lunches',
    prices: null,
    price: 125,
    stock: 6,
    isAvailable: true,
    hasMilkOptions: false,
  },
];

exports.getMenu = (req, res) => {
  return res.status(200).json(menuItems);
};

exports.createMenuItem = (req, res) => {
  const payload = req.body;
  const newItem = {
    id: ++menuIdCounter,
    name: payload.name,
    description: payload.description || '',
    image: payload.image,
    category: payload.category === 'dishes' ? 'food' : payload.category,
    subCategory: payload.subCategory,
    prices: payload.prices || null,
    price:
      payload.price ??
      (payload.prices ? Number(payload.prices.small || 0) : 0),
    stock: payload.stock !== undefined ? Number(payload.stock) : null,
    isAvailable:
      payload.isAvailable !== undefined
        ? Boolean(payload.isAvailable)
        : payload.stock === undefined || Number(payload.stock) > 0,
    hasMilkOptions: Boolean(payload.hasMilkOptions),
  };

  menuItems.unshift(newItem);

  const io = req.io || req.app.get('socketio') || req.app.get('io');
  if (io) {
    io.emit('menu_updated', menuItems);
  }

  return res.status(201).json({ success: true, data: newItem });
};

const patchOrPutItem = (req, res) => {
  const { id } = req.params;
  const idx = menuItems.findIndex((item) => String(item.id) === String(id));
  if (idx === -1) {
    return res.status(404).json({ success: false, error: 'Позицію меню не знайдено' });
  }

  const updates = { ...req.body };
  if (updates.category === 'dishes') {
    updates.category = 'food';
  }
  if (updates.stock !== undefined && updates.stock !== null) {
    updates.stock = Number(updates.stock);
    if (updates.isAvailable === undefined) {
      updates.isAvailable = updates.stock > 0;
    }
  }

  menuItems[idx] = { ...menuItems[idx], ...updates };

  const io = req.io || req.app.get('socketio') || req.app.get('io');
  if (io) {
    io.emit('menu_updated', menuItems);
  }

  return res.status(200).json({ success: true, data: menuItems[idx] });
};

exports.updateMenuItem = patchOrPutItem;

exports.deleteMenuItem = (req, res) => {
  const { id } = req.params;
  const exists = menuItems.some((item) => String(item.id) === String(id));
  if (!exists) {
    return res.status(404).json({ success: false, error: 'Позицію меню не знайдено' });
  }

  menuItems = menuItems.filter((item) => String(item.id) !== String(id));

  const io = req.io || req.app.get('socketio') || req.app.get('io');
  if (io) {
    io.emit('menu_updated', menuItems);
  }

  return res.status(200).json({ success: true, message: 'Позицію видалено' });
};
