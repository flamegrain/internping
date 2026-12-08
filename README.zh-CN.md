# 📡 InternPing · 实习雷达

[![Live Site](https://img.shields.io/badge/线上访问-internping.com-C2410C)](https://internping.com/)
[![Cloudflare Workers](https://img.shields.io/badge/Edge%20API-Cloudflare%20Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com/)
[![Cloudflare D1](https://img.shields.io/badge/Database-Cloudflare%20D1%20(SQLite)-F38020?logo=cloudflare&logoColor=white)](https://developers.cloudflare.com/d1/)
[![React](https://img.shields.io/badge/Frontend-React%2019-61DAFB?logo=react&logoColor=white)](https://react.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Styling-Tailwind%20CSS%204-38B2AC?logo=tailwind-css&logoColor=white)](https://tailwindcss.com/)
[![Data Quality Audit](https://img.shields.io/badge/分层抽样核验%20(n%3D120)-100%25%20达标-10B981)](./backend/data_quality_audit.json)

[English](./README.md) | [简体中文] | 🌐 **正式站点**: [internping.com](https://internping.com/) | 📡 **RSS 订阅源**: [`/api/rss`](https://internping.com/api/rss)

**InternPing（实习雷达）** 是一个面向北美高校学生（本科 / 硕士 / 博士、本土生与 F-1 留学生）打造的**可审计、证据驱动型实时实习雷达**。基于 **Cloudflare Workers + D1** 全球边缘架构，整合企业官方招聘 API、公开 ATS 接口（Workday CXS、SmartRecruiters、Ashby、Greenhouse & Lever）、官方招聘门户与 ATS 二次补全后的社区核验源，实时追踪 **508 家企业**的 **1,445 条真实有效学生实习岗位**——**零广告、零登录墙、零模拟数据、零占位薪酬，所有薪资、技能、学历与签证判断均保存雇主 JD 原文证据链**。

![InternPing 首页预览](assets/homepage_preview_v3.png)

---

## ✨ 面向北美求职学生的核心能力

- **🎓 学历维度精准提取与“我的背景”记忆锁定**：从标题与 JD 资格条款自动提取 `BS / Undergrad`、`BS / MS`、`Master's / MS`、`MS / PhD`、`PhD Only`、`Underclassmen` 标签并保留原文依据（已覆盖 **525+ 条**岗位）。前端选择 **Degree Level**、**Region**、**`Hide Citizen / Clearance`** 与 **`Hide Defense / ITAR`** 后自动写入 `localStorage`，回访自动保持过滤偏好。
- **🌍 两层分离的留学生签证决策辅助**：
  - **第一层（岗位 JD 原文证据）**：严格按当前 JD 原文归类为 `Sponsor OK`、`No Sponsor / U.S. Citizen`、`Visa Review` 或 `Visa Unstated`，附带原文引句，彻底废除无依据的“8/10 友好度评分”。
  - **第二层（企业历史 USCIS H-1B 参考）**：独立引入 USCIS H-1B Employer Data Hub（`FY2020–FY2025`）企业级历史审批趋势（`H-1B High Vol`、`H-1B Active`、`Defense / ITAR`，覆盖 **916 条**有效岗位，其中 **844 条**位于活跃 H-1B 雇主），明确提示“历史趋势仅供参考，非当前岗位承诺”，守住零虚构底线同时消除 `Visa Unstated` 盲投焦虑。
- **⚡ 社区源 ATS 链接自动二次补全 (`Enrichment`)**：自动识别社区源中指向 Greenhouse（含自定义域名 `?gh_jid=`）、Lever（US/EU）、Ashby、SmartRecruiters 与 Workday CXS（带分域限流与 429 自动熔断）的申请链接，直接请求雇主公开 JSON 接口，补齐真实 `posted_at`、披露薪资（**268+ 条**）、结构化技能（**541+ 条**）与学历要求（**525+ 条**），遇到 404/unlisted 自动标记下线。
- **🗺️ 地区 / 都市圈筛选、时薪下限与多技能 AND 组合芯片**：支持按 **地区**（`All Regions` / `US & Canada` / `U.S. Only`）、**大都市圈**（`SF Bay Area`、`NYC Metro`、`Seattle Metro`、`Boston Metro`、`Austin / Texas`、`Chicago`、`Canada`、`Remote`）、**时薪门槛**（`$35+` / `$50+` / `$65+/hr`）以及多选 **技术栈 AND 交集芯片**（`Python`、`C++`、`Java`、`TypeScript`、`React`、`PyTorch`、`SQL`、`Go`、`Rust`、`Docker`、`AWS`、`Kubernetes`）精准筛岗。
- **📊 招聘季市场洞察面板 (`Market Insights`)**：可折叠实时数据看板，基于全库核验数据动态统计各方向时薪中位数与四分位区间（**总体中位时薪 $47/hr**，`n = 264`）、学历分布、USCIS H-1B 企业分布、近 7 天上新速度、Top 10 活跃招聘企业及最热门 JD 技能（点击即可直接筛选）。

![InternPing 市场洞察预览](assets/insights_preview.png)

- **🗂️ Warm Editorial 卡片/表格双视图 + 本地零账号求职 CRM**：支持 **卡片网格 (`Grid`)** 与 **紧凑表格 (`Table`)** 自由切换、数字分页（`24 / 48` 条每页）、一键复制格式化岗位分享文本；内置 `Saved` / `Applied` 追踪、`Applied / OA / Interview / Offer / Rejected` 投递漏斗、**OA / 面试截止倒计时**、已收藏/已投递列表内搜索、每条岗位独立**个人备注**、`Hide Applied` 跨页智能补位、含截止日与备注的 **Export CSV** 以及 **JSON 跨设备备份/恢复**。
- **📡 标准 `/api/rss` 实时订阅 + Cloudflare D1 持久化失效纠错**：支持按当前全部筛选条件一键生成标准 RSS 2.0 链接，直接接入 **Discord（MonitoRSS / FeedCord）**、**Slack（`/feed subscribe`）** 或任意 RSS 阅读器抢新坑；卡片内置 **`Report Closed`** 二次确认反馈按钮，持久化写入 Cloudflare D1 并触发即时 ATS/HTTP 存活检测。

---

## 🛡️ 数据真实性与“零虚构”可审计架构

项目在 [`backend/data_quality.py`](backend/data_quality.py) 中实施严格的准入与证据链治理机制：

1. **彻底隔离模拟数据与禁止占位字段**：永久封禁模拟源（`BLOCKED_SOURCE_TYPES`），拦截 `"$30 - $60 / hr"`、`"Competitive"` 等占位薪资与 `"Python, React, SQL"` 等模板技能；无招聘原文证据支撑时一律保持 `null`。
2. **独立岗位详情 URL 强校验**：每条有效记录必须指向包含独立 Job ID 或专属详情路径的申请链接（`is_dedicated_job_detail_url()`），拒绝通用 `/search` 或 `/careers` 列表页。
3. **三类生命周期时间戳严格分离**：
   - `posted_at`：招聘方 / ATS 提供的真实发布日期（上游未提供时保持 `null`）。
   - `first_seen_at`：InternPing 首次发现该岗位的 UTC 时间。
   - `last_verified_at`：系统最近一次确认岗位仍有效的 UTC 时间。
4. **结构化类型、方向、学历、招聘周期与地区分类**：严格校验 `job_type`（仅放行 `internship` / `co-op` / `fellowship` 进入默认列表）、`role_category`、`degree_level`、`season_term`（`summer_2027` / `winter_spring_2027` / `fall_2026` / `rolling`）与 `region`（`us` / `canada` / `us_canada` / `international`），并自动清洗多地点拼接文本。
5. **来源级状态权限保护 (`status_authority`)**：按 `official_api (100)` > `public_ats (90)` > `official_portal (80)` > `community_verified (60)` 分级。高优先级官方源或实时链接巡检标记为 `closed` / `expired` 的岗位，低优先级社区源绝不能将其错误重新激活。

---

## 📊 真实数据分层抽样核验机制（`n = 120`）

每次每日自动同步都会执行 [`backend/audit_data_quality.py`](backend/audit_data_quality.py)，按数据源层级进行 **120 条真实岗位分层抽样核验**。最新报告持久化在 [`backend/data_quality_audit.json`](backend/data_quality_audit.json) 并通过 `GET /api/data-quality/audit` 公开可查：

| 核验指标 | 计算方式 | 达标目标 | 实测结果 (`n = 120`) | 达标状态 |
| :--- | :--- | :---: | :---: | :---: |
| **独立岗位链接有效率** | 指向独立岗位详情 URL 的记录 / 抽样记录 | `≥ 98%` | **100.0%** (`120 / 120`) | ✅ 通过 |
| **实习岗位准确率** | 属于目标实习类型 (`internship`/`co-op`/`fellowship`) 的记录 / 抽样记录 | `≥ 95%` | **100.0%** (`120 / 120`) | ✅ 通过 |
| **重复记录率** | 共享同一规范化 URL 或 `canonical_key` 的重复记录 / 抽样记录 | `≤ 2%` | **0.0%** (`0 / 120`) | ✅ 通过 |
| **发布日期准确率** | 有真实雇主 `posted_at` 且与上游一致的记录 / 有 `posted_at` 的记录 | `≥ 95%` | **100.0%** (`55 / 55`) | ✅ 通过 |
| **薪资准确率** | 结构化薪资字段与 `salary_quote` 原文一致的记录 / 有薪资的记录 | `≥ 98%` | **100.0%** (`14 / 14`) | ✅ 通过 |
| **签证状态证据覆盖率** | 明确签证判断均有原文 `visa_evidence` 支撑 / 明确签证判断记录 | `100%` | **100.0%** (`5 / 5`) | ✅ 通过 |

随时可在本地运行核验套件：
```bash
python3 backend/audit_data_quality.py
```

---

## 📂 多层级权威数据源与 Cloudflare D1 每日自动同步

| 权威优先级 | 来源类型 (`source_type`) | 覆盖渠道与代表企业 | 数据核验能力 |
| :---: | :--- | :--- | :--- |
| **Tier 1 (`100`)** | `official_api` | **Microsoft 官方招聘 API**、**Morgan Stanley Talent API** | 原生雇主 `posted_at`、专属岗位 ID、最高优先级上下线状态控制 |
| **Tier 2 (`90`)** | `public_ats` | **直采 ATS + 社区源自动二次补全**：Workday CXS（NVIDIA、Adobe、Salesforce、Intel、Boeing、Capital One、Rockwell）、SmartRecruiters（Western Digital、Bosch、ServiceNow）、Ashby（Ramp、Notion、Perplexity、Cohere、Skydio、Vanta）、Greenhouse & Lever（Stripe、Databricks、Cloudflare、Figma、Scale AI、SpaceX、Robinhood、Pinterest、Palantir、Duolingo、Waymo、Nintendo、Roblox） | 完整 JD 正文解析、披露薪资区间原文、`required_skills` / `preferred_skills` 拆分、学历与签证原文取证、404/unlisted 自动下线 |
| **Tier 3 (`80`)** | `official_portal` | **Apple**、**Meta**、**Google**、**Amazon**、**JPMorgan Chase**、**Goldman Sachs**、**NASA STEM** | 官方门户独立岗位详情链接与职位编号核验 |
| **Tier 4 (`60`)** | `community_verified` | **SimplifyJobs Summer 2027 & Summer 2026 Internships** | 覆盖 500+ 北美企业，识别 `🛂` / `🇺🇸` / `🔒` 标识；命中公开 ATS 链接时自动升级为 `public_ats` |

GitHub Actions 自动化工作流：
- [`.github/workflows/daily-sync.yml`](.github/workflows/daily-sync.yml)：每日定时执行多源同步、社区源 ATS 增量补全、失效链接巡检（`--check-links`）、过期清理（`--prune-stale`）、120 样本质量审计门禁，并自动将最新数据推送至 **Cloudflare D1**（`backend/sync_to_d1.py`）。
- [`.github/workflows/weekly-digest.yml`](.github/workflows/weekly-digest.yml)：每周一通过 Resend 自动推送 Top 20 最新精选实习周报。

---

## 🔌 核心 RESTful API 接口

线上边缘 API 由 **Cloudflare Workers + D1** 托管于 `https://internping.com/api/*`（本地开发可通过 FastAPI 启动）：

| 接口路径 | 方法 | 说明 |
| :--- | :---: | :--- |
| `/api/internships` | `GET` | 分页查询有效实习，支持 `search`（公司/职位/地点/技能）、`region`（`us`/`canada`/`us_canada`/`international`）、`degree_level`、`location`（都市圈与加拿大映射）、`skill`（逗号分隔多技能 AND 筛选）、`role_category`、`visa_status`、`exclude_restricted`、`exclude_defense`、`term`、`high_salary`、`min_hourly`（`35`/`50`/`65`）、`source_type`、`job_type`、`days`、`sort_by`；附带独立的 `company_h1b_history` 参考对象。 |
| `/api/rss` | `GET` | 标准 **RSS 2.0 XML** 订阅源（`application/rss+xml`），完整支持 `/api/internships` 全部筛选参数，可直接接入 Discord / Slack / RSS 阅读器。 |
| `/api/insights` | `GET` | 实时市场洞察数据：各方向披露时薪中位数与四分位、学历分布、USCIS H-1B 覆盖概览、近 7 天上新量、Top 10 活跃公司与热门 JD 技能。 |
| `/api/internships/{id}/report-closed` | `POST` | 用户上报失效链接接口（持久化写入 Cloudflare D1），支持即时 ATS/HTTP 存活核验（`verify_live: true`）。 |
| `/api/stats` | `GET` | 实时有效实习总数、F-1 友好统计、AI/SWE 分布、披露薪资与学历标签覆盖数及 `audit_summary`。 |
| `/api/data-quality/audit` | `GET` | 返回完整的 120 条分层抽样核验 JSON 报告与 6 项指标明细。 |
| `/api/crawler/health` | `GET` | 返回各数据源健康状态、层级分布与异常告警（`CrawlerAlert`）。 |
| `/api/subscribe` & `/api/subscribe/preview` | `POST` / `GET` | 周一 Top 20 邮件周报持久化订阅（Cloudflare D1）与在线 HTML 预览。 |

---

## ⚙️ 快速开始

### 1. 后端启动与数据核验
```bash
git clone https://github.com/flamegrain/internping.git
cd internping

python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# 执行多源同步、社区 ATS 补全、失效链接巡检及 120 样本核验
python3 backend/sync_verified_sources.py --check-links
python3 backend/audit_data_quality.py

# 启动本地 FastAPI 服务
uvicorn backend.main:app --reload
```

### 2. 前端启动
```bash
cd frontend
npm install
npm run dev
```

---

## 📁 项目结构

```text
internping/
├── .github/workflows/
│   ├── daily-sync.yml                # 每日自动同步、ATS 补全、失效链接巡检、质量审计与 Cloudflare D1 推送
│   └── weekly-digest.yml             # 每周一精选实习邮件周报
├── cloudflare.config.ts              # Cloudflare Workers + Workers Static Assets + D1 配置
├── cloudflare-worker/
│   ├── schema.sql                    # Cloudflare D1 表结构与索引 (internping-db)
│   └── src/index.js                  # 生产级边缘 API + 前端 SPA 静态托管入口
├── assets/
│   ├── homepage_preview_v3.png       # 最新高清 Warm Editorial 首页预览截图
│   └── insights_preview.png          # 招聘季市场洞察面板截图
├── backend/
│   ├── main.py                       # 本地 FastAPI 路由（与边缘 Worker 接口保持一致）
│   ├── models.py                     # SQLModel 数据模型 (Internship, Subscription, CrawlerAlert, ClosedReport)
│   ├── data_quality.py               # 零虚构规则引擎、URL/签证/学历/分类/周期/地区清洗与权限合并
│   ├── enrich_community_ats.py       # 分域限流社区 ATS 二次补全引擎 (GH/Lever/Ashby/SR/Workday)
│   ├── check_dead_links.py           # 轻量 ATS/HTTP 失效链接与下线文案检测器
│   ├── h1b_sponsor_data.py           # USCIS H-1B Employer Data Hub (FY2020–FY2025) 企业历史参考库
│   ├── sync_verified_sources.py      # 多源同步调度与幂等 SQLite 迁移脚本
│   ├── sync_to_d1.py                 # SQLite → Cloudflare D1 自动增量同步脚本
│   ├── audit_data_quality.py         # 120 条分层抽样核验脚本
│   ├── data_quality_audit.json       # 最新分层抽样核验报告
│   └── crawlers/                     # 各渠道专属采集器 (ats.py, microsoft.py, morgan_stanley.py 等)
├── frontend/
│   └── src/
│       ├── App.jsx                   # 主页面、URL 同步、Grid/Table 切换、投递漏斗看板与分页
│       ├── hooks/
│       │   ├── useJobTracker.js      # Saved/Applied 阶段、截止倒计时、备注、CSV 与 JSON 跨端备份恢复
│       │   └── useUserPreferences.js # 学历偏好、国际生开关与本地失效反馈持久化
│       └── components/
│           ├── LiveStatsBanner.jsx   # 动态统计横幅与 Audit Passed 核验徽章
│           ├── MarketInsightsPanel.jsx # 市场洞察折叠面板（薪资/学历/H-1B/热门公司与技能）
│           ├── QuickFilterNav.jsx    # 地区、学历、都市圈/加拿大、时薪门槛、签证开关与多技能芯片
│           ├── InternshipCard.jsx    # 原文证据抽屉、H-1B 参考、截止倒计时、备注与 Report Closed
│           ├── InternshipTable.jsx   # 高密度紧凑表格视图与右侧对齐快捷操作列
│           ├── RssFeedModal.jsx      # 按当前筛选动态生成 RSS 2.0 链接与 Discord/Slack 接入指引
│           └── EmailSubscription.jsx # 邮件周报订阅与预览弹窗
├── README.md
└── README.zh-CN.md
```

---

## 📄 开源协议

本项目采用 MIT 协议。
