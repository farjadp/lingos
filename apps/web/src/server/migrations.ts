/**
 * Schema changes, in order. Never edit one that has shipped: add a new one.
 * Learner answers are not here on purpose. They stay on the learner's device.
 */
export const MIGRATIONS: { id: number; name: string; sql: string[] }[] = [
  {
    id: 1,
    name: "content, settings, sessions, audit, usage",
    sql: [
      `create table content (
        id text primary key,
        seq bigint generated always as identity,
        kind text not null check (kind in ('situation','deck','word','intent','partner')),
        title text not null,
        status text not null default 'draft' check (status in ('draft','published')),
        data jsonb not null,
        version integer not null default 1,
        created_at timestamptz not null default now(),
        updated_at timestamptz not null default now()
      )`,
      `create index content_kind_status on content (kind, status, seq)`,
      `create table settings (
        key text primary key,
        value jsonb not null,
        updated_at timestamptz not null default now()
      )`,
      `create table sessions (
        token_hash text primary key,
        password_mark text not null,
        created_at timestamptz not null default now(),
        expires_at timestamptz not null
      )`,
      `create table login_attempts (
        id bigint generated always as identity primary key,
        client text not null,
        at timestamptz not null default now()
      )`,
      `create index login_attempts_at on login_attempts (at)`,
      `create table audit (
        id bigint generated always as identity primary key,
        at timestamptz not null default now(),
        action text not null,
        kind text,
        item_id text,
        title text not null,
        before jsonb
      )`,
      `create index audit_at on audit (id desc)`,
      `create table ai_usage (
        id bigint generated always as identity primary key,
        at timestamptz not null default now(),
        client text not null,
        task text not null,
        provider text not null,
        model text not null,
        ok boolean,
        latency_ms integer,
        input_tokens integer,
        output_tokens integer
      )`,
      `create index ai_usage_at on ai_usage (at)`,
    ],
  },
  {
    id: 2,
    name: "known admin devices",
    sql: [
      `create table admin_devices (
        token_hash text primary key,
        created_at timestamptz not null default now(),
        expires_at timestamptz not null
      )`,
      `alter table login_attempts add column stranger boolean not null default true`,
    ],
  },
];
