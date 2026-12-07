import { sqliteTable, text, integer, primaryKey, check } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const records = sqliteTable('records', {
  area: text('area').notNull(), id: text('id').notNull(), value: text('value').notNull(),
}, t => [primaryKey({ columns: [t.area, t.id] })]);
export const state = sqliteTable('state', { id: text('id').primaryKey(), revision: integer('revision').notNull() });
export const writeGuard = sqliteTable('write_guard', {
  id: text('id').primaryKey(), valid: integer('valid').notNull(),
}, t => [check('concurrent_write', sql`${t.valid} = 1`)]);
