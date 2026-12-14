const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api'

type ApiOptions = Omit<RequestInit, 'body'> & { body?: BodyInit | Record<string, unknown>; token?: string }
type CachedResponse = { expiresAt: number; value: unknown }

const publicResponseCache = new Map<string, CachedResponse>()
const publicResponseRequests = new Map<string, Promise<unknown>>()

type UploadFolderKey = 'offering' | 'gallery' | 'promotion' | 'home' | 'homeSlider' | 'pageArtwork'
type UploadResourceType = 'image' | 'video'
type DirectUploadAsset = { field: string; url: string; publicId: string; resourceType: UploadResourceType }
type UploadSignature = { cloudName: string; apiKey: string; folder: string; publicId: string; resourceType: UploadResourceType; timestamp: number; overwrite: false; signature: string }

function uploadFolderForField(field: string): UploadFolderKey | null {
  if (field === 'image') return 'offering'
  if (field === 'media') return 'gallery'
  if (field === 'desktopImage' || field === 'mobileImage') return 'promotion'
  if (field === 'heroSlides') return 'homeSlider'
  if (['heroMain', 'heroSmall', 'introMain', 'introSmall'].includes(field)) return 'home'
  if (['aboutHero', 'aboutStory', 'aboutFinishing', 'galleryHero', 'bookingsHero'].includes(field)) return 'pageArtwork'
  return null
}

async function uploadAdminFile(file: File, field: string, folder: UploadFolderKey, resourceType: UploadResourceType, token: string): Promise<DirectUploadAsset> {
  if (file.size > 25 * 1024 * 1024) throw new Error('Choose a file smaller than 25 MB.')
  const signature = await request<UploadSignature>('/admin/cloudinary-upload-signature', { method: 'POST', body: { folder, resourceType }, token })
  const form = new FormData()
  form.append('file', file)
  form.append('api_key', signature.apiKey)
  form.append('timestamp', String(signature.timestamp))
  form.append('signature', signature.signature)
  form.append('folder', signature.folder)
  form.append('public_id', signature.publicId)
  form.append('overwrite', String(signature.overwrite))

  const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(signature.cloudName)}/${resourceType}/upload`, { method: 'POST', body: form })
  const payload = await response.json().catch(() => null) as { secure_url?: string; public_id?: string; error?: { message?: string } } | null
  if (!response.ok || !payload?.secure_url || !payload.public_id) throw new Error(payload?.error?.message || 'Unable to upload this file. Please try again.')
  return { field, url: payload.secure_url, publicId: payload.public_id, resourceType }
}

async function prepareAdminForm(token: string, form: FormData): Promise<Record<string, unknown>> {
  const payload: Record<string, unknown> = {}
  const files: Array<{ field: string; file: File; folder: UploadFolderKey; resourceType: UploadResourceType }> = []

  for (const [field, value] of form.entries()) {
    if (value instanceof File) {
      if (!value.name) continue
      const folder = uploadFolderForField(field)
      if (!folder) throw new Error('This upload field is not supported.')
      const resourceType = value.type.startsWith('video/') ? 'video' : value.type.startsWith('image/') ? 'image' : null
      if (!resourceType) throw new Error('Choose an image or video file.')
      const expectedType = field === 'media' && form.get('kind') === 'video' ? 'video' : 'image'
      if (resourceType !== expectedType) throw new Error(`Choose ${expectedType} files for this field.`)
      files.push({ field, file: value, folder, resourceType })
      continue
    }

    const textValue = String(value)
    if (Object.hasOwn(payload, field)) {
      const current = payload[field]
      payload[field] = Array.isArray(current) ? [...current, textValue] : [current, textValue]
    } else payload[field] = textValue
  }

  const uploads: DirectUploadAsset[] = []
  for (const file of files) uploads.push(await uploadAdminFile(file.file, file.field, file.folder, file.resourceType, token))
  if (uploads.length) payload.cloudinaryUploads = uploads
  return payload
}

function requestWithAdminUploads<T>(path: string, method: string, token: string, form: FormData): Promise<T> {
  return prepareAdminForm(token, form).then((body) => request<T>(path, { method, body, token }))
}

async function request<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { token, body, headers, ...init } = options
  const isFormData = body instanceof FormData
  const response = await fetch(`${apiUrl}${path}`, {
    ...init,
    body: body && !isFormData ? JSON.stringify(body) : body,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
  })
  if (response.status === 204) return undefined as T
  const payload = await response.json().catch(() => ({ message: 'The server returned an unexpected response.' })) as T & { message?: string }
  if (!response.ok) throw new Error(payload.message || 'Something went wrong. Please try again.')
  return payload
}

function cachedPublicRequest<T>(path: string, cacheForMs = 45_000): Promise<T> {
  const cached = publicResponseCache.get(path)
  if (cached && cached.expiresAt > Date.now()) return Promise.resolve(cached.value as T)

  const pending = publicResponseRequests.get(path)
  if (pending) return pending as Promise<T>

  const next = request<T>(path)
    .then((value) => {
      publicResponseCache.set(path, { expiresAt: Date.now() + cacheForMs, value })
      return value
    })
    .finally(() => publicResponseRequests.delete(path))

  publicResponseRequests.set(path, next)
  return next
}

export type CollectionType = 'service' | 'hire'
export type RequestStatus = 'pending' | 'active' | 'complete' | 'cancel'
export type Category = { _id: string; name: string; slug: string; type: CollectionType; description?: string; active: boolean }
export type Offering = { _id: string; name: string; type: CollectionType; category: Category | string; description: string; price: number; availability: 'available' | 'limited' | 'unavailable'; imageUrl: string; featured: boolean; active: boolean }
export type ServiceRequest = { _id: string; trackingId?: string; type: CollectionType; offeringName: string; customerName?: string; email?: string; phone?: string; eventType?: string; eventDate?: string; notes?: string; status: RequestStatus; hireDays: number; unitPrice: number; subtotal: number; discountPercent: number; discountAmount: number; totalPrice: number; promotionTitle?: string; advancePaymentComplete?: boolean; advancePaymentCompletedAt?: string; activeEmailSentAt?: string; completedEmailSentAt?: string; marketingConsent?: boolean; marketingUnsubscribedAt?: string; createdAt: string; updatedAt?: string }
export type ContactMessage = { _id: string; name: string; email: string; phone?: string; eventType?: string; eventDate?: string; message: string; createdAt: string; read: boolean }
export type MediaAsset = { _id: string; title: string; kind: 'image' | 'video'; category: string; url: string; source?: 'upload' | 'youtube'; createdAt: string }
export type Promotion = { _id: string; title: string; description: string; desktopImageUrl: string; mobileImageUrl: string; discountPercent: number; appliesTo: 'all' | CollectionType; enabled: boolean; showOnLoad: boolean; createdAt: string }
export type HeroSlide = { url: string; publicId?: string }
export type HomeContent = { _id: string; heroMainUrl: string; heroSmallUrl: string; heroSlides?: HeroSlide[]; introMainUrl: string; introSmallUrl: string; aboutHeroUrl: string; aboutStoryUrl: string; aboutFinishingUrl: string; galleryHeroUrl: string; bookingsHeroUrl: string }
export type AdminDashboard = { totals: { requests: number; pending: number; unreadMessages: number; media: number }; requests: ServiceRequest[]; messages: ContactMessage[]; offerings: Offering[]; promotions: Promotion[] }
export type AuthUser = { id: string; name: string; email: string; role: 'admin' }
export type AuthResponse = { token: string; user: AuthUser }
export type PromotionEmailResult = { message: string; sent: number; failed?: number }
export type NewsletterSubscriber = { _id: string; email: string; createdAt: string }
export type OrderNotification = { _id: string; request?: Pick<ServiceRequest, '_id' | 'trackingId' | 'offeringName' | 'customerName' | 'email' | 'status' | 'eventDate' | 'hireDays' | 'totalPrice'> | string | null; type: 'updated' | 'cancelled'; message: string; details?: string; read: boolean; createdAt: string }
export type OrderWorkflowResult = { message: string; request: ServiceRequest; emailSent: boolean }

export const api = {
  webPushPublicKey: () => request<{ publicKey: string | null }>('/push/vapid-public-key'),
  categories: (type?: CollectionType) => cachedPublicRequest<Category[]>(`/categories${type ? `?type=${type}` : ''}`),
  offerings: (type?: CollectionType, category?: string) => cachedPublicRequest<Offering[]>(`/offerings?${new URLSearchParams({ ...(type ? { type } : {}), ...(category ? { category } : {}) })}`),
  offering: (offeringId: string) => cachedPublicRequest<Offering>(`/offerings/${offeringId}`),
  createServiceRequest: (body: Record<string, unknown>) => request<{ message: string; request: ServiceRequest }>('/service-requests', { method: 'POST', body }),
  ordersByEmail: (email: string) => request<ServiceRequest[]>(`/service-requests?email=${encodeURIComponent(email)}`),
  updateCustomerOrder: (body: Record<string, unknown>) => request<{ message: string; request: ServiceRequest }>('/service-requests/customer', { method: 'PATCH', body }),
  media: (kind?: 'image' | 'video') => cachedPublicRequest<MediaAsset[]>(`/media${kind ? `?kind=${kind}` : ''}`),
  promotions: () => cachedPublicRequest<Promotion[]>('/promotions'),
  featuredPromotion: () => cachedPublicRequest<Promotion | null>('/promotions/featured'),
  homeContent: () => cachedPublicRequest<HomeContent>('/home-content'),
  subscribeNewsletter: (email: string) => request<{ message: string }>('/newsletter-subscribers', { method: 'POST', body: { email } }),
  sendEnquiry: (body: Record<string, unknown>) => request<{ message: string }>('/contact', { method: 'POST', body }),
  signInAsAdmin: (email: string, password: string) => request<AuthResponse>('/auth/admin-login', { method: 'POST', body: { email, password } }),
  dashboard: (token: string) => request<AdminDashboard>('/admin/dashboard', { token }),
  registerWebPushSubscription: (token: string, subscription: PushSubscriptionJSON) => request<{ message: string }>('/admin/web-push-subscriptions', { method: 'POST', body: subscription as Record<string, unknown>, token }),
  unregisterWebPushSubscription: (token: string, endpoint: string) => request<void>('/admin/web-push-subscriptions', { method: 'DELETE', body: { endpoint }, token }),
  adminNewsletterSubscribers: (token: string) => request<NewsletterSubscriber[]>('/admin/newsletter-subscribers', { token }),
  deleteNewsletterSubscriber: (token: string, subscriberId: string) => request<void>(`/admin/newsletter-subscribers/${subscriberId}`, { method: 'DELETE', token }),
  adminCategories: (token: string, type?: CollectionType) => request<Category[]>(`/admin/categories${type ? `?type=${type}` : ''}`, { token }),
  createCategory: (token: string, body: Record<string, unknown>) => request<Category>('/admin/categories', { method: 'POST', body, token }),
  updateCategory: (token: string, categoryId: string, body: Record<string, unknown>) => request<Category>(`/admin/categories/${categoryId}`, { method: 'PATCH', body, token }),
  deleteCategory: (token: string, categoryId: string) => request<void>(`/admin/categories/${categoryId}`, { method: 'DELETE', token }),
  adminOfferings: (token: string, type?: CollectionType) => request<Offering[]>(`/admin/offerings${type ? `?type=${type}` : ''}`, { token }),
  createOffering: (token: string, form: FormData) => requestWithAdminUploads<Offering>('/admin/offerings', 'POST', token, form),
  updateOffering: (token: string, offeringId: string, form: FormData) => requestWithAdminUploads<Offering>(`/admin/offerings/${offeringId}`, 'PATCH', token, form),
  deleteOffering: (token: string, offeringId: string) => request<void>(`/admin/offerings/${offeringId}`, { method: 'DELETE', token }),
  adminServiceRequests: (token: string, status?: RequestStatus) => request<ServiceRequest[]>(`/admin/service-requests${status ? `?status=${status}` : ''}`, { token }),
  updateServiceRequestStatus: (token: string, requestId: string, status: RequestStatus) => request<ServiceRequest>(`/admin/service-requests/${requestId}/status`, { method: 'PATCH', body: { status }, token }),
  activateServiceRequest: (token: string, requestId: string) => request<OrderWorkflowResult>(`/admin/service-requests/${requestId}/activate`, { method: 'POST', token }),
  updateAdvancePayment: (token: string, requestId: string, advancePaymentComplete: boolean) => request<ServiceRequest>(`/admin/service-requests/${requestId}/advance-payment`, { method: 'PATCH', body: { advancePaymentComplete }, token }),
  completeServiceRequest: (token: string, requestId: string) => request<OrderWorkflowResult>(`/admin/service-requests/${requestId}/complete`, { method: 'POST', token }),
  sendActivationEmail: (token: string, requestId: string) => request<{ message: string }>(`/admin/service-requests/${requestId}/activation-email`, { method: 'POST', token }),
  updateMarketingConsent: (token: string, requestId: string, marketingConsent: boolean) => request<ServiceRequest>(`/admin/service-requests/${requestId}/marketing-consent`, { method: 'PATCH', body: { marketingConsent }, token }),
  sendPromotionEmail: (token: string, requestId: string, body: { promotionId: string; subject: string; message: string }) => request<PromotionEmailResult>(`/admin/service-requests/${requestId}/promotion-email`, { method: 'POST', body, token }),
  sendPromotionBroadcast: (token: string, body: { promotionId: string; subject: string; message: string }) => request<PromotionEmailResult>('/admin/promotion-emails/broadcast', { method: 'POST', body, token }),
  deleteServiceRequest: (token: string, requestId: string) => request<void>(`/admin/service-requests/${requestId}`, { method: 'DELETE', token }),
  adminOrderNotifications: (token: string) => request<OrderNotification[]>('/admin/order-notifications', { token }),
  markOrderNotificationRead: (token: string, notificationId: string, read: boolean) => request<OrderNotification>(`/admin/order-notifications/${notificationId}/read`, { method: 'PATCH', body: { read }, token }),
  adminMessages: (token: string) => request<ContactMessage[]>('/admin/messages', { token }),
  markMessageRead: (token: string, messageId: string, read: boolean) => request<ContactMessage>(`/admin/messages/${messageId}/read`, { method: 'PATCH', body: { read }, token }),
  deleteMessage: (token: string, messageId: string) => request<void>(`/admin/messages/${messageId}`, { method: 'DELETE', token }),
  adminMedia: (token: string, kind?: 'image' | 'video') => request<MediaAsset[]>(`/admin/media${kind ? `?kind=${kind}` : ''}`, { token }),
  createMedia: (token: string, form: FormData) => requestWithAdminUploads<MediaAsset[]>('/admin/media', 'POST', token, form),
  updateMediaGroup: (token: string, mediaIds: string[], body: { title: string; category: string }) => request<MediaAsset[]>('/admin/media/group', { method: 'PATCH', body: { ...body, mediaIds }, token }),
  deleteMedia: (token: string, mediaId: string) => request<void>(`/admin/media/${mediaId}`, { method: 'DELETE', token }),
  adminPromotions: (token: string) => request<Promotion[]>('/admin/promotions', { token }),
  createPromotion: (token: string, form: FormData) => requestWithAdminUploads<Promotion>('/admin/promotions', 'POST', token, form),
  updatePromotion: (token: string, promotionId: string, form: FormData) => requestWithAdminUploads<Promotion>(`/admin/promotions/${promotionId}`, 'PATCH', token, form),
  deletePromotion: (token: string, promotionId: string) => request<void>(`/admin/promotions/${promotionId}`, { method: 'DELETE', token }),
  adminHomeContent: (token: string) => request<HomeContent>('/admin/home-content', { token }),
  updateHomeContent: (token: string, form: FormData) => requestWithAdminUploads<HomeContent>('/admin/home-content', 'PATCH', token, form),
  adminPageArtwork: (token: string) => request<HomeContent>('/admin/page-artwork', { token }),
  updatePageArtwork: (token: string, form: FormData) => requestWithAdminUploads<HomeContent>('/admin/page-artwork', 'PATCH', token, form),
}
