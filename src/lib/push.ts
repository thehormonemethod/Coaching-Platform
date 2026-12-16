import { supabase } from './supabase'

const VAPID = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

export const pushSupported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && Boolean(VAPID)

export function isIos() { return /iphone|ipad|ipod/i.test(navigator.userAgent) }
export function isInstalled() { return window.matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true }

function b64ToBytes(b64: string) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4)
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

/** Ask permission and save this device so reminders and messages can reach it. */
export async function enablePush(): Promise<string> {
  if (!pushSupported()) return isIos() && !isInstalled()
    ? 'On iPhone, add this app to your Home Screen first (Share, then Add to Home Screen), then open it from there.'
    : 'This browser does not support notifications.'
  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return 'Notifications are turned off. You can turn them on in your phone settings.'
  const reg = await navigator.serviceWorker.ready
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(VAPID!) }))
  const json = sub.toJSON()
  const { error } = await supabase.from('push_subscriptions').upsert({ endpoint: json.endpoint, keys: json.keys })
  return error ? error.message : 'ok'
}

export async function pushEnabled() {
  if (!pushSupported() || Notification.permission !== 'granted') return false
  const reg = await navigator.serviceWorker.getRegistration()
  return Boolean(await reg?.pushManager.getSubscription())
}
