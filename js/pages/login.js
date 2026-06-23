/* ============================================================
   REKKO — LOGIN PAGE SCRIPT
   Wired to Supabase Auth.
   ============================================================ */

import { supabase, getUser } from '../lib/supabase.js'

/* ── Init ────────────────────────────────────────────────────── */

async function init() {
  // If already logged in, skip to dashboard
  const user = await getUser()
  if (user) {
    window.location.href = '/dashboard/index.html'
    return
  }

  checkInvite()
  bindForm()
  preserveInviteOnSignupLink()
}

/* ── Invite banner ───────────────────────────────────────────── */

function checkInvite() {
  const offerCode  = sessionStorage.getItem('rekko:invite_code')
  const offerTitle = sessionStorage.getItem('rekko:invite_title')
  if (!offerCode) return

  const banner = document.getElementById('invite-banner')
  const title  = document.getElementById('invite-offer-title')
  if (banner) banner.hidden = false
  if (title)  title.textContent = offerTitle ?? 'an offer'
}

function preserveInviteOnSignupLink() {
  const offerCode = sessionStorage.getItem('rekko:invite_code')
  if (!offerCode) return
  // sessionStorage persists automatically — no param needed
}

/* ── Form ────────────────────────────────────────────────────── */

function bindForm() {
  const form = document.getElementById('login-form')

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    hideAuthError()
    if (!validateForm()) return

    setLoading(true)

    const email    = form.email.value.trim()
    const password = form.password.value

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })
      if (error) throw error

      await handlePostLogin()

    } catch (err) {
      setLoading(false)
      showAuthError(err.message ?? 'Something went wrong. Please try again.')
    }
  })
}

/* ── Post login ──────────────────────────────────────────────── */

async function handlePostLogin() {
  const offerCode = sessionStorage.getItem('rekko:invite_code')

  if (offerCode) {
    const { data: { user } } = await supabase.auth.getUser()
    const { data: offer } = await supabase
      .from('offers')
      .select('id')
      .eq('invite_code', offerCode)
      .single()

    if (offer && user) {
      await supabase.from('referral_links').insert({
        offer_id: offer.id,
        referrer_user_id: user.id,
        unique_code: 'R-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
        status: 'active',
      })
    }

    sessionStorage.removeItem('rekko:invite_code')
    sessionStorage.removeItem('rekko:invite_title')
  }

  window.location.href = '/dashboard/index.html'
}

/* ── Validation ──────────────────────────────────────────────── */

function validateForm() {
  let valid = true

  const email    = document.getElementById('field-email').value.trim()
  const password = document.getElementById('field-password').value

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  setFieldError('error-email', !emailValid)
  if (!emailValid) valid = false

  setFieldError('error-password', !password)
  if (!password) valid = false

  return valid
}

function setFieldError(errorId, show) {
  const el = document.getElementById(errorId)
  if (!el) return
  el.hidden = !show
  const input = el.previousElementSibling
  if (input) input.classList.toggle('input--error', show)
}

/* ── Auth error banner ───────────────────────────────────────── */

function showAuthError(message) {
  const banner = document.getElementById('auth-error')
  const msg    = document.getElementById('auth-error-message')
  if (banner) banner.hidden = false
  if (msg)    msg.textContent = message
}

function hideAuthError() {
  const banner = document.getElementById('auth-error')
  if (banner) banner.hidden = true
}

/* ── Loading state ───────────────────────────────────────────── */

function setLoading(loading) {
  const btn = document.getElementById('submit-btn')
  if (!btn) return
  btn.classList.toggle('btn--loading', loading)
  btn.textContent = loading ? 'Logging in…' : 'Log in'
  btn.disabled    = loading
}

/* ── Run ─────────────────────────────────────────────────────── */

init()