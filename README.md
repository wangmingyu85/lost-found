# 拾光 · 校园失物招领平台

Node.js（Express）+ Supabase（PostgreSQL）+ 原生静态前端。校园里丢了东西可以发布「寻物启事」，捡到东西可以发布「失物招领」，双方通过认领说明核对物品特征，线下交接后标记「已归还」。

## 功能一览

- 发布寻物启事 / 失物招领（物品名称、类别、地点、日期、描述、联系人、联系方式）
- 信息列表：按类型 Tab（全部 / 寻物启事 / 失物招领 / 已归还）、按类别筛选、关键词搜索（标题 / 描述 / 地点）
- 首页统计：累计发布、寻物启事、失物招领、已物归原主
- 详情页：完整信息 + 一键复制联系方式
- 认领流程：`待认领 / 寻找中 → 认领中 → 已归还`，可重新开放，也可删除信息
- 响应式布局，手机 / 电脑都能用

## 目录结构

```
lost-found/
├── server.js            # Express 后端入口 + API
├── api/index.js         # Vercel Serverless 函数入口
├── public/              # 前端静态页面
│   ├── index.html
│   ├── style.css
│   └── app.js
├── sql/init.sql         # Supabase 建表脚本
├── vercel.json
├── .env.example
└── package.json
```

## 接口说明

| 方法 | 路径 | 说明 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查 |
| GET | `/api/items?type=&category=&status=&q=` | 信息列表（按发布时间倒序） |
| GET | `/api/stats` | 统计数据 |
| POST | `/api/items` | 发布信息 |
| PATCH | `/api/items/:id` | `{ action: "claim" \| "return" \| "reopen" }` 状态流转 |
| DELETE | `/api/items/:id` | 删除信息 |

## 本地运行

```bash
cp .env.example .env     # 填入 SUPABASE_URL 与 SUPABASE_ANON_KEY
npm install
npm start                # http://localhost:3000
```

## 部署到 Vercel

1. 在 Supabase SQL Editor 执行 `sql/init.sql`（建表 `lost_found_items`、索引，并关闭 RLS）。
2. 把仓库推到 GitHub，在 Vercel 里 Import 该仓库。
3. 在项目 Settings → Environment Variables 配置 `SUPABASE_URL`、`SUPABASE_ANON_KEY`。
4. Deploy 后在 Domains 里绑定自定义域名。

> 教学演示用：`lost_found_items` 关闭了 RLS，前端通过 Express 接口以 anon key 读写。正式项目应开启 RLS 并只开放必要策略，或把写操作放到登录鉴权之后。
