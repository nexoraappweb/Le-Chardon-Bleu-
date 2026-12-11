-- DASHMADE V2.0 — schéma initial.
-- Accès exclusivement via le serveur DASHMADE avec la clé service_role.
-- RLS activée SANS politique publique : la clé anon ne peut rien lire ni écrire.

create table if not exists settings (id text primary key, value jsonb, created_at timestamptz default now());
create table if not exists texts (id text primary key, value text, created_at timestamptz default now());

create table if not exists catalog_items (
  id text primary key, kind text not null check (kind in ('widget','format','style','color','ambiance')),
  label text not null, description text default '', emoji text default '', meta jsonb default '{}'::jsonb,
  active boolean default true, sort int default 0, created_at timestamptz default now()
);

create table if not exists offers (
  id text primary key, name text not null, tagline text default '', price_cents int not null check (price_cents >= 0),
  compare_cents int, badge text default '', popular boolean default false, max_widgets int not null default 1,
  variants boolean default false, features jsonb default '[]'::jsonb, active boolean default true, sort int default 0,
  provisional boolean default true, created_at timestamptz default now()
);

create table if not exists discount_rules (
  id text primary key, label text not null, percent int not null check (percent between 1 and 90),
  weight int not null default 1 check (weight >= 0), active boolean default false, created_at timestamptz default now()
);

create table if not exists testimonials (
  id text primary key, author text not null, source text default '', stars int default 5 check (stars between 1 and 5),
  body text not null, verified boolean default false, active boolean default true, sort int default 0, created_at timestamptz default now()
);

create table if not exists faqs (
  id text primary key, question text not null, answer text not null, active boolean default true, sort int default 0,
  created_at timestamptz default now()
);

create table if not exists assets (
  id text primary key, kind text not null, name text default '', mime text not null, data text not null,
  created_at timestamptz default now()
);

create table if not exists sessions (
  id text primary key, selections jsonb default '{}'::jsonb, answers jsonb default '{}'::jsonb, discount jsonb,
  scratched_at timestamptz, ip_hash text, created_at timestamptz default now()
);
create index if not exists sessions_ip_scratched on sessions (ip_hash, scratched_at);

create table if not exists customers (
  id text primary key, email text not null unique, name text default '', phone text default '', orders_count int default 0,
  created_at timestamptz default now()
);

create table if not exists orders (
  id text primary key, session_id text references sessions(id) on delete set null, offer_id text, offer_name text,
  config jsonb not null, email text not null, name text not null, phone text default '',
  subtotal_cents int not null, discount_percent int not null default 0, discount_cents int not null default 0,
  total_cents int not null check (total_cents >= 50), currency text not null default 'eur',
  status text not null default 'pending' check (status in ('pending','paid','failed','canceled','refunded')),
  stripe_session_id text, download_token text not null, paid_at timestamptz, created_at timestamptz default now()
);
create index if not exists orders_email on orders (email);
create index if not exists orders_stripe on orders (stripe_session_id);

create table if not exists order_files (
  id text primary key, order_id text not null references orders(id) on delete cascade, name text not null,
  mime text not null, size int not null, data text not null, created_at timestamptz default now()
);
create index if not exists order_files_order on order_files (order_id);

alter table settings enable row level security;
alter table texts enable row level security;
alter table catalog_items enable row level security;
alter table offers enable row level security;
alter table discount_rules enable row level security;
alter table testimonials enable row level security;
alter table faqs enable row level security;
alter table assets enable row level security;
alter table sessions enable row level security;
alter table customers enable row level security;
alter table orders enable row level security;
alter table order_files enable row level security;
-- Aucune politique : seul le serveur (service_role, qui contourne la RLS) accède aux données.
