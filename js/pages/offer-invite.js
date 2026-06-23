/* ============================================================
   REKKO — OFFER INVITE PAGE SCRIPT
   What Jack sees when scanning Sarah's recruiter code /o/CODE
   Reads offer invite code from URL param ?o=CODE
   Saves to sessionStorage so it survives signup/login flow.
   Wired to Supabase — looks up offers.invite_code.
   ============================================================ */

import { supabase } from '../lib/supabase.js'

/* ── State helpers ───────────────────────────────────────────── */

function showState(id) {
  ['state-loading', 'state-error', 'state-invite'].forEach(s => {
    const el = document.getElementById(s)
    if (el) el.hidden = s !== id
  })
}

/* ── Init ────────────────────────────────────────────────────── */

async function init() {
  showState('state-loading')

  const params    = new URLSearchParams(window.location.search)
  const offerCode = params.get('o')

  if (!offerCode) {
    showError('This invite link is no longer active.')
    return
  }

  try {
    const { data: offer, error } = await supabase
      .from('offers')
      .select(`
        id,
        title,
        industry,
        coverage_type,
        coverage_states,
        conversion_window_days,
        submission_fee_cents,
        conversion_fee_cents,
        conversion_description,
        status,
        invite_code,
        master_user_id,
        users:master_user_id ( full_name, verification_status )
      `)
      .eq('invite_code', offerCode)
      .single()

    if (error || !offer) {
      showError('This invite link is no longer active.')
      return
    }

    if (offer.status !== 'live') {
      showError('This offer is no longer accepting new referrers.')
      return
    }

    // Save to sessionStorage — persists through signup/login
    sessionStorage.setItem('rekko:invite_code',  offerCode)
    sessionStorage.setItem('rekko:invite_title', offer.title)

    renderInvite(offer)
    bindActions(offerCode, offer)
    showState('state-invite')

  } catch (err) {
    console.error(err)
    showError('Something went wrong loading this invite.')
  }
}

/* ── Render ──────────────────────────────────────────────────── */

function renderInvite(offer) {
  const master = offer.users

  // Master identity
  const initials = master.full_name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  document.getElementById('master-avatar').textContent = initials
  document.getElementById('master-name').textContent   = master.full_name

  const badge = document.getElementById('master-badge')
  if (badge) badge.hidden = master.verification_status === 'unverified'

  // Offer details
  document.getElementById('offer-title').textContent = offer.title
  document.getElementById('offer-meta').textContent  = formatMeta(offer)

  // Payout rows — only show if amount > 0
  if (offer.submission_fee_cents > 0) {
    const row = document.getElementById('payout-submission')
    if (row) row.hidden = false
    document.getElementById('payout-submission-amount').textContent = formatMoney(offer.submission_fee_cents)
  }

  if (offer.conversion_fee_cents > 0) {
    const row = document.getElementById('payout-conversion')
    if (row) row.hidden = false
    document.getElementById('payout-conversion-amount').textContent  = formatMoney(offer.conversion_fee_cents)
    document.getElementById('payout-conversion-trigger').textContent = offer.conversion_description ?? 'Paid on confirmed outcome'
  }

  // Coverage + window
  document.getElementById('offer-coverage').textContent = formatCoverage(offer)
  document.getElementById('offer-window').textContent   = `${offer.conversion_window_days} days conversion window`
}

function formatMeta(offer) {
  const industryLabel = offer.industry
    .split('_')
    .map(w => w[0].toUpperCase() + w.slice(1))
    .join(' ')
  return `${industryLabel} · ${formatCoverage(offer)}`
}

function formatCoverage(offer) {
  if (offer.coverage_type === 'national') return 'National coverage'
  if (offer.coverage_type === 'state') return offer.coverage_states?.join(', ') ?? 'State coverage'
  return 'Regional coverage'
}

/* ── Bind actions ────────────────────────────────────────────── */

function bindActions(offerCode, offer) {
  const signupBtn = document.getElementById('signup-btn')
  if (signupBtn) signupBtn.href = 'signup.html'

  const loginBtn = document.getElementById('login-btn')
  if (loginBtn) loginBtn.href = 'login.html'

  // Submit instead — go to lead submit page.
  // NOTE: lead submission needs a referral_link code, not the offer invite code.
  // At MVP, if the master has no referral_link of their own, this falls back
  // to the offer id so the lead can still be captured server-side.
  const submitLink = document.getElementById('submit-instead-link')
  if (submitLink) submitLink.href = `lead-submit.html?offer=${offer.id}`
}

/* ── Error ───────────────────────────────────────────────────── */

function showError(message) {
  const el = document.getElementById('error-message')
  if (el) el.textContent = message
  showState('state-error')
}

/* ── Helpers ─────────────────────────────────────────────────── */

function formatMoney(cents) {
  return '$' + (cents / 100).toLocaleString('en-AU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
}

/* ── Run ─────────────────────────────────────────────────────── */

init()