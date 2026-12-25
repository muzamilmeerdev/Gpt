create extension if not exists pgcrypto;

create table if not exists public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'New chat',
  temporary boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  attachments jsonb not null default '[]'::jsonb,
  provider text,
  model text,
  prompt_tokens integer,
  completion_tokens integer,
  created_at timestamptz not null default now()
);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  provider text not null default 'openai',
  model text not null default 'gpt-4o-mini',
  endpoint text,
  encrypted_api_key text,
  temperature numeric(3,2) not null default 0.7 check (temperature between 0 and 2),
  max_tokens integer not null default 2048 check (max_tokens between 1 and 32768),
  updated_at timestamptz not null default now()
);

create table if not exists public.usage_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  chat_id uuid references public.chats(id) on delete set null,
  provider text not null,
  model text not null,
  prompt_tokens integer not null default 0,
  completion_tokens integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists chats_user_updated_idx on public.chats(user_id, updated_at desc);
create index if not exists messages_chat_created_idx on public.messages(chat_id, created_at);
create index if not exists usage_events_user_created_idx on public.usage_events(user_id, created_at desc);

alter table public.chats enable row level security;
alter table public.messages enable row level security;
alter table public.user_settings enable row level security;
alter table public.usage_events enable row level security;

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.chats, public.messages, public.user_settings to authenticated;
grant select, insert on public.usage_events to authenticated;
grant usage, select on sequence public.usage_events_id_seq to authenticated;

create policy "Users manage their own chats" on public.chats
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage their own messages" on public.messages
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users manage their own settings" on public.user_settings
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "Users read their own usage" on public.usage_events
  for select using (auth.uid() = user_id);
create policy "Users insert their own usage" on public.usage_events
  for insert with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'chat-files',
  'chat-files',
  false,
  10485760,
  array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do update set public = false, file_size_limit = 10485760;

create policy "Users read own chat files" on storage.objects
  for select to authenticated using (bucket_id = 'chat-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users upload own chat files" on storage.objects
  for insert to authenticated with check (bucket_id = 'chat-files' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "Users delete own chat files" on storage.objects
  for delete to authenticated using (bucket_id = 'chat-files' and (storage.foldername(name))[1] = auth.uid()::text);
