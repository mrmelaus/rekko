/* ============================================================
   REKKO — Profile Section
   js/pages/settings/profile.js
   ============================================================ */

import { supabase } from '../../lib/supabase.js'
import { 
  showToast, renderTopbar, 
  getIndustryName, getStateName,
  industries, states,
  getCachedIndustries, getCachedStates
} from './shared.js'
import { renderBank } from './bank.js'

/**
 * Renders the profile section
 */
export function renderProfile(profile) {
  // Set display values (read-only mode)
  const nameDisplay = document.getElementById('profile-name-display')
  const mobileDisplay = document.getElementById('profile-mobile-display')
  const emailDisplay = document.getElementById('profile-email-display')
  const industryDisplay = document.getElementById('profile-industry-display')
  const stateDisplay = document.getElementById('profile-state-display')
  const roleDisplay = document.getElementById('profile-role-display')

  if (nameDisplay) nameDisplay.textContent = profile.full_name ?? '—'
  if (mobileDisplay) mobileDisplay.textContent = formatPhone(profile.mobile ?? '—')
  if (emailDisplay) emailDisplay.textContent = profile.email ?? '—'
  
  // Industry and state - use profile directly
  if (industryDisplay) {
    industryDisplay.textContent = profile.industry || '—'
  }
  if (stateDisplay) {
    stateDisplay.textContent = profile.state || '—'
  }

  // User role display
  if (roleDisplay) {
    const roleMap = {
      both: 'Both - Send leads and create offers',
      referrer: 'Referrer - Send leads and earn rewards',
      master: 'Master - Create offers and pay referrers'
    }
    roleDisplay.textContent = roleMap[profile.role_type] || profile.role_type || 'Both - Send leads and create offers'
  }

  // Set input values (edit mode)
  const nameInput = document.getElementById('profile-name')
  const mobileInput = document.getElementById('profile-mobile')
  const emailInput = document.getElementById('profile-email')
  const industrySelect = document.getElementById('profile-industry')
  const stateSelect = document.getElementById('profile-state')
  const roleSelect = document.getElementById('profile-role')
  
  if (nameInput) nameInput.value = profile.full_name ?? ''
  if (mobileInput) mobileInput.value = profile.mobile ?? ''
  if (emailInput) emailInput.value = profile.email ?? ''
  if (industrySelect) industrySelect.value = profile.industry ?? ''
  if (stateSelect) stateSelect.value = profile.state ?? ''  // ← FIXED: was profile.primary_state
  if (roleSelect) roleSelect.value = profile.role_type || 'both'
  
  // Populate dropdowns
  populateDropdowns()
  
  // Render legal name
  renderProfileLegalName(profile)
}

// ── Helper: Populate dropdowns from lookup data ────────────────

function populateDropdowns() {
  const industrySelect = document.getElementById('profile-industry')
  const stateSelect = document.getElementById('profile-state')
  
  // Populate industries
  if (industrySelect) {
    const industryList = industries.length > 0 ? industries : getCachedIndustries() || []
    if (industryList.length > 0) {
      industrySelect.innerHTML = ''
      industryList.forEach(item => {
        const option = document.createElement('option')
        option.value = item.name   // ← CHANGED: use name as value instead of code
        option.textContent = item.name
        industrySelect.appendChild(option)
      })
    }
  }
  
  // Populate states
  if (stateSelect) {
    const stateList = states.length > 0 ? states : getCachedStates() || []
    if (stateList.length > 0) {
      stateSelect.innerHTML = ''
      stateList.forEach(item => {
        const option = document.createElement('option')
        option.value = item.name   // ← CHANGED: use name as value instead of code
        option.textContent = item.name
        stateSelect.appendChild(option)
      })
    }
  }
}

// ── Helper: Format phone number ────────────────────────────────

function formatPhone(phone) {
  if (!phone || phone === '—') return '—'
  const cleaned = phone.replace(/\D/g, '')
  if (cleaned.length === 10) {
    return cleaned.replace(/(\d{4})(\d{3})(\d{3})/, '$1 $2 $3')
  }
  return phone
}

/**
 * Renders the legal name field (only shown when verified)
 */
export function renderProfileLegalName(profile) {
  const legalNameDisplay = document.getElementById('profile-legal-name')
  const legalNameValue = document.getElementById('profile-legal-name-value')
  
  if (profile.verification_status === 'credential_verified' && profile.legal_name) {
    if (legalNameDisplay) legalNameDisplay.hidden = false
    if (legalNameValue) legalNameValue.textContent = profile.legal_name
  } else {
    if (legalNameDisplay) legalNameDisplay.hidden = true
  }
}

/**
 * Binds profile form events
 */
export function bindProfileForm(user, profile) {
  const editBtn = document.getElementById('edit-profile-btn')
  const cancelBtn = document.getElementById('cancel-profile-btn')
  const saveBtn = document.getElementById('save-profile-btn')
  
  const nameDisplay = document.getElementById('profile-name-display')
  const mobileDisplay = document.getElementById('profile-mobile-display')
  const industryDisplay = document.getElementById('profile-industry-display')
  const stateDisplay = document.getElementById('profile-state-display')
  const roleDisplay = document.getElementById('profile-role-display')
  
  const nameInput = document.getElementById('profile-name')
  const mobileInput = document.getElementById('profile-mobile')
  const industrySelect = document.getElementById('profile-industry')
  const stateSelect = document.getElementById('profile-state')
  const roleSelect = document.getElementById('profile-role')

  // ── Edit button ──────────────────────────────────────────────────
  editBtn.addEventListener('click', () => {
    enterEditMode()
  })

  // ── Cancel button ──────────────────────────────────────────────
  cancelBtn.addEventListener('click', () => {
    exitEditMode()
    renderProfile(profile)
    showToast('Changes discarded')
  })

  // ── Save button ──────────────────────────────────────────────────
  saveBtn.addEventListener('click', async () => {
    const original = saveBtn.textContent
    saveBtn.disabled = true
    saveBtn.textContent = 'Saving…'

    const full_name = nameInput.value.trim()
    const mobile = mobileInput.value.trim()
    const industry = industrySelect.value
    const state = stateSelect.value
    const role_type = roleSelect.value

    try {
      // Update users table (all profile data in one table)
      const { error: userError } = await supabase
        .from('users')
        .update({
          full_name: full_name,
          mobile: mobile,
          industry: industry,
          state: state,
          role_type: role_type,
        })
        .eq('id', user.id)
      if (userError) throw userError

      // Update local profile object
      Object.assign(profile, {
        full_name: full_name,
        mobile: mobile,
        industry: industry,
        state: state,
        role_type: role_type,
      })
      
      renderTopbar()
      renderProfile(profile)
      exitEditMode()
      await renderBank(profile)
      
      showToast('Profile updated')

    } catch (err) {
      showToast(err.message ?? 'Something went wrong')
    } finally {
      saveBtn.disabled = false
      saveBtn.textContent = original
    }
  })

  // ── Helper: Enter edit mode ────────────────────────────────────
  function enterEditMode() {
    document.getElementById('profile-form').classList.add('edit-mode')

    // Hide displays
    nameDisplay.hidden = true
    mobileDisplay.hidden = true
    industryDisplay.hidden = true
    stateDisplay.hidden = true
    roleDisplay.hidden = true
    
    // Show inputs
    nameInput.removeAttribute('hidden')
    mobileInput.removeAttribute('hidden')
    industrySelect.removeAttribute('hidden')
    stateSelect.removeAttribute('hidden')
    roleSelect.removeAttribute('hidden')
    
    // Make sure inputs are visible
    nameInput.style.display = 'block'
    mobileInput.style.display = 'block'
    industrySelect.style.display = 'block'
    stateSelect.style.display = 'block'
    roleSelect.style.display = 'block'
    
    // Fill inputs with current values
    nameInput.value = profile.full_name ?? ''
    mobileInput.value = formatPhone(profile.mobile ?? '')
    industrySelect.value = profile.industry ?? ''
    stateSelect.value = profile.state ?? ''  // ← FIXED: was profile.primary_state
    roleSelect.value = profile.role_type || 'both'
    
    // Toggle buttons
    editBtn.hidden = true
    cancelBtn.hidden = false
    saveBtn.hidden = false
  }

  // ── Helper: Exit edit mode ────────────────────────────────────
  function exitEditMode() {
    document.getElementById('profile-form').classList.remove('edit-mode')

    // Show displays
    nameDisplay.hidden = false
    mobileDisplay.hidden = false
    industryDisplay.hidden = false
    stateDisplay.hidden = false
    roleDisplay.hidden = false
    
    // Hide inputs
    nameInput.hidden = true
    mobileInput.hidden = true
    industrySelect.hidden = true
    stateSelect.hidden = true
    roleSelect.hidden = true
    
    // Toggle buttons
    editBtn.hidden = false
    cancelBtn.hidden = true
    saveBtn.hidden = true
  }
}