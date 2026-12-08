import webpush, { type PushSubscription } from 'web-push'
import { env } from '../config.js'
import { execute, query } from '../database.js'

type AdminWebPushMessage = {
  title: string
  body: string
  url: string
}

type StoredSubscription = {
  id: number
  endpoint: string
  p256dh?: string | null
  auth_key?: string | null
}

function isConfigured() {
  return Boolean(env.webPushPublicKey && env.webPushPrivateKey)
}

function configureWebPush() {
  if (!isConfigured()) return false
  webpush.setVapidDetails(env.webPushSubject, env.webPushPublicKey, env.webPushPrivateKey)
  return true
}

export async function sendAdminWebPushNotification(message: AdminWebPushMessage) {
  if (!configureWebPush()) return

  let subscriptions: StoredSubscription[]
  try {
    subscriptions = await query('SELECT id, endpoint, p256dh, auth_key FROM admin_web_push_subscriptions WHERE active = 1') as unknown as StoredSubscription[]
  } catch (error) {
    console.error('Could not load admin web push subscriptions.', error)
    return
  }

  await Promise.all(subscriptions.map(async (subscription) => {
    if (!subscription.p256dh || !subscription.auth_key) {
      await execute('DELETE FROM admin_web_push_subscriptions WHERE id = ?', [subscription.id]).catch(() => undefined)
      return
    }
    try {
      await webpush.sendNotification(
        { endpoint: subscription.endpoint, keys: { p256dh: subscription.p256dh, auth: subscription.auth_key } } as PushSubscription,
        JSON.stringify(message),
        { TTL: 60 * 60, urgency: 'high' },
      )
    } catch (error) {
      const statusCode = typeof error === 'object' && error !== null && 'statusCode' in error
        ? Number(error.statusCode)
        : 0
      if (statusCode === 404 || statusCode === 410) {
        await execute('DELETE FROM admin_web_push_subscriptions WHERE id = ?', [subscription.id]).catch(() => undefined)
      } else {
        console.error('Could not send an admin web push notification.', error)
      }
    }
  }))
}

export function getWebPushPublicKey() {
  return isConfigured() ? env.webPushPublicKey : null
}
