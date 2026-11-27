-- =============================================================================
-- Aura Fashion storefront — Supabase / PostgreSQL schema
--
-- Run once in the Supabase SQL editor (or `psql -f supabase/schema.sql`), then
-- `npm run seed:supabase` to load the demo catalogue from data/seed/*.json.
--
-- Money columns hold plain VND (199000 = 199.000₫). The app multiplies by 100
-- on read because the theme's JavaScript expects Haravan subunits.
--
-- The storefront talks to the database from the server only, with the
-- service-role key, so RLS is enabled with no public policies: nothing is
-- readable with the anon key unless you add a policy on purpose.
-- =============================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Store configuration
-- ---------------------------------------------------------------------------
-- key 'shop'  → { name, description, email, phone, address, currency, money_format, … }
-- key 'theme' → Theme Customizer values (config/settings_data.json "current")
create table if not exists store_settings (
  key         text primary key,
  value       jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------
create table if not exists products (
  id               bigserial primary key,
  handle           text not null unique,
  title            text not null,
  description      text not null default '',       -- rich-text HTML
  summary          text not null default '',       -- "Trích dẫn"
  vendor           text not null default '',
  product_type     text not null default '',
  tags             text[] not null default '{}',
  options          text[] not null default '{}',   -- option names, e.g. {Màu sắc,Kích cỡ}
  seo_title        text,
  seo_description  text,
  published        boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists products_tags_idx on products using gin (tags);

create table if not exists product_images (
  id          bigserial primary key,
  product_id  bigint not null references products(id) on delete cascade,
  src         text not null,
  alt         text,
  position    int not null default 1
);
create index if not exists product_images_product_idx on product_images (product_id, position);

create table if not exists variants (
  id                    bigserial primary key,
  product_id            bigint not null references products(id) on delete cascade,
  position              int not null default 1,
  option1               text,
  option2               text,
  option3               text,
  sku                   text,
  barcode               text,
  price                 bigint not null default 0,   -- VND
  compare_at_price      bigint not null default 0,   -- VND, 0 = not on sale
  inventory_quantity    int not null default 0,
  inventory_management  text default 'haravan',      -- null = not tracked
  inventory_policy      text not null default 'deny' check (inventory_policy in ('deny', 'continue')),
  requires_shipping     boolean not null default true,
  weight                int not null default 0,      -- grams
  image_id              bigint references product_images(id) on delete set null
);
create index if not exists variants_product_idx on variants (product_id, position);

create table if not exists collections (
  id           bigserial primary key,
  handle       text not null unique,
  title        text not null,
  description  text not null default '',
  image_url    text,
  sort_order   text not null default 'manual',
  -- Automated ("smart") collection: products carrying ANY of these tags join it.
  rule_tags    text[],
  published    boolean not null default true,
  created_at   timestamptz not null default now()
);

create table if not exists collection_products (
  collection_id  bigint not null references collections(id) on delete cascade,
  product_id     bigint not null references products(id) on delete cascade,
  position       int not null default 1,
  primary key (collection_id, product_id)
);

-- ---------------------------------------------------------------------------
-- Navigation (Haravan "linklists"), two levels of nesting via parent_id
-- ---------------------------------------------------------------------------
create table if not exists menus (
  handle  text primary key,
  title   text not null
);

create table if not exists menu_links (
  id           bigserial primary key,
  menu_handle  text not null references menus(handle) on delete cascade on update cascade,
  parent_id    bigint references menu_links(id) on delete cascade,
  title        text not null,
  url          text not null,
  position     int not null default 1
);
create index if not exists menu_links_menu_idx on menu_links (menu_handle, parent_id, position);

-- ---------------------------------------------------------------------------
-- Content
-- ---------------------------------------------------------------------------
create table if not exists pages (
  id               bigserial primary key,
  handle           text not null unique,
  title            text not null,
  content          text not null default '',
  template_suffix  text,          -- contact | about | policy | wishlist | null
  published        boolean not null default true,
  created_at       timestamptz not null default now()
);

create table if not exists blogs (
  id                bigserial primary key,
  handle            text not null unique,
  title             text not null,
  comments_enabled  boolean not null default true
);

create table if not exists articles (
  id            bigserial primary key,
  blog_id       bigint not null references blogs(id) on delete cascade,
  handle        text not null,
  title         text not null,
  author        text not null default '',
  content       text not null default '',
  excerpt       text not null default '',
  image_url     text,
  tags          text[] not null default '{}',
  published     boolean not null default true,
  published_at  timestamptz not null default now(),
  unique (blog_id, handle)
);
create index if not exists articles_blog_idx on articles (blog_id, published_at desc);

create table if not exists article_comments (
  id          bigserial primary key,
  article_id  bigint not null references articles(id) on delete cascade,
  author      text not null,
  email       text not null,
  body        text not null,
  status      text not null default 'pending' check (status in ('pending', 'published', 'spam')),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Customers & orders
-- ---------------------------------------------------------------------------
create table if not exists customers (
  id                  bigserial primary key,
  email               text not null unique,
  password_hash       text,                      -- scrypt, see lib/auth.ts
  first_name          text not null default '',
  last_name           text not null default '',
  phone               text,
  accepts_marketing   boolean not null default false,
  reset_token         text,
  reset_expires_at    timestamptz,
  created_at          timestamptz not null default now()
);

create table if not exists customer_addresses (
  id           bigserial primary key,
  customer_id  bigint not null references customers(id) on delete cascade,
  first_name   text not null default '',
  last_name    text not null default '',
  company      text,
  address1     text not null default '',
  address2     text,
  ward         text,
  district     text,
  city         text not null default '',
  province     text not null default '',
  country      text not null default 'Vietnam',
  zip          text,
  phone        text not null default '',
  is_default   boolean not null default false
);
create index if not exists customer_addresses_customer_idx on customer_addresses (customer_id);

create sequence if not exists order_number_seq start 1001;

create table if not exists orders (
  id                  bigserial primary key,
  order_number        int not null unique default nextval('order_number_seq'),
  customer_id         bigint references customers(id) on delete set null,
  email               text not null,
  phone               text,
  note                text,
  financial_status    text not null default 'pending',     -- pending | paid | refunded
  fulfillment_status  text not null default 'unfulfilled', -- unfulfilled | fulfilled
  cancelled           boolean not null default false,
  payment_method      text not null default 'cod',         -- cod | bank_transfer
  shipping_method     text not null default 'standard',
  subtotal_price      bigint not null default 0,           -- VND
  shipping_price      bigint not null default 0,           -- VND
  total_price         bigint not null default 0,           -- VND
  shipping_address    jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now()
);
create index if not exists orders_customer_idx on orders (customer_id, created_at desc);

create table if not exists order_line_items (
  id             bigserial primary key,
  order_id       bigint not null references orders(id) on delete cascade,
  variant_id     bigint references variants(id) on delete set null,
  product_id     bigint references products(id) on delete set null,
  title          text not null,
  variant_title  text,
  sku            text,
  url            text,
  image_url      text,
  price          bigint not null,  -- VND
  quantity       int not null check (quantity > 0)
);
create index if not exists order_line_items_order_idx on order_line_items (order_id);

-- Atomic stock decrement used by checkout: fails (returns false) instead of
-- going negative for a variant whose policy is 'deny'.
create or replace function decrement_inventory(p_variant_id bigint, p_quantity int)
returns boolean language plpgsql as $$
declare updated int;
begin
  update variants
     set inventory_quantity = inventory_quantity - p_quantity
   where id = p_variant_id
     and (inventory_management is null
          or inventory_policy = 'continue'
          or inventory_quantity >= p_quantity);
  get diagnostics updated = row_count;
  return updated = 1;
end $$;

-- Moves every bigserial sequence past the highest id, after rows were inserted
-- with explicit ids (scripts/seed-supabase.mjs calls this).
create or replace function sync_id_sequences()
returns void language plpgsql as $$
declare t text;
begin
  foreach t in array array[
    'products','product_images','variants','collections','menu_links','pages',
    'blogs','articles','article_comments','customers','customer_addresses',
    'orders','order_line_items','contact_messages'
  ] loop
    execute format(
      'select setval(pg_get_serial_sequence(%L, ''id''), greatest((select coalesce(max(id), 0) from %I), 1))',
      t, t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Forms
-- ---------------------------------------------------------------------------
create table if not exists newsletter_subscribers (
  email       text primary key,
  source      text,
  created_at  timestamptz not null default now()
);

create table if not exists contact_messages (
  id          bigserial primary key,
  name        text,
  email       text not null,
  phone       text,
  body        text not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Row level security: server-only access through the service-role key.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'store_settings','products','product_images','variants','collections',
    'collection_products','menus','menu_links','pages','blogs','articles',
    'article_comments','customers','customer_addresses','orders',
    'order_line_items','newsletter_subscribers','contact_messages'
  ] loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- The server connects as service_role (it bypasses RLS). Recent Supabase
-- versions no longer grant table privileges to the API roles by default, so
-- grant them explicitly; anon and authenticated still get nothing. Skipped on
-- a plain PostgreSQL server, which has no service_role.
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant usage on schema public to service_role;
    grant select, insert, update, delete on all tables in schema public to service_role;
    grant usage, select on all sequences in schema public to service_role;
    grant execute on all functions in schema public to service_role;
  end if;
end $$;
