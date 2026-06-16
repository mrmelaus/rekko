/* ============================================================
   REKKO — LEAD SUBMISSION PAGE SCRIPT
   Public page — no auth required.
   Reads referral code from URL param ?r=CODE
   At MVP: uses hardcoded mock offer data.
   Replace MOCK_DATA block with real Supabase call when ready.
   ============================================================ */

/* ── Mock data ──────────────────────────────────────────────────
   Simulates what the API returns for a given referral code.
   Replace with real fetch once Supabase Edge Function is wired.
   To test different states set SIMULATE to:
     'valid'   → shows the form
     'error'   → shows the error state
     'nocode'  → simulates missing ?r= param
──────────────────────────────────────────────────────────────── */
const SIMULATE = 'valid'

const MOCK_DATA = {
  referrer: {
    name:     'Jack Morrison',
    initials: 'JM',
  },
  offer: {
    title:   'Home Loan Pre-Approval',
    meta:    'Mortgage broking · National coverage',
  },
}

/* ── State helpers ───────────────────────────────────────────── */

function showState(id) {
  ['state-loading', 'state-error', 'state-form', 'state-thankyou'].forEach(s => {
    const el = document.getElementById(s)
    if (el) el.hidden = s !== id
  })
}

/* ── Init ────────────────────────────────────────────────────── */

async function init() {
  showState('state-loading')

  const params = new URLSearchParams(window.location.search)
  const code   = params.get('r')

  // Simulate no code in URL
  if (SIMULATE === 'nocode' || !code) {
    showError('No referral code found. Please use the link shared with you.')
    return
  }

  // Simulate error state
  if (SIMULATE === 'error') {
    showError('This referral link is no longer active.')
    return
  }

  // Simulate valid offer load
  // Replace this block with:
  // const res = await fetch(`/functions/v1/offer-by-code?code=${code}`)
  // if (!res.ok) { showError('Link expired or invalid.'); return }
  // const { offer, referrer } = await res.json()
  await fakeDelay(600)
  const { referrer, offer } = MOCK_DATA

  renderOffer(referrer, offer)
  showState('state-form')
  bindForm(code)
}

/* ── Render offer details ────────────────────────────────────── */

function renderOffer(referrer, offer) {
  // Avatar initials
  document.getElementById('referrer-avatar').textContent = referrer.initials

  // Referrer name
  document.getElementById('referrer-name').textContent = referrer.name

  // Offer details
  document.getElementById('offer-title').textContent = offer.title
  document.getElementById('offer-meta').textContent  = offer.meta
}

/* ── Form binding ────────────────────────────────────────────── */

function bindForm(code) {
  const form = document.getElementById('lead-form')

  form.addEventListener('submit', async (e) => {
    e.preventDefault()

    if (!validateForm()) return

    setSubmitting(true)

    const payload = {
      code,
      full_name: form.full_name.value.trim(),
      mobile:    form.mobile.value.trim(),
      email:     form.email.value.trim(),
      suburb:    form.suburb.value.trim(),
      state:     form.state.value,
    }

    try {
      // Replace this with real API call:
      // const res = await fetch('/functions/v1/submit-lead', {
      //   method: 'POST',
      //   headers: { 'Content-Type': 'application/json' },
      //   body: JSON.stringify(payload),
      // })
      // if (!res.ok) throw await res.json()
      // const { token } = await res.json()

      await fakeDelay(800)
      const token = 'REF-2024-00847' // mock token — replace with res token

      showThankYou(form.full_name.value.trim(), token)

    } catch (err) {
      setSubmitting(false)
      showFieldError('submit-btn', err.message ?? 'Something went wrong. Please try again.')
    }
  })
}

/* ── Validation ──────────────────────────────────────────────── */

function validateForm() {
  let valid = true

  const name    = document.getElementById('field-name').value.trim()
  const mobile  = document.getElementById('field-mobile').value.trim()
  const email   = document.getElementById('field-email').value.trim()
  const suburb  = document.getElementById('field-suburb').value.trim()
  const state   = document.getElementById('field-state').value
  const consent = document.getElementById('field-consent').checked

  // Name
  setFieldError('error-name', !name)
  if (!name) valid = false

  // Mobile — basic AU mobile check
  const mobileClean = mobile.replace(/\s/g, '')
  const mobileValid = /^(04\d{8}|\+614\d{8})$/.test(mobileClean)
  setFieldError('error-mobile', !mobileValid)
  if (!mobileValid) valid = false

  // Email
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  setFieldError('error-email', !emailValid)
  if (!emailValid) valid = false

  // Suburb
  setFieldError('error-suburb', !suburb)
  if (!suburb) valid = false

  // State
  setFieldError('error-state', !state)
  if (!state) valid = false

  // Consent
  setFieldError('error-consent', !consent)
  if (!consent) valid = false

  return valid
}

function setFieldError(errorId, show) {
  const el = document.getElementById(errorId)
  if (el) el.hidden = !show

  // Add error class to sibling input
  const field = el?.previousElementSibling
  if (field && (field.tagName === 'INPUT' || field.tagName === 'SELECT')) {
    field.classList.toggle('input--error', show)
  }
}

/* ── Submitting state ────────────────────────────────────────── */

function setSubmitting(loading) {
  const btn = document.getElementById('submit-btn')
  if (!btn) return
  btn.classList.toggle('btn--loading', loading)
  btn.textContent = loading ? 'Submitting…' : 'Submit my details'
  btn.disabled    = loading
}

/* ── Thank you state ─────────────────────────────────────────── */

function showThankYou(name, token) {
  const msg = document.getElementById('thankyou-message')
  if (msg) {
    msg.textContent = `Thanks ${name} — your details have been submitted. The referring party will be in touch with you shortly.`
  }

  const tokenEl = document.getElementById('lead-token')
  if (tokenEl) tokenEl.textContent = token.toUpperCase()

  showState('state-thankyou')
}

/* ── Error state ─────────────────────────────────────────────── */

function showError(message) {
  const el = document.getElementById('error-message')
  if (el) el.textContent = message
  showState('state-error')
}

/* ── Utility ─────────────────────────────────────────────────── */

function fakeDelay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/* ── Run ─────────────────────────────────────────────────────── */

init()