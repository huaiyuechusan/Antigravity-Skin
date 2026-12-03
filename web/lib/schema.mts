import { index, integer, jsonb, pgEnum, pgTable, primaryKey, text, timestamp, unique, uuid, boolean } from 'drizzle-orm/pg-core';
import type { ThemeSettings } from './studio.mts';

const instant = (name: string) => timestamp(name, { withTimezone: true });

export const user = pgTable('auth_user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  createdAt: instant('created_at').notNull().defaultNow(),
  updatedAt: instant('updated_at').notNull().defaultNow(),
});

export const session = pgTable('auth_session', {
  id: text('id').primaryKey(),
  expiresAt: instant('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: instant('created_at').notNull().defaultNow(),
  updatedAt: instant('updated_at').notNull().defaultNow(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
}, (table) => [index('auth_session_user_idx').on(table.userId)]);

export const account = pgTable('auth_account', {
  id: text('id').primaryKey(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: instant('access_token_expires_at'),
  refreshTokenExpiresAt: instant('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: instant('created_at').notNull().defaultNow(),
  updatedAt: instant('updated_at').notNull().defaultNow(),
}, (table) => [
  unique('auth_account_provider_id_key').on(table.providerId, table.accountId),
  index('auth_account_user_idx').on(table.userId),
]);

export const verification = pgTable('auth_verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: instant('expires_at').notNull(),
  createdAt: instant('created_at').notNull().defaultNow(),
  updatedAt: instant('updated_at').notNull().defaultNow(),
}, (table) => [index('auth_verification_identifier_idx').on(table.identifier)]);

export const themes = pgTable('skin_theme', {
  id: text('id').primaryKey(),
  ownerId: text('owner_id').notNull().references(() => user.id),
  createdAt: instant('created_at').notNull().defaultNow(),
  deleting: boolean('deleting').notNull().default(false),
}, (table) => [index('skin_theme_owner_idx').on(table.ownerId)]);

export const versionStatus = pgEnum('skin_version_status', ['pending', 'approved', 'rejected', 'withdrawn']);

export const versions = pgTable('skin_version', {
  id: uuid('id').primaryKey(),
  themeId: text('theme_id').notNull().references(() => themes.id),
  number: integer('number').notNull(),
  status: versionStatus('status').notNull().default('pending'),
  name: text('name').notNull(),
  author: text('author').notNull(),
  description: text('description').notNull(),
  source: text('source').notNull(),
  license: text('license').notNull(),
  appearance: text('appearance', { enum: ['light', 'dark', 'auto'] }).notNull(),
  accent: text('accent').notNull(),
  sha256: text('sha256').notNull(),
  bytes: integer('bytes').notNull(),
  assetUrl: text('asset_url'),
  reason: text('reason'),
  downloads: integer('downloads').notNull().default(0),
  createdAt: instant('created_at').notNull().defaultNow(),
  reviewedAt: instant('reviewed_at'),
}, (table) => [
  unique('skin_version_number_key').on(table.themeId, table.number),
  index('skin_version_status_idx').on(table.status),
]);

export const reviewLog = pgTable('skin_review_log', {
  id: uuid('id').defaultRandom().primaryKey(),
  versionId: uuid('version_id').notNull().references(() => versions.id),
  reviewerId: text('reviewer_id').notNull().references(() => user.id),
  status: versionStatus('status').notNull(),
  reason: text('reason'),
  createdAt: instant('created_at').notNull().defaultNow(),
}, (table) => [index('skin_review_version_idx').on(table.versionId)]);

export const gallerySettings = pgTable('skin_gallery_settings', {
  singleton: boolean('singleton').primaryKey().default(true),
  hiddenThemeIds: text('hidden_theme_ids').array().notNull().default([]),
  featuredThemeId: text('featured_theme_id'),
});

export const galleryThemeEdits = pgTable('skin_gallery_theme_edit', {
  themeId: text('theme_id').primaryKey(),
  settings: jsonb('settings').$type<Partial<ThemeSettings>>().notNull(),
  artworkId: uuid('artwork_id'),
});

export const libraryDeletions = pgTable('skin_library_deletion', {
  themeId: text('theme_id').primaryKey(),
  versionId: text('version_id').notNull().unique(),
  image: text('image').notNull(),
  completed: boolean('completed').notNull().default(false),
});

export const libraryDownloads = pgTable('skin_library_download', {
  themeId: text('theme_id').primaryKey(),
  downloads: integer('downloads').notNull().default(0),
});

export const themeFavorites = pgTable('skin_theme_favorite', {
  themeId: text('theme_id').notNull(),
  userId: text('user_id').notNull().references(() => user.id, { onDelete: 'cascade' }),
}, (table) => [
  primaryKey({ columns: [table.themeId, table.userId] }),
  index('skin_theme_favorite_user_idx').on(table.userId),
]);
