/* ============================================================
   REKKO — SUPABASE CLIENT
   js/lib/supabase.js
   Single shared instance. Import this in every page script.
   ============================================================ */

import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm'

const SUPABASE_URL  = 'https://xrgbypubxcqxhkrodraf.supabase.co'
const SUPABASE_ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhyZ2J5cHVieGNxeGhrcm9kcmFmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg4ODI2ODcsImV4cCI6MjA5NDQ1ODY4N30.h-w6wCcFvfklqplhxYjoS94k4p33Kq1cmGB8WeMQc_E'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON)

/* ── Auth helpers ────────────────────────────────────────────── */

/** Returns the current session user or null */
export async function getUser() {
  const { data: { user } } = await supabase.auth.getUser()
  return user
}

/** Returns the full public.users record for the current user */
export async function getUserProfile(userId) {
  // Get user data
  const { data: userData, error: userError } = await supabase
    .from('users')
    .select('*')
    .eq('id', userId)
    .single()
  if (userError) throw userError

  // Get subscription data (SOURCE OF TRUTH)
  const { data: subscriptionData, error: subError } = await supabase
    .from('subscriptions')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle()

  // Get financial data
  const { data: financialData, error: financialError } = await supabase
    .from('user_financials')
    .select('*')
    .eq('user_id', userId)
    .maybeSingle()

  // Merge all data - flat structure for backward compatibility
  const result = {
    ...userData,
    ...(financialData || {}),
    // Map subscription fields
    subscription_tier: subscriptionData?.tier || 'free',
    subscription_status: subscriptionData?.status || 'inactive',
    stripe_subscription_id: subscriptionData?.stripe_subscription_id,
    stripe_price_id: subscriptionData?.stripe_price_id,
    monthly_fee_cents: subscriptionData?.monthly_fee_cents || 0,
    current_period_start: subscriptionData?.current_period_start,
    current_period_end: subscriptionData?.current_period_end,
    cancelled_at: subscriptionData?.cancelled_at,
  }

  return result
}

/** Redirects to login if no active session */
export async function requireAuth(redirectTo = '/dashboard/login.html') {
  const user = await getUser()
  if (!user) {
    window.location.href = redirectTo
    return null
  }
  return user
}

/** Formats cents to AUD string — e.g. 5000 → "$50" */
export function fmt(amount) {
  if (amount === undefined || amount === null || amount === 0) return '$0.00'
  return '$' + parseFloat(amount).toLocaleString('en-AU', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

async function sha256Hex(text) {
  const enc = new TextEncoder().encode(text)
  const hashBuffer = await crypto.subtle.digest('SHA-256', enc)
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('')
}

/** Checks whether this browser holds a valid, unexpired trusted-device token for the given user */
export async function isDeviceTrusted(userId) {
  const raw = localStorage.getItem(`rekko:trusted_device:${userId}`)
  if (!raw) return false

  const hash = await sha256Hex(raw)
  const { data, error } = await supabase
    .from('trusted_devices')
    .select('id')
    .eq('user_id', userId)
    .eq('token_hash', hash)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle()

  if (error || !data) return false

  await supabase
    .from('trusted_devices')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', data.id)

  return true
}