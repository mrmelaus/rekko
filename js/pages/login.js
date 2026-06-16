/* ============================================================
   REKKO — LOGIN PAGE SCRIPT
   Handles login.html interactions.
   No Supabase yet — uses mock for design previewing.
   Replace MOCK block with real Supabase call when ready.
   ============================================================ */

/* ── Mock ───────────────────────────────────────────────────────
   SIMULATE options:
     'success'  → login works, redirects to dashboard
     'error'    → wrong credentials error
──────────────────────────────────────────────────────────────── */
const SIMULATE = 'success'

/* ── Init ────────────────────────────────────────────────────── */

function init() {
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

/* ── Preserve invite code on signup link ─────────────────────── */

function preserveInviteOnSignupLink() {
  // If user clicks "Sign up" instead, carry the invite context
  const offerCode = sessionStorage.getItem('rekko:invite_code')
  if (!offerCode) return

  const link = document.getElementById('signup-link')
  if (link) link.href = `signup.html`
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
      // Replace with real Supabase call:
      // const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      // if (error) throw error

      await fakeDelay(700)

      if (SIMULATE === 'error') {
        throw new Error('Invalid login credentials')
      }

      // On success — handle invite then redirect
      await handlePostLogin()

    } catch (err) {
      setLoading(false)
      showAuthError(err.message ?? 'Something went wrong. Please try again.')
    }
  })
}

/* ── Post login — handle invite code then redirect ───────────── */

async function handlePostLogin() {
  const offerCode = sessionStorage.getItem('rekko:invite_code')

  if (offerCode) {
    // Replace with real API call:
    // await api.referralLinks.create(offerCode)
    // Creates referral_link record linking this user to the offer
    sessionStorage.removeItem('rekko:invite_code')
    sessionStorage.removeItem('rekko:invite_title')
  }

  // Redirect to dashboard
  window.location.href = '../dashboard/index.html'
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

/* ── Utility ─────────────────────────────────────────────────── */

function fakeDelay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/* ── Run ─────────────────────────────────────────────────────── */

init()