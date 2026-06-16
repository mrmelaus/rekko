/* ============================================================
   REKKO — OFFER INVITE PAGE SCRIPT
   What Jack sees when scanning Sarah's recruiter code /o/CODE
   Reads offer code from URL param ?o=CODE
   Saves to sessionStorage so it survives signup/login flow.
   ============================================================ */

/* ── Mock ───────────────────────────────────────────────────────
   SIMULATE:
     'valid'   → shows full offer invite
     'error'   → expired/invalid invite
──────────────────────────────────────────────────────────────── */
const SIMULATE = 'valid'

const MOCK_OFFER = {
  master: {
    name:      'Sarah Johnson',
    initials:  'SJ',
    verified:  true,
  },
  offer: {
    title:              'Home Loan Pre-Approval',
    meta:               'Mortgage broking · National coverage',
    coverage:           'National',
    conversion_window:  '90 days',
    submission_fee:     5000,    // cents — $50.00
    conversion_bonus:   25000,   // cents — $250.00
    conversion_trigger: 'Paid on loan settlement',
  },
}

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

  if (SIMULATE === 'error' || !offerCode) {
    showError('This invite link is no longer active.')
    return
  }

  // Replace with real fetch:
  // const res = await fetch(`/functions/v1/offer-by-invite?code=${offerCode}`)
  // if (!res.ok) { showError('Invite expired or invalid.'); return }
  // const { master, offer } = await res.json()
  await fakeDelay(600)
  const { master, offer } = MOCK_OFFER

  // Save to sessionStorage — persists through signup/login
  sessionStorage.setItem('rekko:invite_code',  offerCode)
  sessionStorage.setItem('rekko:invite_title', offer.title)

  renderInvite(master, offer)
  bindActions(offerCode)
  showState('state-invite')
}

/* ── Render ──────────────────────────────────────────────────── */

function renderInvite(master, offer) {
  // Master identity
  document.getElementById('master-avatar').textContent = master.initials

  document.getElementById('master-name').textContent = master.name

  const badge = document.getElementById('master-badge')
  if (master.verified && badge) badge.hidden = false

  // Offer details
  document.getElementById('offer-title').textContent = offer.title
  document.getElementById('offer-meta').textContent  = offer.meta

  // Payout rows — only show if amount > 0
  if (offer.submission_fee > 0) {
    const row = document.getElementById('payout-submission')
    if (row) row.hidden = false
    document.getElementById('payout-submission-amount').textContent = formatMoney(offer.submission_fee)
  }

  if (offer.conversion_bonus > 0) {
    const row = document.getElementById('payout-conversion')
    if (row) row.hidden = false
    document.getElementById('payout-conversion-amount').textContent  = formatMoney(offer.conversion_bonus)
    document.getElementById('payout-conversion-trigger').textContent = offer.conversion_trigger
  }

  // Coverage + window
  document.getElementById('offer-coverage').textContent = offer.coverage
  document.getElementById('offer-window').textContent   = `${offer.conversion_window} conversion window`
}

/* ── Bind actions ────────────────────────────────────────────── */

function bindActions(offerCode) {
  // Signup — sessionStorage already set, just navigate
  const signupBtn = document.getElementById('signup-btn')
  if (signupBtn) signupBtn.href = 'signup.html'

  // Login — same
  const loginBtn = document.getElementById('login-btn')
  if (loginBtn) loginBtn.href = 'login.html'

  // Submit instead — go to lead submit page with referral code
  // Note: this uses the offer's lead submission code, not the invite code
  // At MVP we use the same code — in production these are separate
  const submitLink = document.getElementById('submit-instead-link')
  if (submitLink) submitLink.href = `lead-submit.html?r=${offerCode}`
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

function fakeDelay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

/* ── Run ─────────────────────────────────────────────────────── */

init()