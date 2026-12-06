-- Instagram Pro Features: Carousel, Reels, Scheduling, Comment/DM Automations.
begin;

alter table public.creator_instagram_posts
  add column if not exists media_kind text not null default 'image',
  add column if not exists extra_media_urls jsonb not null default '[]'::jsonb,
  add column if not exists scheduled_for timestamptz;

alter table public.creator_instagram_posts
  drop constraint if exists creator_instagram_posts_media_kind_check;
alter table public.creator_instagram_posts
  add constraint creator_instagram_posts_media_kind_check
  check (media_kind in ('image', 'carousel', 'reel'));

alter table public.creator_instagram_posts
  drop constraint if exists creator_instagram_posts_status_check;
alter table public.creator_instagram_posts
  add constraint creator_instagram_posts_status_check
  check (status in ('awaiting_upload', 'scheduled', 'creating', 'processing', 'publishing', 'published', 'failed', 'uncertain'));

create table if not exists public.creator_instagram_automations (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references public.stores(id) on delete cascade,
  post_id uuid references public.creator_instagram_posts(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  media_id text,
  keyword text not null,
  comment_reply text not null,
  dm_message text not null,
  active boolean not null default true,
  triggers_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists creator_instagram_automations_store_idx
  on public.creator_instagram_automations(store_id, created_at desc);

create index if not exists creator_instagram_automations_media_idx
  on public.creator_instagram_automations(media_id)
  where active = true;

alter table public.creator_instagram_automations enable row level security;
revoke all on public.creator_instagram_automations from anon, authenticated;
grant all on public.creator_instagram_automations to service_role;

commit;
