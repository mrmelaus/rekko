/* ============================================================
   REKKO — DASHBOARD HOME SCRIPT v3.1
   Summary cards + actions required + recent activity.
   Flip STATE flags to preview. Wire up api.js for Supabase.
   ============================================================ */

/* ── Design preview state ────────────────────────────────────────
   Delete this block and replace with real API calls when ready.
──────────────────────────────────────────────────────────────── */
const STATE = {
  isVerified:   false,    // true → offering card unlocked
  walletCents:  84200,
  pendingCents: 30000,
  activeOffers: 2,
  offOffers:    2,
  offPending:   3,
  offPaidout:   105000,
  initials:     'SJ',

  actions: [
    {
      id:      'action-1',
      type:    'confirm_conversion',
      title:   'Priya Sharma — conversion to confirm',
      meta:    ['Home Loan Pre-Approval', 'via Jack Morrison', 'REF-2024-00846'],
      link:    'Confirm →',
      href:    'offering.html?offer=offer-001&lead=l2&action=confirm',
      dismiss: false,
    },
    {
      id:      'action-2',
      type:    'window_expiring',
      title:   'Conversion window expiring soon',
      meta:    ['Daniel Wu', 'Home Loan Pre-Approval', '7 days remaining'],
      link:    'Review →',
      href:    'offering.html?offer=offer-001&lead=l3',
      dismiss: false,
    },
    {
      id:      'action-3',
      type:    'verification',
      title:   'Verification incomplete — step 2 of 3',
      meta:    ['ABN / licence check required to create offers'],
      link:    'Complete →',
      href:    'verification.html',
      dismiss: false,
    },
    {
      id:          'action-4',
      type:        'withdrawal',
      title:       '$842 available to withdraw',
      meta:        ['Wallet balance ready to transfer to your bank'],
      link:        'Withdraw →',
      href:        'referring.html?action=withdraw',
      dismiss:     true,
      dismissKey:  'rekko:dismiss_withdraw',
    },
    {
      id:      'action-5',
      type:    'payment_failed',
      title:   'Payment charge failed',
      meta:    ['Payout to Jack Morrison — $250', 'Card declined — update billing'],
      link:    'Retry →',
      href:    'settings.html?section=billing',
      dismiss: false,
    },
  ],

  activity: [
    { type: 'referring', text: 'Michael Torres submitted via your referral',  amount: null,    time: '2 hrs ago' },
    { type: 'money',     text: 'Conversion confirmed — Priya Sharma',          amount: '+$250', time: '1 day ago' },
    { type: 'offering',  text: 'Emma Clarke joined your mortgage offer',        amount: null,    time: '2 days ago' },
    { type: 'money',     text: 'Submission fee received — Daniel Wu',           amount: '+$50',  time: '3 days ago' },
    { type: 'system',    text: 'Home Loan Pre-Approval offer is now active',    amount: null,    time: '5 days ago' },
  ],
}

/* ── Init ────────────────────────────────────────────────────── */

function init() {
  renderAvatar()
  renderWalletChip()
  renderReferringCard()
  renderOfferingCard()
  renderActions()
  renderActivity()
  bindTabBar()
}

/* ── Avatar ──────────────────────────────────────────────────── */

function renderAvatar() {
  setEl('user-avatar', STATE.initials)
}

/* ── Wallet chip ─────────────────────────────────────────────── */

function renderWalletChip() {
  setEl('wallet-balance', fmt(STATE.walletCents))
}

/* ── Referring card ──────────────────────────────────────────── */

function renderReferringCard() {
  setEl('ref-wallet',  fmt(STATE.walletCents))
  setEl('ref-pending', fmt(STATE.pendingCents))
  setEl('ref-offers',  STATE.activeOffers)
}

/* ── Offering card ───────────────────────────────────────────── */

function renderOfferingCard() {
  if (!STATE.isVerified) return

  document.getElementById('offering-summary-locked').hidden = true
  document.getElementById('offering-summary-active').hidden = false

  setEl('off-offers',  STATE.offOffers)
  setEl('off-pending', STATE.offPending)
  setEl('off-paidout', fmt(STATE.offPaidout))
}

/* ── Actions required ────────────────────────────────────────── */

function renderActions() {
  const section = document.getElementById('actions-section')
  const list    = document.getElementById('actions-list')
  const count   = document.getElementById('actions-count')

  // Filter out dismissed actions
  const visible = STATE.actions.filter(action => {
    if (!action.dismissKey) return true
    return !localStorage.getItem(action.dismissKey)
  })

  if (!visible.length) {
    section.hidden = true
    return
  }

  section.hidden    = false
  count.textContent = `${visible.length} pending`

  list.innerHTML = visible.map(action => `
    <div class="dash-action-card" id="${action.id}">
      <div class="dash-action-card__left">
        <div class="dash-action-card__title">${action.title}</div>
        <div class="dash-action-card__meta">
          ${action.meta.map(m => `<span>${m}</span>`).join('')}
        </div>
      </div>
      <div class="dash-action-card__right">
        <a href="${action.href}" class="dash-action-card__link">${action.link}</a>
        ${action.dismiss
          ? `<button class="dash-action-card__dismiss"
               data-dismiss-key="${action.dismissKey}"
               data-action-id="${action.id}">
               Dismiss
             </button>`
          : ''}
      </div>
    </div>
  `).join('')

  // Bind dismiss buttons
  list.querySelectorAll('.dash-action-card__dismiss').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.dismissKey
      const id  = btn.dataset.actionId
      if (key) localStorage.setItem(key, '1')
      const card = document.getElementById(id)
      if (card) card.remove()
      // Re-check if section should hide
      const remaining = list.querySelectorAll('.dash-action-card').length
      if (!remaining) {
        section.hidden = true
      } else {
        count.textContent = `${remaining} pending`
      }
    })
  })
}

/* ── Recent activity ─────────────────────────────────────────── */

function renderActivity() {
  const list  = document.getElementById('activity-list')
  const empty = document.getElementById('activity-empty')

  if (!STATE.activity.length) {
    empty.hidden = false
    return
  }

  list.innerHTML = STATE.activity.map(event => `
    <div class="dash-activity-card">
      <div class="dash-activity-card__dot dash-activity-card__dot--${event.type}"></div>
      <div class="dash-activity-card__text">${event.text}</div>
      ${event.amount
        ? `<div class="dash-activity-card__amount">${event.amount}</div>`
        : ''}
      <div class="dash-activity-card__time">${event.time}</div>
    </div>
  `).join('')
}

/* ── Tab bar ─────────────────────────────────────────────────── */

function bindTabBar() {
  const NAV_MAP = {
    referring: 'referring.html',
    offering:  'offering.html',
    settings:  'settings.html',
  }

  document.querySelectorAll('.tab-item').forEach(tab => {
    tab.addEventListener('click', () => {
      const key = tab.dataset.tab
      if (key === 'dashboard') return
      if (NAV_MAP[key]) window.location.href = NAV_MAP[key]
    })
  })
}

/* ── Helpers ─────────────────────────────────────────────────── */

function fmt(cents) {
  if (cents === 0) return '$0'
  return '$' + (cents / 100).toLocaleString('en-AU', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
}

function setEl(id, value) {
  const el = document.getElementById(id)
  if (el) el.textContent = value
}

/* ── Run ─────────────────────────────────────────────────────── */

init()