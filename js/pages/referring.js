/* ============================================================
   REKKO — I'M REFERRING PAGE SCRIPT
   js/pages/referring.js
   Wired to Supabase. Replaces mock MOCK object with real queries.
   ============================================================ */

import { supabase, requireAuth, getUserProfile, fmt } from '../lib/supabase.js'

/* ── State ───────────────────────────────────────────────────── */

let currentUser    = null
let currentProfile = null
let promosCache    = []

let activeFilter    = 'all'
let expandedPromoId = null
let activeSubFilter = {}
let activeInnerTab  = {}

/* ── Init ────────────────────────────────────────────────────── */

async function init() {
  const user = await requireAuth('login.html')
  if (!user) return
  currentUser = user
  currentProfile = await getUserProfile(user.id)

  await loadPromotions()
  renderSummary()
  renderPromos()
  bindFilters()
  bindWithdraw()
  bindModals()
}

/* ── Load all referral_links + nested data for this referrer ──── */

async function loadPromotions() {
  const { data: links, error } = await supabase
    .from('referral_links')
    .select(`
      id, unique_code, status, offer_id, sub_referrer_of,
      total_leads_count, total_conversions_count, total_earned_cents,
      offers (
        id, title, industry, coverage_type, coverage_states,
        submission_fee_cents, conversion_fee_cents, conversion_description,
        conversion_window_days, status, master_user_id,
        users:master_user_id ( full_name )
      )
    `)
    .eq('referrer_user_id', currentUser.id)
    .order('created_at', { ascending: false })

  if (error || !links) {
    promosCache = []
    return
  }

  promosCache = await Promise.all(links.map(async (link) => {
    const offer = link.offers

    const { data: leads } = await supabase
      .from('leads')
      .select('id, token, client_name, client_suburb, client_state, status, submitted_at')
      .eq('referral_link_id', link.id)
      .order('submitted_at', { ascending: false })

    // Sub-referrers — other referral_links pointing to this one
    const { data: subLinks } = await supabase
      .from('referral_links')
      .select(`
        id, total_leads_count, total_conversions_count, total_earned_cents,
        users:referrer_user_id ( full_name )
      `)
      .eq('sub_referrer_of', link.id)

    // Pending payout estimate — count of pending_conversion leads * conversion fee
    const pendingCount = (leads ?? []).filter(l => l.status === 'pending_conversion').length
    const pendingCents = pendingCount * (offer?.conversion_fee_cents ?? 0)

    return {
      id: link.id,
      title: offer?.title ?? 'Offer',
      meta: `${industryLabel(offer?.industry)} · ${coverageLabel(offer)} · by ${offer?.users?.full_name ?? 'Unknown'}`,
      status: (link.status === 'active' && offer?.status === 'live') ? 'active' : 'inactive',
      submission_fee: offer?.submission_fee_cents ?? 0,
      conversion_bonus: offer?.conversion_fee_cents ?? 0,
      conversion_trigger: offer?.conversion_description ?? '',
      coverage: coverageLabel(offer),
      window: `${offer?.conversion_window_days ?? '—'} days`,
      my_code: link.unique_code,
      stats: {
        submissions: link.total_leads_count,
        conversions: link.total_conversions_count,
        earned: link.total_earned_cents,
        pending: pendingCents,
      },
      submissions: (leads ?? []).map(l => ({
        id: l.id,
        name: l.client_name,
        suburb: l.client_suburb,
        state: l.client_state,
        time: relativeTime(l.submitted_at),
        status: l.status,
        token: l.token,
        earning: l.status === 'pending_conversion' ? offer?.submission_fee_cents : (l.status === 'converted' ? offer?.conversion_fee_cents : null),
      })),
      sub_referrers: (subLinks ?? []).map(s => ({
        id: s.id,
        name: s.users?.full_name ?? 'Unknown',
        initials: initialsOf(s.users?.full_name),
        submissions: s.total_leads_count,
        conversions: s.total_conversions_count,
        earned: s.total_earned_cents,
      })),
    }
  }))
}

/* ── Section 1 — Summary ─────────────────────────────────────── */

function renderSummary() {
  const promoting   = promosCache.filter(p => p.status === 'active').length
  const totalPending = promosCache.reduce((s, p) => s + p.stats.pending, 0)
  const wallet       = currentProfile.wallet_balance_cents ?? 0
  const totalEarned  = promosCache.reduce((s, p) => s + p.stats.earned, 0)

  setEl('sum-promoting', promoting)
  setEl('sum-pending',   fmt(totalPending))
  setEl('sum-wallet',    fmt(wallet))
  setEl('sum-earned',    fmt(totalEarned))
  setEl('wallet-balance', fmt(wallet))

  setEl('withdraw-amount', fmt(wallet))
  const row = document.getElementById('withdraw-row')
  if (row) row.hidden = wallet === 0
}

/* ── Section 2 — Promo list ──────────────────────────────────── */

function renderPromos(filter = 'all') {
  const list  = document.getElementById('promo-list')
  const empty = document.getElementById('promo-empty')

  const filtered = filter === 'all'
    ? promosCache
    : promosCache.filter(p => p.status === filter)

  if (!filtered.length) {
    list.innerHTML = ''
    empty.hidden   = false
    return
  }

  empty.hidden   = true
  list.innerHTML = filtered.map(p => buildCard(p)).join('')
  filtered.forEach(p => bindCard(p))
}

/* ── Build promo card HTML ───────────────────────────────────── */

function buildCard(promo) {
  const isExpanded = expandedPromoId === promo.id
  const innerTab   = activeInnerTab[promo.id]   ?? 'submissions'
  const subFilter  = activeSubFilter[promo.id]  ?? 'all'

  return `
  <div class="ref-card ${promo.status === 'inactive' ? 'ref-card--inactive' : ''} ${isExpanded ? 'is-expanded' : ''}"
       id="ref-card-${promo.id}">

    <div class="ref-card__header">
      <div class="ref-card__header-left">
        <div class="ref-card__title">${promo.title}</div>
        <div class="ref-card__meta">${promo.meta}</div>
      </div>
      <div class="ref-card__header-right">
        <span class="badge badge-lg ${promo.status === 'active' ? 'badge-warning' : 'badge-neutral'}">
          ${promo.status === 'active' ? 'Active' : 'Inactive'}
        </span>
        <svg class="ref-card__chevron" width="16" height="16" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </div>
    </div>

    <div class="ref-card__stat-grid">
      <div class="ref-stat-card">
        <div class="ref-stat-card__label">Submissions</div>
        <div class="ref-stat-card__value">${promo.stats.submissions}</div>
      </div>
      <div class="ref-stat-card">
        <div class="ref-stat-card__label">Converted</div>
        <div class="ref-stat-card__value">${promo.stats.conversions}</div>
      </div>
      <div class="ref-stat-card">
        <div class="ref-stat-card__label">My earnings</div>
        <div class="ref-stat-card__value">${fmt(promo.stats.earned)}</div>
      </div>
      <div class="ref-stat-card">
        <div class="ref-stat-card__label">Pending</div>
        <div class="ref-stat-card__value">${fmt(promo.stats.pending)}</div>
      </div>
    </div>

    <div class="ref-expand">

      <div class="ref-expand__actions">
        <button class="ref-share-btn" data-share="link" data-promo-id="${promo.id}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
          </svg>
          Copy my referral link
        </button>
        <button class="ref-share-btn" data-share="qr" data-promo-id="${promo.id}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
          Download QR
        </button>
      </div>

      <div class="ref-expand__tabs">
        <div class="ref-expand__tab ${innerTab==='submissions' ? 'ref-expand__tab--active':''}" data-tab="submissions">My submissions</div>
        <div class="ref-expand__tab ${innerTab==='subrefs'     ? 'ref-expand__tab--active':''}" data-tab="subrefs">Sub-referrers</div>
        <div class="ref-expand__tab ${innerTab==='terms'       ? 'ref-expand__tab--active':''}" data-tab="terms">Offer terms</div>
      </div>

      <div class="ref-expand__panel" id="panel-subs-${promo.id}" ${innerTab!=='submissions' ? 'hidden':''}>
        <div class="ref-sub-toolbar">
          <div class="ref-sub-filters">
            ${['all','valid','pending_conversion','converted','duplicate'].map(f => `
              <button class="ref-filter ref-sub-filter ${subFilter===f ? 'ref-filter--active':''}" data-filter="${f}">
                ${subLabel(f)}
              </button>`).join('')}
          </div>
          <span class="ref-sub-count" id="sub-count-${promo.id}"></span>
        </div>
        <div class="ref-sub-list" id="sub-list-${promo.id}">
          ${buildSubList(promo, subFilter)}
        </div>
      </div>

      <div class="ref-expand__panel" id="panel-subrefs-${promo.id}" ${innerTab!=='subrefs' ? 'hidden':''}>
        ${buildSubRefList(promo)}
      </div>

      <div class="ref-expand__panel" id="panel-terms-${promo.id}" ${innerTab!=='terms' ? 'hidden':''}>
        ${buildTermsPanel(promo)}
      </div>

    </div>
  </div>`
}

/* ── Bind card ───────────────────────────────────────────────── */

function bindCard(promo) {
  const card = document.getElementById(`ref-card-${promo.id}`)
  if (!card) return

  card.querySelector('.ref-card__header').addEventListener('click', () => {
    togglePromo(promo.id, card)
  })

  card.querySelectorAll('.ref-expand__tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(promo.id, tab.dataset.tab, card))
  })

  card.querySelectorAll('.ref-sub-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      activeSubFilter[promo.id] = btn.dataset.filter
      card.querySelectorAll('.ref-sub-filter').forEach(b => b.classList.remove('ref-filter--active'))
      btn.classList.add('ref-filter--active')
      reRenderSubs(promo.id, card)
    })
  })

  card.querySelectorAll('[data-share]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      handleShare(btn.dataset.share, promo)
    })
  })

  const stopBtn = card.querySelector('.ref-stop-btn')
  if (stopBtn) {
    stopBtn.addEventListener('click', async () => {
      if (confirm(`Stop promoting "${promo.title}"?`)) {
        await supabase
          .from('referral_links')
          .update({ status: 'paused' })
          .eq('id', promo.id)
        await loadPromotions()
        renderPromos(activeFilter)
      }
    })
  }

  const inviteBtn = card.querySelector('.ref-invite-sub-btn')
  if (inviteBtn) {
    inviteBtn.addEventListener('click', () => {
      navigator.clipboard.writeText(`https://rekko.com.au/r/${promo.my_code}`)
        .then(() => showToast('Sub-referrer invite link copied'))
    })
  }
}

/* ── Toggle expand ───────────────────────────────────────────── */

function togglePromo(promoId, card) {
  if (expandedPromoId === promoId) {
    card.classList.remove('is-expanded')
    expandedPromoId = null
  } else {
    if (expandedPromoId) {
      const prev = document.getElementById(`ref-card-${expandedPromoId}`)
      if (prev) prev.classList.remove('is-expanded')
    }
    expandedPromoId = promoId
    if (!activeInnerTab[promoId])  activeInnerTab[promoId]  = 'submissions'
    if (!activeSubFilter[promoId]) activeSubFilter[promoId] = 'all'
    card.classList.add('is-expanded')
  }
}

/* ── Switch inner tab ────────────────────────────────────────── */

function switchTab(promoId, tab, card) {
  activeInnerTab[promoId] = tab
  card.querySelectorAll('.ref-expand__tab').forEach(t => {
    t.classList.toggle('ref-expand__tab--active', t.dataset.tab === tab)
  })
  card.querySelector(`#panel-subs-${promoId}`).hidden    = tab !== 'submissions'
  card.querySelector(`#panel-subrefs-${promoId}`).hidden = tab !== 'subrefs'
  card.querySelector(`#panel-terms-${promoId}`).hidden   = tab !== 'terms'
}

/* ── Submissions list HTML ───────────────────────────────────── */

function buildSubList(promo, filter) {
  const filtered = filter === 'all'
    ? promo.submissions
    : promo.submissions.filter(s => s.status === filter)

  setTimeout(() => {
    const el = document.getElementById(`sub-count-${promo.id}`)
    if (el) el.textContent = `${filtered.length} submission${filtered.length !== 1 ? 's' : ''}`
  }, 0)

  if (!filtered.length) return `<div class="ref-panel-empty">No submissions match this filter.</div>`

  return filtered.map(sub => `
    <div class="ref-sub-row">
      <div>
        <div class="ref-sub-row__name">${sub.name}</div>
        <div class="ref-sub-row__meta">
          <span>${sub.suburb}, ${sub.state}</span>
          <span>${sub.time}</span>
          <span style="font-family:var(--font-mono);font-size:var(--text-xs);color:var(--text-tertiary);">${sub.token}</span>
        </div>
      </div>
      <div class="ref-sub-row__right">
        ${sub.earning ? `<span class="ref-sub-row__earning">${fmt(sub.earning)}</span>` : ''}
        <span class="badge badge-${statusBadge(sub.status)}">${statusLabel(sub.status)}</span>
      </div>
    </div>`).join('')
}

function reRenderSubs(promoId, card) {
  const promo  = getPromo(promoId)
  const filter = activeSubFilter[promoId] ?? 'all'
  const list   = document.getElementById(`sub-list-${promoId}`)
  if (!promo || !list) return
  list.innerHTML = buildSubList(promo, filter)
}

/* ── Sub-referrers list HTML ─────────────────────────────────── */

function buildSubRefList(promo) {
  const canInvite = promo.sub_referrers.length === 0

  return `
    <div class="ref-subrefs-list">
      ${promo.sub_referrers.length
        ? promo.sub_referrers.map(sr => `
            <div class="ref-subref-row">
              <div class="ref-subref-row__avatar">${sr.initials}</div>
              <div class="ref-subref-row__info">
                <div class="ref-subref-row__name">${sr.name}</div>
                <div class="ref-subref-row__meta">${sr.submissions} submissions · ${sr.conversions} conversions</div>
              </div>
              <div class="ref-subref-row__earned">${fmt(sr.earned)}</div>
            </div>`).join('')
        : `<div class="ref-panel-empty">No sub-referrers yet.</div>`}
      ${canInvite
        ? `<button class="ref-invite-sub-btn">
             + Invite a sub-referrer — copy link
           </button>`
        : ''}
    </div>`
}

/* ── Offer terms panel HTML ──────────────────────────────────── */

function buildTermsPanel(promo) {
  return `
    <div class="ref-terms">
      <div class="ref-terms__section">
        <div class="ref-terms__label">What you earn</div>
        <div class="ref-terms__row"><span>Per valid submission</span><span class="text-money">${fmt(promo.submission_fee)}</span></div>
        <div class="ref-terms__row"><span>Per conversion</span><span class="text-money">${fmt(promo.conversion_bonus)}</span></div>
        <div class="ref-terms__row"><span>Conversion trigger</span><span>${promo.conversion_trigger}</span></div>
      </div>
      <div class="ref-terms__section">
        <div class="ref-terms__label">Offer details</div>
        <div class="ref-terms__row"><span>Coverage</span><span>${promo.coverage}</span></div>
        <div class="ref-terms__row"><span>Conversion window</span><span>${promo.window}</span></div>
      </div>
      ${promo.status === 'active'
        ? `<button class="ref-stop-btn">Stop promoting this offer</button>`
        : ''}
    </div>`
}

/* ── Share handlers ──────────────────────────────────────────── */

function handleShare(type, promo) {
  if (type === 'link') {
    navigator.clipboard.writeText(`https://rekko.com.au/r/${promo.my_code}`)
      .then(() => showToast('Referral link copied'))
  }
  if (type === 'qr') showToast('QR download coming soon')
}

/* ── Filters ─────────────────────────────────────────────────── */

function bindFilters() {
  document.querySelectorAll('.ref-list-filters .ref-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.ref-list-filters .ref-filter')
        .forEach(b => b.classList.remove('ref-filter--active'))
      btn.classList.add('ref-filter--active')
      activeFilter = btn.dataset.filter
      renderPromos(activeFilter)
    })
  })
}

/* ── Withdraw ────────────────────────────────────────────────── */

function bindWithdraw() {
  const withdrawBtn = document.getElementById('withdraw-btn')
  if (withdrawBtn) {
    withdrawBtn.addEventListener('click', () => {
      const wallet = currentProfile.wallet_balance_cents ?? 0
      const input = document.getElementById('withdraw-input')
      if (input) input.value = (wallet / 100).toFixed(2)
      updateWithdrawReceive()
      openModal('modal-withdraw')
    })
  }

  const input = document.getElementById('withdraw-input')
  if (input) {
    input.addEventListener('input', updateWithdrawReceive)
  }
}

function updateWithdrawReceive() {
  const input  = document.getElementById('withdraw-input')
  const amount = parseFloat(input?.value ?? 0) * 100
  const fee    = 300 // $3 flat
  const receive = Math.max(0, amount - fee)
  setEl('withdraw-receive', receive > 0 ? fmt(receive) : '—')
}

/* ── Modals ──────────────────────────────────────────────────── */

function bindModals() {
  document.querySelectorAll('.modal-backdrop').forEach(b => {
    b.addEventListener('click', e => { if (e.target === b) closeAllModals() })
  })
  document.querySelectorAll('[data-modal-close]').forEach(b => {
    b.addEventListener('click', closeAllModals)
  })
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeAllModals()
  })

  document.getElementById('confirm-withdraw-btn')?.addEventListener('click', async () => {
    await requestWithdrawal()
    closeAllModals()
  })
}

async function requestWithdrawal() {
  const input  = document.getElementById('withdraw-input')
  const amountCents = Math.round(parseFloat(input?.value ?? 0) * 100)
  const wallet = currentProfile.wallet_balance_cents ?? 0

  if (!currentProfile.mfa_enabled) {
    showToast('Enable 2FA in Settings before withdrawing')
    return
  }

  if (amountCents <= 0 || amountCents > wallet) {
    showToast('Enter a valid withdrawal amount')
    return
  }

  if (!currentProfile.bank_bsb) {
    showToast('Add a bank account in Settings first')
    return
  }

  const feeCents = 300
  const netCents = Math.max(0, amountCents - feeCents)

  try {
    await supabase.from('withdrawals').insert({
      user_id: currentUser.id,
      amount_cents: amountCents,
      fee_cents: feeCents,
      net_amount_cents: netCents,
      bank_account_last4: currentProfile.bank_account_number_last4,
      status: 'requested',
      requested_at: new Date().toISOString(),
    })

    const newBalance = wallet - amountCents
    await supabase
      .from('users')
      .update({ wallet_balance_cents: newBalance })
      .eq('id', currentUser.id)

    currentProfile.wallet_balance_cents = newBalance
    renderSummary()
    showToast('Withdrawal requested — processing shortly')

  } catch (err) {
    console.error(err)
    showToast('Something went wrong requesting your withdrawal')
  }
}

function openModal(id) {
  document.getElementById(id)?.classList.add('is-open')
  document.body.style.overflow = 'hidden'
}

function closeAllModals() {
  document.querySelectorAll('.modal-backdrop.is-open').forEach(m => m.classList.remove('is-open'))
  document.body.style.overflow = ''
}

/* ── Helpers ─────────────────────────────────────────────────── */

function getPromo(id) { return promosCache.find(p => p.id === id) }

function setEl(id, v) { const el = document.getElementById(id); if (el) el.textContent = v }

function showToast(msg) {
  const t = document.getElementById('ref-toast')
  t.textContent = msg
  t.hidden = false
  setTimeout(() => t.hidden = true, 2500)
}

function initialsOf(name) {
  if (!name) return '—'
  return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
}

function industryLabel(industry) {
  if (!industry) return ''
  return industry.split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' ')
}

function coverageLabel(offer) {
  if (!offer) return ''
  if (offer.coverage_type === 'national') return 'National'
  if (offer.coverage_type === 'state') return offer.coverage_states?.join(', ') ?? 'State'
  return 'Regional'
}

function relativeTime(isoString) {
  const diffMs = Date.now() - new Date(isoString).getTime()
  const mins   = Math.floor(diffMs / 60000)
  if (mins < 60)   return `${mins} min${mins !== 1 ? 's' : ''} ago`
  const hours = Math.floor(mins / 60)
  if (hours < 24)  return `${hours} hr${hours !== 1 ? 's' : ''} ago`
  const days = Math.floor(hours / 24)
  return `${days} day${days !== 1 ? 's' : ''} ago`
}

function subLabel(f) {
  return { all:'All', valid:'Valid', pending_conversion:'Pending', converted:'Converted', duplicate:'Duplicate' }[f] ?? f
}

function statusLabel(s) {
  return { submitted:'Submitted', valid:'Valid', pending_conversion:'Pending', converted:'Converted', expired:'Expired', duplicate:'Duplicate', invalid:'Invalid' }[s] ?? s
}

function statusBadge(s) {
  return { submitted:'info', valid:'success', pending_conversion:'warning', converted:'converted', expired:'neutral', duplicate:'danger', invalid:'danger' }[s] ?? 'neutral'
}

/* ── Run ─────────────────────────────────────────────────────── */

init()