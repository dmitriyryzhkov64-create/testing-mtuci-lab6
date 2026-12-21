import type { APIRequestContext, APIResponse } from '@playwright/test';
import { API_PREFIX } from './data';

export interface Credentials {
  username: string;
  group: string;
}

export interface Product {
  id: string;
  name: string;
  description: string;
  category_id: string;
  price: number;
  stock: number;
}

export interface CartItem {
  product_id: string;
  name: string;
  price: number;
  quantity: number;
  line_total: number;
}

export interface Cart {
  items: CartItem[];
  promo_code: string;
  subtotal: number;
  discount: number;
  delivery: number;
  total: number;
}

export interface Order {
  id: string;
  created_at: string;
  recipient: string;
  address: string;
  items: CartItem[];
  subtotal: number;
  discount: number;
  delivery: number;
  total: number;
}

interface LoginResponse extends Credentials {
  workspace_id: string;
  access_token: string;
  token_type: 'Bearer';
  expires_at: string;
}

/**
 * Небольшой клиент реального API стенда.
 * Токен живёт только в памяти экземпляра и никогда не записывается в файлы.
 */
export class ShopApi {
  private constructor(
    private readonly request: APIRequestContext,
    private readonly token: string,
  ) {}

  static async login(
    request: APIRequestContext,
    credentials: Credentials,
  ): Promise<ShopApi> {
    const response = await request.post(`${API_PREFIX}/auth/login`, {
      headers: { Accept: 'application/json' },
      data: credentials,
    });
    if (response.status() !== 200) {
      throw new Error(
        `Не удалось войти через API: HTTP ${response.status()} ${await response.text()}`,
      );
    }
    const session = (await response.json()) as LoginResponse;
    return new ShopApi(request, session.access_token);
  }

  private authHeaders(): Record<string, string> {
    return {
      Accept: 'application/json',
      Authorization: `Bearer ${this.token}`,
    };
  }

  /** Восстанавливает исходное состояние только своего пространства. */
  async resetWorkspace(): Promise<void> {
    const response = await this.request.post(
      `${API_PREFIX}/workspace/reset`,
      {
        headers: this.authHeaders(),
        data: { confirm: true },
      },
    );
    if (response.status() !== 204) {
      throw new Error(
        `Сброс пространства не выполнен: HTTP ${response.status()} ${await response.text()}`,
      );
    }
  }

  async logout(): Promise<void> {
    await this.request
      .post(`${API_PREFIX}/auth/logout`, { headers: this.authHeaders() })
      .catch(() => undefined);
  }

  private async readJson<T>(
    response: APIResponse,
    expectedStatus: number,
    operation: string,
  ): Promise<T> {
    if (response.status() !== expectedStatus) {
      throw new Error(
        `${operation}: ожидался HTTP ${expectedStatus}, получен HTTP ${response.status()} ${await response.text()}`,
      );
    }
    return (await response.json()) as T;
  }

  async getProducts(): Promise<Product[]> {
    const response = await this.request.get(`${API_PREFIX}/products`, {
      headers: this.authHeaders(),
    });
    return this.readJson<Product[]>(
      response,
      200,
      'GET /products (исходный каталог)',
    );
  }

  async getCart(): Promise<Cart> {
    const response = await this.request.get(`${API_PREFIX}/cart`, {
      headers: this.authHeaders(),
    });
    return this.readJson<Cart>(response, 200, 'GET /cart');
  }

  async addItem(productId: string, quantity: number): Promise<Cart> {
    const response = await this.request.post(`${API_PREFIX}/cart/items`, {
      headers: this.authHeaders(),
      data: { product_id: productId, quantity },
    });
    return this.readJson<Cart>(
      response,
      200,
      `POST /cart/items (${productId} × ${quantity})`,
    );
  }

  async prepareCartTwoCablesAndNotebook(): Promise<Cart> {
    await this.addItem('p09', 2);
    return this.addItem('p01', 1);
  }

  /** Сырой ответ нужен тесту, чтобы проверить и код, и снимок заказа. */
  async createOrderRequest(recipient: string, address: string): Promise<APIResponse> {
    return this.request.post(`${API_PREFIX}/orders`, {
      headers: this.authHeaders(),
      data: { recipient, address },
    });
  }

  async createOrder(recipient: string, address: string): Promise<Order> {
    const response = await this.createOrderRequest(recipient, address);
    return this.readJson<Order>(response, 201, 'POST /orders');
  }

  async getOrders(): Promise<Order[]> {
    const response = await this.request.get(`${API_PREFIX}/orders`, {
      headers: this.authHeaders(),
    });
    return this.readJson<Order[]>(response, 200, 'GET /orders');
  }

  async getOrder(orderId: string): Promise<Order> {
    const response = await this.request.get(
      `${API_PREFIX}/orders/${encodeURIComponent(orderId)}`,
      { headers: this.authHeaders() },
    );
    return this.readJson<Order>(
      response,
      200,
      `GET /orders/${orderId}`,
    );
  }
}
