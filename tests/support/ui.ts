import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';
import {
  API_PREFIX,
  CREDENTIALS,
  EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
  PRODUCTS,
} from './data';
import type { Cart, Credentials, Order, Product } from './shop-api';

/** Приводит неразрывные пробелы и переводы строк DOM к одной строке для сравнения. */
export function normalizeText(value: string): string {
  return value
    .replace(/[\u00a0\u202f\u2009]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Форматирует целые копейки так, как денежные суммы показывает интерфейс. */
export function formatKopecks(kopecks: number): string {
  const sign = kopecks < 0 ? '−' : '';
  const absolute = Math.abs(kopecks);
  const rubles = Math.floor(absolute / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const cents = (absolute % 100).toString().padStart(2, '0');
  return `${sign}${rubles},${cents} ₽`;
}

function parseKopecks(text: string): number {
  const compact = normalizeText(text)
    .replace(/[\s₽]/g, '')
    .replace('−', '-')
    .replace(',', '.');
  const value = Math.round(Number(compact) * 100);
  return value === 0 ? 0 : value;
}

export interface DisplayedTotals {
  subtotal: number;
  discount: number;
  delivery: number;
  total: number;
}

/** Читает блок «Товары / Скидка / Доставка / Итого» в корзине или в заказе. */
export async function readDisplayedTotals(page: Page): Promise<DisplayedTotals> {
  const rows = await page.locator('dl.totals > div').evaluateAll((nodes) =>
    nodes.map((node) => ({
      label: node.querySelector('dt')?.textContent?.trim() ?? '',
      value: node.querySelector('dd')?.textContent ?? '',
    })),
  );
  const byLabel = new Map(
    rows.map((row) => [row.label, parseKopecks(row.value)] as const),
  );
  const valueOf = (label: string): number => {
    const value = byLabel.get(label);
    if (value === undefined) {
      throw new Error(`В блоке итогов нет строки «${label}»`);
    }
    return value;
  };
  return {
    subtotal: valueOf('Товары'),
    discount: valueOf('Скидка'),
    delivery: valueOf('Доставка'),
    total: valueOf('Итого'),
  };
}

/** Настоящий вход через форму. Токен сохраняет само приложение в localStorage. */
export async function loginThroughForm(
  page: Page,
  credentials: Credentials = CREDENTIALS,
): Promise<void> {
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Добро пожаловать', level: 2 }),
  ).toBeVisible();
  await page.getByLabel('ФИО', { exact: true }).fill(credentials.username);
  await page.getByLabel('Группа', { exact: true }).fill(credentials.group);

  const loginResponse = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `${API_PREFIX}/auth/login`,
  );
  await page.getByRole('button', { name: 'Войти в магазин' }).click();
  const response = await loginResponse;
  expect(response.status()).toBe(200);

  const identity = page
    .getByRole('banner')
    .getByRole('link', { name: `${credentials.username} ${credentials.group}` });
  await expect(identity).toBeVisible();
  await expect(identity).toContainText(credentials.username);
  await expect(identity).toContainText(credentials.group);
}

export function headerLink(page: Page, name: string) {
  return page.getByRole('banner').getByRole('link', { name, exact: true });
}

export async function selectCatalogFromHeader(page: Page): Promise<void> {
  await headerLink(page, 'Каталог').click();
  await expect(
    page.getByRole('heading', { name: 'Каталог', level: 2 }),
  ).toBeVisible();
}

export async function openCartFromHeader(page: Page): Promise<void> {
  await headerLink(page, 'Корзина').click();
  await expect(
    page.getByRole('heading', { name: 'Корзина', level: 1 }),
  ).toBeVisible();
}

/** Возвращает идентификаторы карточек в фактическом порядке DOM. */
export async function readDisplayedCatalogIds(page: Page): Promise<string[]> {
  return page
    .locator('article.product-card')
    .evaluateAll((cards) =>
      cards.map((card) =>
        (card.getAttribute('data-testid') ?? '').replace(/^product-/, ''),
      ),
    );
}

export function expectedCatalogCardText(product: Product): string {
  return normalizeText(
    `В наличии: ${product.stock} ${product.name} ${formatKopecks(product.price)} + В корзину`,
  );
}

/** Отправляет поиск кнопкой и ждёт именно GET /products?search=..., без sleep. */
export async function searchCatalog(page: Page, query: string): Promise<Product[]> {
  const input = page.getByLabel('Поиск по названию', { exact: true });
  await input.fill(query);
  const responsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      response.request().method() === 'GET' &&
      url.pathname === `${API_PREFIX}/products` &&
      url.searchParams.get('search') === query
    );
  });
  await page.getByRole('button', { name: 'Найти', exact: true }).click();
  const response = await responsePromise;
  expect(response.status()).toBe(200);
  return (await response.json()) as Product[];
}

/**
 * Реальный путь покупателя для набора варианта 20:
 * карточка «Кабель» → количество 2 → добавить; каталог → «В корзину» у блокнота.
 * Возвращает ответы POST /cart/items для дополнительной сверки.
 */
export async function addTwoCablesAndNotebookThroughUi(
  page: Page,
): Promise<{ afterCable: Cart; afterNotebook: Cart }> {
  const cableCard = page.getByTestId(`product-${PRODUCTS.cable.id}`);
  await expect(cableCard).toBeVisible();
  await cableCard
    .getByRole('link', { name: PRODUCTS.cable.name, exact: true })
    .click();
  await expect(
    page.getByRole('heading', { name: PRODUCTS.cable.name, level: 1 }),
  ).toBeVisible();
  await page.getByLabel('Количество', { exact: true }).fill('2');

  const cableResponsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `${API_PREFIX}/cart/items`,
  );
  await page
    .getByRole('button', { name: 'Добавить в корзину', exact: true })
    .click();
  const cableResponse = await cableResponsePromise;
  expect(cableResponse.status()).toBe(200);
  const afterCable = (await cableResponse.json()) as Cart;
  expect(afterCable).toEqual({
    items: [EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK.items[0]],
    promo_code: '',
    subtotal: 80000,
    discount: 0,
    delivery: 30000,
    total: 110000,
  });
  await expect(
    page.getByRole('status').filter({ hasText: 'Кабель — добавлено в корзину' }),
  ).toBeVisible();

  await selectCatalogFromHeader(page);
  const quickAdd = page.getByRole('button', {
    name: 'В корзину: Блокнот',
    exact: true,
  });
  await expect(quickAdd).toBeVisible();
  const notebookResponsePromise = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      new URL(response.url()).pathname === `${API_PREFIX}/cart/items`,
  );
  await quickAdd.click();
  const notebookResponse = await notebookResponsePromise;
  expect(notebookResponse.status()).toBe(200);
  const afterNotebook = (await notebookResponse.json()) as Cart;
  expect(afterNotebook).toEqual(EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK);
  await expect(
    page.getByRole('status').filter({ hasText: 'Блокнот — добавлено в корзину' }),
  ).toBeVisible();
  return { afterCable, afterNotebook };
}

export function cartRows(page: Page) {
  return page.locator('article.cart-item');
}

export async function readDisplayedCartItemIds(page: Page): Promise<string[]> {
  return cartRows(page).evaluateAll((rows) =>
    rows.map((row) =>
      (row.getAttribute('data-testid') ?? '').replace(/^cart-item-/, ''),
    ),
  );
}

export function cartRow(page: Page, productId: string) {
  return page.getByTestId(`cart-item-${productId}`);
}

/** Проверяет состав, количество, цену единицы, сумму позиции и итоги корзины. */
export async function expectCartDisplayed(
  page: Page,
  expected: Cart,
): Promise<void> {
  await expect(cartRows(page)).toHaveCount(expected.items.length);
  await expect
    .poll(() => readDisplayedCartItemIds(page))
    .toEqual(expected.items.map((item) => item.product_id));

  for (const item of expected.items) {
    const row = cartRow(page, item.product_id);
    await expect(row).toBeVisible();
    await expect(row).toContainText(`${formatKopecks(item.price)} / шт.`);
    await expect(
      row.getByRole('spinbutton', { name: `Количество: ${item.name}` }),
    ).toHaveValue(String(item.quantity));
    await expect(row.locator('strong')).toHaveText(formatKopecks(item.line_total));
    await expect(
      row.getByRole('button', { name: `Удалить: ${item.name}` }),
    ).toBeVisible();
  }

  await expect(page.locator('dl.totals > div')).toHaveCount(4);
  expect(await readDisplayedTotals(page)).toEqual({
    subtotal: expected.subtotal,
    discount: expected.discount,
    delivery: expected.delivery,
    total: expected.total,
  });
}

export async function expectEmptyCartDisplayed(page: Page): Promise<void> {
  await expect(
    page.getByRole('heading', {
      name: 'В корзине пока пусто',
      level: 2,
    }),
  ).toBeVisible();
  await expect(cartRows(page)).toHaveCount(0);
}

export function orderCompositionPanel(page: Page) {
  return page
    .locator('section.panel')
    .filter({
      has: page.getByRole('heading', { name: 'Состав заказа', exact: true }),
    });
}

export function orderItemRow(page: Page, productName: string) {
  return orderCompositionPanel(page)
    .locator('.order-item')
    .filter({ hasText: productName });
}

export function uuidIsWellFormed(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export type { Order };
