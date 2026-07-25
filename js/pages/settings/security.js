/* ============================================================
   REKKO — Security & MFA Section
   js/pages/settings/security.js
   ============================================================ */

import { supabase, isDeviceTrusted } from '../../lib/supabase.js'
import QRCode from 'https://cdn.jsdelivr.net/npm/qrcode@1.5.3/+esm'
import { showToast, currentUser, currentProfile } from './shared.js'
import { openModal, closeAllModals } from './modals.js'

// ── MFA State ──────────────────────────────────────────────────

export let mfaFactorId = null
export let mfaSecret = null
export let deviceTrustedForDisable = false
let mfaChallengeId = null

// ── Security ──────────────────────────────────────────────────

/**
 * Binds security section events
 * - Change password
 * - Log out (this device)
 * - Log out (all devices)
 */
export async function bindSecurity(user, profile) {
  // --- Change password ---
  document.getElementById('change-password-btn').addEventListener('click', async () => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(profile.email)
      if (error) throw error
      showToast('Password reset email sent')
    } catch (err) {
      showToast(err.message ?? 'Something went wrong')
    }
  })

  // --- Log out (this device) ---
  document.getElementById('logout-btn').addEventListener('click', async () => {
    try {
      await supabase.from('notifications').insert({
        user_id: user.id,
        type: 'logout',
        title: 'Logged out',
        category: 'security',
      })

      const { error } = await supabase.auth.signOut({ scope: 'local' })
      if (error) throw error
      window.location.href = 'login.html'
    } catch (err) {
      showToast(err.message ?? 'Something went wrong')
    }
  })

  // --- Log out (all devices) ---
  document.getElementById('logout-everywhere-btn').addEventListener('click', async () => {
    try {
      await supabase.from('notifications').insert({
        user_id: user.id,
        type: 'logout_everywhere',
        title: 'Logged out of all devices',
        category: 'security',
      })

      await supabase.from('trusted_devices').delete().eq('user_id', user.id)
      localStorage.removeItem(`rekko:trusted_device:${user.id}`)

      const { error } = await supabase.auth.signOut({ scope: 'global' })
      if (error) throw error
      window.location.href = 'login.html'
    } catch (err) {
      showToast(err.message ?? 'Something went wrong')
    }
  })

  await renderMfaStatus(profile)
}

/**
 * Renders the MFA status
 * - Updates button text and class based on MFA state
 * - Updates status subtitle
 */
export async function renderMfaStatus(profile) {
  const btn = document.getElementById('enable-mfa-btn')
  const sub = document.getElementById('mfa-status-sub')

  const walletHasBalance = (profile.wallet_balance_cents ?? 0) > 0

  if (profile.mfa_enabled) {
    btn.textContent = 'Disable 2FA'
    btn.classList.remove('btn-primary')
    btn.classList.add('btn-ghost')
    sub.textContent = 'Enabled — your account requires a code at login'
  } else {
    btn.textContent = 'Enable 2FA'
    btn.classList.remove('btn-ghost')
    btn.classList.add('btn-primary')
    sub.textContent = walletHasBalance
      ? 'Required — your wallet holds a balance. Enable 2FA to keep withdrawing.'
      : 'Required once your wallet holds a balance'
  }
}

/**
 * Sets up the MFA (2FA) button click handler
 * The button toggles between "Enable 2FA" and "Disable 2FA" based on current state
 */
export async function setupMFAButton() {
  const mfaBtn = document.getElementById('enable-mfa-btn')
  if (!mfaBtn) return

  // Clone and replace to remove any existing event listeners
  const newBtn = mfaBtn.cloneNode(true)
  mfaBtn.parentNode.replaceChild(newBtn, mfaBtn)

  // Attach the click handler
  newBtn.addEventListener('click', async function(e) {
    e.preventDefault()

    const { data: factors } = await supabase.auth.mfa.listFactors()
    const hasLiveFactor = (factors?.totp?.length ?? 0) > 0

    if (hasLiveFactor) {
      await requestDisableMfa()
    } else {
      await enable2FA()
    }
  })
}

/**
 * Checks the current MFA status
 */
export async function checkMFAStatus(profile) {
  try {
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (error) throw error

    const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors()
    if (factorsError) throw factorsError

    const totpFactors = factors.totp || []
    const hasMFA = totpFactors.length > 0

    updateMFAUI(hasMFA, profile)
    await setupMFAButton()

    return hasMFA
  } catch (_) {
    return false
  }
}

/**
 * Updates the MFA UI based on status
 */
function updateMFAUI(hasMFA, profile) {
  const mfaBtn = document.getElementById('enable-mfa-btn')
  const mfaStatus = document.getElementById('mfa-status-sub')

  if (hasMFA) {
    if (mfaBtn) {
      mfaBtn.textContent = 'Disable 2FA'
      mfaBtn.classList.remove('btn-primary')
      mfaBtn.classList.add('btn-ghost')
    }
    if (mfaStatus) {
      mfaStatus.textContent = 'Two-factor authentication is enabled'
    }
  } else {
    if (mfaBtn) {
      mfaBtn.textContent = 'Enable 2FA'
      mfaBtn.classList.remove('btn-ghost')
      mfaBtn.classList.add('btn-primary')
    }
    if (mfaStatus) {
      mfaStatus.textContent = 'Required once your wallet holds a balance'
    }
  }
}

// ── Enable 2FA Flow ───────────────────────────────────────────

/**
 * Main 2FA enable flow
 */
export async function enable2FA() {
  try {
    open2FAModal()
    await startMFAEnrollment()
  } catch (_) {
    showToast('Failed to set up 2FA. Please try again.')
    close2FAModal()
  }
}

/**
 * Opens the 2FA modal
 */
export function open2FAModal() {
  const qrStep = document.getElementById('mfa-step-qr')
  const successStep = document.getElementById('mfa-step-success')
  const footer = document.getElementById('modal-2fa-footer')
  const verifyBtn = document.getElementById('mfa-verify-btn')
  const codeInput = document.getElementById('mfa-verify-code')
  const errorEl = document.getElementById('mfa-error')

  if (qrStep) qrStep.hidden = false
  if (successStep) successStep.hidden = true
  if (footer) footer.hidden = false
  if (verifyBtn) verifyBtn.disabled = true
  if (codeInput) codeInput.value = ''
  if (errorEl) errorEl.hidden = true

  openModal('modal-2fa')

  setTimeout(() => {
    const input = document.getElementById('mfa-verify-code')
    if (input) input.focus()
  }, 500)
}

/**
 * Closes the 2FA modal
 */
export function close2FAModal() {
  mfaFactorId = null
  mfaChallengeId = null
  mfaSecret = null

  const qrStep = document.getElementById('mfa-step-qr')
  const successStep = document.getElementById('mfa-step-success')
  const footer = document.getElementById('modal-2fa-footer')
  const loading = document.getElementById('mfa-loading')
  const errorEl = document.getElementById('mfa-error')
  const codeInput = document.getElementById('mfa-verify-code')

  if (qrStep) qrStep.hidden = false
  if (successStep) successStep.hidden = true
  if (footer) footer.hidden = false
  if (loading) loading.hidden = true
  if (errorEl) errorEl.hidden = true
  if (codeInput) codeInput.value = ''

  closeAllModals()
}

/**
 * Starts the MFA enrollment process
 */
export async function startMFAEnrollment() {
  try {
    const loading = document.getElementById('mfa-loading')
    if (loading) loading.hidden = false

    // Clean up existing factors
    const { data: factors } = await supabase.auth.mfa.listFactors()
    const allFactors = [
      ...(factors?.totp || []),
      ...(factors?.all?.filter(f => f.factor_type === 'totp' || f.type === 'totp') || [])
    ]

    if (allFactors.length > 0) {
      for (const factor of allFactors) {
        await supabase.auth.mfa.unenroll({ factorId: factor.id })
      }
      await new Promise(resolve => setTimeout(resolve, 500))
    }

    // Enroll new factor
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `Rekko_${Date.now()}`
    })

    if (error) throw error
    if (!data || !data.id) throw new Error('Enrollment failed - no data returned')

    mfaFactorId = data.id
    mfaSecret = data.totp.secret

    // Display QR code and secret
    await generateQRCode(data.totp.secret, currentProfile.email)
    document.getElementById('mfa-secret-code').textContent = mfaSecret

    // Setup verification UI
    const codeInput = document.getElementById('mfa-verify-code')
    const verifyBtn = document.getElementById('mfa-verify-btn')
    const errorEl = document.getElementById('mfa-error')
    const boxes = Array.from(document.querySelectorAll('.mfa-code-box'))

    boxes.forEach(b => b.value = '')
    if (codeInput) codeInput.value = ''
    if (verifyBtn) verifyBtn.disabled = true

    // Code box event handlers
    boxes.forEach((box, i) => {
      box.addEventListener('input', () => {
        box.value = box.value.replace(/\D/g, '').slice(0, 1)
        if (errorEl) errorEl.hidden = true

        if (box.value && i < boxes.length - 1) {
          boxes[i + 1].focus()
        }

        const combined = boxes.map(b => b.value).join('')
        if (codeInput) codeInput.value = combined
        if (verifyBtn) verifyBtn.disabled = combined.length !== 6

        if (combined.length === 6) {
          setTimeout(() => verifyMFA(), 300)
        }
      })

      box.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !box.value && i > 0) {
          boxes[i - 1].focus()
        }
      })

      box.addEventListener('paste', (e) => {
        e.preventDefault()
        const digits = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6)
        digits.split('').forEach((d, idx) => {
          if (boxes[idx]) boxes[idx].value = d
        })
        const nextFocus = Math.min(digits.length, boxes.length - 1)
        boxes[nextFocus]?.focus()
        boxes[0].dispatchEvent(new Event('input'))
      })
    })

    setTimeout(() => boxes[0]?.focus(), 200)

    // Replace verify button
    if (verifyBtn) {
      const newVerifyBtn = verifyBtn.cloneNode(true)
      verifyBtn.parentNode.replaceChild(newVerifyBtn, verifyBtn)
      newVerifyBtn.addEventListener('click', verifyMFA)
      newVerifyBtn.disabled = true
    }

    // Copy secret button
    const copyBtn = document.getElementById('mfa-copy-secret')
    if (copyBtn) {
      const newCopyBtn = copyBtn.cloneNode(true)
      copyBtn.parentNode.replaceChild(newCopyBtn, copyBtn)
      newCopyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(mfaSecret)
        showToast('Secret copied to clipboard')
      })
    }

    // Cancel button
    const cancelBtn = document.getElementById('mfa-cancel-btn')
    if (cancelBtn) {
      const newCancelBtn = cancelBtn.cloneNode(true)
      cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn)
      newCancelBtn.addEventListener('click', close2FAModal)
    }

    if (loading) loading.hidden = true

  } catch (_) {
    const loading = document.getElementById('mfa-loading')
    if (loading) loading.hidden = true
    showToast('Failed to start 2FA setup. Please try again.')
    close2FAModal()
  }
}

/**
 * Generates a QR code for TOTP setup
 */
export async function generateQRCode(secret, email) {
  const container = document.getElementById('mfa-qr-code')
  if (!container) return

  const otpUri = `otpauth://totp/Rekko:${encodeURIComponent(email)}?secret=${secret}&issuer=Rekko`

  try {
    const svgString = await QRCode.toString(otpUri, {
      type: 'svg',
      margin: 4,
      errorCorrectionLevel: 'M',
    })

    container.innerHTML = svgString
    const svg = container.querySelector('svg')
    if (svg) {
      svg.style.width = '100%'
      svg.style.height = '100%'
    }
  } catch (_) {
    showFallbackQR(container)
  }
}

/**
 * Fallback when QR code generation fails
 */
function showFallbackQR(container) {
  const secretEl = document.getElementById('mfa-secret-code')
  const secret = secretEl ? secretEl.textContent : 'No secret available'

  container.innerHTML = `
    <div style="display:flex;flex-direction:column;align-items:center;gap:var(--space-3);padding:var(--space-4);">
      <span style="font-size:48px;">🔑</span>
      <p style="color:var(--text-secondary);font-size:var(--text-sm);text-align:center;max-width:280px;margin:0;">
        Enter this code manually in your authenticator app:
      </p>
      <div style="background:var(--bg-page);padding:var(--space-3);border-radius:var(--radius-md);border:2px dashed var(--border-color);width:100%;text-align:center;">
        <code style="font-family:monospace;font-size:18px;font-weight:bold;letter-spacing:2px;word-break:break-all;">
          ${secret}
        </code>
      </div>
    </div>
  `
}

/**
 * Verifies the 6-digit MFA code from the user's authenticator app
 */
export async function verifyMFA() {
  const codeInput = document.getElementById('mfa-verify-code')
  const errorEl = document.getElementById('mfa-error')
  const errorText = document.getElementById('mfa-error-text')
  const verifyBtn = document.getElementById('mfa-verify-btn')
  const loading = document.getElementById('mfa-loading')
  const group = document.querySelector('#mfa-step-qr .mfa-code-group')
  const code = codeInput.value.replace(/\D/g, '')

  if (code.length !== 6) {
    errorText.textContent = 'Please enter a valid 6-digit code'
    errorEl.hidden = false
    return
  }

  try {
    loading.hidden = false
    verifyBtn.disabled = true

    const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
      factorId: mfaFactorId
    })
    if (challengeError) throw challengeError
    mfaChallengeId = challengeData.id

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId: mfaFactorId,
      challengeId: mfaChallengeId,
      code: code
    })
    if (verifyError) throw verifyError

    showSuccessState()

    const { error: enableError } = await supabase
      .from('users')
      .update({ mfa_enabled: true })
      .eq('id', currentUser.id)

    if (enableError) {
      // Log to error tracking service
      // Sentry.captureException(enableError)
    }

    currentProfile.mfa_enabled = true

    await supabase.from('notifications').insert({
      user_id: currentUser.id,
      type: 'mfa_enabled',
      title: 'Two-factor authentication enabled',
      category: 'security',
    })

    await checkMFAStatus(currentProfile)

    // ── Trust this device ──
    const trustCheckbox = document.getElementById('trust-device');
    if (trustCheckbox && trustCheckbox.checked) {
      try {
        // Generate a random token
        const token = Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15);
        
        // Hash the token
        const enc = new TextEncoder();
        const hashBuffer = await crypto.subtle.digest('SHA-256', enc.encode(token));
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        const hashHex = hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
        
        // Store in trusted_devices table
        await supabase
          .from('trusted_devices')
          .insert({
            user_id: currentUser.id,
            token_hash: hashHex,
            expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
          });
        
        // Store in localStorage
        localStorage.setItem(`rekko:trusted_device:${currentUser.id}`, token);
      } catch (err) {
        console.error('Failed to create trusted device:', err);
      }
    }

  } catch (_) {
    loading.hidden = true
    verifyBtn.disabled = false

    errorText.textContent = 'Invalid verification code. Please check your authenticator app and try again.'
    errorEl.hidden = false

    codeInput.value = ''
    const boxes = Array.from(document.querySelectorAll('#mfa-step-qr .mfa-code-box'))
    boxes.forEach(b => b.value = '')

    group?.classList.add('mfa-code-group--error')
    setTimeout(() => group?.classList.remove('mfa-code-group--error'), 400)

    boxes[0]?.focus()
  }
}

/**
 * Shows success state after MFA verification
 */
function showSuccessState() {
  const qrStep = document.getElementById('mfa-step-qr')
  const successStep = document.getElementById('mfa-step-success')
  const footer = document.getElementById('modal-2fa-footer')
  const loading = document.getElementById('mfa-loading')

  qrStep.hidden = true
  successStep.hidden = false
  footer.hidden = true
  loading.hidden = true

  setTimeout(() => {
    close2FAModal()
    showToast('Two-factor authentication enabled successfully!')
  }, 3000)
}

// ── Disable 2FA Flow ──────────────────────────────────────────

/**
 * Handles the "Disable 2FA" flow
 */
export async function requestDisableMfa() {
  try {
    // Close the 2FA setup modal if it's open
    const twoFAModal = document.getElementById('modal-2fa')
    if (twoFAModal && twoFAModal.classList.contains('is-open')) {
      twoFAModal.classList.remove('is-open')
      twoFAModal.style.display = 'none'
      twoFAModal.style.visibility = 'hidden'
      twoFAModal.style.opacity = '0'
    }

    // Check wallet balance
    const { data: fresh } = await supabase
      .from('users')
      .select('wallet_balance_cents')
      .eq('id', currentUser.id)
      .single()

    const balance = fresh?.wallet_balance_cents ?? currentProfile.wallet_balance_cents ?? 0

    if (balance > 0) {
      showToast('Withdraw your balance to $0 before disabling 2FA')
      return
    }

    deviceTrustedForDisable = await isDeviceTrusted(currentUser.id)

    // Prepare modal UI
    const stepCode = document.getElementById('disable-mfa-step-code')
    const stepPw = document.getElementById('disable-mfa-step-password')
    const lostWrap = document.getElementById('disable-mfa-lost-link-wrap')

    if (stepCode) stepCode.hidden = false
    if (stepPw) stepPw.hidden = true
    if (lostWrap) lostWrap.hidden = !deviceTrustedForDisable

    const boxes = Array.from(document.querySelectorAll('#disable-mfa-code-group .mfa-code-box'))
    boxes.forEach(b => b.value = '')

    const errorEl = document.getElementById('disable-mfa-error')
    if (errorEl) errorEl.hidden = true

    const pwErrorEl = document.getElementById('disable-mfa-password-error')
    if (pwErrorEl) pwErrorEl.hidden = true

    const pwInput = document.getElementById('disable-mfa-password-input')
    if (pwInput) pwInput.value = ''

    const confirmBtn = document.getElementById('disable-mfa-confirm-btn')
    if (confirmBtn) confirmBtn.disabled = true

    // Close all other modals
    document.querySelectorAll('.modal-backdrop.is-open').forEach(m => {
      if (m.id !== 'modal-disable-mfa') {
        m.classList.remove('is-open')
        m.style.display = 'none'
        m.style.visibility = 'hidden'
        m.style.opacity = '0'
      }
    })

    openModal('modal-disable-mfa')

    setTimeout(() => boxes[0]?.focus(), 200)

  } catch (_) {
    showToast('Something went wrong opening the disable screen')
  }
}

/**
 * Binds event listeners for the disable 2FA modal
 */
export function bindDisableMfaModal() {
  const boxes = Array.from(document.querySelectorAll('#disable-mfa-code-group .mfa-code-box'))
  const confirmBtn = document.getElementById('disable-mfa-confirm-btn')
  const errorEl = document.getElementById('disable-mfa-error')
  const lostLink = document.getElementById('disable-mfa-lost-link')
  const backLink = document.getElementById('disable-mfa-back-to-code-link')
  const pwInput = document.getElementById('disable-mfa-password-input')

  if (!confirmBtn || !errorEl || !boxes.length) return

  boxes.forEach((box, i) => {
    box.addEventListener('input', () => {
      box.value = box.value.replace(/\D/g, '').slice(0, 1)
      errorEl.hidden = true

      if (box.value && i < boxes.length - 1) {
        boxes[i + 1].focus()
      }

      const code = boxes.map(b => b.value).join('')
      confirmBtn.disabled = code.length !== 6
    })

    box.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !box.value && i > 0) {
        boxes[i - 1].focus()
      }
    })

    box.addEventListener('paste', (e) => {
      e.preventDefault()
      const digits = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6)
      digits.split('').forEach((d, idx) => {
        if (boxes[idx]) boxes[idx].value = d
      })
      const nextFocus = Math.min(digits.length, boxes.length - 1)
      boxes[nextFocus]?.focus()
      boxes[0]?.dispatchEvent(new Event('input'))
    })
  })

  lostLink?.addEventListener('click', (e) => {
    e.preventDefault()
    const stepCode = document.getElementById('disable-mfa-step-code')
    const stepPw = document.getElementById('disable-mfa-step-password')

    if (stepCode) stepCode.hidden = true
    if (stepPw) stepPw.hidden = false

    confirmBtn.disabled = true
    if (pwInput) {
      pwInput.value = ''
      pwInput.focus()
    }
  })

  backLink?.addEventListener('click', (e) => {
    e.preventDefault()
    const stepCode = document.getElementById('disable-mfa-step-code')
    const stepPw = document.getElementById('disable-mfa-step-password')

    if (stepCode) stepCode.hidden = false
    if (stepPw) stepPw.hidden = true

    const code = boxes.map(b => b.value).join('')
    confirmBtn.disabled = code.length !== 6
  })

  pwInput?.addEventListener('input', () => {
    const pwError = document.getElementById('disable-mfa-password-error')
    if (pwError) pwError.hidden = true
    confirmBtn.disabled = pwInput.value.length === 0
  })

  confirmBtn.addEventListener('click', confirmDisableMfa)
}

/**
 * Confirms disabling 2FA - routes to code or password flow
 */
export async function confirmDisableMfa() {
  const passwordStepActive = !document.getElementById('disable-mfa-step-password').hidden
  if (passwordStepActive) {
    await confirmDisableMfaViaPassword()
  } else {
    await confirmDisableMfaViaCode()
  }
}

/**
 * Disables 2FA using password verification (fallback for trusted devices)
 */
async function confirmDisableMfaViaPassword() {
  const input = document.getElementById('disable-mfa-password-input')
  const errorEl = document.getElementById('disable-mfa-password-error')
  const confirmBtn = document.getElementById('disable-mfa-confirm-btn')
  const password = input?.value || ''

  if (!password) return

  confirmBtn.disabled = true
  confirmBtn.textContent = 'Verifying…'

  try {
    const { error: reauthError } = await supabase.auth.signInWithPassword({
      email: currentProfile.email,
      password,
    })
    if (reauthError) throw reauthError

    const { data: factors } = await supabase.auth.mfa.listFactors()
    for (const f of factors?.totp ?? []) {
      await supabase.auth.mfa.unenroll({ factorId: f.id })
    }

    const { error: updateError } = await supabase
      .from('users')
      .update({ mfa_enabled: false })
      .eq('id', currentUser.id)
    if (updateError) throw updateError

    await supabase.from('trusted_devices').delete().eq('user_id', currentUser.id)
    localStorage.removeItem(`rekko:trusted_device:${currentUser.id}`)

    await supabase.from('notifications').insert({
      user_id: currentUser.id,
      type: 'mfa_disabled_lost_device',
      title: 'Two-factor authentication disabled — recovered via trusted device',
      category: 'security',
    })

    currentProfile.mfa_enabled = false
    await renderMfaStatus(currentProfile)
    await setupMFAButton()
    closeAllModals()
    showToast('Two-factor authentication disabled')

  } catch (_) {
    if (errorEl) {
      errorEl.textContent = 'Incorrect password. Please try again.'
      errorEl.hidden = false
    }
    if (input) {
      input.value = ''
      input.focus()
    }
  } finally {
    confirmBtn.disabled = false
    confirmBtn.textContent = 'Confirm & disable'
  }
}

/**
 * Disables 2FA using TOTP code verification
 */
async function confirmDisableMfaViaCode() {
  const boxes = Array.from(document.querySelectorAll('#disable-mfa-code-group .mfa-code-box'))
  const errorEl = document.getElementById('disable-mfa-error')
  const confirmBtn = document.getElementById('disable-mfa-confirm-btn')
  const code = boxes.map(b => b.value).join('')

  if (code.length !== 6) return

  confirmBtn.disabled = true
  confirmBtn.textContent = 'Verifying…'

  try {
    const { data: factors, error: listError } = await supabase.auth.mfa.listFactors()
    if (listError) throw listError
    const totpFactor = factors?.totp?.[0]
    if (!totpFactor) throw new Error('No 2FA factor found')

    const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({
      factorId: totpFactor.id
    })
    if (challengeError) throw challengeError

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId: totpFactor.id,
      challengeId: challenge.id,
      code,
    })
    if (verifyError) throw verifyError

    const { error: unenrollError } = await supabase.auth.mfa.unenroll({
      factorId: totpFactor.id
    })
    if (unenrollError) throw unenrollError

    const { error: updateError } = await supabase
      .from('users')
      .update({ mfa_enabled: false })
      .eq('id', currentUser.id)
    if (updateError) throw updateError

    await supabase.from('trusted_devices').delete().eq('user_id', currentUser.id)
    localStorage.removeItem(`rekko:trusted_device:${currentUser.id}`)

    await supabase.from('notifications').insert({
      user_id: currentUser.id,
      type: 'mfa_disabled',
      title: 'Two-factor authentication disabled',
      category: 'security',
    })

    currentProfile.mfa_enabled = false
    await renderMfaStatus(currentProfile)
    await setupMFAButton()
    closeAllModals()
    showToast('Two-factor authentication disabled')

  } catch (_) {
    if (errorEl) {
      errorEl.textContent = 'Incorrect code. Please try again.'
      errorEl.hidden = false
    }
    boxes.forEach(b => b.value = '')
    boxes[0]?.focus()
  } finally {
    confirmBtn.disabled = false
    confirmBtn.textContent = 'Confirm & disable'
  }
}

/**
 * Cleans up existing MFA factors
 */
export async function cleanupExistingFactors() {
  try {
    const { data: factors } = await supabase.auth.mfa.listFactors()
    const totpFactors = factors?.totp || []

    if (totpFactors.length === 0) {
      return
    }

    for (const factor of totpFactors) {
      await supabase.auth.mfa.unenroll({
        factorId: factor.id
      })
    }

    await checkMFAStatus(currentProfile)

  } catch (_) {
    throw new Error('Failed to clean up MFA factors')
  }
}