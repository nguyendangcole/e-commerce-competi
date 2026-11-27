/**
 * Storefront domain objects.
 *
 * These deliberately mirror the Haravan (pre-sections Shopify) Liquid drops the
 * Aura Fashion theme was written against — same field names, snake_case — so
 * every snippet ports to a component one line at a time, and the JSON served at
 * /products/<handle>.js and /cart.js is exactly what assets/theme.js expects.
 *
 * MONEY: every price field is in SUBUNITS (VND × 100), exactly as Haravan
 * reports it (HANDOVER 3.8). The database stores plain VND; the data layer
 * multiplies on the way out. Format with money() from lib/liquid.ts.
 */

export interface Image {
  id?: number;
  src: string;
  alt: string | null;
  position?: number;
  variant_ids?: number[];
}

export interface Variant {
  id: number;
  product_id: number;
  title: string;
  option1: string | null;
  option2: string | null;
  option3: string | null;
  options: string[];
  sku: string | null;
  barcode: string | null;
  price: number;
  compare_at_price: number;
  available: boolean;
  inventory_quantity: number;
  inventory_management: string | null;
  inventory_policy: 'deny' | 'continue';
  requires_shipping: boolean;
  weight: number;
  image: Image | null;
  featured_image: Image | null;
}

export interface Product {
  id: number;
  handle: string;
  title: string;
  url: string;
  /** Rich-text HTML. */
  description: string;
  /** Plain-text summary ("Trích dẫn"). */
  summary: string;
  vendor: string;
  type: string;
  tags: string[];
  /** Option names, e.g. ['Color', 'Size']. */
  options: string[];
  variants: Variant[];
  images: Image[];
  featured_image: Image | null;
  price: number;
  price_min: number;
  price_max: number;
  price_varies: boolean;
  compare_at_price: number;
  compare_at_price_min: number;
  compare_at_price_max: number;
  available: boolean;
  /** Handles of every collection the product belongs to. */
  collection_handles: string[];
  seo_title: string | null;
  seo_description: string | null;
  published: boolean;
  created_at: string;
}

export interface Collection {
  id: number;
  handle: string;
  title: string;
  url: string;
  description: string;
  image: Image | null;
  /** Default sort, Haravan names: manual, best-selling, title-ascending, price-ascending, created-descending, … */
  sort_order: string;
  products_count: number;
  /** Ordered product handles (manual order). */
  product_handles: string[];
}

export interface Link {
  title: string;
  url: string;
  links: Link[];
}

export interface LinkList {
  handle: string;
  title: string;
  links: Link[];
}

export interface Article {
  id: number;
  handle: string;
  blog_handle: string;
  title: string;
  url: string;
  author: string;
  content: string;
  excerpt: string;
  image: Image | null;
  tags: string[];
  published_at: string;
  comments_count: number;
}

export interface Blog {
  id: number;
  handle: string;
  title: string;
  url: string;
  comments_enabled: boolean;
  all_tags: string[];
}

export interface Page {
  id: number;
  handle: string;
  title: string;
  url: string;
  content: string;
  /** Alternate template suffix: 'contact' → templates/page.contact. */
  template_suffix: string | null;
}

export interface Shop {
  name: string;
  description: string;
  url: string;
  domain: string;
  email: string;
  phone: string;
  address: string;
  currency: string;
  money_format: string;
  money_with_currency_format: string;
}

export interface CartItem {
  /** Haravan reports the variant id as the line id. */
  id: number;
  key: string;
  variant_id: number;
  product_id: number;
  handle: string;
  title: string;
  product_title: string;
  variant_title: string | null;
  variant_options: string[];
  vendor: string;
  sku: string | null;
  url: string;
  image: string | null;
  price: number;
  original_price: number;
  compare_at_price: number;
  line_price: number;
  original_line_price: number;
  quantity: number;
  inventory_quantity: number;
  inventory_management: string | null;
  available: boolean;
  requires_shipping: boolean;
  grams: number;
  properties: Record<string, string> | null;
}

export interface Cart {
  token: string;
  note: string | null;
  attributes: Record<string, string>;
  items: CartItem[];
  item_count: number;
  total_price: number;
  original_total_price: number;
  total_discount: number;
  total_weight: number;
  requires_shipping: boolean;
  currency: string;
}

export interface Address {
  id?: number;
  name: string;
  first_name?: string;
  last_name?: string;
  company?: string | null;
  address1: string;
  address2?: string | null;
  address?: string;
  city: string;
  province: string;
  district?: string | null;
  ward?: string | null;
  country?: string;
  zip?: string | null;
  phone: string;
  default?: boolean;
}

export interface Customer {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  name: string;
  phone: string | null;
  accepts_marketing: boolean;
  addresses: Address[];
  default_address: Address | null;
  orders_count: number;
  total_spent: number;
}

export interface OrderLineItem {
  variant_id: number;
  product_id: number;
  title: string;
  variant_title: string | null;
  sku: string | null;
  url: string;
  image: string | null;
  price: number;
  quantity: number;
  line_price: number;
}

export interface Order {
  id: number;
  name: string;
  order_number: number;
  email: string;
  customer_id: number | null;
  created_at: string;
  financial_status: string;
  fulfillment_status: string;
  cancelled: boolean;
  note: string | null;
  line_items: OrderLineItem[];
  subtotal_price: number;
  shipping_price: number;
  total_price: number;
  payment_method: string;
  shipping_method: string;
  shipping_address: Address;
  url: string;
}

/** Theme Customizer values: config/settings_schema.json defaults + settings_data.json. */
export type Settings = Record<string, any>;

/** Everything a page render reads. Loaded once and cached. */
export interface Catalog {
  shop: Shop;
  settings: Settings;
  products: Product[];
  collections: Collection[];
  linklists: LinkList[];
  blogs: Blog[];
  articles: Article[];
  pages: Page[];
}
