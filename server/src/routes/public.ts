import { Router } from 'express'
import { execute, query, queryOne } from '../database.js'
import { booleanValue, dateValue, mapMedia, mapOffering, mapPromotion, mapServiceRequest, mapSettings, offeringRow, settingsRow, trackingId } from '../data.js'
import { verifyUnsubscribeToken, sendAdminActivityEmail, sendBookingRequestReceivedEmail } from '../services/email.js'
import { getWebPushPublicKey, sendAdminWebPushNotification } from '../services/webPushNotifications.js'

const router = Router()
const validTypes = new Set(['service', 'hire'])
const validKinds = new Set(['image', 'video'])
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const changeCutoffMs = 10 * 24 * 60 * 60 * 1000

router.get('/push/vapid-public-key', (_req, res) => res.json({ publicKey: getWebPushPublicKey() }))

router.get('/categories', async (req, res, next) => {
  try {
    const type = String(req.query.type || '')
    const rows = await query('SELECT * FROM categories WHERE active = 1' + (validTypes.has(type) ? ' AND type = ?' : '') + ' ORDER BY name ASC', validTypes.has(type) ? [type] : [])
    return res.json(rows.map((row) => ({ _id: String(row.id), name: row.name, slug: row.slug, type: row.type, description: row.description || '', active: Boolean(row.active) })))
  } catch (error) { return next(error) }
})

router.get('/offerings', async (req, res, next) => {
  try {
    const type = String(req.query.type || '')
    const category = String(req.query.category || '')
    const conditions = ['o.active = 1', "o.availability <> 'unavailable'"]
    const values: unknown[] = []
    if (validTypes.has(type)) { conditions.push('o.type = ?'); values.push(type) }
    if (category) { conditions.push('c.slug = ?'); values.push(category) }
    const rows = await query(`SELECT o.*, c.name AS category_name, c.slug AS category_slug, c.type AS category_type, c.description AS category_description, c.active AS category_active
      FROM offerings o JOIN categories c ON c.id = o.category_id WHERE ${conditions.join(' AND ')} ORDER BY o.featured DESC, o.created_at DESC`, values)
    return res.json(rows.map(mapOffering))
  } catch (error) { return next(error) }
})

router.get('/offerings/:offeringId', async (req, res, next) => {
  try {
    const row = await offeringRow(req.params.offeringId, true)
    if (!row) return res.status(404).json({ message: 'This item is no longer available.' })
    return res.json(mapOffering(row))
  } catch (error) { return next(error) }
})

router.post('/service-requests', async (req, res, next) => {
  try {
    const offeringId = Number(req.body.offeringId)
    const customerName = String(req.body.customerName || '').trim()
    const email = String(req.body.email || '').trim().toLowerCase()
    if (!offeringId || !customerName || !emailPattern.test(email)) return res.status(400).json({ message: 'Please add your name, email address and selected item.' })
    const offering = await offeringRow(offeringId, true)
    if (!offering) return res.status(404).json({ message: 'The selected service or hire item is no longer available.' })
    const hireDays = offering.type === 'hire' ? Number(req.body.hireDays || 1) : 1
    if (!Number.isInteger(hireDays) || hireDays < 1 || hireDays > 30) return res.status(400).json({ message: 'Choose a hire period between 1 and 30 days.' })
    const promotionId = Number(req.body.promotionId || 0)
    const promotion = promotionId ? await queryOne('SELECT * FROM promotions WHERE id = ? AND enabled = 1', [promotionId]) : null
    if (promotionId && !promotion) return res.status(400).json({ message: 'That promotion is no longer available.' })
    if (promotion && promotion.applies_to !== 'all' && promotion.applies_to !== offering.type) return res.status(400).json({ message: 'That promotion does not apply to this item.' })
    const unitPrice = Math.round(Number(offering.price) * 100) / 100
    const subtotal = Math.round(unitPrice * hireDays * 100) / 100
    const discountPercent = promotion ? Number(promotion.discount_percent) : 0
    const discountAmount = Math.round(subtotal * discountPercent / 100 * 100) / 100
    const totalPrice = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100)
    const marketingConsent = booleanValue(req.body.marketingConsent)
    const reference = trackingId()
    const result = await execute(`INSERT INTO service_requests
      (tracking_id, type, offering_id, offering_name, customer_name, email, phone, event_type, event_date, notes, hire_days, unit_price, subtotal, discount_percent, discount_amount, total_price, promotion_id, promotion_title, marketing_consent, marketing_consent_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, IF(?, NOW(), NULL))`, [
      reference, offering.type, offeringId, offering.name, customerName, email, String(req.body.phone || '').trim(), String(req.body.eventType || '').trim(), dateValue(req.body.eventDate), String(req.body.notes || '').trim(), hireDays, unitPrice, subtotal, discountPercent, discountAmount, totalPrice, promotion?.id || null, promotion?.title || '', marketingConsent ? 1 : 0, marketingConsent ? 1 : 0,
    ])
    const request = await queryOne('SELECT * FROM service_requests WHERE id = ?', [result.insertId])
    void sendAdminWebPushNotification({ title: `New ${offering.type === 'hire' ? 'hire' : 'booking'} request`, body: `${customerName} · ${offering.name}`, url: '/manage-cotton-candy/requests' })
    const emailResults = await Promise.allSettled([
      sendBookingRequestReceivedEmail({ customerName, email, trackingId: reference, offeringName: offering.name, type: offering.type, hireDays, totalPrice, eventDate: String(req.body.eventDate || '') || undefined }),
      sendAdminActivityEmail({
        title: 'New Cotton Candy request',
        subject: 'New Cotton Candy booking request',
        customerName,
        customerEmail: email,
        details: [
          { label: 'Reference', value: reference },
          { label: 'Request type', value: offering.type === 'hire' ? 'Hire' : 'Event service' },
          { label: 'Selected item', value: offering.name },
          { label: 'Phone', value: String(req.body.phone || '').trim() },
          { label: 'Event type', value: String(req.body.eventType || '').trim() },
          { label: 'Event date', value: String(req.body.eventDate || '').trim() },
          { label: 'Hire days', value: offering.type === 'hire' ? hireDays : undefined },
          { label: 'Notes', value: String(req.body.notes || '').trim() },
          { label: 'Total', value: `$${totalPrice.toFixed(2)}` },
        ],
      }),
    ])
    if (emailResults[0].status === 'rejected') console.error('Could not send booking request confirmation email.', emailResults[0].reason)
    if (emailResults[1].status === 'rejected') console.error('Could not send new booking admin notification.', emailResults[1].reason)
    return res.status(201).json({ message: 'Your request has been received.', request: mapServiceRequest(request) })
  } catch (error) { return next(error) }
})

router.get('/service-requests', async (req, res, next) => {
  try {
    const email = String(req.query.email || '').trim().toLowerCase()
    if (!emailPattern.test(email)) return res.status(400).json({ message: 'Enter the email address used for the order.' })
    const rows = await query('SELECT * FROM service_requests WHERE email = ? ORDER BY created_at DESC', [email])
    return res.json(rows.map((row) => mapServiceRequest(row, false)))
  } catch (error) { return next(error) }
})

router.patch('/service-requests/customer', async (req, res, next) => {
  try {
    const reference = String(req.body.referenceId || '').trim().toUpperCase()
    const email = String(req.body.email || '').trim().toLowerCase()
    const action = String(req.body.action || 'update').trim().toLowerCase()
    if (!reference || !emailPattern.test(email)) return res.status(400).json({ message: 'Enter both your email address and order reference ID.' })
    if (!['update', 'cancel'].includes(action)) return res.status(400).json({ message: 'Choose a valid order action.' })
    const request = await queryOne('SELECT * FROM service_requests WHERE tracking_id = ? AND email = ?', [reference, email])
    if (!request) return res.status(404).json({ message: 'We could not confirm that order with this email and reference ID.' })
    if (request.status === 'complete' || request.status === 'cancel') return res.status(400).json({ message: 'Completed or cancelled orders can no longer be changed online.' })
    if (request.event_date && new Date(`${request.event_date}T00:00:00`).getTime() - Date.now() < changeCutoffMs) return res.status(400).json({ message: 'Online changes close 10 days before your event or hire start date. Please contact us for help.' })
    if (action === 'cancel') {
      await execute("UPDATE service_requests SET status = 'cancel' WHERE id = ?", [request.id])
      await execute("INSERT INTO order_notifications (request_id, type, message, details) VALUES (?, 'cancelled', ?, ?)", [request.id, 'Customer cancelled this order online.', `${request.customer_name} cancelled ${request.offering_name}.`])
      void sendAdminWebPushNotification({ title: 'Order cancelled', body: `${request.customer_name} cancelled ${request.offering_name}.`, url: '/manage-cotton-candy/order-notifications' })
      const updated = await queryOne('SELECT * FROM service_requests WHERE id = ?', [request.id])
      return res.json({ message: 'Your order has been cancelled and our team has been notified.', request: mapServiceRequest(updated, false) })
    }
    const eventDate = dateValue(req.body.eventDate || request.event_date)
    if (!eventDate) return res.status(400).json({ message: 'Add a valid event or hire start date before saving changes.' })
    if (new Date(`${eventDate}T00:00:00`).getTime() - Date.now() < changeCutoffMs) return res.status(400).json({ message: 'Your updated event or hire start date must be at least 10 days away.' })
    const hireDays = request.type === 'hire' ? Number(req.body.hireDays || request.hire_days) : 1
    if (!Number.isInteger(hireDays) || hireDays < 1 || hireDays > 30) return res.status(400).json({ message: 'Choose a hire period between 1 and 30 days.' })
    const subtotal = Math.round(Number(request.unit_price) * hireDays * 100) / 100
    const discountAmount = Math.round(subtotal * Number(request.discount_percent) / 100 * 100) / 100
    const totalPrice = Math.max(0, Math.round((subtotal - discountAmount) * 100) / 100)
    await execute('UPDATE service_requests SET customer_name = ?, phone = ?, event_type = ?, event_date = ?, notes = ?, hire_days = ?, subtotal = ?, discount_amount = ?, total_price = ? WHERE id = ?', [String(req.body.customerName || request.customer_name).trim(), String(req.body.phone || request.phone).trim(), String(req.body.eventType || request.event_type).trim(), eventDate, String(req.body.notes || request.notes).trim(), hireDays, subtotal, discountAmount, totalPrice, request.id])
    await execute("INSERT INTO order_notifications (request_id, type, message, details) VALUES (?, 'updated', ?, ?)", [request.id, 'Customer updated this order online.', `Customer updated ${request.offering_name}.`])
    const updated = await queryOne('SELECT * FROM service_requests WHERE id = ?', [request.id])
    return res.json({ message: 'Your changes have been saved and our team has been notified.', request: mapServiceRequest(updated, false) })
  } catch (error) { return next(error) }
})

router.get('/marketing/unsubscribe', async (req, res) => {
  try {
    const { email } = verifyUnsubscribeToken(String(req.query.token || ''))
    await execute('UPDATE service_requests SET marketing_consent = 0, marketing_unsubscribed_at = NOW() WHERE email = ?', [email.toLowerCase()])
    return res.type('html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Unsubscribed | Cotton Candy</title></head><body><main><h1>You’re all set.</h1><p>You will no longer receive promotion emails from us.</p></main></body></html>')
  } catch { return res.status(400).type('html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Link unavailable</title></head><body><p>This unsubscribe link is invalid or has expired.</p></body></html>') }
})

router.get('/media', async (req, res, next) => {
  try {
    const kind = String(req.query.kind || '')
    const rows = await query('SELECT * FROM media_assets' + (validKinds.has(kind) ? ' WHERE kind = ?' : '') + ' ORDER BY created_at DESC', validKinds.has(kind) ? [kind] : [])
    return res.json(rows.map(mapMedia))
  } catch (error) { return next(error) }
})

router.get('/promotions', async (_req, res, next) => {
  try { return res.json((await query('SELECT * FROM promotions WHERE enabled = 1 ORDER BY created_at DESC')).map(mapPromotion)) } catch (error) { return next(error) }
})

router.get('/promotions/featured', async (_req, res, next) => {
  try { const row = await queryOne('SELECT * FROM promotions WHERE enabled = 1 AND show_on_load = 1 ORDER BY updated_at DESC LIMIT 1'); return res.json(row ? mapPromotion(row) : null) } catch (error) { return next(error) }
})

router.get('/home-content', async (_req, res, next) => {
  try { return res.json(mapSettings(await settingsRow())) } catch (error) { return next(error) }
})

router.post('/newsletter-subscribers', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase()
    if (!emailPattern.test(email)) return res.status(400).json({ message: 'Enter a valid email address.' })
    try { await execute('INSERT INTO newsletter_subscribers (email) VALUES (?)', [email]) } catch (error) { if ((error as { code?: string }).code === 'ER_DUP_ENTRY') return res.json({ message: 'You are already on the pretty list.' }); throw error }
    void sendAdminActivityEmail({ title: 'New newsletter subscriber', subject: 'New Cotton Candy newsletter subscriber', customerEmail: email, details: [{ label: 'Email address', value: email }] }).catch(() => undefined)
    return res.status(201).json({ message: 'You are on the pretty list!' })
  } catch (error) { return next(error) }
})

router.post('/contact', async (req, res, next) => {
  try {
    const firstName = String(req.body.firstName || '').trim(); const lastName = String(req.body.lastName || '').trim(); const email = String(req.body.email || '').trim().toLowerCase(); const message = String(req.body.message || '').trim()
    if (!firstName || !emailPattern.test(email) || !message) return res.status(400).json({ message: 'Please add your name, email address and message.' })
    await execute('INSERT INTO contact_messages (name, email, phone, event_type, event_date, message) VALUES (?, ?, ?, ?, ?, ?)', [firstName + (lastName ? ` ${lastName}` : ''), email, String(req.body.phone || '').trim(), String(req.body.eventType || '').trim(), dateValue(req.body.eventDate), message])
    void sendAdminActivityEmail({ title: 'New contact message', subject: 'New Cotton Candy contact message', customerName: firstName, customerEmail: email, details: [{ label: 'Message', value: message }] }).catch(() => undefined)
    return res.status(201).json({ message: 'Your message has been sent.' })
  } catch (error) { return next(error) }
})

export { router as publicRouter }
