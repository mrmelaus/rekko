/* ============================================================
   REKKO — I'M OFFERING PAGE SCRIPT
   Wired to Supabase. Replaces mock MOCK object with real queries.
   URL params: ?offer=ID&lead=ID&action=confirm (from dashboard)
   ============================================================ */
import { supabase, requireAuth, getUserProfile, fmt } from '../lib/supabase.js'
import { fetchLookupData as fetchLookupDataFromLib, populateIndustrySelect, getIndustryName } from '../lib/data.js'

/* ── State ───────────────────────────────────────────────────── */

let currentUser     = null
let currentProfile  = null
let offersCache     = []   // hydrated offers with nested leads/referrers

let activeFilter     = 'all'
let expandedOfferId  = null
let activeLeadFilter = {}
let activeInnerTab   = {}
let pendingLeadId    = null
let pendingOfferId   = null


/* ── Drawer controls ───────────────────────────────────────────────── */

let drawerOpen = false

function openDrawer() {
    const drawer = document.getElementById('co-drawer')
    const backdrop = document.getElementById('drawer-backdrop')
    drawer.classList.add('is-open')  
    backdrop.classList.add('is-open') 
    document.body.style.overflow = 'hidden'
    drawerOpen = true
}

function closeDrawer() {
    const drawer = document.getElementById('co-drawer')
    const backdrop = document.getElementById('drawer-backdrop')
    drawer.classList.remove('is-open')  
    backdrop.classList.remove('is-open') 
    document.body.style.overflow = ''
    drawerOpen = false
}

function bindDrawerControls() {
    // Open buttons
    document.getElementById('open-create-offer')?.addEventListener('click', openDrawer)
    document.getElementById('open-create-offer-empty')?.addEventListener('click', openDrawer)
    
    // Close buttons
    document.getElementById('co-drawer-close')?.addEventListener('click', closeDrawer)
    document.getElementById('co-drawer-cancel')?.addEventListener('click', closeDrawer)
    
    // Backdrop click
    document.getElementById('drawer-backdrop')?.addEventListener('click', closeDrawer)
    
    // Escape key
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && drawerOpen) closeDrawer()
    })
}

async function loadLookupData() {
  try {
    const { industries, states } = await fetchLookupDataFromLib()
    window._industries = industries
    window._states = states
    populateIndustrySelect(document.getElementById('co-industry'))
    populateCoverageStates() 
    bindCoverageToggle()      
  } catch (_) {
    // Silent fail - cache or empty will handle it
  }
}
/* ── Init ────────────────────────────────────────────────────── */

async function init() {
  const user = await requireAuth('login.html')
  if (!user) return
  currentUser = user
  currentProfile = await getUserProfile(user.id)

  await loadLookupData()
  await loadOffers()
  renderSummaryBar()
  renderOffers()
  bindFilters()
  bindModals()
  bindDrawerControls()
  handleURLParams()
  bindCreateOfferSubmit()
}

/* ── Load all offers + nested data for this master ───────────── */

async function loadOffers() {
  const { data: offers, error } = await supabase
    .from('offers')
    .select('*')
    .eq('master_user_id', currentUser.id)
    .order('created_at', { ascending: false })

  if (error || !offers) {
    offersCache = []
    return
  }

  offersCache = await Promise.all(offers.map(async (offer) => {
    const { data: leads } = await supabase
      .from('leads')
      .select(`
        id, token, client_name, client_mobile, client_email, client_suburb, client_state,
        status, submitted_at, referral_link_id, contacted_at,
        referral_links ( referrer_user_id, sub_referrer_of, users:referrer_user_id ( full_name ) )
      `)
      .eq('offer_id', offer.id)
      .order('submitted_at', { ascending: false })

    const leadIds = (leads ?? []).map(l => l.id)
    let commentsByLead = {}
    if (leadIds.length) {
      const { data: comments } = await supabase
        .from('lead_comments')
        .select('id, lead_id, comment, created_at, users:author_id ( full_name )')
        .in('lead_id', leadIds)
        .order('created_at', { ascending: true })

      for (const c of comments ?? []) {
        if (!commentsByLead[c.lead_id]) commentsByLead[c.lead_id] = []
        commentsByLead[c.lead_id].push({ text: c.comment, time: relativeTime(c.created_at) })
      }
    }

    const { data: links } = await supabase
      .from('referral_links')
      .select(`
        id, referrer_user_id, sub_referrer_of, total_leads_count, total_conversions_count, total_earned_cents,
        users:referrer_user_id ( full_name )
      `)
      .eq('offer_id', offer.id)

    const linksList = links ?? []
    const topLevel  = linksList.filter(l => !l.sub_referrer_of)
    const referrers = topLevel.map(l => ({
      id: l.id,
      name: l.users?.full_name ?? 'Unknown',
      initials: initialsOf(l.users?.full_name),
      submissions: l.total_leads_count,
      conversions: l.total_conversions_count,
      earned: l.total_earned_cents,  // Still in cents from referral_links table
      sub_referrers: linksList
        .filter(sub => sub.sub_referrer_of === l.id)
        .map(sub => ({
          id: sub.id,
          name: sub.users?.full_name ?? 'Unknown',
          initials: initialsOf(sub.users?.full_name),
          submissions: sub.total_leads_count,
          conversions: sub.total_conversions_count,
          earned: sub.total_earned_cents,  // Still in cents
        })),
    }))

    const pendingCount = (leads ?? []).filter(l => l.status === 'pending_conversion').length

    return {
      id: offer.id,
      title: offer.title,
      meta: `${industryLabel(offer.industry)} · ${coverageLabel(offer)}`,
      status: offer.status === 'live' ? 'active' : 'inactive',
      raw_status: offer.status,
      submission_fee: offer.submission_fee,  // Already in dollars
      conversion_bonus: offer.conversion_fee, // Already in dollars
      conversion_trigger: offer.conversion_description ?? '',
      coverage: coverageLabel(offer),
      window: `${offer.conversion_window_days} days`,
      stats: {
        leads: offer.total_leads_count,
        conversions: offer.total_conversions_count,
        referrers: referrers.length,
        paid_out: offer.total_paid_out,  // Already in dollars
      },
      pending_conversions: pendingCount,
      leads: (leads ?? []).map(l => ({
        id: l.id,
        name: l.client_name,
        mobile: l.client_mobile,
        email: l.client_email,
        suburb: l.client_suburb,
        state: l.client_state,
        referrer: l.referral_links?.users?.full_name ?? 'Unknown',
        time: relativeTime(l.submitted_at),
        status: l.status,
        token: l.token,
        contacted: !!l.contacted_at,
        comments: commentsByLead[l.id] ?? [],
      })),
      referrers,
    }
  }))
}

/* ── Summary bar ─────────────────────────────────────────────── */

function renderSummaryBar() {
  const totalLeads   = offersCache.reduce((s, o) => s + o.stats.leads, 0)
  const totalPaidOut = offersCache.reduce((s, o) => s + o.stats.paid_out, 0)
  const totalRefs    = offersCache.reduce((s, o) => s + o.stats.referrers, 0)
  const activeOffers = offersCache.filter(o => o.status === 'active').length

  setEl('sum-active',    activeOffers)
  setEl('sum-leads',     totalLeads)
  setEl('sum-referrers', totalRefs)
  setEl('sum-paidout',   fmt(totalPaidOut))

  const tier = currentProfile.subscription_tier ?? 'free'
  const limits = { free: 1, pro: 5, business: Infinity, enterprise: Infinity }
  const offersUsed = offersCache.length
  setEl('sum-tier', `${offersUsed}/${limits[tier] === Infinity ? '∞' : limits[tier]}`)
  setEl('sum-plan', tier === 'free' ? 'Free tier' : tier.charAt(0).toUpperCase() + tier.slice(1))

  const upgradeLink = document.getElementById('sum-upgrade')
  if (upgradeLink) upgradeLink.hidden = tier !== 'free'
}

/* ── Render offer list ───────────────────────────────────────── */

function renderOffers(filter = 'all') {
  const list  = document.getElementById('offer-list')
  const empty = document.getElementById('offer-empty')

  const filtered = filter === 'all'
    ? offersCache
    : offersCache.filter(o => o.status === filter)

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

    <div class="off-expand">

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

      <div class="off-expand__tabs">
        <div class="off-expand__tab ${innerTab==='leads'     ? 'off-expand__tab--active':''}" data-tab="leads">Leads</div>
        <div class="off-expand__tab ${innerTab==='referrers' ? 'off-expand__tab--active':''}" data-tab="referrers">Referrers</div>
        <div class="off-expand__tab ${innerTab==='settings'  ? 'off-expand__tab--active':''}" data-tab="settings">Settings</div>
      </div>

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

      <div class="off-expand__panel" id="panel-referrers-${offer.id}" ${innerTab!=='referrers' ? 'hidden' : ''}>
        ${buildReferrerList(offer)}
      </div>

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

  card.querySelector('.off-card__header').addEventListener('click', () => {
    toggleOffer(offer.id, card)
  })

  card.querySelectorAll('.off-expand__tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(offer.id, tab.dataset.tab, card))
  })

  card.querySelectorAll('.off-lead-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      activeLeadFilter[offer.id] = btn.dataset.filter
      card.querySelectorAll('.off-lead-filter').forEach(b => b.classList.remove('offering-filter--active'))
      btn.classList.add('offering-filter--active')
      reRenderLeads(offer.id, card)
    })
  })

  card.querySelectorAll('[data-share]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      handleShare(btn.dataset.share, offer.id)
    })
  })

  const deactivateBtn = card.querySelector(`[data-deactivate="${offer.id}"]`)
  if (deactivateBtn) {
    deactivateBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      pendingOfferId = offer.id
      openModal('modal-deactivate')
    })
  }

  const exportAllBtn = card.querySelector(`[data-export-all="${offer.id}"]`)
  if (exportAllBtn) {
    exportAllBtn.addEventListener('click', () => exportAllLeads(offer.id))
  }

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
            <div class="off-lead-detail__field-value">${lead.mobile ?? '—'}</div>
          </div>
          <div>
            <div class="off-lead-detail__field-label">Email</div>
            <div class="off-lead-detail__field-value">${lead.email ?? '—'}</div>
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

  card.querySelectorAll('.off-lead-row__summary').forEach(summary => {
    summary.onclick = (e) => {
      if (e.target.closest('[data-confirm-offer]')) return
      summary.closest('.off-lead-row').classList.toggle('is-open')
    }
  })

  card.querySelectorAll('[data-confirm-offer]').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation()
      const lead = offer.leads.find(l => l.id === btn.dataset.confirmLead)
      if (lead) openConfirmModal(offerId, lead)
    }
  })

  card.querySelectorAll('[data-action]').forEach(btn => {
    btn.onclick = () => {
      const action  = btn.dataset.action
      const leadId  = btn.dataset.lead
      const lead    = offer.leads.find(l => l.id === leadId)
      if (!lead) return
      if (action === 'confirm') openConfirmModal(offerId, lead)
      if (action === 'export')  exportOneLead(offerId, leadId)
      if (action === 'contact') markContacted(offerId, leadId, card)
    }
  })

  card.querySelectorAll('[data-add-comment]').forEach(btn => {
    btn.onclick = async () => {
      const key   = btn.dataset.addComment
      const leadId = key.split('-').slice(1).join('-')
      const input = card.querySelector(`[data-comment-offer="${offerId}"][data-comment-lead="${leadId}"]`)
      if (input?.value.trim()) {
        await addComment(offerId, leadId, input.value.trim(), card)
        input.value = ''
      }
    }
  })
}

async function markContacted(offerId, leadId, card) {
  const lead = getOffer(offerId)?.leads.find(l => l.id === leadId)
  if (!lead) return
  try {
    await supabase
      .from('leads')
      .update({ contacted_at: new Date().toISOString() })
      .eq('id', leadId)
    lead.contacted = true
    reRenderLeads(offerId, card)
  } catch (err) {
    showToast('Could not mark as contacted')
  }
}

async function addComment(offerId, leadId, text, card) {
  const lead = getOffer(offerId)?.leads.find(l => l.id === leadId)
  if (!lead) return
  try {
    await supabase
      .from('lead_comments')
      .insert({ lead_id: leadId, author_id: currentUser.id, comment: text })
    lead.comments.push({ text, time: 'Just now' })
    reRenderLeads(offerId, card)
  } catch (err) {
    showToast('Could not add comment')
  }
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
  if (type === 'lead') {
    navigator.clipboard.writeText(`https://rekko.com.au/r/${offerId}`).then(() => showToast('Lead form link copied'))
  }
  if (type === 'invite') {
    navigator.clipboard.writeText(`https://rekko.com.au/o/${offerId}`).then(() => showToast('Referrer invite link copied'))
  }
  if (type === 'qr') showToast('QR download coming soon')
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
  const offer = getOffer(offerId)
  pendingLeadId = lead.id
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

  document.getElementById('confirm-conversion-btn').addEventListener('click', async () => {
    await confirmConversion(pendingOfferId, pendingLeadId)
    closeAllModals()
    await loadOffers()
    renderOffers(activeFilter)
    pendingLeadId = pendingOfferId = null
  })

  document.getElementById('confirm-deactivate-btn').addEventListener('click', async () => {
    await deactivateOffer(pendingOfferId)
    closeAllModals()
    await loadOffers()
    renderOffers(activeFilter)
    pendingOfferId = null
  })
}

/* ── Real mutations ──────────────────────────────────────────── */

async function confirmConversion(offerId, leadId) {
  const offer = getOffer(offerId)
  const lead  = offer?.leads.find(l => l.id === leadId)
  if (!offer || !lead) return

  try {
    await supabase
      .from('leads')
      .update({ status: 'converted' })
      .eq('id', leadId)

    const { data: leadRow } = await supabase
      .from('leads')
      .select('referral_link_id')
      .eq('id', leadId)
      .single()

    const { data: link } = await supabase
      .from('referral_links')
      .select('id, referrer_user_id, sub_referrer_of, sub_referrer_cut_cents')
      .eq('id', leadRow.referral_link_id)
      .single()

    const conversionFee = offer.conversion_bonus  // Already in dollars
    const platformClip = conversionFee * 0.10    // 10% platform fee
    const netPayout = conversionFee - platformClip

    let referrerPayout = netPayout
    let subReferrerPayout = 0
    let parentRecipientId = null

    if (link.sub_referrer_of) {
      const { data: parentLink } = await supabase
        .from('referral_links')
        .select('referrer_user_id')
        .eq('id', link.sub_referrer_of)
        .single()

      subReferrerPayout = (link.sub_referrer_cut_cents ?? Math.round(netPayout * 0.5 * 100)) / 100  // Convert from cents to dollars
      referrerPayout = netPayout - subReferrerPayout
      parentRecipientId = parentLink?.referrer_user_id ?? null
    }

    const { data: conversion } = await supabase
      .from('conversions')
      .insert({
        lead_id: leadId,
        confirmed_by: currentUser.id,
        conversion_type: 'settlement',
        total_payout: conversionFee,  // Changed: now in dollars
        platform_clip: platformClip,  // Changed: now in dollars
        referrer_payout: referrerPayout,  // Changed: now in dollars
        sub_referrer_payout: subReferrerPayout,  // Changed: now in dollars
        status: 'confirmed',
        confirmed_at: new Date().toISOString(),
      })
      .select()
      .single()

    await supabase.from('payouts').insert({
      conversion_id: conversion.id,
      recipient_user_id: link.referrer_user_id,
      amount: referrerPayout,  // Changed: now in dollars
      payout_type: 'conversion_bonus',
      status: 'paid',
    })

    if (subReferrerPayout > 0 && parentRecipientId) {
      await supabase.from('payouts').insert({
        conversion_id: conversion.id,
        recipient_user_id: parentRecipientId,
        amount: subReferrerPayout,  // Changed: now in dollars
        payout_type: 'conversion_bonus',
        status: 'paid',
      })
    }

    // Update wallet balances (now in dollars)
    await bumpWallet(link.referrer_user_id, referrerPayout)
    if (subReferrerPayout > 0 && parentRecipientId) {
      await bumpWallet(parentRecipientId, subReferrerPayout)
    }

    await supabase
      .from('offers')
      .update({
        total_conversions_count: offer.stats.conversions + 1,
        total_paid_out: (offer.stats.paid_out || 0) + conversionFee  // Changed: now in dollars
      })
      .eq('id', offerId)

    showToast('Conversion confirmed')

  } catch (err) {
    console.error(err)
    showToast('Something went wrong confirming this conversion')
  }
}

async function bumpWallet(userId, amount) {
  // amount is now in dollars
  const { data } = await supabase
    .from('users')
    .select('wallet_balance')
    .eq('id', userId)
    .single()

  await supabase
    .from('users')
    .update({ 
      wallet_balance: (data?.wallet_balance ?? 0) + amount 
    })
    .eq('id', userId)
}
async function deactivateOffer(offerId) {
  try {
    await supabase
      .from('offers')
      .update({ status: 'paused' })
      .eq('id', offerId)
    showToast('Offer deactivated')
  } catch (err) {
    showToast('Something went wrong')
  }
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

function getOffer(id) { return offersCache.find(o => o.id === id) }

function setEl(id, v) { const el = document.getElementById(id); if (el) el.textContent = v }

function showToast(msg) {
  const t = document.getElementById('off-toast')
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
  const industries = window._industries || []
  const found = industries.find(i => i.code === industry)
  return found ? found.name : industry.split('_').map(w => w[0].toUpperCase() + w.slice(1)).join(' ')
}
function coverageLabel(offer) {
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

function leadLabel(f) {
  return { all:'All', valid:'Valid', pending_conversion:'Pending', converted:'Converted', duplicate:'Duplicate' }[f] ?? f
}

function statusLabel(s) {
  return { submitted:'Submitted', valid:'Valid', pending_conversion:'Pending', converted:'Converted', expired:'Expired', duplicate:'Duplicate', invalid:'Invalid' }[s] ?? s
}

function statusBadge(s) {
  return { submitted:'info', valid:'success', pending_conversion:'warning', converted:'converted', expired:'neutral', duplicate:'danger', invalid:'danger' }[s] ?? 'neutral'
}
/**
 * Populate the coverage dropdown with states from Supabase
 */
function populateCoverageDropdown() {
    const coverageSelect = document.getElementById('co-coverage')
    if (!coverageSelect) return

    // Get states from cache or window
    let states = []
    const cached = localStorage.getItem('rekko:states')
    if (cached) {
        try {
            states = JSON.parse(cached)
        } catch (_) {}
    }
    if (states.length === 0 && window._states) {
        states = window._states
    }

    // Clear existing options (keep the first one - "Select coverage")
    while (coverageSelect.options.length > 1) {
        coverageSelect.remove(1)
    }

    // Add states in alphabetical order (they should already be sorted from the database)
    states.forEach(state => {
        const option = document.createElement('option')
        option.value = state.code
        option.textContent = state.name
        coverageSelect.appendChild(option)
    })
}

/**
 * Populate the coverage states with checkboxes
 */
function populateCoverageStates() {
    const container = document.getElementById('coverage-states-list')
    if (!container) return

    // Get states from cache or window
    let states = []
    const cached = localStorage.getItem('rekko:states')
    if (cached) {
        try {
            states = JSON.parse(cached)
        } catch (_) {}
    }
    if (states.length === 0 && window._states) {
        states = window._states
    }

    container.innerHTML = ''
    states.forEach(state => {
        const label = document.createElement('label')
        label.style.cssText = `
            display: flex; 
            align-items: center; 
            gap: var(--space-2); 
            font-size: var(--text-base); 
            color: var(--text-primary);
            cursor: pointer;
            padding: var(--space-1) 0;
        `
        
        const checkbox = document.createElement('input')
        checkbox.type = 'checkbox'
        checkbox.value = state.code
        checkbox.className = 'coverage-state-checkbox'
        checkbox.dataset.code = state.code
        
        label.appendChild(checkbox)
        label.appendChild(document.createTextNode(state.name))
        container.appendChild(label)
    })
}

/**
 * Toggle coverage states visibility based on radio selection
 */
function bindCoverageToggle() {
    const radios = document.querySelectorAll('input[name="coverage-type"]')
    const statesContainer = document.getElementById('coverage-states-container')
    const hiddenInput = document.getElementById('co-coverage')

    radios.forEach(radio => {
        radio.addEventListener('change', () => {
            if (radio.value === 'national') {
                statesContainer.hidden = true
                hiddenInput.value = 'national'
                // Uncheck all state checkboxes
                document.querySelectorAll('.coverage-state-checkbox').forEach(cb => cb.checked = false)
            } else {
                statesContainer.hidden = false
                hiddenInput.value = '' // Will be set by checkbox selection
            }
        })
    })

    // Update hidden input when checkboxes change
    document.addEventListener('change', (e) => {
        if (e.target.classList.contains('coverage-state-checkbox')) {
            const checked = document.querySelectorAll('.coverage-state-checkbox:checked')
            const selectedStates = Array.from(checked).map(cb => cb.value)
            if (selectedStates.length > 0) {
                hiddenInput.value = selectedStates.join(',')
            } else {
                hiddenInput.value = ''
            }
        }
    })
}

/* ── Submit create offer ──────────────────────────────────────── */
// ── Helper: Fetch industry fields ──
async function fetchIndustryFields(industryCode) {
    try {
        const { data, error } = await supabase
            .from('industry_form_fields')
            .select('*')
            .eq('industry_code', industryCode)
            .order('sort_order');
        
        if (error) throw error;
        return data || [];
    } catch (err) {
        console.error('Error fetching industry fields:', err);
        return [];
    }
}

// ── Helper: Update optional fields based on industry ──
function updateOptionalFields(fields) {
    const container = document.getElementById('co-form-fields-container');
    if (!container) return;

    // COMPLETELY CLEAR the container - remove ALL children
    while (container.firstChild) {
        container.removeChild(container.firstChild);
    }

    // Add locked fields
    const lockedFields = [
        { name: 'Full name' },
        { name: 'Mobile number' },
        { name: 'Email address' },
        { name: 'Suburb' },
        { name: 'State' }
    ];

    lockedFields.forEach(field => {
        const div = document.createElement('div');
        div.className = 'co-form-field co-form-field--locked';
        div.innerHTML = `
            <div class="co-form-field__name">${field.name}</div>
            <span class="co-form-field__badge">Always on</span>
        `;
        container.appendChild(div);
    });

    // Add dynamic fields
    fields.forEach((field) => {
        const fieldDiv = document.createElement('div');
        fieldDiv.className = 'co-form-field';
        fieldDiv.dataset.fieldGroup = field.field_key;
        
        fieldDiv.innerHTML = `
            <div class="co-form-field__name">${field.field_label}</div>
            <label class="co-toggle">
                <input type="checkbox" data-field="${field.field_key}" />
                <span class="co-toggle__track"></span>
            </label>
        `;
        
        container.appendChild(fieldDiv);
    });
}

function bindCreateOfferSubmit() {
    // Populate industry dropdown
    const industrySelect = document.getElementById('co-industry')
    if (industrySelect) {
        populateIndustrySelect(industrySelect)
    }
    populateCoverageStates()
    bindCoverageToggle()

    // ── Industry selection change handler ──
    if (industrySelect) {
        // Remove existing listener by cloning
        const newSelect = industrySelect.cloneNode(true);
        industrySelect.parentNode.replaceChild(newSelect, industrySelect);
        
        newSelect.addEventListener('change', async function() {
            const selectedIndustry = this.value;
            if (selectedIndustry) {
                const fields = await fetchIndustryFields(selectedIndustry);
                updateOptionalFields(fields);
            } else {
                updateOptionalFields([]);
            }
        });
    }

    document.getElementById('co-drawer-submit')?.addEventListener('click', async () => {
        // Validation
        const title = document.getElementById('co-title').value.trim()
        const industry = document.getElementById('co-industry').value
        const trigger = document.getElementById('co-trigger').value
        const window = document.getElementById('co-window').value
        const subFee = parseFloat(document.getElementById('co-sub-fee').value) || 0

        // Get coverage type and selected states
        const coverageTypeRadio = document.querySelector('input[name="coverage-type"]:checked')
        const coverageType = coverageTypeRadio ? coverageTypeRadio.value : null
        
        let coverageStates = []
        let coverageValue = ''
        
        // Validate coverage is selected
        if (!coverageType) {
            showToast('Please select coverage (National or Select states)')
            return
        }
        
        if (coverageType === 'national') {
            coverageValue = 'national'
            coverageStates = ['NSW','VIC','QLD','WA','SA','TAS','ACT','NT']
        } else if (coverageType === 'states') {
            const checkedBoxes = document.querySelectorAll('.coverage-state-checkbox:checked')
            checkedBoxes.forEach(cb => {
                coverageStates.push(cb.value)
            })
            coverageValue = coverageStates.join(',')
            
            if (coverageStates.length === 0) {
                showToast('Please select at least one state or choose National')
                return
            }
        }

        if (!title) { showToast('Please enter an offer title'); return }
        if (!industry) { showToast('Please select an industry'); return }
        if (!trigger) { showToast('Please select a conversion type'); return }
        if (!coverageValue) { showToast('Please select coverage'); return }
        if (!window) { showToast('Please select a conversion window'); return }
        if (subFee === 0) { showToast('Please enter a payout amount'); return }

        // Collect optional fields from toggles
        const optionalFields = []
        document.querySelectorAll('.co-form-field:not(.co-form-field--locked)').forEach(field => {
            const checkbox = field.querySelector('input[type="checkbox"][data-field]');
            if (checkbox && checkbox.checked) {
                const fieldKey = checkbox.dataset.field;
                optionalFields.push(fieldKey);
            }
        })

        const cap = parseInt(document.getElementById('co-cap').value) || null

        try {
            const { data, error } = await supabase
                .from('offers')
                .insert({
                    master_user_id: currentUser.id,
                    title: title,
                    industry: industry,
                    conversion_type: trigger,
                    conversion_description: trigger,
                    submission_fee: subFee,
                    coverage_type: coverageType === 'national' ? 'national' : 'state',
                    coverage_states: coverageStates,
                    conversion_window_days: parseInt(window),
                    monthly_lead_cap: cap,
                    optional_fields: optionalFields,
                    funding_type: 'card_on_file',
                    escrow_balance: 0.00,
                    escrow_low_threshold: 500.00,
                    status: 'live'
                })
                .select()
                .single()

            if (error) throw error

            // ── SAVE FORM FIELDS ──
            if (data && data.id) {
                const selectedFields = [];
                
                // Check which fields are actually toggled on
                document.querySelectorAll('.co-form-field:not(.co-form-field--locked)').forEach(field => {
                    const checkbox = field.querySelector('input[type="checkbox"][data-field]');
                    if (checkbox && checkbox.checked) {
                        const fieldKey = checkbox.dataset.field;
                        const fieldLabel = field.querySelector('.co-form-field__name')?.textContent || fieldKey;
                        
                        selectedFields.push({
                            field_key: fieldKey,
                            field_label: fieldLabel,
                            field_type: 'text',
                            is_required: false,
                            sort_order: selectedFields.length
                        });
                    }
                });

                if (selectedFields.length > 0) {
                    const { error: fieldsError } = await supabase
                        .from('offer_form_fields')
                        .insert(
                            selectedFields.map(f => ({
                                offer_id: data.id,
                                field_key: f.field_key,
                                field_label: f.field_label,
                                field_type: f.field_type,
                                is_required: f.is_required,
                                sort_order: f.sort_order
                            }))
                        );
                    if (fieldsError) {
                        console.error('Failed to save form fields:', fieldsError);
                    }
                }
            }

            showToast('Offer created successfully!')

            await supabase.from('notifications').insert({
              user_id: currentUser.id,
              type: 'offer_created',
              title: `Offer created — ${title}`,
              category: 'offering',
            })

            closeDrawer()
            await loadOffers()
            renderOffers(activeFilter)
            
            // Clear form
            document.getElementById('co-title').value = ''
            document.getElementById('co-industry').value = ''
            document.getElementById('co-trigger').value = ''
            document.getElementById('co-window').value = ''
            document.getElementById('co-sub-fee').value = ''
            document.getElementById('co-cap').value = ''
            document.querySelectorAll('[data-field]').forEach(cb => cb.checked = false)
            
            // Reset coverage
            const radios = document.querySelectorAll('input[name="coverage-type"]')
            radios.forEach(r => r.checked = false)
            document.getElementById('coverage-states-container').hidden = true
            document.querySelectorAll('.coverage-state-checkbox').forEach(cb => cb.checked = false)
            document.getElementById('co-coverage').value = ''

        } catch (err) {
            console.error(err)
            showToast('Failed to create offer: ' + err.message)
        }
    })
}

/* ── Run ─────────────────────────────────────────────────────── */
// Make functions globally accessible for debugging
window.fetchIndustryFields = fetchIndustryFields;
window.updateOptionalFields = updateOptionalFields;

init()