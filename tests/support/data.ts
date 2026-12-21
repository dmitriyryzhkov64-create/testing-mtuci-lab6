/**
 * Данные ЛР № 6 (на основе ЛР № 5), вариант 20.
 * ФИО и группа читаются только из переменных окружения STUDENT_NAME и STUDENT_GROUP:
 * локально они задаются в среде, в GitHub Actions — из секретов репозитория.
 * Значения не выводятся в журнал; паролей и токенов здесь нет.
 */
export const API_PREFIX = '/api/v1';
export const SESSION_STORAGE_KEY = 'mtuci-shop-session';

function requiredEnvironment(name: 'STUDENT_NAME' | 'STUDENT_GROUP'): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Не задана переменная окружения ${name}`);
  }
  return value;
}

export const CREDENTIALS = {
  username: requiredEnvironment('STUDENT_NAME'),
  group: requiredEnvironment('STUDENT_GROUP'),
} as const;

export const VARIANT = 20;

export const PRODUCTS = {
  notebook: { id: 'p01', name: 'Блокнот', price: 9000 },
  cable: { id: 'p09', name: 'Кабель', price: 40000 },
} as const;

/** Два кабеля и один блокнот — исходные данные задания 3 и покупка задания 5. */
export const EXPECTED_ITEMS_TWO_CABLES_ONE_NOTEBOOK = [
  {
    product_id: 'p09',
    name: 'Кабель',
    price: 40000,
    quantity: 2,
    line_total: 80000,
  },
  {
    product_id: 'p01',
    name: 'Блокнот',
    price: 9000,
    quantity: 1,
    line_total: 9000,
  },
];

export const TOTALS_TWO_CABLES_ONE_NOTEBOOK = {
  subtotal: 89000,
  discount: 0,
  delivery: 30000,
  total: 119000,
};

export const EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK = {
  items: EXPECTED_ITEMS_TWO_CABLES_ONE_NOTEBOOK,
  promo_code: '',
  ...TOTALS_TWO_CABLES_ONE_NOTEBOOK,
};

/** Если из двух позиций остаётся только блокнот (1 шт.). */
export const EXPECTED_CART_NOTEBOOK_ONLY = {
  items: [EXPECTED_ITEMS_TWO_CABLES_ONE_NOTEBOOK[1]],
  promo_code: '',
  subtotal: 9000,
  discount: 0,
  delivery: 30000,
  total: 39000,
};

export const DISPLAYED_TOTALS_NOTEBOOK_ONLY = {
  subtotal: 9000,
  discount: 0,
  delivery: 30000,
  total: 39000,
};

/** Если из двух позиций остаются только два кабеля. */
export const EXPECTED_CART_TWO_CABLES_ONLY = {
  items: [EXPECTED_ITEMS_TWO_CABLES_ONE_NOTEBOOK[0]],
  promo_code: '',
  subtotal: 80000,
  discount: 0,
  delivery: 30000,
  total: 110000,
};

export const DISPLAYED_TOTALS_TWO_CABLES_ONLY = {
  subtotal: 80000,
  discount: 0,
  delivery: 30000,
  total: 110000,
};

export const EMPTY_CART = {
  items: [],
  promo_code: '',
  subtotal: 0,
  discount: 0,
  delivery: 0,
  total: 0,
};

/**
 * Получатель и адрес для покупки задания 5 и первого заказа задания 6.
 * Для публичных журналов CI получатели намеренно нейтральные и не совпадают
 * с секретными ФИО студента; сценарий покупки другому лицу это не меняет.
 */
export const ORDER_FOR_SELF = {
  recipient: 'Получатель А',
  address: 'г. Москва, ул. Учебная, д. 5, кв. 20',
};

/** Другой получатель для повторной покупки задания 6. */
export const ORDER_FOR_OTHER_RECIPIENT = {
  recipient: 'Получатель Б',
  address: 'г. Москва, пр-т Вернадского, д. 78, кв. 12',
};

/** Строка из одних пробелов проходит нативную проверку required, но не является адресом. */
export const WHITESPACE_ONLY_ADDRESS = '     ';
export const ORDER_REJECTION_MESSAGE =
  'Укажите получателя и адрес, добавьте товары';
