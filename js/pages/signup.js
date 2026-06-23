/* ============================================================
   REKKO — SIGNUP PAGE SCRIPT
   Wired to Supabase Auth + public.users insert.
   ============================================================ */

import { supabase, getUser } from '../lib/supabase.js'

/* ── State ───────────────────────────────────────────────────── */

let currentStep = 1

const formData = {
  full_name: '',
  email:     '',
  password:  '',
  mobile:    '',
  industry:  '',
  state:     '',
}

/* ── Init ────────────────────────────────────────────────────── */

async function init() {
  // If already logged in, skip to dashboard
  const user = await getUser()
  if (user) {
    window.location.href = '/dashboard/index.html'
    return
  }

  checkInvite()
  bindStep1()
  bindStep2()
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

/* ── Step navigation ─────────────────────────────────────────── */

function goToStep(step) {
  document.getElementById(`step-${currentStep === 3 ? 'done' : currentStep}`).hidden = true
  currentStep = step

  const targetId = step === 3 ? 'step-done' : `step-${step}`
  document.getElementById(targetId).hidden = false

  updateStepIndicator(step)

  const loginPrompt = document.getElementById('login-prompt')
  if (loginPrompt) loginPrompt.hidden = step === 3
}

function updateStepIndicator(step) {
  const dots = document.querySelectorAll('.auth-step')
  dots.forEach((dot, i) => {
    dot.classList.remove('auth-step--active', 'auth-step--done')
    if (i + 1 < step)       dot.classList.add('auth-step--done')
    else if (i + 1 === step) dot.classList.add('auth-step--active')
  })

  const indicator = document.getElementById('step-indicator')
  if (indicator) indicator.hidden = step === 3
}

/* ── Step 1 ──────────────────────────────────────────────────── */

function bindStep1() {
  const form = document.getElementById('step-1-form')
  if (form) form.addEventListener('submit', e => e.preventDefault())

  const btn = document.getElementById('step1-next')
  btn.addEventListener('click', () => {
    if (!validateStep1()) return

    formData.full_name = document.getElementById('field-name').value.trim()
    formData.email     = document.getElementById('field-email').value.trim()
    formData.password  = document.getElementById('field-password').value

    goToStep(2)
  })
}

function validateStep1() {
  let valid = true

  const name     = document.getElementById('field-name').value.trim()
  const email    = document.getElementById('field-email').value.trim()
  const password = document.getElementById('field-password').value

  setFieldError('error-name', !name)
  if (!name) valid = false

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  setFieldError('error-email', !emailValid)
  if (!emailValid) valid = false

  setFieldError('error-password', password.length < 8)
  if (password.length < 8) valid = false

  return valid
}

/* ── Step 2 ──────────────────────────────────────────────────── */

function bindStep2() {
  document.getElementById('step2-back').addEventListener('click', () => goToStep(1))

  document.getElementById('step2-submit').addEventListener('click', async () => {
    if (!validateStep2()) return

    formData.mobile   = document.getElementById('field-mobile').value.trim()
    formData.industry = document.getElementById('field-industry').value
    formData.state    = document.getElementById('field-state').value

    setLoading(true)

    try {
      // 1. Create auth user
      const { data: authData, error: authError } = await supabase.auth.signUp({
        email:    formData.email,
        password: formData.password,
        options: {
          data: { full_name: formData.full_name }
        }
      })
      if (authError) throw authError

      const userId = authData.user.id

      // 2. Insert into public.users
      const { error: profileError } = await supabase
        .from('users')
        .insert({
          id:                  userId,
          full_name:           formData.full_name,
          email:               formData.email,
          mobile:              formData.mobile,
          industry:            formData.industry,
          role_type:           'sole_trader',
          primary_state:       formData.state,
          verification_status: 'unverified',
          wallet_balance_cents: 0,
          rating_count:        0,
          subscription_tier:   'free',
          is_active:           true,
        })
      if (profileError) throw profileError

      // 3. Create free subscription record
      const { error: subError } = await supabase
        .from('subscriptions')
        .insert({
          user_id:          userId,
          tier:             'free',
          monthly_fee_cents: 0,
          status:           'active',
        })
      if (subError) throw subError

      await handlePostSignup(userId)

    } catch (err) {
      setLoading(false)
      showStepError(err.message ?? 'Something went wrong. Please try again.')
    }
  })
}

function validateStep2() {
  let valid = true

  const mobile   = document.getElementById('field-mobile').value.trim()
  const industry = document.getElementById('field-industry').value
  const state    = document.getElementById('field-state').value

  const mobileClean = mobile.replace(/\s/g, '')
  const mobileValid = /^(04\d{8}|\+614\d{8})$/.test(mobileClean)
  setFieldError('error-mobile', !mobileValid)
  if (!mobileValid) valid = false

  setFieldError('error-industry', !industry)
  if (!industry) valid = false

  setFieldError('error-state', !state)
  if (!state) valid = false

  return valid
}

/* ── Post signup ─────────────────────────────────────────────── */

async function handlePostSignup(userId) {
  const offerCode  = sessionStorage.getItem('rekko:invite_code')
  const offerTitle = sessionStorage.getItem('rekko:invite_title')

  if (offerCode) {
    const { data: offer } = await supabase
      .from('offers')
      .select('id')
      .eq('invite_code', offerCode)
      .single()

    if (offer) {
      await supabase.from('referral_links').insert({
        offer_id: offer.id,
        referrer_user_id: userId,
        unique_code: 'R-' + Math.random().toString(36).substring(2, 8).toUpperCase(),
        status: 'active',
      })
    }
  }

  const msg = document.getElementById('done-message')
  if (msg) {
    msg.textContent = offerCode
      ? `Welcome to Rekko, ${formData.full_name.split(' ')[0]}. "${offerTitle}" is ready in your dashboard.`
      : `Welcome to Rekko, ${formData.full_name.split(' ')[0]}. Your account is ready.`
  }

  sessionStorage.removeItem('rekko:invite_code')
  sessionStorage.removeItem('rekko:invite_title')

  goToStep(3)
  setLoading(false)

  setTimeout(() => {
    window.location.href = '/dashboard/index.html'
  }, 2000)
}

/* ── Error display ───────────────────────────────────────────── */

function setFieldError(errorId, show) {
  const el = document.getElementById(errorId)
  if (!el) return
  el.hidden = !show
  const input = el.previousElementSibling
  if (input && (input.tagName === 'INPUT' || input.tagName === 'SELECT')) {
    input.classList.toggle('input--error', show)
  }
}

function showStepError(message) {
  let errorEl = document.getElementById('step2-error')
  if (!errorEl) {
    errorEl = document.createElement('div')
    errorEl.id = 'step2-error'
    errorEl.className = 'auth-error'
    const nav = document.querySelector('#step-2 .auth-nav')
    nav.parentNode.insertBefore(errorEl, nav)
  }
  errorEl.hidden = false
  errorEl.innerHTML = `
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
    </svg>
    <span>${message}</span>`
}

/* ── Loading ─────────────────────────────────────────────────── */

function setLoading(loading) {
  const btn = document.getElementById('step2-submit')
  if (!btn) return
  btn.classList.toggle('btn--loading', loading)
  btn.textContent = loading ? 'Creating account…' : 'Create account'
  btn.disabled    = loading
}

/* ── Run ─────────────────────────────────────────────────────── */

init()