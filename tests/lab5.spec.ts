import { test, expect } from './support/fixtures';
import {
  API_PREFIX,
  CREDENTIALS,
  DISPLAYED_TOTALS_NOTEBOOK_ONLY,
  DISPLAYED_TOTALS_TWO_CABLES_ONLY,
  EMPTY_CART,
  EXPECTED_CART_NOTEBOOK_ONLY,
  EXPECTED_CART_TWO_CABLES_ONLY,
  EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
  EXPECTED_ITEMS_TWO_CABLES_ONE_NOTEBOOK,
  ORDER_FOR_OTHER_RECIPIENT,
  ORDER_FOR_SELF,
  ORDER_REJECTION_MESSAGE,
  SESSION_STORAGE_KEY,
  TOTALS_TWO_CABLES_ONE_NOTEBOOK,
  WHITESPACE_ONLY_ADDRESS,
} from './support/data';
import type { Order, Product } from './support/shop-api';
import {
  addTwoCablesAndNotebookThroughUi,
  cartRow,
  cartRows,
  expectCartDisplayed,
  expectEmptyCartDisplayed,
  expectedCatalogCardText,
  formatKopecks,
  headerLink,
  loginThroughForm,
  normalizeText,
  openCartFromHeader,
  orderCompositionPanel,
  orderItemRow,
  readDisplayedCartItemIds,
  readDisplayedCatalogIds,
  readDisplayedTotals,
  searchCatalog,
  selectCatalogFromHeader,
  uuidIsWellFormed,
} from './support/ui';

const OK_SUCCESS = 'Заказ успешно оформлен';

test.describe('ЛР № 5 · Вариант 20 · Сквозные сценарии магазина', () => {
  test('T01. Вход через форму показывает мои ФИО и группу, выход возвращает форму входа', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(
      page.getByRole('heading', { name: 'Добро пожаловать', level: 2 }),
    ).toBeVisible();
    await expect(page.getByLabel('ФИО', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('Группа', { exact: true })).toHaveValue('');

    await page.getByLabel('ФИО', { exact: true }).fill(CREDENTIALS.username);
    await page.getByLabel('Группа', { exact: true }).fill(CREDENTIALS.group);
    const loginResponsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${API_PREFIX}/auth/login`,
    );
    await page.getByRole('button', { name: 'Войти в магазин' }).click();
    expect((await loginResponsePromise).status()).toBe(200);

    const identity = page
      .getByRole('banner')
      .getByRole('link', {
        name: `${CREDENTIALS.username} ${CREDENTIALS.group}`,
      });
    await expect(identity).toBeVisible();
    await expect(identity.locator('strong')).toHaveText(CREDENTIALS.username);
    await expect(identity.locator('span')).toHaveText(CREDENTIALS.group);
    await expect(
      page.getByRole('heading', { name: 'Добро пожаловать', level: 2 }),
    ).toHaveCount(0);

    // Токен создан самим приложением; используем его только для чтения /auth/me.
    const tokenBeforeLogout = await page.evaluate(
      (key) => window.localStorage.getItem(key),
      SESSION_STORAGE_KEY,
    );
    expect(tokenBeforeLogout).toBeTruthy();
    const meBeforeLogout = await page.request.get(`${API_PREFIX}/auth/me`, {
      headers: { Authorization: `Bearer ${tokenBeforeLogout}` },
    });
    expect(meBeforeLogout.status()).toBe(200);
    expect(await meBeforeLogout.json()).toMatchObject({
      username: CREDENTIALS.username,
      group: CREDENTIALS.group,
    });

    const logoutResponsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${API_PREFIX}/auth/logout`,
    );
    await page.getByRole('button', { name: 'Выйти', exact: true }).click();
    expect((await logoutResponsePromise).status()).toBe(204);

    await expect(
      page.getByRole('heading', { name: 'Добро пожаловать', level: 2 }),
    ).toBeVisible();
    await expect(page.getByLabel('ФИО', { exact: true })).toBeVisible();
    await expect(page.getByLabel('Группа', { exact: true })).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Войти в магазин' }),
    ).toBeEnabled();
    await expect(identity).toHaveCount(0);
    expect(
      await page.evaluate((key) => window.localStorage.getItem(key), SESSION_STORAGE_KEY),
    ).toBeNull();

    // Дополнительная проверка через API: прежняя сессия действительно отозвана.
    const meAfterLogout = await page.request.get(`${API_PREFIX}/auth/me`, {
      headers: { Authorization: `Bearer ${tokenBeforeLogout}` },
    });
    expect(meAfterLogout.status()).toBe(401);
    expect(await meAfterLogout.json()).toMatchObject({ code: 'unauthorized' });
  });

  test('T02. Поиск «Кабель» → «Блокнот» обновляет выдачу без перезагрузки и согласуется с исходным каталогом', async ({
    page,
    originalCatalog,
  }) => {
    expect(originalCatalog).toHaveLength(10);
    await loginThroughForm(page);
    const cards = page.locator('article.product-card');
    await expect(cards).toHaveCount(originalCatalog.length);
    expect(await readDisplayedCatalogIds(page)).toEqual(
      originalCatalog.map((product) => product.id),
    );
    for (const product of originalCatalog) {
      const card = page.getByTestId(`product-${product.id}`);
      await expect(card).toBeVisible();
      expect(
        normalizeText(await card.innerText()),
        `Карточка ${product.id} должна совпадать с исходным каталогом`,
      ).toBe(
        expectedCatalogCardText(product),
      );
    }

    // Маркер живёт только в JavaScript текущего документа и исчезнет при перезагрузке.
    const marker = `lr5-v20-${Date.now()}`;
    await page.evaluate((value) => {
      (window as unknown as Record<string, string>).__lr5DocumentMarker = value;
    }, marker);

    for (const [term, expectedIds] of [
      ['Кабель', ['p09']],
      ['Блокнот', ['p01']],
    ] as const) {
      const apiProducts = await searchCatalog(page, term);
      const expected = originalCatalog.filter((product) =>
        product.name.toLocaleLowerCase('ru-RU').includes(term.toLocaleLowerCase('ru-RU')),
      );
      expect(expected.map((product) => product.id)).toEqual(expectedIds);
      // Ответ API и карточки интерфейса сверяем с исходными данными каталога.
      expect(apiProducts).toEqual(expected);
      await expect(cards).toHaveCount(expected.length);
      await expect
        .poll(() => readDisplayedCatalogIds(page))
        .toEqual(expected.map((product) => product.id));

      for (const product of expected) {
        const card = page.getByTestId(`product-${product.id}`);
        await expect(card).toBeVisible();
        expect(
          normalizeText(await card.innerText()),
          `Выдача «${term}»: карточка ${product.id} должна совпадать с исходным каталогом`,
        ).toBe(
          expectedCatalogCardText(product),
        );
      }
      await expect(
        page.getByLabel('Поиск по названию', { exact: true }),
      ).toHaveValue(term);
      expect(
        await page.evaluate(
          () => (window as unknown as Record<string, string>).__lr5DocumentMarker,
        ),
      ).toBe(marker);
      expect(new URL(page.url()).pathname).toBe('/');
    }
  });

  test('T03a. Добавление двух кабелей и блокнота показывает состав, количество и суммы и сохраняется при повторном открытии', async ({
    page,
    shop,
  }) => {
    await loginThroughForm(page);
    await addTwoCablesAndNotebookThroughUi(page);

    await openCartFromHeader(page);
    await expectCartDisplayed(
      page,
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );
    expect(await shop.getCart()).toEqual(
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );
    expect(await readDisplayedTotals(page)).toEqual(
      TOTALS_TWO_CABLES_ONE_NOTEBOOK,
    );

    // Повторное открытие страницы корзины заново читает сохранённое состояние.
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Корзина', level: 1 }),
    ).toBeVisible();
    await expectCartDisplayed(
      page,
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );
    expect(await shop.getCart()).toEqual(
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );
  });

  test('T03b. Удаление кабеля из двух позиций пересчитывает итог и сохраняется после повторного открытия', async ({
    page,
    shop,
  }, testInfo) => {
    await shop.prepareCartTwoCablesAndNotebook();
    expect(await shop.getCart()).toEqual(
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );
    await loginThroughForm(page);
    await openCartFromHeader(page);
    await expectCartDisplayed(
      page,
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );

    await cartRow(page, 'p09')
      .getByRole('button', { name: 'Удалить: Кабель', exact: true })
      .click();
    await expect(cartRow(page, 'p09')).toHaveCount(0);
    await expect(cartRow(page, 'p01')).toBeVisible();
    await expect(
      cartRow(page, 'p01').getByRole('spinbutton', { name: 'Количество: Блокнот' }),
    ).toHaveValue('1');
    await testInfo.attach('cart-after-delete-cable.png', {
      body: await page.screenshot({ type: 'png', fullPage: true }),
      contentType: 'image/png',
    });

    // После удаления кабеля должен остаться только блокнот: 90,00 + 300,00 = 390,00 ₽.
    expect
      .soft(
        await readDisplayedTotals(page),
        'После удаления кабеля интерфейс должен пересчитать итог для одного блокнота',
      )
      .toEqual(DISPLAYED_TOTALS_NOTEBOOK_ONLY);
    expect
      .soft(
        await shop.getCart(),
        'Удаление кабеля должно сохраниться на сервере: остаётся только блокнот',
      )
      .toEqual(EXPECTED_CART_NOTEBOOK_ONLY);

    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Корзина', level: 1 }),
    ).toBeVisible();
    await expect
      .poll(async () => (await readDisplayedCartItemIds(page)).length)
      .toBeGreaterThan(0);
    expect
      .soft(
        await readDisplayedCartItemIds(page),
        'После повторного открытия корзины кабель не должен возвращаться',
      )
      .toEqual(['p01']);
    await expect(page.locator('dl.totals > div')).toHaveCount(4);
    expect
      .soft(
        await readDisplayedTotals(page),
        'Повторно открытая корзина должна показывать итог для одного блокнота',
      )
      .toEqual(DISPLAYED_TOTALS_NOTEBOOK_ONLY);
  });

  test('T03c. Удаление блокнота из двух позиций оставляет два кабеля, пересчитывает итог и сохраняется', async ({
    page,
    shop,
  }, testInfo) => {
    await shop.prepareCartTwoCablesAndNotebook();
    await loginThroughForm(page);
    await openCartFromHeader(page);
    await expectCartDisplayed(
      page,
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );

    await cartRow(page, 'p01')
      .getByRole('button', { name: 'Удалить: Блокнот', exact: true })
      .click();
    await expect(cartRow(page, 'p01')).toHaveCount(0);
    await expect(cartRow(page, 'p09')).toBeVisible();
    await expect(
      cartRow(page, 'p09').getByRole('spinbutton', { name: 'Количество: Кабель' }),
    ).toHaveValue('2');
    await testInfo.attach('cart-after-delete-notebook.png', {
      body: await page.screenshot({ type: 'png', fullPage: true }),
      contentType: 'image/png',
    });

    // Если бы кабель исчез из двух позиций: 800,00 + 300,00 = 1 100,00 ₽.
    expect
      .soft(
        await readDisplayedTotals(page),
        'После удаления блокнота интерфейс должен пересчитать итог для двух кабелей',
      )
      .toEqual(DISPLAYED_TOTALS_TWO_CABLES_ONLY);
    expect
      .soft(
        await shop.getCart(),
        'Удаление блокнота должно сохраниться на сервере: остаются только два кабеля',
      )
      .toEqual(EXPECTED_CART_TWO_CABLES_ONLY);

    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Корзина', level: 1 }),
    ).toBeVisible();
    await expect
      .poll(async () => (await readDisplayedCartItemIds(page)).length)
      .toBeGreaterThan(0);
    expect
      .soft(
        await readDisplayedCartItemIds(page),
        'После повторного открытия корзины блокнот не должен возвращаться',
      )
      .toEqual(['p09']);
    await expect(page.locator('dl.totals > div')).toHaveCount(4);
    expect
      .soft(
        await readDisplayedTotals(page),
        'Повторно открытая корзина должна показывать итог для двух кабелей',
      )
      .toEqual(DISPLAYED_TOTALS_TWO_CABLES_ONLY);
  });

  test('T04. Адрес из пробелов отклоняется сервером без создания заказа и без изменения корзины', async ({
    page,
    shop,
  }, testInfo) => {
    await shop.prepareCartTwoCablesAndNotebook();
    expect(await shop.getOrders()).toEqual([]);
    await loginThroughForm(page);
    await openCartFromHeader(page);
    await expectCartDisplayed(
      page,
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );

    const recipient = page.getByLabel('Имя получателя', { exact: true });
    const address = page.getByLabel('Адрес доставки', { exact: true });
    await expect(recipient).toHaveValue(CREDENTIALS.username);
    await recipient.fill(ORDER_FOR_SELF.recipient);
    await address.fill(WHITESPACE_ONLY_ADDRESS);

    // Это ограничение именно HTML-формы: пробелы делают значение непустым.
    const validity = await address.evaluate((element) => {
      const textarea = element as HTMLTextAreaElement;
      return {
        valid: textarea.checkValidity(),
        valueMissing: textarea.validity.valueMissing,
        valueLength: textarea.value.length,
      };
    });
    expect(validity).toEqual({
      valid: true,
      valueMissing: false,
      valueLength: WHITESPACE_ONLY_ADDRESS.length,
    });

    const orderPostPromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${API_PREFIX}/orders`,
    );
    const cartRefreshPromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname === `${API_PREFIX}/cart`,
    );
    await page
      .getByRole('button', { name: 'Оформить заказ', exact: true })
      .click();
    const orderResponse = await orderPostPromise;
    await cartRefreshPromise;

    // Форма отправила запрос: значит, отказ пришёл от сервера, а не от браузера.
    expect(orderResponse.status()).toBe(400);
    expect(orderResponse.request().postDataJSON()).toEqual({
      recipient: ORDER_FOR_SELF.recipient,
      address: WHITESPACE_ONLY_ADDRESS,
    });
    expect(await orderResponse.json()).toEqual({
      code: 'bad_request',
      message: ORDER_REJECTION_MESSAGE,
    });
    await expect(page.getByRole('alert')).toHaveText(ORDER_REJECTION_MESSAGE);
    expect(new URL(page.url()).pathname).toBe('/cart');
    await testInfo.attach('rejected-order-empty-cart.png', {
      body: await page.screenshot({ type: 'png', fullPage: true }),
      contentType: 'image/png',
    });

    // Дополнительная проверка через API: отклонённая попытка не создала заказ.
    expect(await shop.getOrders()).toEqual([]);
    await expect(
      page.getByRole('heading', { name: 'Мои заказы', level: 1 }),
    ).toHaveCount(0);

    // Ключевое требование к отказу: корзина должна остаться прежней.
    expect
      .soft(
        await shop.getCart(),
        'После HTTP 400 корзина на сервере должна сохранить обе позиции и суммы',
      )
      .toEqual(EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK);
    await expect(
      cartRow(page, 'p09'),
      'После отказа корзина в интерфейсе не должна стать пустой',
    ).toBeVisible();
  });

  test('T05. Покупка двух кабелей и блокнота без промокода сохраняет состав, цены, количества, доставку и итог', async ({
    page,
    shop,
  }, testInfo) => {
    await loginThroughForm(page);
    await addTwoCablesAndNotebookThroughUi(page);
    expect(await shop.getCart()).toEqual(
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );

    await openCartFromHeader(page);
    await expectCartDisplayed(
      page,
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );
    await expect(page.getByLabel('Промокод', { exact: true })).toHaveValue('');
    expect((await shop.getCart()).promo_code).toBe('');

    const recipient = page.getByLabel('Имя получателя', { exact: true });
    const address = page.getByLabel('Адрес доставки', { exact: true });
    await recipient.fill(ORDER_FOR_SELF.recipient);
    await address.fill(ORDER_FOR_SELF.address);
    const orderResponsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${API_PREFIX}/orders`,
    );
    await page
      .getByRole('button', { name: 'Оформить заказ', exact: true })
      .click();
    const orderResponse = await orderResponsePromise;
    expect(orderResponse.status()).toBe(201);
    const order = (await orderResponse.json()) as Order;
    expect(uuidIsWellFormed(order.id)).toBe(true);
    expect(order).toMatchObject({
      recipient: ORDER_FOR_SELF.recipient,
      address: ORDER_FOR_SELF.address,
      subtotal: 89000,
      discount: 0,
      delivery: 30000,
      total: 119000,
    });
    await testInfo.attach('order-created.json', {
      body: JSON.stringify({ httpStatus: orderResponse.status(), order }, null, 2),
      contentType: 'application/json',
    });

    // Подтверждаем, что снимок заказа сохранил те же позиции, что были в корзине.
    expect
      .soft(
        order.items,
        'Снимок заказа должен сохранять две единицы кабеля: quantity=2, line_total=80000',
      )
      .toEqual(EXPECTED_ITEMS_TWO_CABLES_ONE_NOTEBOOK);

    await expect(page).toHaveURL(new RegExp(`/orders/${order.id}$`));
    await expect(
      page.getByRole('heading', {
        name: `Заказ № ${order.id.slice(0, 8)}`,
        level: 1,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: new RegExp(`^${OK_SUCCESS}$`) }),
    ).toBeVisible();

    const panel = orderCompositionPanel(page);
    await expect(panel.getByText(ORDER_FOR_SELF.recipient, { exact: true })).toBeVisible();
    await expect(panel.getByText(ORDER_FOR_SELF.address, { exact: true })).toBeVisible();
    const cableRowText = normalizeText(
      await orderItemRow(page, 'Кабель').innerText(),
    );
    await testInfo.attach('order-detail-cable-row.txt', {
      body: cableRowText,
      contentType: 'text/plain',
    });
    await testInfo.attach('order-details-incorrect-quantity.png', {
      body: await page.screenshot({ type: 'png', fullPage: true }),
      contentType: 'image/png',
    });
    expect
      .soft(
        cableRowText,
        'В деталях заказа строка кабеля должна показывать 2 шт. × 400,00 ₽ при цене строки 800,00 ₽',
      )
      .toContain('2 шт. × 400,00 ₽');
    await expect(orderItemRow(page, 'Кабель')).toContainText('800,00 ₽');
    await expect(orderItemRow(page, 'Блокнот')).toContainText('1 шт. × 90,00 ₽');
    await expect(orderItemRow(page, 'Блокнот')).toContainText('90,00 ₽');
    await expect(page.locator('dl.totals > div')).toHaveCount(4);
    expect(await readDisplayedTotals(page)).toEqual(
      TOTALS_TWO_CABLES_ONE_NOTEBOOK,
    );

    // Успешный заказ обязан очистить корзину и на сервере, и в интерфейсе.
    expect(await shop.getCart()).toEqual(EMPTY_CART);
    await openCartFromHeader(page);
    await expectEmptyCartDisplayed(page);
    expect(await shop.getCart()).toEqual(EMPTY_CART);

    // Дополнительная проверка через API: списанные остатки соответствуют двум кабелям и блокноту.
    const stockAfter = Object.fromEntries(
      (await shop.getProducts()).map((product) => [product.id, product.stock]),
    );
    expect(stockAfter).toMatchObject({ p09: 38, p01: 29 });
    expect(await shop.getOrder(order.id)).toEqual(order);
  });

  test('T06. Повторная покупка другому получателю создаёт отдельный заказ и не изменяет первый', async ({
    page,
    shop,
  }, testInfo) => {
    // Вариант 20: именованные шаги и измеряемые величины для запусков А и В.
    const firstOrder = await test.step(
      'T06-1. Подготовить первый заказ для получателя А',
      async () => {
        expect(await shop.prepareCartTwoCablesAndNotebook()).toEqual(
          EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
        );
        const firstResponse = await shop.createOrderRequest(
          ORDER_FOR_SELF.recipient,
          ORDER_FOR_SELF.address,
        );
        expect(firstResponse.status()).toBe(201);
        const created = (await firstResponse.json()) as Order;
        expect(uuidIsWellFormed(created.id)).toBe(true);
        return created;
      },
    );
    const firstBeforeRepeat = await test.step(
      'T06-1. Сохранить исходный снимок первого заказа',
      async () => {
        const saved = await shop.getOrder(firstOrder.id);
        expect(saved).toEqual(firstOrder);
        await testInfo.attach('first-order-before-repeat.json', {
          body: JSON.stringify(saved, null, 2),
          contentType: 'application/json',
        });
        return saved;
      },
    );

    await loginThroughForm(page);
    await headerLink(page, 'Мои заказы').click();
    await expect(
      page.getByRole('heading', { name: 'Мои заказы', level: 1 }),
    ).toBeVisible();
    await expect(page.locator('a.order-row')).toHaveCount(1);
    await expect(
      page.locator(`a.order-row[href="/orders/${firstOrder.id}"]`),
    ).toBeVisible();

    // Повторная покупка того же набора, но для другого получателя — в браузере.
    await selectCatalogFromHeader(page);
    await addTwoCablesAndNotebookThroughUi(page);
    expect(await shop.getCart()).toEqual(
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );
    await openCartFromHeader(page);
    await expectCartDisplayed(
      page,
      EXPECTED_CART_WITH_TWO_CABLES_AND_NOTEBOOK,
    );
    await page
      .getByLabel('Имя получателя', { exact: true })
      .fill(ORDER_FOR_OTHER_RECIPIENT.recipient);
    await page
      .getByLabel('Адрес доставки', { exact: true })
      .fill(ORDER_FOR_OTHER_RECIPIENT.address);
    const secondResponsePromise = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `${API_PREFIX}/orders`,
    );
    await page
      .getByRole('button', { name: 'Оформить заказ', exact: true })
      .click();
    const secondResponse = await secondResponsePromise;
    expect(secondResponse.status()).toBe(201);
    const secondOrder = (await secondResponse.json()) as Order;

    let stockAfter: Record<string, number> = {};
    await test.step(
      'T06-2. Сопоставить идентификаторы и получателей двух покупок',
      async () => {
        const historyAfter = await shop.getOrders();
        const firstAfterRepeat = await shop.getOrder(firstOrder.id);
        const productsAfter = await shop.getProducts();
        stockAfter = Object.fromEntries(
          productsAfter.map((product) => [product.id, product.stock]),
        );
        const measurements = {
          firstOrder: {
            id: firstOrder.id,
            recipientBeforeRepeat: firstBeforeRepeat.recipient,
            createdAt: firstBeforeRepeat.created_at,
            total: firstBeforeRepeat.total,
          },
          secondPurchaseResponse: {
            id: secondOrder.id,
            recipient: secondOrder.recipient,
            createdAt: secondOrder.created_at,
            total: secondOrder.total,
          },
          savedFirstOrderReadAfterRepeat: {
            id: firstAfterRepeat.id,
            recipient: firstAfterRepeat.recipient,
            createdAt: firstAfterRepeat.created_at,
          },
          history: historyAfter.map((entry) => ({
            id: entry.id,
            recipient: entry.recipient,
          })),
          stockAfterTwoPurchases: { p09: stockAfter.p09, p01: stockAfter.p01 },
        };
        // Только нейтральные идентификаторы и тестовые получатели А/Б; без секретов.
        console.log(`[T06 measurements] ${JSON.stringify(measurements)}`);
        await testInfo.attach('orders-after-repeat.json', {
          body: JSON.stringify(
            {
              ...measurements,
              firstOrderBeforeRepeat: firstBeforeRepeat,
              secondOrderResponse: secondOrder,
              historyAfterRepeat: historyAfter,
              firstOrderReadBySavedIdAfterRepeat: firstAfterRepeat,
            },
            null,
            2,
          ),
          contentType: 'application/json',
        });

        // Первая невыполненная проверка: новый заказ получил идентификатор первого.
        expect
          .soft(
            secondOrder.id,
            'Повторная покупка должна получить новый уникальный идентификатор заказа',
          )
          .not.toBe(firstOrder.id);
        expect
          .soft(
            historyAfter,
            'После двух успешных покупок история должна содержать два заказа',
          )
          .toHaveLength(2);
        expect
          .soft(
            new Set(historyAfter.map((entry) => entry.id)).size,
            'В истории должно быть два различных идентификатора заказов',
          )
          .toBe(2);
        expect
          .soft(
            firstAfterRepeat,
            'Второй заказ не должен перезаписывать получателя, адрес, время и данные первого',
          )
          .toEqual(firstBeforeRepeat);
        expect
          .soft(
            secondOrder.items,
            'Снимок второго заказа также должен хранить две единицы кабеля',
          )
          .toEqual(EXPECTED_ITEMS_TWO_CABLES_ONE_NOTEBOOK);
      },
    );

    // Второй заказ доступен по адресу, на который перевёл интерфейс.
    await expect(page).toHaveURL(new RegExp(`/orders/${secondOrder.id}$`));
    await expect(
      page.getByRole('heading', {
        name: `Заказ № ${secondOrder.id.slice(0, 8)}`,
        level: 1,
      }),
    ).toBeVisible();
    await expect(
      page.getByRole('status').filter({ hasText: new RegExp(`^${OK_SUCCESS}$`) }),
    ).toBeVisible();
    await expect(
      orderCompositionPanel(page).getByText(ORDER_FOR_OTHER_RECIPIENT.recipient, {
        exact: true,
      }),
    ).toBeVisible();
    await expect(
      orderCompositionPanel(page).getByText(ORDER_FOR_OTHER_RECIPIENT.address, {
        exact: true,
      }),
    ).toBeVisible();
    expect(await readDisplayedTotals(page)).toEqual(
      TOTALS_TWO_CABLES_ONE_NOTEBOOK,
    );
    await testInfo.attach('second-order-details.png', {
      body: await page.screenshot({ type: 'png', fullPage: true }),
      contentType: 'image/png',
    });

    // API подтверждает, что остатки списаны за обе покупки: 40→38→36 и 30→29→28.
    expect(stockAfter).toMatchObject({ p09: 36, p01: 28 });
    expect(await shop.getOrder(secondOrder.id)).toEqual(secondOrder);

    // Пытаемся открыть оба заказа по ссылкам истории.
    await headerLink(page, 'Мои заказы').click();
    await expect(
      page.getByRole('heading', { name: 'Мои заказы', level: 1 }),
    ).toBeVisible();
    const orderLinks = page.locator('a.order-row');
    await expect(orderLinks.first()).toBeVisible();
    const hrefs = await orderLinks.evaluateAll((links) =>
      links.map((link) => link.getAttribute('href')),
    );
    await testInfo.attach('history-and-links-after-repeat.json', {
      body: JSON.stringify(
        {
          firstOrderId: firstOrder.id,
          secondOrderIdReturnedByApi: secondOrder.id,
          ordersAreDistinct: secondOrder.id !== firstOrder.id,
          expectedHistoryCardCount: 2,
          actualHistoryCardCount: hrefs.length,
          actualHistoryHrefs: hrefs,
        },
        null,
        2,
      ),
      contentType: 'application/json',
    });
    await testInfo.attach('history-after-repeat.png', {
      body: await page.screenshot({ type: 'png', fullPage: true }),
      contentType: 'image/png',
    });
    expect
      .soft(
        hrefs.length,
        'История должна содержать отдельные ссылки на оба заказа',
      )
      .toBe(2);
    expect
      .soft(
        new Set(hrefs).size,
        'Ссылки истории должны вести на два разных заказа',
      )
      .toBe(2);

    // Сохранённая ссылка первого заказа всё ещё должна открывать данные первого получателя.
    await page.goto(`/orders/${firstOrder.id}`);
    await expect(
      page.getByRole('heading', {
        name: `Заказ № ${firstOrder.id.slice(0, 8)}`,
        level: 1,
      }),
    ).toBeVisible();
    const reopenedFirstPanel = orderCompositionPanel(page);
    await expect(reopenedFirstPanel).toBeVisible();
    const reopenedText = normalizeText(await reopenedFirstPanel.innerText());
    await testInfo.attach('first-order-link-after-repeat.json', {
      body: JSON.stringify(
        {
          savedLink: `/orders/${firstOrder.id}`,
          expectedRecipient: ORDER_FOR_SELF.recipient,
          expectedAddress: ORDER_FOR_SELF.address,
          displayedText: reopenedText,
        },
        null,
        2,
      ),
      contentType: 'application/json',
    });
    await testInfo.attach('saved-first-link-shows-second-recipient.png', {
      body: await page.screenshot({ type: 'png', fullPage: true }),
      contentType: 'image/png',
    });
    expect
      .soft(
        reopenedText,
        'По сохранённой ссылке первого заказа должен отображаться его первоначальный получатель',
      )
      .toContain(ORDER_FOR_SELF.recipient);
    expect
      .soft(
        reopenedText,
        'По сохранённой ссылке первого заказа должен отображаться его первоначальный адрес',
      )
      .toContain(ORDER_FOR_SELF.address);
    expect
      .soft(
        reopenedText,
        'Данные второго получателя не должны отображаться в первом заказе',
      )
      .not.toContain(ORDER_FOR_OTHER_RECIPIENT.recipient);
  });
});
