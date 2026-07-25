/* ============================================================
   REKKO — DASHBOARD HOME SCRIPT
   js/pages/dashboard.js
   Wired to Supabase. Replaces mock STATE with real queries.
   ============================================================ */

import { supabase, requireAuth, getUserProfile, fmt } from '../lib/supabase.js'

let currentUser    = null
let currentProfile = null

/* ── Init ────────────────────────────────────────────────────── */

async function init() {
  const user = await requireAuth('login.html')
  if (!user) return
  currentUser = user

  currentProfile = await getUserProfile(user.id)

  renderAvatar()
  renderWalletChip()

  await Promise.all([
    renderReferringCard(),
    renderOfferingCard(),
    renderActions(),
    renderActivity(),
  ])

  bindTabBar()
  bindFullActivityModal()
}

/* ── Avatar ──────────────────────────────────────────────────── */

function renderAvatar() {
  setEl('user-avatar', initialsOf(currentProfile.full_name))
}

/* ── Wallet chip ─────────────────────────────────────────────── */

function renderWalletChip() {
  setEl('wallet-balance', fmt(currentProfile.wallet_balance_cents))
}

/* ── Referring card ──────────────────────────────────────────── */

async function renderReferringCard() {
  setEl('ref-wallet', fmt(currentProfile.wallet_balance_cents))

  // Pending = sum of payouts not yet paid, for leads referred by this user
  const { data: links } = await supabase
    .from('referral_links')
    .select('id, status')
    .eq('referrer_user_id', currentUser.id)

  const activeOffers = (links ?? []).filter(l => l.status === 'active').length
  setEl('ref-offers', activeOffers)

  const linkIds = (links ?? []).map(l => l.id)
  if (linkIds.length === 0) {
    setEl('ref-pending', fmt(0))
    return
  }

  const { data: pendingLeads } = await supabase
    .from('leads')
    .select('id')
    .in('referral_link_id', linkIds)
    .eq('status', 'pending_conversion')

  // Pending estimate: count pending leads' conversion bonus from their offer
  let pendingCents = 0
  if (pendingLeads?.length) {
    const { data: leadsWithOffers } = await supabase
      .from('leads')
      .select('offer_id')
      .in('id', pendingLeads.map(l => l.id))

    const offerIds = [...new Set((leadsWithOffers ?? []).map(l => l.offer_id))]
    if (offerIds.length) {
      const { data: offers } = await supabase
        .from('offers')
        .select('id, conversion_fee_cents')
        .in('id', offerIds)

      const feeMap = Object.fromEntries((offers ?? []).map(o => [o.id, o.conversion_fee_cents]))
      pendingCents = (leadsWithOffers ?? []).reduce((sum, l) => sum + (feeMap[l.offer_id] ?? 0), 0)
    }
  }

  setEl('ref-pending', fmt(pendingCents))
}

/* ── Offering card ───────────────────────────────────────────── */

async function renderOfferingCard() {
  const isVerified = currentProfile.verification_status !== 'unverified'
  if (!isVerified) return

  document.getElementById('offering-summary-locked').hidden = true
  document.getElementById('offering-stats').hidden = false
  document.getElementById('offering-cta').hidden = false

  const { data: offers } = await supabase
    .from('offers')
    .select('id, status, total_paid_out_cents')
    .eq('master_user_id', currentUser.id)

  const offerList   = offers ?? []
  const activeCount = offerList.filter(o => o.status === 'live').length
  const totalPaid   = offerList.reduce((sum, o) => sum + (o.total_paid_out_cents ?? 0), 0)

  setEl('off-offers', activeCount)
  setEl('off-paidout', fmt(totalPaid))

  const offerIds = offerList.map(o => o.id)
  let pendingCount = 0
  if (offerIds.length) {
    const { data: pendingLeads } = await supabase
      .from('leads')
      .select('id')
      .in('offer_id', offerIds)
      .eq('status', 'pending_conversion')
    pendingCount = pendingLeads?.length ?? 0
  }
  setEl('off-pending', pendingCount)
}

/* ── Actions required ────────────────────────────────────────── */

async function renderActions() {
  const section = document.getElementById('actions-section')
  const list    = document.getElementById('actions-list')
  const count    = document.getElementById('actions-count')

  const actions = await buildActions()

  // Filter out dismissed actions
  const visible = actions.filter(action => {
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

  list.querySelectorAll('.dash-action-card__dismiss').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.dismissKey
      const id  = btn.dataset.actionId
      if (key) localStorage.setItem(key, '1')
      const card = document.getElementById(id)
      if (card) card.remove()
      const remaining = list.querySelectorAll('.dash-action-card').length
      if (!remaining) {
        section.hidden = true
      } else {
        count.textContent = `${remaining} pending`
      }
    })
  })
}

/* ── Build real actions from Supabase state ──────────────────── */

async function buildActions() {
  const actions = []

  // 1. Pending conversions to confirm (as master)
  const { data: masterOffers } = await supabase
    .from('offers')
    .select('id, title')
    .eq('master_user_id', currentUser.id)

  const offerMap = Object.fromEntries((masterOffers ?? []).map(o => [o.id, o.title]))
  const offerIds = masterOffers?.map(o => o.id) ?? []

  if (offerIds.length) {
    const { data: pendingLeads } = await supabase
      .from('leads')
      .select(`
        id, token, offer_id,
        referral_links!inner ( referrer_user_id, users:referrer_user_id ( full_name ) )
      `)
      .in('offer_id', offerIds)
      .eq('status', 'pending_conversion')

    for (const lead of pendingLeads ?? []) {
      actions.push({
        id:      `action-confirm-${lead.id}`,
        title:   `Conversion to confirm — ${offerMap[lead.offer_id] ?? 'Offer'}`,
        meta:    [offerMap[lead.offer_id] ?? '', `via ${lead.referral_links?.users?.full_name ?? 'referrer'}`, lead.token],
        link:    'Confirm →',
        href:    `offering.html?offer=${lead.offer_id}&lead=${lead.id}&action=confirm`,
        dismiss: false,
      })
    }
  }

  // 2. Verification incomplete
  if (currentProfile.verification_status === 'unverified') {
    actions.push({
      id:      'action-verification',
      title:   'Verification incomplete',
      meta:    ['Verify your ID to unlock offering and appear higher in searches'],
      link:    'Complete →',
      href:    'settings.html?section=verification',
      dismiss: false,
    })
  }

  // 3. Withdrawal available
  if ((currentProfile.wallet_balance_cents ?? 0) > 0) {
    actions.push({
      id:         'action-withdrawal',
      title:      `${fmt(currentProfile.wallet_balance_cents)} available to withdraw`,
      meta:       ['Wallet balance ready to transfer to your bank'],
      link:       'Withdraw →',
      href:       'referring.html?action=withdraw',
      dismiss:    true,
      dismissKey: 'rekko:dismiss_withdraw',
    })
  }

  // 4. 2FA required if wallet has balance and not enabled
  if ((currentProfile.wallet_balance_cents ?? 0) > 0 && !currentProfile.mfa_enabled) {
    actions.push({
      id:      'action-mfa',
      title:   'Two-factor authentication required',
      meta:    ['Your wallet holds a balance — enable 2FA to keep withdrawing'],
      link:    'Enable →',
      href:    'settings.html?section=security',
      dismiss: false,
    })
  }

  return actions
}

/* ── Recent activity ─────────────────────────────────────────── */

async function renderActivity() {
  const list  = document.getElementById('activity-list')
  const empty = document.getElementById('activity-empty')

  const { data: notifications } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', currentUser.id)
    .order('created_at', { ascending: false })
    .limit(10)

  if (!notifications?.length) {
    empty.hidden = false
    return
  }

  empty.hidden = true
  list.innerHTML = notifications.map(buildActivityRow).join('')
}

function buildActivityRow(n) {
  return `
    <div class="dash-activity-card dash-activity-card--${n.category ?? 'account'}">
      <div class="dash-activity-card__text">${n.title}</div>
      ${n.metadata?.amount ? `<div class="dash-activity-card__amount">${n.metadata.amount}</div>` : ''}
      <div class="dash-activity-card__time">${formatActivityTime(n.created_at)}</div>
    </div>`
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

/* ── Activity modal ─────────────────────────────────────────────────── */

let fullActivityOffset = 0
const FULL_ACTIVITY_PAGE_SIZE = 50

function bindFullActivityModal() {
  document.getElementById('view-full-activity-link')?.addEventListener('click', (e) => {
    e.preventDefault()
    fullActivityOffset = 0
    document.getElementById('full-activity-list').innerHTML = ''
    loadMoreActivity()
    document.getElementById('modal-full-activity')?.classList.add('is-open')
    document.body.style.overflow = 'hidden'
  })

  document.querySelectorAll('#modal-full-activity [data-modal-close]').forEach(b => {
    b.addEventListener('click', closeFullActivityModal)
  })
  document.getElementById('modal-full-activity')?.addEventListener('click', (e) => {
    if (e.target.id === 'modal-full-activity') closeFullActivityModal()
  })

  document.getElementById('load-more-activity-btn')?.addEventListener('click', loadMoreActivity)
}

function closeFullActivityModal() {
  document.getElementById('modal-full-activity')?.classList.remove('is-open')
  document.body.style.overflow = ''
}

async function loadMoreActivity() {
  const { data: rows } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', currentUser.id)
    .order('created_at', { ascending: false })
    .range(fullActivityOffset, fullActivityOffset + FULL_ACTIVITY_PAGE_SIZE - 1)

  const list = document.getElementById('full-activity-list')
  list.innerHTML += (rows ?? []).map(buildActivityRow).join('')

  fullActivityOffset += FULL_ACTIVITY_PAGE_SIZE
  document.getElementById('load-more-activity-btn').hidden = (rows?.length ?? 0) < FULL_ACTIVITY_PAGE_SIZE
}

/* ── Helpers ─────────────────────────────────────────────────── */

function initialsOf(name) {
  if (!name) return '—'
  return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
}

function setEl(id, value) {
  const el = document.getElementById(id)
  if (el) el.textContent = value
}

function formatActivityTime(isoString) {
  const date   = new Date(isoString)
  const diffMs = Date.now() - date.getTime()
  const mins   = Math.floor(diffMs / 60000)
  const hours  = Math.floor(mins / 60)
  const days   = Math.floor(hours / 24)

  if (mins < 1)   return 'Just now'
  if (mins < 60)  return `${mins} min${mins !== 1 ? 's' : ''} ago`
  if (hours < 24) return `${hours} hr${hours !== 1 ? 's' : ''} ago`
  if (days < 7)   return `${days} day${days !== 1 ? 's' : ''} ago`

  return date.toLocaleString('en-AU', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
}



/* ── Run ─────────────────────────────────────────────────────── */

init()