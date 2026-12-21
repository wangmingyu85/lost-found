-- 拾光 · 校园失物招领平台 建表脚本（在 Supabase SQL Editor 里执行一次）

create table if not exists public.lost_found_items (
  id bigserial primary key,
  type text not null check (type in ('lost', 'found')),          -- lost=寻物启事, found=失物招领
  title text not null,                                           -- 物品名称
  category text not null default '其他',                          -- 物品类别
  location text not null,                                        -- 丢失 / 拾获地点
  happened_at date,                                              -- 丢失 / 拾获日期
  description text not null default '',                          -- 详细描述 / 特征
  contact_name text not null,                                    -- 联系人称呼
  contact_way text not null,                                     -- 联系方式
  status text not null default 'open' check (status in ('open', 'matched', 'returned')),  -- open=待认领, matched=认领中, returned=已归还
  claim_by text,                                                 -- 认领人称呼
  claim_note text,                                               -- 认领说明 / 物品特征
  claimed_at timestamptz,                                        -- 认领时间
  created_at timestamptz not null default now()
);

create index if not exists lost_found_items_created_at_idx on public.lost_found_items (created_at desc);
create index if not exists lost_found_items_status_idx on public.lost_found_items (status);
create index if not exists lost_found_items_type_idx on public.lost_found_items (type);

-- 教学演示用：关闭 RLS，让前端通过 anon key 经 Express 接口读写
alter table public.lost_found_items disable row level security;
