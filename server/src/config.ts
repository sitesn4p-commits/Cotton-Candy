import 'dotenv/config'

const port = Number(process.env.PORT || 5000)
const clientUrls = [
  process.env.CLIENT_URLS || process.env.CLIENT_URL || 'http://localhost:5173',
  process.env.ADMIN_CLIENT_URL || '',
]
  .flatMap((urls) => urls.split(','))
  .map((url) => url.trim())
  .filter(Boolean)

export const env = {
  port,
  mysqlUrl: process.env.MYSQL_URL || process.env.DATABASE_URL || '',
  clientUrls,
  serverUrl: process.env.SERVER_URL || `http://localhost:${port}`,
  websiteUrl: (process.env.WEBSITE_URL || clientUrls[0] || '').replace(/\/$/, ''),
  cloudinaryUrl: process.env.CLOUDINARY_URL || '',
  jwtSecret: process.env.JWT_SECRET || '',
  adminEmail: (process.env.ADMIN_EMAIL || '').trim().toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || '',
  resendApiKey: process.env.RESEND_API_KEY || '',
  emailFrom: process.env.EMAIL_FROM || '',
  emailReplyTo: process.env.EMAIL_REPLY_TO || '',
  resendBookingTemplateId: process.env.RESEND_BOOKING_TEMPLATE_ID || 'cotton-candy-booking-confirmation',
  resendCompletionTemplateId: process.env.RESEND_COMPLETION_TEMPLATE_ID || '',
  resendPromotionTemplateId: process.env.RESEND_PROMOTION_TEMPLATE_ID || '',
  adminNotificationEmail: (process.env.ADMIN_NOTIFICATION_EMAIL || 'cottoncandydecorations@gmail.com').trim().toLowerCase(),
  adminAppUrl: (process.env.ADMIN_CLIENT_URL || '').replace(/\/$/, ''),
  webPushPublicKey: process.env.WEB_PUSH_PUBLIC_KEY || '',
  webPushPrivateKey: process.env.WEB_PUSH_PRIVATE_KEY || '',
  webPushSubject: process.env.WEB_PUSH_SUBJECT || 'mailto:cottoncandydecorations@gmail.com',
}
