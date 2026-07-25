/* ============================================================
   REKKO — Danger Zone Section
   js/pages/settings/danger.js
   ============================================================ */

import { supabase, fmt } from '../../lib/supabase.js'
import { showToast } from './shared.js'
import { openModal, closeAllModals } from './modals.js'
/**
 * Binds danger zone events
 * - Deactivate account
 * - Delete account
 */
export function bindDangerZone(user, profile) {
  // --- Deactivate ---
  document.getElementById('deactivate-btn').addEventListener('click', () => {
    openModal('modal-deactivate')
  })

  document.getElementById('confirm-deactivate-btn').addEventListener('click', async () => {
    try {
      const { error } = await supabase
        .from('users')
        .update({ is_active: false })
        .eq('id', user.id)
      if (error) throw error

      await supabase.auth.signOut()
      window.location.href = 'login.html'

    } catch (err) {
      showToast(err.message ?? 'Something went wrong')
    }
  })

  // --- Delete ---
  document.getElementById('delete-account-btn').addEventListener('click', async () => {
    await checkDeleteEligibility(user, profile)
    openModal('modal-delete')
  })

  const confirmInput = document.getElementById('delete-confirm-input')
  const confirmBtn = document.getElementById('confirm-delete-btn')

  confirmInput.addEventListener('input', () => {
    confirmBtn.disabled = confirmInput.value.trim() !== 'DELETE'
  })

  confirmBtn.addEventListener('click', async () => {
    try {
      confirmBtn.disabled = true
      confirmBtn.textContent = 'Deleting…'

      const { error } = await supabase
        .from('users')
        .update({
          full_name: 'Deleted user',
          email: `deleted-${user.id}@rekko.com.au`,
          mobile: null,
          is_active: false,
        })
        .eq('id', user.id)
      if (error) throw error

      await supabase.auth.signOut()
      window.location.href = 'login.html'

    } catch (err) {
      showToast(err.message ?? 'Something went wrong')
      confirmBtn.disabled = false
      confirmBtn.textContent = 'Delete my account'
    }
  })
}

/**
 * Checks if user is eligible to delete their account
 * - Blocks if user has live offers, pending conversions, or wallet balance
 */
export async function checkDeleteEligibility(user, profile) {
  const blockedEl = document.getElementById('delete-blocked')
  const confirmEl = document.getElementById('delete-confirm')
  const reasonEl = document.getElementById('delete-blocked-reason')

  const reasons = []

  // Live offers
  const { data: liveOffers } = await supabase
    .from('offers')
    .select('id')
    .eq('master_user_id', user.id)
    .eq('status', 'live')
  if (liveOffers && liveOffers.length > 0) {
    reasons.push(`${liveOffers.length} live offer${liveOffers.length > 1 ? 's' : ''}`)
  }

  // Pending conversions
  const { data: pendingLeads } = await supabase
    .from('leads')
    .select('id, referral_links!inner(referrer_user_id)')
    .eq('status', 'pending_conversion')
    .eq('referral_links.referrer_user_id', user.id)
  if (pendingLeads && pendingLeads.length > 0) {
    reasons.push(`${pendingLeads.length} pending conversion${pendingLeads.length > 1 ? 's' : ''}`)
  }

  // Wallet balance
  if ((profile.wallet_balance_cents ?? 0) > 0) {
    reasons.push(`a wallet balance of ${fmt(profile.wallet_balance_cents)}`)
  }

  if (reasons.length > 0) {
    blockedEl.hidden = false
    confirmEl.hidden = true
    reasonEl.textContent = `You can't delete your account while you have ${reasons.join(', ')}. Resolve these first.`
  } else {
    blockedEl.hidden = true
    confirmEl.hidden = false
  }
}