/* ============================================================
   REKKO — I'M REFERRING PAGE SCRIPT
   js/pages/referring.js
   Mirrors offering.js logic but amber theme + referrer view.
   ============================================================ */

/* ── Mock data ───────────────────────────────────────────────── */

const MOCK = {
  wallet:       84200,
  pending:      30000,
  total_earned: 234000,
  promotions: [
    {
      id: 'promo-001',
      title: "Sarah's Home Loan Pre-Approval",
      meta: 'Mortgage broking · National · by Sarah Johnson',
      status: 'active',
      submission_fee: 5000,
      conversion_bonus: 25000,
      conversion_trigger: 'Loan settlement',
      coverage: 'National',
      window: '90 days',
      my_code: 'A3F9X2',
      stats: { submissions: 6, conversions: 2, earned: 35000, pending: 25000 },
      submissions: [
        { id:'s1', name:'Michael Torres',  suburb:'Surry Hills',     state:'NSW', time:'2 hrs ago',  status:'valid',              token:'REF-2024-00847', earning: null },
        { id:'s2', name:'Priya Sharma',    suburb:'Richmond',        state:'VIC', time:'5 hrs ago',  status:'pending_conversion', token:'REF-2024-00846', earning: 5000 },
        { id:'s3', name:'Daniel Wu',       suburb:'Fortitude Valley',state:'QLD', time:'1 day ago',  status:'converted',          token:'REF-2024-00845', earning: 30000 },
        { id:'s4', name:'Aisha Okonkwo',   suburb:'Fremantle',       state:'WA',  time:'2 days ago', status:'valid',              token:'REF-2024-00844', earning: null },
        { id:'s5', name:'James Nguyen',    suburb:'Newtown',         state:'NSW', time:'2 days ago', status:'duplicate',          token:'REF-2024-00843', earning: null },
        { id:'s6', name:'Sophie Anderson', suburb:'Carlton',         state:'VIC', time:'3 days ago', status:'converted',          token:'REF-2024-00842', earning: 30000 },
      ],
      sub_referrers: [
        { id:'sr1', name:'Tom Ellis', initials:'TE', submissions: 2, conversions: 1, earned: 15000 },
      ],
    },
    {
      id: 'promo-002',
      title: "Emma's Solar Referral",
      meta: 'Solar installation · VIC · by Emma Clarke',
      status: 'inactive',
      submission_fee: 3000,
      conversion_bonus: 15000,
      conversion_trigger: 'Signed install contract',
      coverage: 'Victoria',
      window: '60 days',
      my_code: 'B7K2X9',
      stats: { submissions: 2, conversions: 0, earned: 6000, pending: 0 },
      submissions: [
        { id:'s7', name:'Chris Wong', suburb:'Fitzroy', state:'VIC', time:'2 weeks ago', status:'expired', token:'REF-2024-00801', earning: null },
      ],
      sub_referrers: [],
    },
  ],
}

/* ── Page state ──────────────────────────────────────────────── */

let activeFilter    = 'all'
let expandedPromoId = null
let activeSubFilter = {}
let activeInnerTab  = {}

/* ── Init ────────────────────────────────────────────────────── */

function init() {
  renderSummary()
  renderPromos()
  bindFilters()
  bindWithdraw()
  bindModals()
}

/* ── Section 1 — Summary ─────────────────────────────────────── */

function renderSummary() {
  const promoting = MOCK.promotions.filter(p => p.status === 'active').length
  setEl('sum-promoting', promoting)
  setEl('sum-pending',   fmt(MOCK.pending))
  setEl('sum-wallet',    fmt(MOCK.wallet))
  setEl('sum-earned',    fmt(MOCK.total_earned))
  setEl('wallet-balance', fmt(MOCK.wallet))

  // Withdraw row
  setEl('withdraw-amount', fmt(MOCK.wallet))
  const row = document.getElementById('withdraw-row')
  if (row) row.hidden = MOCK.wallet === 0
}

/* ── Section 2 — Promo list ──────────────────────────────────── */

function renderPromos(filter = 'all') {
  const list  = document.getElementById('promo-list')
  const empty = document.getElementById('promo-empty')

  const filtered = filter === 'all'
    ? MOCK.promotions
    : MOCK.promotions.filter(p => p.status === filter)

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

    <!-- Header -->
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

    <!-- Stat cards -->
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

    <!-- Inline expand -->
    <div class="ref-expand">

      <!-- Share actions -->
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

      <!-- Inner tabs -->
      <div class="ref-expand__tabs">
        <div class="ref-expand__tab ${innerTab==='submissions' ? 'ref-expand__tab--active':''}" data-tab="submissions">My submissions</div>
        <div class="ref-expand__tab ${innerTab==='subrefs'     ? 'ref-expand__tab--active':''}" data-tab="subrefs">Sub-referrers</div>
        <div class="ref-expand__tab ${innerTab==='terms'       ? 'ref-expand__tab--active':''}" data-tab="terms">Offer terms</div>
      </div>

      <!-- Submissions panel -->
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

      <!-- Sub-referrers panel -->
      <div class="ref-expand__panel" id="panel-subrefs-${promo.id}" ${innerTab!=='subrefs' ? 'hidden':''}>
        ${buildSubRefList(promo)}
      </div>

      <!-- Offer terms panel -->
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

  // Header click → expand/collapse
  card.querySelector('.ref-card__header').addEventListener('click', () => {
    togglePromo(promo.id, card)
  })

  // Inner tabs
  card.querySelectorAll('.ref-expand__tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(promo.id, tab.dataset.tab, card))
  })

  // Submission filters
  card.querySelectorAll('.ref-sub-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      activeSubFilter[promo.id] = btn.dataset.filter
      card.querySelectorAll('.ref-sub-filter').forEach(b => b.classList.remove('ref-filter--active'))
      btn.classList.add('ref-filter--active')
      reRenderSubs(promo.id, card)
    })
  })

  // Share buttons
  card.querySelectorAll('[data-share]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      handleShare(btn.dataset.share, promo)
    })
  })

  // Stop promoting button
  const stopBtn = card.querySelector('.ref-stop-btn')
  if (stopBtn) {
    stopBtn.addEventListener('click', () => {
      if (confirm(`Stop promoting "${promo.title}"?`)) {
        promo.status = 'inactive'
        renderPromos(activeFilter)
      }
    })
  }

  // Invite sub-referrer button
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
      const input = document.getElementById('withdraw-input')
      if (input) input.value = (MOCK.wallet / 100).toFixed(2)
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

  document.getElementById('confirm-withdraw-btn')?.addEventListener('click', () => {
    showToast('Withdrawal requested — processing shortly')
    closeAllModals()
  })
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

function getPromo(id)  { return MOCK.promotions.find(p => p.id === id) }
function fmt(cents)    { return '$' + (cents / 100).toLocaleString('en-AU', { minimumFractionDigits: 0, maximumFractionDigits: 0 }) }
function setEl(id, v)  { const el = document.getElementById(id); if (el) el.textContent = v }
function showToast(msg) { const t = document.getElementById('ref-toast'); t.textContent = msg; t.hidden = false; setTimeout(() => t.hidden = true, 2500) }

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