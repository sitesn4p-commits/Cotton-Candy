import { query, queryOne } from './database.js'

export type DbRow = Record<string, any>

export function mapCategory(row: DbRow) {
  return { _id: String(row.id), name: row.name, slug: row.slug, type: row.type, description: row.description || '', active: Boolean(row.active) }
}

export function mapOffering(row: DbRow) {
  const category = row.category_id == null ? '' : {
    _id: String(row.category_id), name: row.category_name || '', slug: row.category_slug || '', type: row.category_type || row.type,
    description: row.category_description || '', active: Boolean(row.category_active),
  }
  return { _id: String(row.id), name: row.name, type: row.type, category, description: row.description || '', price: Number(row.price), availability: row.availability, imageUrl: row.image_url || '', featured: Boolean(row.featured), active: Boolean(row.active) }
}

export function mapPromotion(row: DbRow) {
  return { _id: String(row.id), title: row.title, description: row.description, desktopImageUrl: row.desktop_image_url || '', mobileImageUrl: row.mobile_image_url || '', discountPercent: Number(row.discount_percent), appliesTo: row.applies_to, enabled: Boolean(row.enabled), showOnLoad: Boolean(row.show_on_load), createdAt: row.created_at }
}

export function mapMedia(row: DbRow) {
  return { _id: String(row.id), title: row.title, kind: row.kind, category: row.category, url: row.url, source: row.source, createdAt: row.created_at }
}

export function mapServiceRequest(row: DbRow, includeTracking = true) {
  const result: Record<string, unknown> = {
    _id: String(row.id), type: row.type, offeringName: row.offering_name, customerName: row.customer_name, email: row.email,
    phone: row.phone || '', eventType: row.event_type || '', eventDate: row.event_date, notes: row.notes || '', status: row.status,
    hireDays: Number(row.hire_days), unitPrice: Number(row.unit_price), subtotal: Number(row.subtotal), discountPercent: Number(row.discount_percent),
    discountAmount: Number(row.discount_amount), totalPrice: Number(row.total_price), promotionTitle: row.promotion_title || '',
    advancePaymentComplete: Boolean(row.advance_payment_complete), advancePaymentCompletedAt: row.advance_payment_completed_at,
    activeEmailSentAt: row.active_email_sent_at, completedEmailSentAt: row.completed_email_sent_at, marketingConsent: Boolean(row.marketing_consent),
    createdAt: row.created_at, updatedAt: row.updated_at,
  }
  if (includeTracking) result.trackingId = row.tracking_id
  return result
}

export function mapContact(row: DbRow) {
  return { _id: String(row.id), name: row.name, email: row.email, phone: row.phone || '', eventType: row.event_type || '', eventDate: row.event_date, message: row.message, createdAt: row.created_at, read: Boolean(row.is_read) }
}

export function mapNotification(row: DbRow) {
  const request = row.request_id == null ? null : { _id: String(row.request_id), trackingId: row.tracking_id, offeringName: row.offering_name, customerName: row.customer_name, email: row.email, status: row.request_status, eventDate: row.event_date, hireDays: Number(row.hire_days), totalPrice: Number(row.total_price) }
  return { _id: String(row.id), request, type: row.type, message: row.message, details: row.details || '', read: Boolean(row.is_read), createdAt: row.created_at }
}

export async function offeringRow(id: string | number, publicOnly = false) {
  return queryOne<DbRow>(`SELECT o.*, c.name AS category_name, c.slug AS category_slug, c.type AS category_type, c.description AS category_description, c.active AS category_active
    FROM offerings o JOIN categories c ON c.id = o.category_id WHERE o.id = ?${publicOnly ? " AND o.active = 1 AND o.availability <> 'unavailable'" : ''}`, [id])
}

export async function settingsRow() {
  let row = await queryOne<DbRow>('SELECT * FROM site_settings WHERE id = 1')
  if (!row) {
    await query('INSERT INTO site_settings (id, setting_key, hero_slides_json) VALUES (1, \'main\', \'[]\')')
    row = await queryOne<DbRow>('SELECT * FROM site_settings WHERE id = 1')
  }
  return row
}

export function mapSettings(row: DbRow) {
  let slides: unknown[] = []
  try { slides = JSON.parse(row.hero_slides_json || '[]') as unknown[] } catch { slides = [] }
  return { _id: '1', heroMainUrl: row.hero_main_url || '', heroSmallUrl: row.hero_small_url || '', heroSlides: Array.isArray(slides) ? slides : [], introMainUrl: row.intro_main_url || '', introSmallUrl: row.intro_small_url || '', aboutHeroUrl: row.about_hero_url || '', aboutStoryUrl: row.about_story_url || '', aboutFinishingUrl: row.about_finishing_url || '', galleryHeroUrl: row.gallery_hero_url || '', bookingsHeroUrl: row.bookings_hero_url || '' }
}

export function trackingId() {
  return `CC-${new Date().toISOString().slice(0, 10).replaceAll('-', '')}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`
}

export function dateValue(value: unknown) {
  const text = String(value || '').trim()
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null
}

export function booleanValue(value: unknown, fallback = false) {
  if (value === undefined || value === null || value === '') return fallback
  return ['true', '1', 'on', 'yes'].includes(String(value).toLowerCase())
}
