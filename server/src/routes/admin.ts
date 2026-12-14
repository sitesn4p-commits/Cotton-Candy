import { Router, type Request } from 'express'
import { execute, query, queryOne } from '../database.js'
import { booleanValue, mapCategory, mapContact, mapMedia, mapNotification, mapOffering, mapPromotion, mapServiceRequest, mapSettings, settingsRow } from '../data.js'
import { requireAdmin, requireAuth } from '../middleware/auth.js'
import { upload } from '../middleware/upload.js'
import { createClientUploadSignature, parseDirectUploadAssets, removeAsset, uploadAsset } from '../services/cloudinary.js'
import { sendActivationEmail, sendCompletionEmail, sendPromotionEmail } from '../services/email.js'
import { sendAdminWebPushNotification } from '../services/webPushNotifications.js'

const router = Router()
router.use(requireAuth, requireAdmin)

const categoryJoin = 'SELECT o.*, c.name AS category_name, c.slug AS category_slug, c.type AS category_type, c.description AS category_description, c.active AS category_active FROM offerings o JOIN categories c ON c.id = o.category_id'

router.post('/cloudinary-upload-signature', (req, res, next) => {
  try { return res.json(createClientUploadSignature(req.body.folder, req.body.resourceType)) } catch (error) { return next(error) }
})

router.post('/web-push-subscriptions', async (req, res, next) => {
  try {
    const endpoint = String(req.body.endpoint || '').trim(); const keys = req.body.keys || {}
    if (!endpoint || !keys.p256dh || !keys.auth) return res.status(400).json({ message: 'The push subscription is invalid.' })
    await execute(`INSERT INTO admin_web_push_subscriptions (endpoint, p256dh, auth_key, admin_id, active) VALUES (?, ?, ?, ?, 1)
      ON DUPLICATE KEY UPDATE p256dh = VALUES(p256dh), auth_key = VALUES(auth_key), admin_id = VALUES(admin_id), active = 1`, [endpoint, String(keys.p256dh), String(keys.auth), (req as { auth?: { sub?: string } }).auth?.sub || 'admin'])
    return res.json({ message: 'Alerts are enabled.' })
  } catch (error) { return next(error) }
})

router.delete('/web-push-subscriptions', async (req, res, next) => {
  try { await execute('DELETE FROM admin_web_push_subscriptions WHERE endpoint = ?', [String(req.body.endpoint || '')]); return res.status(204).send() } catch (error) { return next(error) }
})

router.get('/dashboard', async (_req, res, next) => {
  try {
    const [requests, messages, offerings, promotions, requestCount, pendingCount, unreadCount, mediaCount] = await Promise.all([
      query('SELECT * FROM service_requests ORDER BY created_at DESC LIMIT 8'), query('SELECT * FROM contact_messages ORDER BY created_at DESC LIMIT 8'), query(`${categoryJoin} ORDER BY o.created_at DESC LIMIT 12`), query('SELECT * FROM promotions WHERE enabled = 1 ORDER BY created_at DESC'), queryOne<{ total: number }>('SELECT COUNT(*) AS total FROM service_requests'), queryOne<{ total: number }>("SELECT COUNT(*) AS total FROM service_requests WHERE status = 'pending'"), queryOne<{ total: number }>('SELECT COUNT(*) AS total FROM contact_messages WHERE is_read = 0'), queryOne<{ total: number }>('SELECT COUNT(*) AS total FROM media_assets'),
    ])
    return res.json({ totals: { requests: Number(requestCount?.total || 0), pending: Number(pendingCount?.total || 0), unreadMessages: Number(unreadCount?.total || 0), media: Number(mediaCount?.total || 0) }, requests: requests.map((row) => mapServiceRequest(row)), messages: messages.map(mapContact), offerings: offerings.map(mapOffering), promotions: promotions.map(mapPromotion) })
  } catch (error) { return next(error) }
})

router.get('/newsletter-subscribers', async (_req, res, next) => {
  try { const rows = await query('SELECT * FROM newsletter_subscribers ORDER BY created_at DESC'); return res.json(rows.map((row) => ({ _id: String(row.id), email: row.email, createdAt: row.created_at }))) } catch (error) { return next(error) }
})

router.delete('/newsletter-subscribers/:subscriberId', async (req, res, next) => {
  try { await execute('DELETE FROM newsletter_subscribers WHERE id = ?', [req.params.subscriberId]); return res.status(204).send() } catch (error) { return next(error) }
})

router.get('/categories', async (req, res, next) => {
  try { const type = ['service', 'hire'].includes(String(req.query.type)) ? String(req.query.type) : ''; const rows = await query('SELECT * FROM categories' + (type ? ' WHERE type = ?' : '') + ' ORDER BY name ASC', type ? [type] : []); return res.json(rows.map(mapCategory)) } catch (error) { return next(error) }
})

router.post('/categories', async (req, res, next) => {
  try {
    const name = String(req.body.name || '').trim(); const type = String(req.body.type || ''); const slug = slugValue(String(req.body.slug || name))
    if (!name || !['service', 'hire'].includes(type)) return res.status(400).json({ message: 'Add a category name and choose a collection.' })
    try { const result = await execute('INSERT INTO categories (name, slug, type, description, active) VALUES (?, ?, ?, ?, ?)', [name, slug, type, String(req.body.description || '').trim(), booleanValue(req.body.active, true) ? 1 : 0]); return res.status(201).json(mapCategory(await queryOne('SELECT * FROM categories WHERE id = ?', [result.insertId]))) } catch (error) { if ((error as { code?: string }).code === 'ER_DUP_ENTRY') return res.status(409).json({ message: 'That category already exists.' }); throw error }
  } catch (error) { return next(error) }
})

router.patch('/categories/:categoryId', async (req, res, next) => {
  try {
    const existing = await queryOne('SELECT * FROM categories WHERE id = ?', [req.params.categoryId]); if (!existing) return res.status(404).json({ message: 'Category not found.' })
    await execute('UPDATE categories SET name = ?, slug = ?, description = ?, active = ? WHERE id = ?', [String(req.body.name || existing.name).trim(), slugValue(String(req.body.slug || existing.slug)), String(req.body.description ?? existing.description).trim(), booleanValue(req.body.active, Boolean(existing.active)) ? 1 : 0, req.params.categoryId])
    return res.json(mapCategory(await queryOne('SELECT * FROM categories WHERE id = ?', [req.params.categoryId])))
  } catch (error) { return next(error) }
})

router.delete('/categories/:categoryId', async (req, res, next) => {
  try { await execute('UPDATE categories SET active = 0 WHERE id = ?', [req.params.categoryId]); return res.status(204).send() } catch (error) { return next(error) }
})

router.get('/offerings', async (req, res, next) => {
  try { const type = ['service', 'hire'].includes(String(req.query.type)) ? String(req.query.type) : ''; const rows = await query(`${categoryJoin}${type ? ' WHERE o.type = ?' : ''} ORDER BY o.created_at DESC`, type ? [type] : []); return res.json(rows.map(mapOffering)) } catch (error) { return next(error) }
})

router.post('/offerings', upload.single('image'), async (req, res, next) => {
  try { return res.status(201).json(await saveOffering(req)) } catch (error) { return next(error) }
})

router.patch('/offerings/:offeringId', upload.single('image'), async (req, res, next) => {
  try { return res.json(await saveOffering(req, String(req.params.offeringId))) } catch (error) { return next(error) }
})

router.delete('/offerings/:offeringId', async (req, res, next) => {
  try { const offeringId = String(req.params.offeringId); const existing = await queryOne('SELECT image_url, image_public_id FROM offerings WHERE id = ?', [offeringId]); await execute('DELETE FROM offerings WHERE id = ?', [offeringId]); if (existing?.image_public_id) await removeAsset(existing.image_public_id); return res.status(204).send() } catch (error) { return next(error) }
})

router.get('/service-requests', async (req, res, next) => {
  try { const status = ['pending', 'active', 'complete', 'cancel'].includes(String(req.query.status)) ? String(req.query.status) : ''; const rows = await query('SELECT * FROM service_requests' + (status ? ' WHERE status = ?' : '') + ' ORDER BY created_at DESC', status ? [status] : []); return res.json(rows.map((row) => mapServiceRequest(row))) } catch (error) { return next(error) }
})

router.patch('/service-requests/:requestId/status', async (req, res, next) => {
  try { const status = String(req.body.status || ''); if (!['pending', 'active', 'complete', 'cancel'].includes(status)) return res.status(400).json({ message: 'Choose a valid request status.' }); await execute('UPDATE service_requests SET status = ? WHERE id = ?', [status, req.params.requestId]); const row = await queryOne('SELECT * FROM service_requests WHERE id = ?', [req.params.requestId]); if (!row) return res.status(404).json({ message: 'Request not found.' }); return res.json(mapServiceRequest(row)) } catch (error) { return next(error) }
})

router.post('/service-requests/:requestId/activate', async (req, res, next) => {
  try { return res.json(await workflowRequest(req.params.requestId, 'active')) } catch (error) { return next(error) }
})

router.post('/service-requests/:requestId/complete', async (req, res, next) => {
  try { return res.json(await workflowRequest(req.params.requestId, 'complete')) } catch (error) { return next(error) }
})

router.patch('/service-requests/:requestId/advance-payment', async (req, res, next) => {
  try { const complete = booleanValue(req.body.advancePaymentComplete); await execute('UPDATE service_requests SET advance_payment_complete = ?, advance_payment_completed_at = IF(?, NOW(), NULL) WHERE id = ?', [complete ? 1 : 0, complete ? 1 : 0, req.params.requestId]); return res.json(mapServiceRequest(await queryOne('SELECT * FROM service_requests WHERE id = ?', [req.params.requestId]))) } catch (error) { return next(error) }
})

router.patch('/service-requests/:requestId/marketing-consent', async (req, res, next) => {
  try { const consent = booleanValue(req.body.marketingConsent); await execute('UPDATE service_requests SET marketing_consent = ?, marketing_consent_at = IF(?, NOW(), NULL) WHERE id = ?', [consent ? 1 : 0, consent ? 1 : 0, req.params.requestId]); return res.json(mapServiceRequest(await queryOne('SELECT * FROM service_requests WHERE id = ?', [req.params.requestId]))) } catch (error) { return next(error) }
})

router.post('/service-requests/:requestId/activation-email', async (req, res, next) => {
  try { const row = await queryOne('SELECT * FROM service_requests WHERE id = ?', [req.params.requestId]); if (!row) return res.status(404).json({ message: 'Request not found.' }); await sendActivation(row); return res.json({ message: 'Active order notice sent.' }) } catch (error) { return next(error) }
})

router.post('/service-requests/:requestId/promotion-email', async (req, res, next) => {
  try { const result = await sendPromotion(req.params.requestId, req.body); return res.json(result) } catch (error) { return next(error) }
})

router.post('/promotion-emails/broadcast', async (req, res, next) => {
  try {
    const requests = await query('SELECT r.*, p.title AS promotion_title_value, p.description AS promotion_description, p.desktop_image_url FROM service_requests r JOIN promotions p ON p.id = ? WHERE r.marketing_consent = 1 AND r.email <> \'\'', [req.body.promotionId])
    let sent = 0; let failed = 0
    for (const row of requests) { try { await sendPromotionEmail({ customerName: row.customer_name, email: row.email, promotionTitle: row.promotion_title_value, promotionDescription: row.promotion_description, promotionImageUrl: row.desktop_image_url, subject: String(req.body.subject || row.promotion_title_value), message: String(req.body.message || ''), requestId: String(row.id) }); sent += 1 } catch { failed += 1 } }
    return res.json({ message: 'Promotion broadcast completed.', sent, ...(failed ? { failed } : {}) })
  } catch (error) { return next(error) }
})

router.delete('/service-requests/:requestId', async (req, res, next) => {
  try { await execute('DELETE FROM service_requests WHERE id = ?', [req.params.requestId]); return res.status(204).send() } catch (error) { return next(error) }
})

router.get('/order-notifications', async (_req, res, next) => {
  try { const rows = await query('SELECT n.*, r.tracking_id, r.offering_name, r.customer_name, r.email, r.status AS request_status, r.event_date, r.hire_days, r.total_price FROM order_notifications n LEFT JOIN service_requests r ON r.id = n.request_id ORDER BY n.created_at DESC'); return res.json(rows.map(mapNotification)) } catch (error) { return next(error) }
})

router.patch('/order-notifications/:notificationId/read', async (req, res, next) => {
  try { await execute('UPDATE order_notifications SET is_read = ? WHERE id = ?', [booleanValue(req.body.read) ? 1 : 0, req.params.notificationId]); const row = await queryOne('SELECT n.*, r.tracking_id, r.offering_name, r.customer_name, r.email, r.status AS request_status, r.event_date, r.hire_days, r.total_price FROM order_notifications n LEFT JOIN service_requests r ON r.id = n.request_id WHERE n.id = ?', [req.params.notificationId]); return res.json(mapNotification(row)) } catch (error) { return next(error) }
})

router.get('/messages', async (_req, res, next) => {
  try { return res.json((await query('SELECT * FROM contact_messages ORDER BY created_at DESC')).map(mapContact)) } catch (error) { return next(error) }
})

router.patch('/messages/:messageId/read', async (req, res, next) => {
  try { await execute('UPDATE contact_messages SET is_read = ? WHERE id = ?', [booleanValue(req.body.read) ? 1 : 0, req.params.messageId]); return res.json(mapContact(await queryOne('SELECT * FROM contact_messages WHERE id = ?', [req.params.messageId]))) } catch (error) { return next(error) }
})

router.delete('/messages/:messageId', async (req, res, next) => {
  try { await execute('DELETE FROM contact_messages WHERE id = ?', [req.params.messageId]); return res.status(204).send() } catch (error) { return next(error) }
})

router.get('/media', async (req, res, next) => {
  try { const kind = ['image', 'video'].includes(String(req.query.kind)) ? String(req.query.kind) : ''; return res.json((await query('SELECT * FROM media_assets' + (kind ? ' WHERE kind = ?' : '') + ' ORDER BY created_at DESC', kind ? [kind] : [])).map(mapMedia)) } catch (error) { return next(error) }
})

router.post('/media', upload.array('media', 12), async (req, res, next) => {
  try {
    const kind = String(req.body.kind || ''); const title = String(req.body.title || '').trim(); const category = String(req.body.category || 'celebrations').trim(); const youtubeUrl = youtubeEmbedUrl(String(req.body.youtubeUrl || '').trim()); const files = (Array.isArray(req.files) ? req.files : []) as Express.Multer.File[]; const directAssets = parseDirectUploadAssets(req.body.cloudinaryUploads, ['media'])
    if (!title || !['image', 'video'].includes(kind)) return res.status(400).json({ message: 'Add a title and media type.' })
    if (youtubeUrl && kind !== 'video') return res.status(400).json({ message: 'YouTube links can only be added to gallery videos.' })
    if (youtubeUrl && (files.length || directAssets.length)) return res.status(400).json({ message: 'Choose either a video upload or a YouTube link.' })
    if (!youtubeUrl && !files.length && !directAssets.length) return res.status(400).json({ message: kind === 'video' ? 'Upload a video file or add a YouTube link.' : 'Upload at least one image file.' })
    const directMedia = directAssets.map((asset) => {
      if (asset.resourceType !== kind) throw Object.assign(new Error(`Please upload ${kind} files only.`), { status: 400 })
      return { url: asset.url, source: 'upload' as const, publicId: asset.publicId }
    })
    const legacyMedia = await Promise.all(files.map(async (file) => { if (!file.mimetype.startsWith(`${kind}/`)) throw new Error(`Please upload ${kind} files only.`); const asset = await uploadAsset(file, `cotton-candy/gallery/${kind}s`); return { url: asset.secure_url, source: 'upload' as const, publicId: asset.public_id } }))
    const urls: Array<{ url: string; source: 'youtube' | 'upload'; publicId?: string }> = youtubeUrl ? [{ url: youtubeUrl, source: 'youtube' }] : [...directMedia, ...legacyMedia]
    const created = []
    for (const item of urls) { const result = await execute('INSERT INTO media_assets (title, kind, category, url, source, public_id) VALUES (?, ?, ?, ?, ?, ?)', [title, kind, category || 'celebrations', item.url, item.source, item.publicId || '']); created.push(mapMedia(await queryOne('SELECT * FROM media_assets WHERE id = ?', [result.insertId]))) }
    return res.status(201).json(created)
  } catch (error) { return next(error) }
})

router.patch('/media/group', async (req, res, next) => {
  try { const ids = Array.isArray(req.body.mediaIds) ? req.body.mediaIds.map((value: unknown) => Number(value)).filter(Boolean) : []; const title = String(req.body.title || '').trim(); const category = String(req.body.category || '').trim(); if (!ids.length || !title || !category) return res.status(400).json({ message: 'Add a title, category and at least one image.' }); const placeholders = ids.map(() => '?').join(','); await execute(`UPDATE media_assets SET title = ?, category = ? WHERE kind = 'image' AND id IN (${placeholders})`, [title, category, ...ids]); return res.json((await query(`SELECT * FROM media_assets WHERE id IN (${placeholders}) ORDER BY created_at DESC`, ids)).map(mapMedia)) } catch (error) { return next(error) }
})

router.delete('/media/:mediaId', async (req, res, next) => {
  try { const row = await queryOne('SELECT public_id FROM media_assets WHERE id = ?', [req.params.mediaId]); await execute('DELETE FROM media_assets WHERE id = ?', [req.params.mediaId]); if (row?.public_id) await removeAsset(row.public_id); return res.status(204).send() } catch (error) { return next(error) }
})

router.get('/promotions', async (_req, res, next) => {
  try { return res.json((await query('SELECT * FROM promotions ORDER BY created_at DESC')).map(mapPromotion)) } catch (error) { return next(error) }
})

router.post('/promotions', upload.fields([{ name: 'desktopImage', maxCount: 1 }, { name: 'mobileImage', maxCount: 1 }]), async (req, res, next) => {
  try { return res.status(201).json(await savePromotion(req)) } catch (error) { return next(error) }
})

router.patch('/promotions/:promotionId', upload.fields([{ name: 'desktopImage', maxCount: 1 }, { name: 'mobileImage', maxCount: 1 }]), async (req, res, next) => {
  try { return res.json(await savePromotion(req, String(req.params.promotionId))) } catch (error) { return next(error) }
})

router.delete('/promotions/:promotionId', async (req, res, next) => {
  try { const row = await queryOne('SELECT desktop_image_public_id, mobile_image_public_id FROM promotions WHERE id = ?', [req.params.promotionId]); await execute('DELETE FROM promotions WHERE id = ?', [req.params.promotionId]); await Promise.all([removeAsset(row?.desktop_image_public_id), removeAsset(row?.mobile_image_public_id)]); return res.status(204).send() } catch (error) { return next(error) }
})

router.get('/home-content', async (_req, res, next) => {
  try { return res.json(mapSettings(await settingsRow())) } catch (error) { return next(error) }
})

router.patch('/home-content', upload.fields([{ name: 'heroSlides', maxCount: 10 }, { name: 'heroMain', maxCount: 1 }, { name: 'heroSmall', maxCount: 1 }, { name: 'introMain', maxCount: 1 }, { name: 'introSmall', maxCount: 1 }]), async (req, res, next) => {
  try { return res.json(await saveHomeContent(req)) } catch (error) { return next(error) }
})

router.get('/page-artwork', async (_req, res, next) => {
  try { return res.json(mapSettings(await settingsRow())) } catch (error) { return next(error) }
})

router.patch('/page-artwork', upload.fields([{ name: 'aboutHero', maxCount: 1 }, { name: 'aboutStory', maxCount: 1 }, { name: 'aboutFinishing', maxCount: 1 }, { name: 'galleryHero', maxCount: 1 }, { name: 'bookingsHero', maxCount: 1 }]), async (req, res, next) => {
  try { return res.json(await savePageArtwork(req)) } catch (error) { return next(error) }
})

async function saveOffering(req: Request, id?: string) {
  const existing = id ? await queryOne('SELECT * FROM offerings WHERE id = ?', [id]) : null
  if (id && !existing) throw Object.assign(new Error('Offering not found.'), { status: 404 })
  const type = String(req.body.type || existing?.type || ''); const categoryId = Number(req.body.category || req.body.categoryId || existing?.category_id); const name = String(req.body.name || existing?.name || '').trim()
  if (!name || !['service', 'hire'].includes(type) || !categoryId) throw Object.assign(new Error('Add an item name, type and category.'), { status: 400 })
  const file = req.file as Express.Multer.File | undefined; const directImage = parseDirectUploadAssets(req.body.cloudinaryUploads, ['image'])[0]; let imageUrl = existing?.image_url || String(req.body.imageUrl || ''); let imagePublicId = existing?.image_public_id || ''
  if (directImage && directImage.resourceType !== 'image') throw Object.assign(new Error('Please upload an image file.'), { status: 400 })
  if (directImage && file) throw Object.assign(new Error('Upload one image at a time.'), { status: 400 })
  if (directImage) { imageUrl = directImage.url; imagePublicId = directImage.publicId }
  else if (file) { const asset = await uploadAsset(file, 'cotton-candy/offerings'); imageUrl = asset.secure_url; imagePublicId = asset.public_id }
  const availability = ['available', 'limited', 'unavailable'].includes(String(req.body.availability || existing?.availability)) ? String(req.body.availability || existing?.availability) : 'available'; const values = [name, type, categoryId, String(req.body.description || existing?.description || '').trim(), Math.max(0, Number(req.body.price || existing?.price || 0)), availability, booleanValue(req.body.featured, Boolean(existing?.featured)) ? 1 : 0, booleanValue(req.body.active, existing ? Boolean(existing.active) : true) ? 1 : 0, imageUrl, imagePublicId]
  const result = id ? await execute('UPDATE offerings SET name = ?, type = ?, category_id = ?, description = ?, price = ?, availability = ?, featured = ?, active = ?, image_url = ?, image_public_id = ? WHERE id = ?', [...values, id]) : await execute('INSERT INTO offerings (name, type, category_id, description, price, availability, featured, active, image_url, image_public_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', values)
  if (existing?.image_public_id && existing.image_public_id !== imagePublicId) await removeAsset(existing.image_public_id)
  return mapOffering(await queryOne(`${categoryJoin} WHERE o.id = ?`, [id || result.insertId]))
}

async function workflowRequest(id: string, status: 'active' | 'complete') {
  const row = await queryOne('SELECT * FROM service_requests WHERE id = ?', [id]); if (!row) throw Object.assign(new Error('Request not found.'), { status: 404 })
  const field = status === 'active' ? 'active_email_sent_at' : 'completed_email_sent_at'; await execute(`UPDATE service_requests SET status = ?, ${field} = NOW() WHERE id = ?`, [status, id]); const updated = await queryOne('SELECT * FROM service_requests WHERE id = ?', [id]); let emailSent = false
  try { await (status === 'active' ? sendActivation(row) : sendCompletion(row)); emailSent = true } catch (error) { console.error('Customer email could not be sent.', error) }
  return { message: emailSent ? `Request is ${status} and the customer was notified.` : `Request is ${status}, but the customer email could not be sent yet.`, request: mapServiceRequest(updated), emailSent }
}

async function sendActivation(row: Record<string, any>) {
  const emailId = await sendActivationEmail({ customerName: row.customer_name, email: row.email, trackingId: row.tracking_id, offeringName: row.offering_name, type: row.type, hireDays: Number(row.hire_days), totalPrice: Number(row.total_price), eventDate: row.event_date ? new Date(`${row.event_date}T00:00:00`) : undefined }); await execute('UPDATE service_requests SET active_email_sent_at = NOW() WHERE id = ?', [row.id]); return emailId
}

async function sendCompletion(row: Record<string, any>) {
  const emailId = await sendCompletionEmail({ customerName: row.customer_name, email: row.email, trackingId: row.tracking_id, offeringName: row.offering_name, type: row.type, hireDays: Number(row.hire_days), totalPrice: Number(row.total_price), eventDate: row.event_date ? new Date(`${row.event_date}T00:00:00`) : undefined }); await execute('UPDATE service_requests SET completed_email_sent_at = NOW() WHERE id = ?', [row.id]); return emailId
}

async function sendPromotion(id: string, body: Record<string, any>) {
  const row = await queryOne('SELECT r.*, p.title AS promotion_title_value, p.description AS promotion_description, p.desktop_image_url FROM service_requests r JOIN promotions p ON p.id = ? WHERE r.id = ?', [body.promotionId, id]); if (!row) throw Object.assign(new Error('Request or promotion not found.'), { status: 404 })
  try { const emailId = await sendPromotionEmail({ customerName: row.customer_name, email: row.email, promotionTitle: row.promotion_title_value, promotionDescription: row.promotion_description, promotionImageUrl: row.desktop_image_url, subject: String(body.subject || row.promotion_title_value), message: String(body.message || ''), requestId: String(row.id) }); await execute('INSERT INTO promotion_emails (request_id, promotion_id, recipient_email, subject, message, resend_email_id) VALUES (?, ?, ?, ?, ?, ?)', [row.id, body.promotionId, row.email, String(body.subject || row.promotion_title_value), String(body.message || ''), emailId]); return { message: 'Promotion email sent.', sent: 1 } } catch { return { message: 'Promotion email could not be sent.', sent: 0, failed: 1 } }
}

async function savePromotion(req: Request, id?: string) {
  const existing = id ? await queryOne('SELECT * FROM promotions WHERE id = ?', [id]) : null; if (id && !existing) throw Object.assign(new Error('Promotion not found.'), { status: 404 })
  const files = (req.files || {}) as Record<string, Express.Multer.File[]>; const directAssets = parseDirectUploadAssets(req.body.cloudinaryUploads, ['desktopImage', 'mobileImage']); let desktop = existing?.desktop_image_url || String(req.body.desktopImageUrl || ''); let mobile = existing?.mobile_image_url || String(req.body.mobileImageUrl || desktop); let desktopPublicId = existing?.desktop_image_public_id || ''; let mobilePublicId = existing?.mobile_image_public_id || ''
  const directDesktop = directAssets.find((asset) => asset.field === 'desktopImage'); const directMobile = directAssets.find((asset) => asset.field === 'mobileImage')
  if (directAssets.some((asset) => asset.resourceType !== 'image')) throw Object.assign(new Error('Promotion artwork must be image files.'), { status: 400 })
  if (directDesktop && files.desktopImage?.[0] || directMobile && files.mobileImage?.[0]) throw Object.assign(new Error('Upload one image per promotion field.'), { status: 400 })
  if (directDesktop) { desktop = directDesktop.url; desktopPublicId = directDesktop.publicId }
  else if (files.desktopImage?.[0]) { const asset = await uploadAsset(files.desktopImage[0], 'cotton-candy/promotions'); desktop = asset.secure_url; desktopPublicId = asset.public_id }
  if (directMobile) { mobile = directMobile.url; mobilePublicId = directMobile.publicId }
  else if (files.mobileImage?.[0]) { const asset = await uploadAsset(files.mobileImage[0], 'cotton-candy/promotions'); mobile = asset.secure_url; mobilePublicId = asset.public_id }
  const appliesTo = ['all', 'service', 'hire'].includes(String(req.body.appliesTo || existing?.applies_to)) ? String(req.body.appliesTo || existing?.applies_to) : 'all'; const showOnLoad = booleanValue(req.body.showOnLoad, Boolean(existing?.show_on_load)); if (showOnLoad) await execute('UPDATE promotions SET show_on_load = 0')
  const values = [String(req.body.title || existing?.title || '').trim(), String(req.body.description ?? existing?.description ?? '').trim(), desktop, desktopPublicId, mobile, mobilePublicId, Math.min(100, Math.max(0, Number(req.body.discountPercent ?? existing?.discount_percent ?? 0))), appliesTo, booleanValue(req.body.enabled, existing ? Boolean(existing.enabled) : true) ? 1 : 0, showOnLoad ? 1 : 0]
  if (!values[0] || !values[1]) throw Object.assign(new Error('Add a promotion title and description.'), { status: 400 })
  const result = id ? await execute('UPDATE promotions SET title = ?, description = ?, desktop_image_url = ?, desktop_image_public_id = ?, mobile_image_url = ?, mobile_image_public_id = ?, discount_percent = ?, applies_to = ?, enabled = ?, show_on_load = ? WHERE id = ?', [...values, id]) : await execute('INSERT INTO promotions (title, description, desktop_image_url, desktop_image_public_id, mobile_image_url, mobile_image_public_id, discount_percent, applies_to, enabled, show_on_load) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', values)
  if (existing?.desktop_image_public_id && existing.desktop_image_public_id !== desktopPublicId) await removeAsset(existing.desktop_image_public_id)
  if (existing?.mobile_image_public_id && existing.mobile_image_public_id !== mobilePublicId) await removeAsset(existing.mobile_image_public_id)
  return mapPromotion(await queryOne('SELECT * FROM promotions WHERE id = ?', [id || result.insertId]))
}

async function saveHomeContent(req: Request) {
  const current = await settingsRow(); const files = (req.files || {}) as Record<string, Express.Multer.File[]>; const directAssets = parseDirectUploadAssets(req.body.cloudinaryUploads, ['heroSlides', 'heroMain', 'heroSmall', 'introMain', 'introSmall']); if (directAssets.some((asset) => asset.resourceType !== 'image')) throw Object.assign(new Error('Home page artwork must be image files.'), { status: 400 }); let slides: Array<{ url: string; publicId?: string }> = []; try { slides = JSON.parse(current.hero_slides_json || '[]') as Array<{ url: string; publicId?: string }> } catch { slides = [] }
  const removeUrl = String(req.body.removeHeroSlideUrl || '').trim(); if (removeUrl) slides = slides.filter((slide) => slide.url !== removeUrl)
  const directSlides = directAssets.filter((asset) => asset.field === 'heroSlides').map((asset) => ({ url: asset.url, publicId: asset.publicId }))
  if (directSlides.length) slides.push(...directSlides)
  if (files.heroSlides?.length) { const assets = await Promise.all(files.heroSlides.map((file) => uploadAsset(file, 'cotton-candy/home-slider'))); slides.push(...assets.map((asset) => ({ url: asset.secure_url, publicId: asset.public_id }))) }
  if (slides.length > 10) throw Object.assign(new Error('Keep the hero slider to 10 images or fewer.'), { status: 400 })
  const uploadOne = async (name: string) => {
    const directAsset = directAssets.find((asset) => asset.field === name)
    if (directAsset) return { secure_url: directAsset.url, public_id: directAsset.publicId }
    return files[name]?.[0] ? uploadAsset(files[name][0], 'cotton-candy/home') : null
  }
  const heroMain = await uploadOne('heroMain'); const heroSmall = await uploadOne('heroSmall'); const introMain = await uploadOne('introMain'); const introSmall = await uploadOne('introSmall')
  await execute('UPDATE site_settings SET hero_slides_json = ?, hero_main_url = COALESCE(NULLIF(?, \'\'), hero_main_url), hero_small_url = COALESCE(NULLIF(?, \'\'), hero_small_url), intro_main_url = COALESCE(NULLIF(?, \'\'), intro_main_url), intro_small_url = COALESCE(NULLIF(?, \'\'), intro_small_url) WHERE id = 1', [JSON.stringify(slides), heroMain?.secure_url || '', heroSmall?.secure_url || '', introMain?.secure_url || '', introSmall?.secure_url || ''])
  return mapSettings(await settingsRow())
}

async function savePageArtwork(req: Request) {
  const files = (req.files || {}) as Record<string, Express.Multer.File[]>; const fields: Record<string, string> = { aboutHero: 'about_hero_url', aboutStory: 'about_story_url', aboutFinishing: 'about_finishing_url', galleryHero: 'gallery_hero_url', bookingsHero: 'bookings_hero_url' }; const directAssets = parseDirectUploadAssets(req.body.cloudinaryUploads, Object.keys(fields)); if (directAssets.some((asset) => asset.resourceType !== 'image')) throw Object.assign(new Error('Page artwork must be image files.'), { status: 400 }); const directByField = new Map(directAssets.map((asset) => [asset.field, asset])); const updates: string[] = []; const values: string[] = []
  for (const [input, column] of Object.entries(fields)) {
    const directAsset = directByField.get(input)
    if (directAsset) { updates.push(`${column} = ?`); values.push(directAsset.url); continue }
    if (files[input]?.[0]) { const asset = await uploadAsset(files[input][0], 'cotton-candy/page-artwork'); updates.push(`${column} = ?`); values.push(asset.secure_url) }
  }
  if (!updates.length) throw Object.assign(new Error('Choose at least one image to update.'), { status: 400 })
  await execute(`UPDATE site_settings SET ${updates.join(', ')} WHERE id = 1`, values)
  return mapSettings(await settingsRow())
}

function slugValue(value: string) {
  const slug = value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return slug || `category-${Math.random().toString(36).slice(2, 8)}`
}

function youtubeEmbedUrl(value: string) {
  try { const url = new URL(value); let id = url.hostname.includes('youtu.be') ? url.pathname.slice(1) : url.searchParams.get('v') || (url.pathname.startsWith('/embed/') ? url.pathname.split('/').pop() : ''); return id && /^[A-Za-z0-9_-]{6,20}$/.test(id) ? `https://www.youtube.com/embed/${id}` : null } catch { return null }
}

export { router as adminRouter }
