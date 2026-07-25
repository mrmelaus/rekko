/* ============================================================
   REKKO — LEAD SUBMISSION PAGE SCRIPT
   Public page — no auth required.
   Reads referral code from URL param ?r=CODE
   Wired to Supabase — looks up referral_links.unique_code,
   inserts into leads on submit.
   ============================================================ */

import { supabase } from '../lib/supabase.js'

/* ── State ───────────────────────────────────────────────────── */

let currentReferralLink = null
let currentOffer        = null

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
  let code = params.get('r')

  // If no 'r' param, try 'ref' (supports both formats)
  if (!code) {
    const refParam = params.get('ref')
    if (refParam && refParam.length === 36) {
      // It's a UUID, look up the unique_code
      const { data: link, error } = await supabase
        .from('referral_links')
        .select('unique_code')
        .eq('id', refParam)
        .single()
      
      if (!error && link) {
        code = link.unique_code
      }
    } else if (refParam) {
      // It might be the unique_code directly
      code = refParam
    }
  }

  if (!code) {
    showError('No referral code found. Please use the link shared with you.')
    return
  }

  try {
    const { data: link, error } = await supabase
      .from('referral_links')
      .select(`
        id,
        unique_code,
        status,
        referrer_user_id,
        offer_id,
        users:referrer_user_id ( full_name ),
        offers:offer_id ( id, title, industry, coverage_type, status )
      `)
      .eq('unique_code', code)
      .single()

    if (error || !link) {
      showError('This referral link is no longer active.')
      return
    }

    if (link.status !== 'active' || link.offers.status !== 'live') {
      showError('This referral link is no longer active.')
      return
    }

    currentReferralLink = link
    currentOffer         = link.offers

    renderOffer(link.users, link.offers)
    showState('state-form')
    bindForm(link.id, link.offer_id)

  } catch (err) {
    console.error(err)
    showError('Something went wrong loading this form.')
  }
}

/* ── Render offer details ────────────────────────────────────── */

function renderOffer(referrer, offer) {
  const initials = referrer.full_name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  document.getElementById('referrer-avatar').textContent = initials
  document.getElementById('referrer-name').textContent   = referrer.full_name

  document.getElementById('offer-title').textContent = offer.title

  const industryLabel = offer.industry
    .split('_')
    .map(w => w[0].toUpperCase() + w.slice(1))
    .join(' ')
  const coverageLabel = offer.coverage_type === 'national' ? 'National coverage' : 'Local coverage'
  document.getElementById('offer-meta').textContent = `${industryLabel} · ${coverageLabel}`
}

/* ── Form binding ────────────────────────────────────────────── */

function bindForm(referralLinkId, offerId) {
  const form = document.getElementById('lead-form')

  form.addEventListener('submit', async (e) => {
    e.preventDefault()

    if (!validateForm()) return

    setSubmitting(true)

    const fullName = form.full_name.value.trim()

    try {
      // Check for duplicate — same mobile or email against this offer
      const mobile = form.mobile.value.trim()
      const email  = form.email.value.trim()

      const { data: existing } = await supabase
        .from('leads')
        .select('id')
        .eq('offer_id', offerId)
        .or(`client_mobile.eq.${mobile},client_email.eq.${email}`)
        .limit(1)

      const isDuplicate = existing && existing.length > 0

      const token = 'REF-' + new Date().getFullYear() + '-' + Math.floor(10000 + Math.random() * 90000)

      const { data: offerRow } = await supabase
        .from('offers')
        .select('conversion_window_days')
        .eq('id', offerId)
        .single()

      const windowDays = offerRow?.conversion_window_days ?? 90
      const expiresAt  = new Date(Date.now() + windowDays * 24 * 60 * 60 * 1000).toISOString()

      const { data: lead, error: insertError } = await supabase
        .from('leads')
        .insert({
          offer_id:          offerId,
          referral_link_id:  referralLinkId,
          token,
          client_name:       fullName,
          client_email:      email,
          client_mobile:     mobile,
          client_suburb:     form.suburb.value.trim(),
          client_state:      form.state.value,
          form_data:         {},
          consent_given:     true,
          consent_given_at:  new Date().toISOString(),
          status:            isDuplicate ? 'duplicate' : 'valid',
          submitted_at:      new Date().toISOString(),
          expires_at:        expiresAt,
        })
        .select()
        .single()

      if (insertError) throw insertError

      showThankYou(fullName, token)

    } catch (err) {
      console.error(err)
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

  setFieldError('error-name', !name)
  if (!name) valid = false

  const mobileClean = mobile.replace(/\s/g, '')
  const mobileValid = /^(04\d{8}|\+614\d{8})$/.test(mobileClean)
  setFieldError('error-mobile', !mobileValid)
  if (!mobileValid) valid = false

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  setFieldError('error-email', !emailValid)
  if (!emailValid) valid = false

  setFieldError('error-suburb', !suburb)
  if (!suburb) valid = false

  setFieldError('error-state', !state)
  if (!state) valid = false

  setFieldError('error-consent', !consent)
  if (!consent) valid = false

  return valid
}

function setFieldError(errorId, show) {
  const el = document.getElementById(errorId)
  if (el) el.hidden = !show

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

/* ── Run ─────────────────────────────────────────────────────── */

init()