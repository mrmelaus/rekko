/* ============================================================
   REKKO — LOGIN PAGE SCRIPT
   Wired to Supabase Auth. Includes 2FA step-up + trusted devices.
   ============================================================ */

import { supabase, getUser } from '../lib/supabase.js'

let pendingUserId  = null
let mfaFactorId    = null

/* ── Init ────────────────────────────────────────────────────── */

async function init() {
  const user = await getUser()
  if (user) {
    window.location.href = '/dashboard/index.html'
    return
  }

  checkInvite()
  bindForm()
  bindMfaStep()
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
  // sessionStorage persists automatically — no param needed
}

/* ── Password form ──────────────────────────────────────────── */

function bindForm() {
  const form = document.getElementById('login-form')

  // ── Password visibility toggle ──
  const toggleBtn  = document.getElementById('password-toggle-btn')
  const toggleIcon = document.getElementById('password-toggle-icon')
  const passwordInput = document.getElementById('field-password')

  if (toggleBtn && passwordInput) {
    toggleBtn.addEventListener('click', () => {
      const isHidden = passwordInput.type === 'password'
      passwordInput.type = isHidden ? 'text' : 'password'
      toggleBtn.setAttribute('aria-label', isHidden ? 'Hide password' : 'Show password')

      // Swap icon: open eye ↔ eye with slash
      toggleIcon.innerHTML = isHidden
        ? `<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>`
        : `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>`
    })
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    hideAuthError()
    if (!validateForm()) return

    setLoading(true)

    const email    = form.email.value.trim()
    const password = form.password.value

    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error

      await handlePostPasswordLogin()

    } catch (err) {
      setLoading(false)
      showAuthError(err.message ?? 'Something went wrong. Please try again.')
    }
  })
}

/* ── Decide: dashboard, or 2FA step-up first? ─────────────────── */

async function handlePostPasswordLogin() {
  const { data: levels, error: levelsError } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
  if (levelsError) {
    setLoading(false)
    showAuthError('Could not verify your account security level. Please try again.')
    return
  }

  // No factor enrolled at all — nothing to step up to.
  if (levels.currentLevel === levels.nextLevel) {
    await handlePostLogin()
    return
  }

  const { data: { user } } = await supabase.auth.getUser()
  pendingUserId = user.id

  if (await checkTrustedDevice(user.id)) {
    await handlePostLogin()
    return
  }

  const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors()
  if (factorsError || !factors?.totp?.length) {
    setLoading(false)
    showAuthError('Could not load your 2FA settings. Please contact support.')
    return
  }
  mfaFactorId = factors.totp[0].id

  setLoading(false)
  showMfaStep()
}

/* ── Trusted device check ─────────────────────────────────────── */

async function checkTrustedDevice(userId) {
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

  if (error || !data) {
    localStorage.removeItem(`rekko:trusted_device:${userId}`)
    return false
  }

  await supabase
    .from('trusted_devices')
    .update({ last_seen_at: new Date().toISOString() })
    .eq('id', data.id)

  return true
}

/* ── 2FA step-up UI ───────────────────────────────────────────── */

function showMfaStep() {
  document.getElementById('login-step-credentials').hidden = true
  document.getElementById('login-step-mfa').hidden = false
  const boxes = Array.from(document.querySelectorAll('#login-mfa-code-group .mfa-code-box'))
  boxes.forEach(b => b.value = '')
  boxes[0]?.focus()
}

function bindMfaStep() {
  const boxes     = Array.from(document.querySelectorAll('#login-mfa-code-group .mfa-code-box'))
  const verifyBtn = document.getElementById('login-mfa-verify-btn')
  const errorEl   = document.getElementById('login-mfa-error')
  const errorText = document.getElementById('login-mfa-error-text')
  const group     = document.getElementById('login-mfa-code-group')
  const cancelLink = document.getElementById('login-mfa-cancel')

  boxes.forEach((box, i) => {
    box.addEventListener('input', () => {
      box.value = box.value.replace(/\D/g, '').slice(0, 1)
      errorEl.hidden = true
      if (box.value && i < boxes.length - 1) boxes[i + 1].focus()
      verifyBtn.disabled = boxes.map(b => b.value).join('').length !== 6
    })
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !box.value && i > 0) boxes[i - 1].focus()
    })
  })

  verifyBtn.addEventListener('click', async () => {
    const code = boxes.map(b => b.value).join('')
    if (code.length !== 6) return

    verifyBtn.disabled = true
    verifyBtn.textContent = 'Verifying…'

    try {
      const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId: mfaFactorId })
      if (challengeError) throw challengeError

      const { error: verifyError } = await supabase.auth.mfa.verify({
        factorId: mfaFactorId,
        challengeId: challenge.id,
        code,
      })
      if (verifyError) throw verifyError

      if (document.getElementById('login-trust-device-checkbox').checked) {
        await saveTrustedDevice(pendingUserId)
      }

      await handlePostLogin()

    } catch (err) {
      errorText.textContent = 'Incorrect code. Please try again.'
      errorEl.hidden = false
      boxes.forEach(b => b.value = '')
      group.classList.add('mfa-code-group--error')
      setTimeout(() => group.classList.remove('mfa-code-group--error'), 400)
      boxes[0]?.focus()
      verifyBtn.disabled = false
      verifyBtn.textContent = 'Verify & continue'
    }
  })

  cancelLink.addEventListener('click', async (e) => {
    e.preventDefault()
    await supabase.auth.signOut()
    window.location.reload()
  })
}

/* ── Trusted device write ────────────────────────────────────── */

async function saveTrustedDevice(userId) {
  const token = generateDeviceToken()
  const hash  = await sha256Hex(token)
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()

  const { error } = await supabase.from('trusted_devices').insert({
    user_id: userId,
    token_hash: hash,
    expires_at: expiresAt,
    user_agent: navigator.userAgent,
  })

  if (!error) localStorage.setItem(`rekko:trusted_device:${userId}`, token)
}

function generateDeviceToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('')
}

async function sha256Hex(text) {
  const enc = new TextEncoder().encode(text)
  const hashBuffer = await crypto.subtle.digest('SHA-256', enc)
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('')
}

/* ── Post login — unchanged from before ──────────────────────── */

async function handlePostLogin() {
  const { data: { user } } = await supabase.auth.getUser()

  await supabase.from('notifications').insert({
    user_id: user.id,
    type: 'login',
    title: 'Logged in',
    category: 'security',
  })

  const offerCode = sessionStorage.getItem('rekko:invite_code')

  if (offerCode) {
    const { data: offer } = await supabase
      .from('offers')
      .select('id')
      .eq('invite_code', offerCode)
      .single()

    if (offer) {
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