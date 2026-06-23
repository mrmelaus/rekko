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
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', userId)
    .single()
  if (error) throw error
  return data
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

