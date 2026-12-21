import {
  test as base,
  expect,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import { API_PREFIX, CREDENTIALS, SESSION_STORAGE_KEY } from './data';
import { ShopApi, type Product } from './shop-api';

type Lab5Fixtures = {
  /** Авторизованный API-клиент; перед каждым тестом сбрасывает только наше пространство. */
  shop: ShopApi;
  /** Исходный каталог, прочитанный через API сразу после восстановления состояния. */
  originalCatalog: Product[];
};

export const test = base.extend<Lab5Fixtures>({
  shop: async ({ request }, use) => {
    const api = await ShopApi.login(request, CREDENTIALS);
    await api.resetWorkspace();
    await use(api);
    // Закрываем собственную серверную сессию API, даже если тест завершился с ошибкой.
    await api.logout();
  },

  originalCatalog: async ({ shop }, use) => {
    await use(await shop.getProducts());
  },
});

/**
 * Браузерные токены создаются настоящей формой входа и лежат в localStorage,
 * как это делает приложение. После теста отзываем их, чтобы диагностика
 * не содержала действующих учётных данных.
 */
test.afterEach(async ({ page, request }) => {
  await revokeBrowserSession(page, request);
});

async function revokeBrowserSession(
  page: Page,
  request: APIRequestContext,
): Promise<void> {
  const token = await page
    .evaluate((key) => {
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    }, SESSION_STORAGE_KEY)
    .catch(() => null);

  if (token) {
    await request
      .post(`${API_PREFIX}/auth/logout`, {
        headers: { Authorization: `Bearer ${token}` },
      })
      .catch(() => undefined);
  }
}

export { expect };
