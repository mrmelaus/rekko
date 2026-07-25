/* ============================================================
   REKKO — SETTINGS PAGE SCRIPT (Main Orchestrator)
   js/pages/settings/settings.js
   ============================================================ */

import { supabase, requireAuth, getUserProfile, fmt, isDeviceTrusted } from '../../lib/supabase.js'
import QRCode from 'https://cdn.jsdelivr.net/npm/qrcode@1.5.3/+esm'
import { fetchLookupData as fetchLookupDataFromLib } from '../../lib/data.js'
import { renderBilling, bindBilling, loadSubscriptionTiers } from './billing.js'

// Import shared state
import { 
  currentUser, currentProfile, pendingIdFile,
  setCurrentUser, setCurrentProfile, setPendingIdFile,
  renderTopbar, showToast, setEl, initialsOf, 
  getCachedProfile, getCachedIndustries, getCachedStates,
  setIndustries, setStates
} from './shared.js'

// Import modal functions
import { openModal, closeAllModals, bindModals } from './modals.js'

// Import all section modules
import { renderProfile, bindProfileForm } from './profile.js'
import { renderVerification, bindVerification } from './verification.js'
import { renderBank, bindBank} from './bank.js'
import { 
  bindSecurity, 
  renderMfaStatus, 
  setupMFAButton, 
  checkMFAStatus,
  enable2FA,
  requestDisableMfa,
  confirmDisableMfa,
  bindDisableMfaModal,
  startMFAEnrollment,
  generateQRCode,
  verifyMFA,
  open2FAModal,
  close2FAModal,
  cleanupExistingFactors
} from './security.js'
import { bindDangerZone, checkDeleteEligibility } from './danger.js'

// ── Init ──────────────────────────────────────────────────────

async function init() {
  // Safety net: ensure no modal is left open from a previous session/navigation
  document.querySelectorAll('.modal-backdrop.is-open').forEach(m => m.classList.remove('is-open'))
  document.body.style.overflow = ''

  const user = await requireAuth('login.html')
  if (!user) return
  setCurrentUser(user)

  // Fetch industries and states (with cache)
  await fetchLookupData()

  // Load subscription tiers
  await loadSubscriptionTiers() 

  // Check cache first for instant display
  const cachedProfile = getCachedProfile()
  if (cachedProfile) {
    setCurrentProfile(cachedProfile)
    renderAll(cachedProfile)
    bindAll(user, cachedProfile)
    fetchFreshProfile(user)
  } else {
    const profile = await getUserProfile(user.id)
    setCurrentProfile(profile)
    renderAll(profile)
    bindAll(user, profile)
  }


  // Security & MFA
  await checkMFAStatus(currentProfile || getCachedProfile())
  await setupMFAButton()

  // Deep-link support
  const params = new URLSearchParams(window.location.search)
  const section = params.get('section')
  if (section) {
    const target = document.getElementById(`section-${section}`)
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

// ── Helper: Fetch lookup data ──────────────────────────────────

async function fetchLookupData() {
  // Check cache first
  const cachedIndustries = getCachedIndustries()
  const cachedStates = getCachedStates()
  
  if (cachedIndustries && cachedIndustries.length > 0) {
    setIndustries(cachedIndustries)
  }
  if (cachedStates && cachedStates.length > 0) {
    setStates(cachedStates)
  }

  // Fetch fresh in background using the shared data module
  try {
    const { industries, states } = await fetchLookupDataFromLib()
    if (industries && industries.length > 0) {
      setIndustries(industries)
    }
    if (states && states.length > 0) {
      setStates(states)
    }
  } catch (_) {
    // Silent fail - cache is already showing
  }
}

// ── Helper: Render all sections ──────────────────────────────

function renderAll(profile) {
  renderTopbar()
  renderProfile(profile)
  renderVerification(profile)
  renderBank(profile)
  renderBilling(profile)
}

// ── Helper: Bind all sections ────────────────────────────────

function bindAll(user, profile) {
  bindProfileForm(user, profile)
  bindVerification(user, profile)
  bindBank(user, profile)
  bindBilling(user, profile)  
  bindDangerZone(user, profile)
  bindModals()
  bindDisableMfaModal()
  bindSecurity(user, profile)
}

// ── Helper: Fetch fresh profile in background ────────────────

async function fetchFreshProfile(user) {
  try {
    const profile = await getUserProfile(user.id)
    const current = getCachedProfile()

    // Never clobber the form while the user is actively editing it.
    const form = document.getElementById('profile-form')
    if (form && form.classList.contains('edit-mode')) {
      setCurrentProfile(profile)   // keep state fresh silently
      return                        // re-render will happen next time renderProfile runs naturally
    }

    if (JSON.stringify(current) !== JSON.stringify(profile)) {
      setCurrentProfile(profile)
      renderTopbar()
      renderProfile(profile)
      renderVerification(profile)
      renderBank(profile)
      renderBilling(profile)
      // Do NOT re-call bindProfileForm/bindVerification/bindBank/bindDangerZone here —
      // they were already bound once via bindAll() in init(). Re-binding stacks
      // duplicate listeners, causing every click to fire multiple times.
    }
  } catch (_) {
    // Silent fail - cache is already showing
  }
}



// ── Run ───────────────────────────────────────────────────────

init()

// ── Re-export for other modules ──────────────────────────────

export { currentUser, currentProfile, pendingIdFile, renderTopbar, showToast, setEl, initialsOf }
export { openModal, closeAllModals, bindModals }