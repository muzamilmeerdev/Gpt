-- Check parent chat ownership in addition to the message owner.
drop policy if exists "Users manage their own messages" on public.messages;
create policy "Users manage their own messages" on public.messages
  for all using (
    auth.uid() = user_id and exists (
      select 1 from public.chats c where c.id = chat_id and c.user_id = auth.uid()
    )
  ) with check (
    auth.uid() = user_id and exists (
      select 1 from public.chats c where c.id = chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists "Users insert their own usage" on public.usage_events;
create policy "Users insert their own usage" on public.usage_events
  for insert with check (
    auth.uid() = user_id and (chat_id is null or exists (
      select 1 from public.chats c where c.id = chat_id and c.user_id = auth.uid()
    ))
  );
