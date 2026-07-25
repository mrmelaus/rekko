/* ============================================================
   REKKO — Verification Section
   js/pages/settings/verification.js
   ============================================================ */

import { supabase } from '../../lib/supabase.js'
import { showToast } from './shared.js'
import { renderBank } from './bank.js'
import { renderProfile } from './profile.js'

/**
 * Renders the verification section
 * - Shows status badge (unverified, identity_verified, credential_verified)
 * - Shows verification details when verified (name, type, date)
 * - Shows top performer badge if applicable
 */
export function renderVerification(profile) {
  const status = profile.verification_status ?? 'unverified'
  const badge = document.getElementById('verify-badge')
  const text = document.getElementById('verify-badge-text')

  badge.classList.remove(
    'settings-verify-badge--unverified',
    'settings-verify-badge--identity',
    'settings-verify-badge--credential'
  )

  const upgradeBlock = document.getElementById('verify-upgrade-block')
  const confirmedDetail = document.getElementById('verify-confirmed-detail')

  if (status === 'unverified') {
    badge.classList.add('settings-verify-badge--unverified')
    text.textContent = 'Unverified'
    upgradeBlock.hidden = false
    confirmedDetail.hidden = true
    document.getElementById('verify-cta-text').textContent =
      'Verify your government ID to unlock a trust badge and appear higher in referrer searches.'
    document.getElementById('start-verification-btn').textContent = 'Verify my ID'

  } else if (status === 'identity_verified') {
    badge.classList.add('settings-verify-badge--identity')
    text.textContent = 'Verified'
    upgradeBlock.hidden = false
    confirmedDetail.hidden = true
    document.getElementById('verify-cta-text').textContent =
      'Upload your government ID to unlock the full ID verified badge.'
    document.getElementById('start-verification-btn').textContent = 'Verify my ID'

  } else if (status === 'credential_verified') {
    badge.classList.add('settings-verify-badge--credential')
    text.textContent = 'ID Verified'
    upgradeBlock.hidden = true
    confirmedDetail.hidden = false
    
    // Show verification details
    const dateStr = profile.id_verified_at
      ? new Date(profile.id_verified_at).toLocaleDateString('en-AU', { month: 'long', year: 'numeric' })
      : '—'
    
    const nameStr = profile.legal_name || profile.full_name || '—'
    const docType = profile.id_document_type || 'government_id'
    const typeDisplay = docType === 'driver_licence' ? "Driver's Licence" :
                        docType === 'passport' ? 'Passport' : 'Government ID'
    
    // Update verification details
    const verifiedName = document.getElementById('verified-name')
    const verifiedType = document.getElementById('verified-type')
    const verifiedDate = document.getElementById('verify-confirmed-date')
    
    if (verifiedName) verifiedName.textContent = nameStr
    if (verifiedType) verifiedType.textContent = typeDisplay
    if (verifiedDate) verifiedDate.textContent = dateStr
  }

  // Top performer — separate signal, shown regardless of verification tier
  const performerRow = document.getElementById('performer-badge-row')
  const isTopPerformer = (profile.rating_score ?? 0) >= 4.5 && (profile.rating_count ?? 0) >= 5
  performerRow.hidden = !isTopPerformer
}

/**
 * Binds verification section events
 * - Start verification: shows the upload form
 * - Upload trigger: opens file picker
 * - Submit: uploads ID and submits for verification
 */
export function bindVerification(user, profile) {
  const startBtn = document.getElementById('start-verification-btn')
  const formBlock = document.getElementById('verify-form-block')
  const legalNameInput = document.getElementById('legal-name-input')
  const uploadInput = document.getElementById('id-upload-input')
  const uploadTrigger = document.getElementById('id-upload-trigger')
  const submitBtn = document.getElementById('submit-verification-btn')

  if (profile.legal_name) legalNameInput.value = profile.legal_name

  // --- Start verification ---
  startBtn.addEventListener('click', () => {
    formBlock.hidden = false
    startBtn.hidden = true
  })

  // --- Upload trigger ---
  uploadTrigger.addEventListener('click', () => uploadInput.click())

  // --- File selected ---
  uploadInput.addEventListener('change', (e) => {
    const file = e.target.files[0]
    if (!file) return
    pendingIdFile = file
    document.getElementById('id-upload-filename').textContent = file.name
    checkVerificationFormReady()
  })

  // --- Legal name input validation ---
  legalNameInput.addEventListener('input', checkVerificationFormReady)

  function checkVerificationFormReady() {
    submitBtn.disabled = !legalNameInput.value.trim() || !pendingIdFile
  }

  // --- Submit verification ---
  submitBtn.addEventListener('click', async () => {
    await submitIdVerification(user, profile, legalNameInput.value.trim(), pendingIdFile)
  })
}

/**
 * Submits the ID verification
 * - Uploads file to storage
 * - Updates user profile with legal name and document URL
 * - Logs verification to audit table
 * - Refreshes UI
 */
async function submitIdVerification(user, profile, legalName, file) {
  const submitBtn = document.getElementById('submit-verification-btn')
  submitBtn.disabled = true
  submitBtn.textContent = 'Submitting…'

  try {
    const filePath = `id-documents/${user.id}-${Date.now()}-${file.name}`

    // Upload file
    const { error: uploadError } = await supabase.storage
      .from('verification')
      .upload(filePath, file)
    if (uploadError) throw uploadError

    const { data: urlData } = supabase.storage
      .from('verification')
      .getPublicUrl(filePath)

    // Determine document type
    const docType = file.type.startsWith('image/') ? 'driver_licence' : 'other'

    // Update user profile
    const { error: updateError } = await supabase
      .from('users')
      .update({
        legal_name: legalName,
        id_document_url: urlData.publicUrl,
        id_document_type: docType,
        verification_status: 'credential_verified',
        id_verified_at: new Date().toISOString(),
      })
      .eq('id', user.id)
    if (updateError) throw updateError

    // Log to audit table
    const { error: logError } = await supabase
      .from('id_verification_log')
      .insert({
        user_id: user.id,
        document_type: docType,
        document_url: urlData.publicUrl,
        document_number: null,
        status: 'submitted',
      })
    if (logError) console.error('Failed to log verification:', logError)

    // Update local profile
    profile.legal_name = legalName
    profile.verification_status = 'credential_verified'
    profile.id_verified_at = new Date().toISOString()
    profile.id_document_type = docType
    
    // Refresh UI
    renderVerification(profile)
    renderProfile(profile)

    // Create notification
    await supabase.from('notifications').insert({
      user_id: user.id,
      type: 'verification_submitted',
      title: 'ID submitted for verification',
      category: 'account',
    })

    renderBank(profile)
    showToast('Submitted for manual review')

  } catch (err) {
    showToast(err.message ?? 'Submission failed, please try again')
    submitBtn.disabled = false
    submitBtn.textContent = 'Submit for verification'
  }
}