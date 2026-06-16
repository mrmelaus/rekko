/* ============================================================
   REKKO — I'M OFFERING PAGE SCRIPT
   Two sections: sticky summary + offer list with inline expand.
   URL params: ?offer=ID&lead=ID&action=confirm (from dashboard)
   ============================================================ */

/* ── Mock data ───────────────────────────────────────────────── */

const MOCK = {
  tier: { plan: 'free', offers_used: 1, offers_limit: 1 },
  offers: [
    {
      id: 'offer-001',
      title: 'Home Loan Pre-Approval',
      meta: 'Mortgage broking · National',
      status: 'active',
      submission_fee: 5000,
      conversion_bonus: 25000,
      conversion_trigger: 'Loan settlement',
      coverage: 'National',
      window: '90 days',
      stats: { leads: 14, conversions: 3, referrers: 5, paid_out: 105000 },
      pending_conversions: 1,
      leads: [
        { id:'l1', name:'Michael Torres',  mobile:'0412 345 678', email:'michael@email.com', suburb:'Surry Hills',     state:'NSW', referrer:'Jack Morrison', time:'2 hrs ago',  status:'valid',              token:'REF-2024-00847', contacted:false, comments:[] },
        { id:'l2', name:'Priya Sharma',    mobile:'0423 456 789', email:'priya@email.com',   suburb:'Richmond',        state:'VIC', referrer:'Jack Morrison', time:'5 hrs ago',  status:'pending_conversion', token:'REF-2024-00846', contacted:true,  comments:[{ text:'Spoke on phone, very keen', time:'Yesterday 3pm' }] },
        { id:'l3', name:'Daniel Wu',       mobile:'0434 567 890', email:'daniel@email.com',  suburb:'Fortitude Valley',state:'QLD', referrer:'Tom Ellis',     time:'1 day ago',  status:'converted',          token:'REF-2024-00845', contacted:true,  comments:[] },
        { id:'l4', name:'Aisha Okonkwo',   mobile:'0445 678 901', email:'aisha@email.com',   suburb:'Fremantle',       state:'WA',  referrer:'Emma Clarke',   time:'2 days ago', status:'valid',              token:'REF-2024-00844', contacted:false, comments:[] },
        { id:'l5', name:'James Nguyen',    mobile:'0456 789 012', email:'james@email.com',   suburb:'Newtown',         state:'NSW', referrer:'Jack Morrison', time:'2 days ago', status:'duplicate',          token:'REF-2024-00843', contacted:false, comments:[] },
        { id:'l6', name:'Sophie Anderson', mobile:'0467 890 123', email:'sophie@email.com',  suburb:'Carlton',         state:'VIC', referrer:'Emma Clarke',   time:'3 days ago', status:'converted',          token:'REF-2024-00842', contacted:true,  comments:[] },
      ],
      referrers: [
        { id:'r1', name:'Jack Morrison', initials:'JM', submissions:6, conversions:2, earned:60000,
          sub_referrers:[{ id:'r1a', name:'Tom Ellis', initials:'TE', submissions:2, conversions:1, earned:15000 }] },
        { id:'r2', name:'Emma Clarke',   initials:'EC', submissions:4, conversions:2, earned:45000, sub_referrers:[] },
        { id:'r3', name:'David Park',    initials:'DP', submissions:2, conversions:0, earned:10000, sub_referrers:[] },
      ],
    },
    {
      id: 'offer-002',
      title: 'Solar Panel Installation',
      meta: 'Solar installation · VIC',
      status: 'inactive',
      submission_fee: 3000,
      conversion_bonus: 15000,
      conversion_trigger: 'Signed install contract',
      coverage: 'Victoria',
      window: '60 days',
      stats: { leads: 6, conversions: 1, referrers: 2, paid_out: 35000 },
      pending_conversions: 0,
      leads: [
        { id:'l7', name:'Chris Wong', mobile:'0478 901 234', email:'chris@email.com', suburb:'Fitzroy', state:'VIC', referrer:'David Park', time:'2 weeks ago', status:'converted', token:'REF-2024-00801', contacted:true, comments:[] },
      ],
      referrers: [
        { id:'r4', name:'David Park', initials:'DP', submissions:4, conversions:1, earned:35000, sub_referrers:[] },
      ],
    },
  ],
}

/* ── Page state ──────────────────────────────────────────────── */

let activeFilter     = 'all'
let expandedOfferId  = null
let activeLeadFilter = {}
let activeInnerTab   = {}
let pendingLeadId    = null
let pendingOfferId   = null

/* ── Init ────────────────────────────────────────────────────── */

function init() {
  renderSummaryBar()
  renderOffers()
  bindFilters()
  bindModals()
  handleURLParams()
}

/* ── Summary bar ─────────────────────────────────────────────── */

function renderSummaryBar() {
  const totalLeads    = MOCK.offers.reduce((s, o) => s + o.stats.leads, 0)
  const totalPaidOut  = MOCK.offers.reduce((s, o) => s + o.stats.paid_out, 0)
  const totalRefs     = MOCK.offers.reduce((s, o) => s + o.stats.referrers, 0)
  const activeOffers  = MOCK.offers.filter(o => o.status === 'active').length

  setEl('sum-active',   activeOffers)
  setEl('sum-leads',    totalLeads)
  setEl('sum-referrers',totalRefs)
  setEl('sum-paidout',  fmt(totalPaidOut))

  const { plan, offers_used, offers_limit } = MOCK.tier
  setEl('sum-tier',  `${offers_used}/${offers_limit}`)
  setEl('sum-plan',  plan === 'free' ? 'Free tier' : 'Pro')

  // Hide upgrade link if not on free tier
  const upgradeLink = document.getElementById('sum-upgrade')
  if (upgradeLink && plan !== 'free') upgradeLink.hidden = true
}
/* ── Render offer list ───────────────────────────────────────── */

function renderOffers(filter = 'all') {
  const list  = document.getElementById('offer-list')
  const empty = document.getElementById('offer-empty')

  const filtered = filter === 'all'
    ? MOCK.offers
    : MOCK.offers.filter(o => o.status === filter)

  if (!filtered.length) {
    list.innerHTML = ''
    empty.hidden   = false
    return
  }

  empty.hidden   = true
  list.innerHTML = filtered.map(o => buildCard(o)).join('')

  filtered.forEach(offer => bindCard(offer))
}

/* ── Build offer card HTML ───────────────────────────────────── */

function buildCard(offer) {
  const isExpanded = expandedOfferId === offer.id
  const innerTab   = activeInnerTab[offer.id]   ?? 'leads'
  const leadFilter = activeLeadFilter[offer.id] ?? 'all'

  return `
  <div class="off-card ${offer.status === 'inactive' ? 'off-card--inactive' : ''} ${isExpanded ? 'is-expanded' : ''}"
       id="off-card-${offer.id}">

    <!-- Header — full click target -->
    <div class="off-card__header">
      <div class="off-card__header-left">
        <div class="off-card__title">${offer.title}</div>
        <div class="off-card__meta">${offer.meta}</div>
      </div>
      <div class="off-card__header-right">
        <span class="badge badge-lg ${offer.status === 'active' ? 'badge-success' : 'badge-neutral'}">
          ${offer.status === 'active' ? 'Active' : 'Inactive'}
        </span>
        <svg class="off-card__chevron" width="16" height="16" viewBox="0 0 24 24"
             fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="6 9 12 15 18 9"/>
        </svg>
      </div>
    </div>

    <!-- Stats -->
   <div class="off-card__stat-grid">
    <div class="off-stat-card">
        <div class="off-stat-card__label">Total leads</div>
        <div class="off-stat-card__value">${offer.stats.leads}</div>
    </div>
    <div class="off-stat-card">
        <div class="off-stat-card__label">Conversions</div>
        <div class="off-stat-card__value">${offer.stats.conversions}</div>
    </div>
    <div class="off-stat-card">
        <div class="off-stat-card__label">Referrers</div>
        <div class="off-stat-card__value">${offer.stats.referrers}</div>
    </div>
    <div class="off-stat-card">
        <div class="off-stat-card__label">Total paid out</div>
        <div class="off-stat-card__value text-money">${fmt(offer.stats.paid_out)}</div>
    </div>
    </div>

    <!-- Pending alert -->
    ${offer.pending_conversions > 0 ? `
      <div class="off-card__alert">
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10"/>
          <line x1="12" y1="8" x2="12" y2="12"/>
          <line x1="12" y1="16" x2="12.01" y2="16"/>
        </svg>
        ${offer.pending_conversions} conversion${offer.pending_conversions > 1 ? 's' : ''} to confirm
      </div>` : ''}

    <!-- Inline expand -->
    <div class="off-expand">

      <!-- Share action buttons -->
      <div class="off-expand__actions">
        <button class="off-share-btn" data-share="lead" data-offer-id="${offer.id}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
            <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/>
            <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
          </svg>
          Share lead form link
        </button>
        <button class="off-share-btn" data-share="invite" data-offer-id="${offer.id}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <path d="M23 21v-2a4 4 0 0 0-3-3.87"/>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
          </svg>
          Share referrer invite
        </button>
        <button class="off-share-btn" data-share="qr" data-offer-id="${offer.id}">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
            <polyline points="7 10 12 15 17 10"/>
            <line x1="12" y1="15" x2="12" y2="3"/>
          </svg>
          Download QR
        </button>
        ${offer.status === 'active'
          ? `<button class="off-share-btn" style="margin-left:auto;color:var(--color-danger-text);border-color:var(--color-danger-border);" data-deactivate="${offer.id}">Deactivate</button>`
          : ''}
      </div>

      <!-- Inner tabs -->
      <div class="off-expand__tabs">
        <div class="off-expand__tab ${innerTab==='leads'     ? 'off-expand__tab--active':''}" data-tab="leads">Leads</div>
        <div class="off-expand__tab ${innerTab==='referrers' ? 'off-expand__tab--active':''}" data-tab="referrers">Referrers</div>
        <div class="off-expand__tab ${innerTab==='settings'  ? 'off-expand__tab--active':''}" data-tab="settings">Settings</div>
      </div>

      <!-- Leads panel -->
      <div class="off-expand__panel" id="panel-leads-${offer.id}" ${innerTab!=='leads' ? 'hidden' : ''}>
        <div class="off-lead-toolbar">
          <div class="off-lead-filters">
            ${['all','valid','pending_conversion','converted','duplicate'].map(f => `
              <button class="offering-filter off-lead-filter ${leadFilter===f ? 'offering-filter--active' : ''}" data-filter="${f}">
                ${leadLabel(f)}
              </button>`).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:var(--space-4);">
            <span class="off-lead-count" id="lead-count-${offer.id}"></span>
            <button class="off-export-all-btn" data-export-all="${offer.id}">Export CSV</button>
          </div>
        </div>
        <div class="off-lead-list" id="lead-list-${offer.id}">
          ${buildLeadList(offer, leadFilter)}
        </div>
      </div>

      <!-- Referrers panel -->
      <div class="off-expand__panel" id="panel-referrers-${offer.id}" ${innerTab!=='referrers' ? 'hidden' : ''}>
        ${buildReferrerList(offer)}
      </div>

      <!-- Settings panel -->
      <div class="off-expand__panel" id="panel-settings-${offer.id}" ${innerTab!=='settings' ? 'hidden' : ''}>
        ${buildSettingsPanel(offer)}
      </div>

    </div>
  </div>`
}

/* ── Bind card interactions ──────────────────────────────────── */

function bindCard(offer) {
  const card = document.getElementById(`off-card-${offer.id}`)
  if (!card) return

  // Header click → expand/collapse
  card.querySelector('.off-card__header').addEventListener('click', () => {
    toggleOffer(offer.id, card)
  })

  // Inner tabs
  card.querySelectorAll('.off-expand__tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(offer.id, tab.dataset.tab, card))
  })

  // Lead filters
  card.querySelectorAll('.off-lead-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      activeLeadFilter[offer.id] = btn.dataset.filter
      card.querySelectorAll('.off-lead-filter').forEach(b => b.classList.remove('offering-filter--active'))
      btn.classList.add('offering-filter--active')
      reRenderLeads(offer.id, card)
    })
  })

  // Share buttons
  card.querySelectorAll('[data-share]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      handleShare(btn.dataset.share, offer.id)
    })
  })

  // Deactivate button
  const deactivateBtn = card.querySelector(`[data-deactivate="${offer.id}"]`)
  if (deactivateBtn) {
    deactivateBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      pendingOfferId = offer.id
      openModal('modal-deactivate')
    })
  }

  // Export all leads
  const exportAllBtn = card.querySelector(`[data-export-all="${offer.id}"]`)
  if (exportAllBtn) {
    exportAllBtn.addEventListener('click', () => exportAllLeads(offer.id))
  }

  // Lead rows
  bindLeadRows(offer.id, card)
}

/* ── Toggle offer expand ─────────────────────────────────────── */

function toggleOffer(offerId, card) {
  if (expandedOfferId === offerId) {
    card.classList.remove('is-expanded')
    expandedOfferId = null
  } else {
    if (expandedOfferId) {
      const prev = document.getElementById(`off-card-${expandedOfferId}`)
      if (prev) prev.classList.remove('is-expanded')
    }
    expandedOfferId = offerId
    if (!activeInnerTab[offerId])   activeInnerTab[offerId]   = 'leads'
    if (!activeLeadFilter[offerId]) activeLeadFilter[offerId] = 'all'
    card.classList.add('is-expanded')
    bindLeadRows(offerId, card)
  }
}

/* ── Switch inner tab ────────────────────────────────────────── */

function switchTab(offerId, tab, card) {
  activeInnerTab[offerId] = tab
  card.querySelectorAll('.off-expand__tab').forEach(t => {
    t.classList.toggle('off-expand__tab--active', t.dataset.tab === tab)
  })
  card.querySelector(`#panel-leads-${offerId}`).hidden     = tab !== 'leads'
  card.querySelector(`#panel-referrers-${offerId}`).hidden = tab !== 'referrers'
  card.querySelector(`#panel-settings-${offerId}`).hidden  = tab !== 'settings'
}

/* ── Lead list HTML ──────────────────────────────────────────── */

function buildLeadList(offer, filter) {
  const filtered = filter === 'all' ? offer.leads : offer.leads.filter(l => l.status === filter)

  setTimeout(() => {
    const el = document.getElementById(`lead-count-${offer.id}`)
    if (el) el.textContent = `${filtered.length} lead${filtered.length !== 1 ? 's' : ''}`
  }, 0)

  if (!filtered.length) return `<div class="off-panel-empty">No leads match this filter.</div>`

  return filtered.map(lead => `
    <div class="off-lead-row" id="lead-row-${offer.id}-${lead.id}">
      <div class="off-lead-row__summary">
        <div>
          <div class="off-lead-row__name">${lead.name}</div>
          <div class="off-lead-row__meta">
            <span>${lead.suburb}, ${lead.state}</span>
            <span>via ${lead.referrer}</span>
            <span>${lead.time}</span>
            ${lead.contacted ? `<span class="off-lead-contacted">✓ Contacted</span>` : ''}
          </div>
        </div>
        <div class="off-lead-row__right">
          <span class="off-lead-row__token">${lead.token}</span>
          <span class="badge badge-${statusBadge(lead.status)}">${statusLabel(lead.status)}</span>
          ${lead.status === 'pending_conversion'
            ? `<button class="off-lead-row__confirm" data-confirm-offer="${offer.id}" data-confirm-lead="${lead.id}">Confirm conversion</button>`
            : ''}
        </div>
      </div>
      <div class="off-lead-detail">
        <div class="off-lead-detail__grid">
          <div>
            <div class="off-lead-detail__field-label">Mobile</div>
            <div class="off-lead-detail__field-value">${lead.mobile}</div>
          </div>
          <div>
            <div class="off-lead-detail__field-label">Email</div>
            <div class="off-lead-detail__field-value">${lead.email}</div>
          </div>
          <div>
            <div class="off-lead-detail__field-label">Location</div>
            <div class="off-lead-detail__field-value">${lead.suburb}, ${lead.state}</div>
          </div>
          <div>
            <div class="off-lead-detail__field-label">Referred by</div>
            <div class="off-lead-detail__field-value">${lead.referrer}</div>
          </div>
          <div>
            <div class="off-lead-detail__field-label">Token</div>
            <div class="off-lead-detail__field-value" style="font-family:var(--font-mono);font-size:var(--text-xs);">${lead.token}</div>
          </div>
          <div>
            <div class="off-lead-detail__field-label">Submitted</div>
            <div class="off-lead-detail__field-value">${lead.time}</div>
          </div>
        </div>
        <div class="off-lead-detail__actions">
          ${!lead.contacted
            ? `<button class="off-lead-action" data-action="contact" data-offer="${offer.id}" data-lead="${lead.id}">✓ Mark contacted</button>`
            : `<span class="off-lead-contacted">✓ Contacted</span>`}
          ${lead.status === 'pending_conversion'
            ? `<button class="off-lead-action off-lead-action--primary" data-action="confirm" data-offer="${offer.id}" data-lead="${lead.id}">Confirm conversion</button>`
            : ''}
          <button class="off-lead-action off-lead-action--export" data-action="export" data-offer="${offer.id}" data-lead="${lead.id}">Export</button>
        </div>
        <div class="off-lead-comments">
          <div class="off-lead-comments__header">Comments</div>
          ${lead.comments.length
            ? lead.comments.map(c => `
                <div class="off-lead-comment">
                  <div class="off-lead-comment__text">${c.text}</div>
                  <div class="off-lead-comment__meta">${c.time}</div>
                </div>`).join('')
            : `<div class="off-panel-empty" style="padding:var(--space-2) 0;font-size:var(--text-xs);">No comments yet</div>`}
          <div class="off-lead-comment-input">
            <input class="input" type="text" placeholder="Add a comment…"
                   data-comment-offer="${offer.id}" data-comment-lead="${lead.id}" />
            <button class="btn btn-ghost btn-sm" data-add-comment="${offer.id}-${lead.id}">Add</button>
          </div>
        </div>
      </div>
    </div>`).join('')
}

/* ── Bind lead rows ──────────────────────────────────────────── */

function bindLeadRows(offerId, card) {
  const offer = getOffer(offerId)
  if (!offer) return

  // Row click → toggle inline detail
  card.querySelectorAll('.off-lead-row__summary').forEach(summary => {
    summary.onclick = (e) => {
      if (e.target.closest('[data-confirm-offer]')) return
      summary.closest('.off-lead-row').classList.toggle('is-open')
    }
  })

  // Confirm on row
  card.querySelectorAll('[data-confirm-offer]').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation()
      const lead = offer.leads.find(l => l.id === btn.dataset.confirmLead)
      if (lead) openConfirmModal(offerId, lead)
    }
  })

  // Action buttons inside detail
  card.querySelectorAll('[data-action]').forEach(btn => {
    btn.onclick = () => {
      const action  = btn.dataset.action
      const leadId  = btn.dataset.lead
      const lead    = offer.leads.find(l => l.id === leadId)
      if (!lead) return
      if (action === 'contact') markContacted(offerId, leadId, card)
      if (action === 'confirm') openConfirmModal(offerId, lead)
      if (action === 'export')  exportOneLead(offerId, leadId)
    }
  })

  // Comment submit
  card.querySelectorAll('[data-add-comment]').forEach(btn => {
    btn.onclick = () => {
      const key   = btn.dataset.addComment
      const input = card.querySelector(`[data-comment-offer="${offerId}"][data-comment-lead="${key.split('-').slice(1).join('-')}"]`)
      if (input?.value.trim()) {
        addComment(offerId, key.split('-').slice(1).join('-'), input.value.trim(), card)
        input.value = ''
      }
    }
  })
}

/* ── Lead actions ────────────────────────────────────────────── */

function reRenderLeads(offerId, card) {
  const offer  = getOffer(offerId)
  const filter = activeLeadFilter[offerId] ?? 'all'
  const list   = document.getElementById(`lead-list-${offerId}`)
  if (!offer || !list) return
  list.innerHTML = buildLeadList(offer, filter)
  bindLeadRows(offerId, card)
}

function markContacted(offerId, leadId, card) {
  const lead = getOffer(offerId)?.leads.find(l => l.id === leadId)
  if (lead) { lead.contacted = true; reRenderLeads(offerId, card) }
}

function addComment(offerId, leadId, text, card) {
  const lead = getOffer(offerId)?.leads.find(l => l.id === leadId)
  if (lead) { lead.comments.push({ text, time: 'Just now' }); reRenderLeads(offerId, card) }
}

function exportOneLead(offerId, leadId) {
  const lead = getOffer(offerId)?.leads.find(l => l.id === leadId)
  if (!lead) return
  downloadCSV(
    `Name,Mobile,Email,Suburb,State,Referrer,Status,Token\n"${lead.name}","${lead.mobile}","${lead.email}","${lead.suburb}","${lead.state}","${lead.referrer}","${lead.status}","${lead.token}"`,
    `lead-${lead.token}.csv`
  )
}

function exportAllLeads(offerId) {
  const offer = getOffer(offerId)
  if (!offer) return
  const rows = offer.leads.map(l => `"${l.name}","${l.mobile}","${l.email}","${l.suburb}","${l.state}","${l.referrer}","${l.status}","${l.token}"`).join('\n')
  downloadCSV(`Name,Mobile,Email,Suburb,State,Referrer,Status,Token\n${rows}`, `${offer.title.replace(/\s+/g,'-').toLowerCase()}-leads.csv`)
}

function downloadCSV(csv, filename) {
  const a = document.createElement('a')
  a.href     = URL.createObjectURL(new Blob([csv], { type:'text/csv' }))
  a.download = filename
  a.click()
}

/* ── Share handlers ──────────────────────────────────────────── */

function handleShare(type, offerId) {
  if (type === 'lead')   { navigator.clipboard.writeText(`https://rekko.com.au/r/${offerId}`).then(() => showToast('Lead form link copied')) }
  if (type === 'invite') { navigator.clipboard.writeText(`https://rekko.com.au/o/${offerId}`).then(() => showToast('Referrer invite link copied')) }
  if (type === 'qr')     { showToast('QR download coming soon') }
}

/* ── Referrer list HTML ──────────────────────────────────────── */

function buildReferrerList(offer) {
  if (!offer.referrers.length) return `<div class="off-panel-empty">No referrers yet — share your invite link to recruit referrers.</div>`
  return `<div class="off-referrer-list">
    ${offer.referrers.map(r => `
      <div class="off-referrer-row">
        <div class="off-referrer-row__avatar">${r.initials}</div>
        <div class="off-referrer-row__info">
          <div class="off-referrer-row__name">${r.name}</div>
          <div class="off-referrer-row__meta">${r.submissions} submissions · ${r.conversions} conversions</div>
        </div>
        <div class="off-referrer-row__earned">${fmt(r.earned)}</div>
      </div>
      ${r.sub_referrers.map(sub => `
        <div class="off-referrer-row off-referrer-row--sub">
          <div class="off-referrer-row__avatar">${sub.initials}</div>
          <div class="off-referrer-row__info">
            <div class="off-referrer-row__name">${sub.name} <span style="font-size:var(--text-xs);color:var(--text-tertiary);">sub-referrer</span></div>
            <div class="off-referrer-row__meta">${sub.submissions} submissions · ${sub.conversions} conversions</div>
          </div>
          <div class="off-referrer-row__earned">${fmt(sub.earned)}</div>
        </div>`).join('')}
    `).join('')}
  </div>`
}

/* ── Settings panel HTML ─────────────────────────────────────── */

function buildSettingsPanel(offer) {
  return `<div class="off-settings">
    <div class="off-settings__section">
      <div class="off-settings__label">Payout terms — locked once active</div>
      <div class="off-settings__row"><span>Per valid submission</span><span class="text-money">${fmt(offer.submission_fee)}</span></div>
      <div class="off-settings__row"><span>Per conversion</span><span class="text-money">${fmt(offer.conversion_bonus)}</span></div>
      <div class="off-settings__row"><span>Conversion trigger</span><span>${offer.conversion_trigger}</span></div>
    </div>
    <div class="off-settings__section">
      <div class="off-settings__label">Coverage & window</div>
      <div class="off-settings__row"><span>Coverage</span><span>${offer.coverage}</span></div>
      <div class="off-settings__row"><span>Conversion window</span><span>${offer.window}</span></div>
    </div>
    <div class="off-settings__section off-settings__section--danger">
      <div class="off-settings__label">Danger zone</div>
      <div class="off-settings__row">
        <span>Deactivate this offer permanently</span>
        <button class="btn btn-danger btn-sm" data-deactivate-settings="${offer.id}">Deactivate</button>
      </div>
    </div>
  </div>`
}

/* ── Confirm conversion modal ────────────────────────────────── */

function openConfirmModal(offerId, lead) {
  const offer    = getOffer(offerId)
  pendingLeadId  = lead.id
  pendingOfferId = offerId
  document.getElementById('modal-lead-info').innerHTML = `
    <div class="off-modal-lead__name">${lead.name}</div>
    <div class="off-modal-lead__meta">${lead.suburb}, ${lead.state} · via ${lead.referrer} · ${lead.token}</div>
    <div class="off-modal-lead__payout">Payout on confirm: ${fmt(offer.conversion_bonus)}</div>`
  openModal('modal-confirm')
}

/* ── Filters ─────────────────────────────────────────────────── */

function bindFilters() {
  document.querySelectorAll('.off-list-filters .offering-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.off-list-filters .offering-filter').forEach(b => b.classList.remove('offering-filter--active'))
      btn.classList.add('offering-filter--active')
      activeFilter = btn.dataset.filter
      renderOffers(activeFilter)
    })
  })
}

/* ── Modals ──────────────────────────────────────────────────── */

function bindModals() {
  document.querySelectorAll('.modal-backdrop').forEach(b => {
    b.addEventListener('click', e => { if (e.target === b) closeAllModals() })
  })
  document.querySelectorAll('[data-modal-close]').forEach(b => b.addEventListener('click', closeAllModals))
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeAllModals() })

  document.getElementById('confirm-conversion-btn').addEventListener('click', () => {
    const offer = getOffer(pendingOfferId)
    const lead  = offer?.leads.find(l => l.id === pendingLeadId)
    if (lead) {
      lead.status = 'converted'
      if (offer.pending_conversions > 0) offer.pending_conversions--
      offer.stats.conversions++
    }
    closeAllModals()
    renderOffers(activeFilter)
    pendingLeadId = pendingOfferId = null
  })

  document.getElementById('confirm-deactivate-btn').addEventListener('click', () => {
    const offer = getOffer(pendingOfferId)
    if (offer) offer.status = 'inactive'
    closeAllModals()
    renderOffers(activeFilter)
    pendingOfferId = null
  })
}

function openModal(id) { document.getElementById(id).classList.add('is-open'); document.body.style.overflow = 'hidden' }
function closeAllModals() { document.querySelectorAll('.modal-backdrop.is-open').forEach(m => m.classList.remove('is-open')); document.body.style.overflow = '' }

/* ── URL params — from dashboard action links ────────────────── */

function handleURLParams() {
  const params  = new URLSearchParams(window.location.search)
  const offerId = params.get('offer')
  const leadId  = params.get('lead')
  const action  = params.get('action')
  if (!offerId) return

  setTimeout(() => {
    const card = document.getElementById(`off-card-${offerId}`)
    if (!card) return
    toggleOffer(offerId, card)
    if (!leadId) return

    setTimeout(() => {
      const row = document.getElementById(`lead-row-${offerId}-${leadId}`)
      if (!row) return
      row.classList.add('is-open')
      row.scrollIntoView({ behavior: 'smooth', block: 'center' })
      if (action === 'confirm') {
        const lead = getOffer(offerId)?.leads.find(l => l.id === leadId)
        if (lead) openConfirmModal(offerId, lead)
      }
    }, 200)
  }, 100)
}

/* ── Helpers ─────────────────────────────────────────────────── */

function getOffer(id)  { return MOCK.offers.find(o => o.id === id) }
function fmt(cents)    { return '$' + (cents/100).toLocaleString('en-AU', { minimumFractionDigits:0, maximumFractionDigits:0 }) }
function setEl(id, v)  { const el = document.getElementById(id); if (el) el.textContent = v }
function showToast(msg) { const t = document.getElementById('off-toast'); t.textContent = msg; t.hidden = false; setTimeout(() => t.hidden = true, 2500) }

function leadLabel(f) {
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
/* ── Create Offer Drawer ─────────────────────────────────────── */

function openDrawer() {
  document.getElementById('co-drawer').classList.add('is-open')
  document.getElementById('drawer-backdrop').classList.add('is-open')
  document.body.style.overflow = 'hidden'
}

function closeDrawer() {
  document.getElementById('co-drawer').classList.remove('is-open')
  document.getElementById('drawer-backdrop').classList.remove('is-open')
  document.body.style.overflow = ''
}

function resetDrawer() {
  ;['co-title','co-sub-fee','co-con-bonus','co-cap'].forEach(id => {
    const el = document.getElementById(id)
    if (el) el.value = ''
  })
  ;['co-industry','co-trigger','co-coverage','co-window'].forEach(id => {
    const el = document.getElementById(id)
    if (el) el.selectedIndex = 0
  })
  document.querySelectorAll('.co-toggle input').forEach(cb => cb.checked = false)
  document.getElementById('co-preview-val').textContent = 'Set amounts above'
  ;['co-err-title','co-err-industry','co-err-trigger',
    'co-err-payout','co-err-coverage','co-err-window'].forEach(id => {
    const el = document.getElementById(id)
    if (el) el.hidden = true
  })
}

function validateDrawer() {
  let valid = true
  const setErr = (id, show) => {
    const el = document.getElementById(id)
    if (el) el.hidden = !show
  }
  const title    = document.getElementById('co-title')?.value.trim()
  const industry = document.getElementById('co-industry')?.value
  const trigger  = document.getElementById('co-trigger')?.value
  const coverage = document.getElementById('co-coverage')?.value
  const window_  = document.getElementById('co-window')?.value
  const subFee   = parseFloat(document.getElementById('co-sub-fee')?.value || 0)
  const conBonus = parseFloat(document.getElementById('co-con-bonus')?.value || 0)

  setErr('co-err-title',    !title);    if (!title)    valid = false
  setErr('co-err-industry', !industry); if (!industry) valid = false
  setErr('co-err-trigger',  !trigger);  if (!trigger)  valid = false
  setErr('co-err-coverage', !coverage); if (!coverage) valid = false
  setErr('co-err-window',   !window_);  if (!window_)  valid = false
  setErr('co-err-payout', subFee === 0 && conBonus === 0)
  if (subFee === 0 && conBonus === 0) valid = false

  return valid
}

function updatePayoutPreview() {
  const sub = parseFloat(document.getElementById('co-sub-fee')?.value || 0)
  const con = parseFloat(document.getElementById('co-con-bonus')?.value || 0)
  const el  = document.getElementById('co-preview-val')
  if (!el) return
  if (sub === 0 && con === 0) { el.textContent = 'Set amounts above'; return }
  const parts = []
  if (sub > 0) parts.push(`$${sub.toLocaleString('en-AU')} per submission`)
  if (con > 0) parts.push(`$${con.toLocaleString('en-AU')} per conversion`)
  el.textContent = parts.join(' + ')
}

function initDrawer() {
  document.getElementById('open-create-offer')
    ?.addEventListener('click', openDrawer)
  document.getElementById('open-create-offer-empty')
    ?.addEventListener('click', openDrawer)
  document.getElementById('co-drawer-close')
    ?.addEventListener('click', closeDrawer)
  document.getElementById('co-drawer-cancel')
    ?.addEventListener('click', closeDrawer)
  document.getElementById('drawer-backdrop')
    ?.addEventListener('click', closeDrawer)
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeDrawer()
  })

  document.getElementById('co-sub-fee')
    ?.addEventListener('input', updatePayoutPreview)
  document.getElementById('co-con-bonus')
    ?.addEventListener('input', updatePayoutPreview)

  document.getElementById('co-drawer-submit')
    ?.addEventListener('click', () => {
      if (!validateDrawer()) return
      showToast('Offer created — now live')
      closeDrawer()
      resetDrawer()
    })
}

initDrawer()