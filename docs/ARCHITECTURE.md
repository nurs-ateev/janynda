# JANYNDA — MVP Architecture & Data Model

> **Core Product Constraint:** Free Mutual Help First.  
> No payments, subscriptions, commissions, ads, or marketplace mechanics exist in the MVP.

## 1. High-Level Architecture

JANYNDA is structured as a modular monolith with strict domain boundaries so future B2B/optional Premium capabilities can be layered via entitlement checks later without touching the free mutual-help core.

```
┌───────────────────────────────────────────────────────────┐
│              Mobile-First Web / PWA Client                │
│   Feed (Рядом) · Create (Новая просьба) · Chats · Profile │
└─────────────────────────────┬─────────────────────────────┘
                              │ REST JSON (/api/*)
┌─────────────────────────────▼─────────────────────────────┐
│                   Node.js HTTP Server                     │
│  ┌──────────────┐ ┌──────────────┐ ┌───────────────────┐  │
│  │ Communities  │ │   Requests   │ │  Responses & Chat │  │
│  │  & Members   │ │  & Lending   │ │   & Gratitude     │  │
│  └──────┬───────┘ └──────┬───────┘ └─────────┬─────────┘  │
│         └────────────────┼───────────────────┘            │
│                 ┌────────▼────────┐                       │
│                 │ Community Pulse │                       │
│                 │ (Metrics Engine)│                       │
│                 └────────┬────────┘                       │
└──────────────────────────┼────────────────────────────────┘
                           │
                ┌──────────▼──────────┐
                │   SQLite (built-in) │
                └─────────────────────┘
```

### Future Extensibility Boundary (Not Active in MVP)
- `communities` is isolated as a tenant/neighborhood unit. Future B2B offerings (e.g., managed residential complex portals or verified local partner boards) can attach via an external `entitlements` module querying `community_id` or `user_id` without altering `requests`, `responses`, or `messages`.
- Core mutual-help workflows never check billing state or paywalls.

---

## 2. Data Model (SQLite)

### `communities`
- `id` (TEXT PK)
- `name` (TEXT) — e.g., `"ЖК Солнечный"`
- `city` (TEXT)
- `default_radius_m` (INTEGER) — e.g., `500`
- `created_at` (TEXT)

### `users`
- `id` (TEXT PK)
- `name` (TEXT)
- `avatar_color` (TEXT)
- `community_id` (TEXT FK -> `communities.id`)
- `radius_m` (INTEGER) — `300 | 500 | 1000`
- `distance_label` (TEXT) — approximate label (`"~200 м"`) without exact apartment/coordinates exposure
- `bio_skills` (TEXT) — optional short note ("Есть стремянка, могу присмотреть за котом")
- `helped_count` (INTEGER DEFAULT 0)
- `lent_count` (INTEGER DEFAULT 0)
- `created_at` (TEXT)

### `requests`
- `id` (TEXT PK)
- `author_id` (TEXT FK -> `users.id`)
- `community_id` (TEXT FK -> `communities.id`)
- `type` (TEXT) — `'item' | 'assistance'`
- `title` (TEXT)
- `description` (TEXT)
- `photo_data_url` (TEXT NULL) — optional image
- `needed_when` (TEXT) — e.g., `"Сегодня"`, `"На 2 часа"`
- `return_by` (TEXT NULL) — required/expected return timeframe for `'item'` requests
- `status` (TEXT) — `'open' | 'matched' | 'handed_over' | 'returned' | 'completed' | 'cancelled'`
- `matched_helper_id` (TEXT NULL FK -> `users.id`)
- `handed_over_at` (TEXT NULL)
- `completed_at` (TEXT NULL)
- `created_at` (TEXT)

### `responses`
- `id` (TEXT PK)
- `request_id` (TEXT FK -> `requests.id`)
- `helper_id` (TEXT FK -> `users.id`)
- `initial_message` (TEXT)
- `status` (TEXT) — `'pending' | 'accepted' | 'closed'`
- `created_at` (TEXT)

### `messages`
- `id` (TEXT PK)
- `response_id` (TEXT FK -> `responses.id`)
- `sender_id` (TEXT FK -> `users.id`)
- `body` (TEXT)
- `created_at` (TEXT)

### `gratitudes`
- `id` (TEXT PK)
- `request_id` (TEXT FK -> `requests.id`)
- `from_user_id` (TEXT FK -> `users.id`)
- `to_user_id` (TEXT FK -> `users.id`)
- `tag` (TEXT) — e.g., `"Очень выручил(а)!"`, `"Быстро и по-доброму"`
- `note` (TEXT)
- `created_at` (TEXT)

### `safety_reports`
- `id` (TEXT PK)
- `reporter_id` (TEXT FK -> `users.id`)
- `target_user_id` (TEXT FK -> `users.id`)
- `request_id` (TEXT NULL)
- `reason` (TEXT)
- `created_at` (TEXT)

### `analytics_events` (Early Success Metrics)
- `id` (INTEGER PK AUTOINCREMENT)
- `user_id` (TEXT)
- `community_id` (TEXT)
- `event_type` (TEXT) — `'session_active' | 'request_created' | 'response_created' | 'message_sent' | 'request_fulfilled' | 'gratitude_sent'`
- `entity_id` (TEXT NULL)
- `meta_json` (TEXT NULL)
- `created_at` (TEXT)

---

## 3. Request & Lending State Machine

```
[open] ──(author accepts neighbor)──▶ [matched]
  ▲                                      │
  │ (author reopens if plans change)     ├──(if type='assistance')──▶ [completed]
  └──────────────────────────────────────┤
                                         └──(if type='item')──▶ [handed_over] ──▶ [returned]
```

Both `completed` and `returned` count as **successfully fulfilled requests** and unlock the **Gratitude** screen.

---

## 4. Early Success Metrics Formulae (`GET /api/metrics`)

1. **Active Community Members:** distinct `user_id` in `analytics_events` within the window (7d / 30d).
2. **Requests Published:** count of `requests` (split by `item` vs `assistance`).
3. **Response Rate (%):** `%` of non-cancelled requests with `>= 1` row in `responses`.
4. **Fulfilled Requests:** count & `%` of requests in `completed` or `returned`.
5. **Repeat Usage (%):** `%` of active members with `>= 2` core actions (`request_created`, `response_created`, `message_sent`, `gratitude_sent`).
6. **Community Engagement:** total responses + chat messages + gratitudes per active member.
