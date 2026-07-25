/* ============================================================
   REKKO — SETTINGS PAGE SCRIPT
   js/pages/settings.js
   Single scrolling page, no sub-navigation.
   Requires migration: users.id_document_url, users.id_verified_at
   ============================================================ */
   

import { supabase, requireAuth, getUserProfile, fmt, isDeviceTrusted } from '../lib/supabase.js'

import QRCode from 'https://cdn.jsdelivr.net/npm/qrcode@1.5.3/+esm'

let currentUser    = null
let currentProfile = null
let pendingIdFile   = null

const BANK_NAMES = {
  ANZ: 'ANZ',
  CBA: 'Commonwealth Bank',
  WBC: 'Westpac',
  NAB: 'NAB',
  MBL: 'Macquarie Bank',
  BOQ: 'Bank of Queensland',
  BEN: 'Bendigo Bank',
  ING: 'ING',
  HSB: 'HSBC',
  CTB: 'Citibank',
  SGB: 'St.George Bank',
  BWA: 'BankWest',
  SUN: 'Suncorp',
}

/* ── Init ────────────────────────────────────────────────────── */

async function init() {
  const user = await requireAuth('login.html')
  if (!user) return
  currentUser = user

  currentProfile = await getUserProfile(user.id)

  renderTopbar()
  renderProfile()
  renderVerification()
  renderBank()
  renderBilling()
  bindProfileForm()
  bindVerification()
  bindBank()
  await bindSecurity()
  bindDangerZone()
  bindModals()

  bindDisableMfaModal()

  await checkMFAStatus()
  await setupMFAButton()  // This should be called AFTER renderMfaStatus

  // Deep-link support
  const params = new URLSearchParams(window.location.search)
  const section = params.get('section')
  if (section) {
    const target = document.getElementById(`section-${section}`)
    if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

/* ── Topbar ──────────────────────────────────────────────────── */

function renderTopbar() {
  const initials = initialsOf(currentProfile.full_name)
  setEl('user-avatar', initials)
  setEl('profile-avatar', initials)
  setEl('wallet-balance', fmt(currentProfile.wallet_balance_cents))
}

/* ── Profile section ─────────────────────────────────────────── */

function renderProfile() {
  document.getElementById('profile-name').value     = currentProfile.full_name ?? ''
  document.getElementById('profile-mobile').value    = currentProfile.mobile ?? ''
  document.getElementById('profile-email').value     = currentProfile.email ?? ''
  document.getElementById('profile-industry').value  = currentProfile.industry ?? ''
  document.getElementById('profile-state').value     = currentProfile.primary_state ?? ''
}

function bindProfileForm() {
  document.getElementById('save-profile-btn').addEventListener('click', async () => {
    const btn = document.getElementById('save-profile-btn')
    const original = btn.textContent
    btn.disabled = true
    btn.textContent = 'Saving…'

    const updates = {
      full_name:     document.getElementById('profile-name').value.trim(),
      mobile:        document.getElementById('profile-mobile').value.trim(),
      industry:      document.getElementById('profile-industry').value,
      primary_state: document.getElementById('profile-state').value,
    }

    try {
      const { error } = await supabase
        .from('users')
        .update(updates)
        .eq('id', currentUser.id)
      if (error) throw error

      currentProfile = { ...currentProfile, ...updates }
      renderTopbar()
      showToast('Profile updated')

    } catch (err) {
      showToast(err.message ?? 'Something went wrong')
    } finally {
      btn.disabled = false
      btn.textContent = original
    }
  })

  document.getElementById('change-photo-btn').addEventListener('click', () => {
    showToast('Photo upload coming soon')
  })
}

/* ── Verification section ────────────────────────────────────── */

function renderVerification() {
  const status = currentProfile.verification_status ?? 'unverified'
  const badge  = document.getElementById('verify-badge')
  const text   = document.getElementById('verify-badge-text')

  badge.classList.remove(
    'settings-verify-badge--unverified',
    'settings-verify-badge--identity',
    'settings-verify-badge--credential'
  )

  const upgradeBlock    = document.getElementById('verify-upgrade-block')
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
    text.textContent = 'ID verified'
    upgradeBlock.hidden = true
    confirmedDetail.hidden = false
    const dateStr = currentProfile.id_verified_at
      ? new Date(currentProfile.id_verified_at).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' })
      : '—'
    document.getElementById('verify-confirmed-date').textContent = dateStr
  }

  // Top performer — separate signal, shown regardless of verification tier
  const performerRow = document.getElementById('performer-badge-row')
  const isTopPerformer = (currentProfile.rating_score ?? 0) >= 4.5 && (currentProfile.rating_count ?? 0) >= 5
  performerRow.hidden = !isTopPerformer
}

function bindVerification() {
  const startBtn      = document.getElementById('start-verification-btn')
  const formBlock      = document.getElementById('verify-form-block')
  const legalNameInput = document.getElementById('legal-name-input')
  const uploadInput    = document.getElementById('id-upload-input')
  const uploadTrigger  = document.getElementById('id-upload-trigger')
  const submitBtn      = document.getElementById('submit-verification-btn')

  if (currentProfile.legal_name) legalNameInput.value = currentProfile.legal_name

  startBtn.addEventListener('click', () => {
    formBlock.hidden = false
    startBtn.hidden = true
  })

  uploadTrigger.addEventListener('click', () => uploadInput.click())

  uploadInput.addEventListener('change', (e) => {
    const file = e.target.files[0]
    if (!file) return
    pendingIdFile = file
    document.getElementById('id-upload-filename').textContent = file.name
    checkVerificationFormReady()
  })

  legalNameInput.addEventListener('input', checkVerificationFormReady)

  function checkVerificationFormReady() {
    submitBtn.disabled = !legalNameInput.value.trim() || !pendingIdFile
  }

  submitBtn.addEventListener('click', async () => {
    await submitIdVerification(legalNameInput.value.trim(), pendingIdFile)
  })
}

async function submitIdVerification(legalName, file) {
  const submitBtn = document.getElementById('submit-verification-btn')
  submitBtn.disabled = true
  submitBtn.textContent = 'Submitting…'

  try {
    const filePath = `id-documents/${currentUser.id}-${Date.now()}-${file.name}`

    const { error: uploadError } = await supabase.storage
      .from('verification')
      .upload(filePath, file)
    if (uploadError) throw uploadError

    const { data: urlData } = supabase.storage
      .from('verification')
      .getPublicUrl(filePath)

    const { error: updateError } = await supabase
      .from('users')
      .update({
        legal_name: legalName,
        id_document_url: urlData.publicUrl,
        verification_status: 'credential_verified',
        id_verified_at: new Date().toISOString(),
      })
      .eq('id', currentUser.id)
    if (updateError) throw updateError

    currentProfile.legal_name           = legalName
    currentProfile.verification_status  = 'credential_verified'
    currentProfile.id_verified_at       = new Date().toISOString()
    renderVerification()

    await supabase.from('notifications').insert({
      user_id: currentUser.id,
      type: 'verification_submitted',
      title: 'ID submitted for verification',
      category: 'account',
    })

    renderBank() // legal name now available for bank name-matching
    showToast('Submitted for manual review')

  } catch (err) {
    showToast(err.message ?? 'Submission failed, please try again')
    submitBtn.disabled = false
    submitBtn.textContent = 'Submit for verification'
  }
}

/* ── Bank section ────────────────────────────────────────────── */

function renderBank() {
  if (currentProfile.bank_bsb && currentProfile.bank_account_number_last4) {
    setEl('bank-display', `BSB ${currentProfile.bank_bsb} · •••• ${currentProfile.bank_account_number_last4}`)
    document.getElementById('change-bank-btn').textContent = 'Change'
  } else {
    setEl('bank-display', 'No bank account on file')
    document.getElementById('change-bank-btn').textContent = 'Add bank account'
  }
}

function bindBank() {
  document.getElementById('change-bank-btn').addEventListener('click', () => {
    openBankModal()
  })

  const nameInput = document.getElementById('bank-account-name-input')
  nameInput.addEventListener('input', checkBankNameMatch)

  const bsbInput = document.getElementById('bank-bsb-input')
  bsbInput.addEventListener('input', async (e) => {
    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6)
    e.target.value = digitsOnly.length > 3
      ? `${digitsOnly.slice(0, 3)}-${digitsOnly.slice(3)}`
      : digitsOnly

    await lookupBsb(e.target.value)
  })
  document.getElementById('confirm-bank-btn').addEventListener('click', saveBankAccount)
}

async function lookupBsb(formattedBsb) {
  const hintEl = document.getElementById('bsb-bank-hint')
  const textEl = document.getElementById('bsb-hint-text')
  const iconEl = document.getElementById('bsb-hint-icon')
  if (!hintEl) return

  const digitsOnly = formattedBsb.replace(/\D/g, '')
  if (digitsOnly.length < 6) {
    hintEl.hidden = true
    return
  }

  setBsbHintState('loading', 'Checking…')
  hintEl.hidden = false

  try {
    const { data, error } = await supabase
      .from('bsb_directory')
      .select('bank_code, branch_name, suburb')
      .eq('bsb', formattedBsb)
      .single()

    if (data) {
      const bankName = BANK_NAMES[data.bank_code] ?? data.bank_code
      setBsbHintState('found', `${bankName} — ${data.suburb}`)
    } else {
      setBsbHintState('notfound', `BSB not recognised — please double check, or continue if you're confident it's correct`)
    }
  } catch (err) {
    hintEl.hidden = true
  }

  function setBsbHintState(state, message) {
    textEl.textContent = message
    hintEl.classList.remove('settings-bsb-hint--loading', 'settings-bsb-hint--found', 'settings-bsb-hint--notfound')
    hintEl.classList.add(`settings-bsb-hint--${state}`)

    const icons = {
      loading:  '',
      found:    '<polyline points="20 6 9 17 4 12"/>',
      notfound: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
    }
    iconEl.innerHTML = icons[state] ?? ''
    iconEl.style.display = state === 'loading' ? 'none' : 'block'
  }
}
function openBankModal() {
  const legalNameDisplay = document.getElementById('bank-legal-name-display')
  const legalNameHint    = document.getElementById('bank-legal-name-hint')
  const confirmBtn       = document.getElementById('confirm-bank-btn')

  if (currentProfile.legal_name) {
    legalNameDisplay.value = currentProfile.legal_name
    legalNameHint.hidden = true
    confirmBtn.disabled = false
  } else {
    legalNameDisplay.value = ''
    legalNameHint.hidden = false
    confirmBtn.disabled = true
  }

  // Pre-fill existing values if changing
  document.getElementById('bank-account-name-input').value = currentProfile.bank_account_name ?? ''
  document.getElementById('bank-bsb-input').value           = currentProfile.bank_bsb ?? ''
  document.getElementById('bank-account-input').value       = ''
  document.getElementById('error-bank-name-match').hidden    = true

  openModal('modal-bank')
}

function checkBankNameMatch() {
  const nameInput  = document.getElementById('bank-account-name-input')
  const errorEl    = document.getElementById('error-bank-name-match')
  const confirmBtn = document.getElementById('confirm-bank-btn')

  if (!currentProfile.legal_name) return

  const entered = nameInput.value.trim().toLowerCase()
  const legal    = currentProfile.legal_name.trim().toLowerCase()
  const matches  = entered.length > 0 && entered === legal

  errorEl.hidden = entered.length === 0 || matches
  nameInput.classList.toggle('input--error', entered.length > 0 && !matches)
  confirmBtn.disabled = !matches
}

async function saveBankAccount() {
  const bsb     = document.getElementById('bank-bsb-input').value.trim()
  const account = document.getElementById('bank-account-input').value.trim()
  const name    = document.getElementById('bank-account-name-input').value.trim()

  if (!currentProfile.legal_name) {
    showToast('Verify your legal name first')
    return
  }
  if (name.toLowerCase() !== currentProfile.legal_name.trim().toLowerCase()) {
    showToast('Account name must match your legal name')
    return
  }
  if (!bsb || !account) {
    showToast('Enter your BSB and account number')
    return
  }

  const btn = document.getElementById('confirm-bank-btn')
  btn.disabled = true
  btn.textContent = 'Saving…'

  try {
    // NOTE: storing only last4 for display. Full account number should go to
    // a payment provider (Stripe Connect) rather than this table once wired —
    // this is an MVP placeholder for manual withdrawal processing.
    const { error } = await supabase
      .from('users')
      .update({
        bank_account_name:          name,
        bank_bsb:                   bsb,
        bank_account_number_last4:  account.slice(-4),
      })
      .eq('id', currentUser.id)
    if (error) throw error

    currentProfile.bank_account_name         = name
    currentProfile.bank_bsb                  = bsb
    currentProfile.bank_account_number_last4 = account.slice(-4)

    renderBank()

    await supabase.from('notifications').insert({
      user_id: currentUser.id,
      type: 'bank_added',
      title: 'Bank account added',
      category: 'account',
    })

    closeAllModals()
    showToast('Bank account saved')

  } catch (err) {
    showToast(err.message ?? 'Something went wrong')
  } finally {
    btn.disabled = false
    btn.textContent = 'Save bank account'
  }
}

/* ── Billing section ─────────────────────────────────────────── */

function renderBilling() {
  const tier = currentProfile.subscription_tier ?? 'free'
  const label = { free: 'Free tier', pro: 'Pro', business: 'Business', enterprise: 'Enterprise' }[tier] ?? 'Free tier'
  setEl('billing-tier-badge', label)
}

/* ── Security ────────────────────────────────────────────────── */

async function bindSecurity() {
  document.getElementById('change-password-btn').addEventListener('click', async () => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(currentProfile.email)
      if (error) throw error
      showToast('Password reset email sent')
    } catch (err) {
      showToast(err.message ?? 'Something went wrong')
    }
  })

  document.getElementById('logout-btn').addEventListener('click', async () => {
    try {
      await supabase.from('notifications').insert({
        user_id: currentUser.id,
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

  document.getElementById('logout-everywhere-btn').addEventListener('click', async () => {
    try {
      await supabase.from('notifications').insert({
        user_id: currentUser.id,
        type: 'logout_everywhere',
        title: 'Logged out of all devices',
        category: 'security',
      })

      await supabase.from('trusted_devices').delete().eq('user_id', currentUser.id)
      localStorage.removeItem(`rekko:trusted_device:${currentUser.id}`)

      const { error } = await supabase.auth.signOut({ scope: 'global' })
      if (error) throw error
      window.location.href = 'login.html'
    } catch (err) {
      showToast(err.message ?? 'Something went wrong')
    }
  })

  await renderMfaStatus()

}

async function renderMfaStatus() {
  const btn = document.getElementById('enable-mfa-btn')
  const sub = document.getElementById('mfa-status-sub')

  const walletHasBalance = (currentProfile.wallet_balance_cents ?? 0) > 0

  if (currentProfile.mfa_enabled) {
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
 * Starts the MFA enrollment process
 * 1. Cleans up any existing factors
 * 2. Creates a new TOTP factor
 * 3. Generates QR code and displays secret
 * 4. Sets up verification UI with code input
 */
async function startMFAEnrollment() {
  try {
    const loading = document.getElementById('mfa-loading');
    if (loading) loading.hidden = false;

    // --- Clean up existing factors ---
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const allFactors = [
      ...(factors?.totp || []),
      ...(factors?.all?.filter(f => f.factor_type === 'totp' || f.type === 'totp') || [])
    ];

    if (allFactors.length > 0) {
      for (const factor of allFactors) {
        await supabase.auth.mfa.unenroll({ factorId: factor.id });
      }
      // Small delay to ensure cleanup is complete
      await new Promise(resolve => setTimeout(resolve, 500));
    }

    // --- Enroll new factor ---
    const { data, error } = await supabase.auth.mfa.enroll({
      factorType: 'totp',
      friendlyName: `Rekko_${Date.now()}`
    });

    if (error) throw error;
    if (!data || !data.id) throw new Error('Enrollment failed - no data returned');

    // Store factor details
    mfaFactorId = data.id;
    mfaSecret = data.totp.secret;

    // --- Display QR code and secret ---
    await generateQRCode(data.totp.secret, currentProfile.email);
    document.getElementById('mfa-secret-code').textContent = mfaSecret;

    // --- Setup verification UI ---
    const codeInput = document.getElementById('mfa-verify-code');
    const verifyBtn = document.getElementById('mfa-verify-btn');
    const errorEl = document.getElementById('mfa-error');
    const boxes = Array.from(document.querySelectorAll('.mfa-code-box'));

    // Reset inputs
    boxes.forEach(b => b.value = '');
    if (codeInput) codeInput.value = '';
    if (verifyBtn) verifyBtn.disabled = true;

    // --- Code box event handlers ---
    boxes.forEach((box, i) => {
      // Input: auto-advance and validate
      box.addEventListener('input', () => {
        box.value = box.value.replace(/\D/g, '').slice(0, 1);
        if (errorEl) errorEl.hidden = true;

        if (box.value && i < boxes.length - 1) {
          boxes[i + 1].focus();
        }

        const combined = boxes.map(b => b.value).join('');
        if (codeInput) codeInput.value = combined;
        if (verifyBtn) verifyBtn.disabled = combined.length !== 6;

        // Auto-verify when 6 digits are entered
        if (combined.length === 6) {
          setTimeout(() => verifyMFA(), 300);
        }
      });

      // Backspace: go to previous box
      box.addEventListener('keydown', (e) => {
        if (e.key === 'Backspace' && !box.value && i > 0) {
          boxes[i - 1].focus();
        }
      });

      // Paste: handle 6-digit codes
      box.addEventListener('paste', (e) => {
        e.preventDefault();
        const digits = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
        digits.split('').forEach((d, idx) => {
          if (boxes[idx]) boxes[idx].value = d;
        });
        const nextFocus = Math.min(digits.length, boxes.length - 1);
        boxes[nextFocus]?.focus();
        boxes[0].dispatchEvent(new Event('input'));
      });
    });

    // Focus first box after setup
    setTimeout(() => boxes[0]?.focus(), 200);

    // --- Replace verify button to remove old listeners ---
    if (verifyBtn) {
      const newVerifyBtn = verifyBtn.cloneNode(true);
      verifyBtn.parentNode.replaceChild(newVerifyBtn, verifyBtn);
      newVerifyBtn.addEventListener('click', verifyMFA);
      newVerifyBtn.disabled = true;
    }

    // --- Copy secret button ---
    const copyBtn = document.getElementById('mfa-copy-secret');
    if (copyBtn) {
      const newCopyBtn = copyBtn.cloneNode(true);
      copyBtn.parentNode.replaceChild(newCopyBtn, copyBtn);
      newCopyBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(mfaSecret);
        showToast('Secret copied to clipboard');
      });
    }

    // --- Cancel button ---
    const cancelBtn = document.getElementById('mfa-cancel-btn');
    if (cancelBtn) {
      const newCancelBtn = cancelBtn.cloneNode(true);
      cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);
      newCancelBtn.addEventListener('click', close2FAModal);
    }

    // Hide loading state
    if (loading) loading.hidden = true;

  } catch (_) {
    const loading = document.getElementById('mfa-loading');
    if (loading) loading.hidden = true;
    showToast('Failed to start 2FA setup. Please try again.');
    close2FAModal();
  }
}

/**
 * Generates a QR code for TOTP setup
 * Falls back to manual secret entry if generation fails
 */
async function generateQRCode(secret, email) {
  const container = document.getElementById('mfa-qr-code');
  if (!container) return;

  const otpUri = `otpauth://totp/Rekko:${encodeURIComponent(email)}?secret=${secret}&issuer=Rekko`;

  try {
    const svgString = await QRCode.toString(otpUri, {
      type: 'svg',
      margin: 4,
      errorCorrectionLevel: 'M',
    });
    
    container.innerHTML = svgString;
    const svg = container.querySelector('svg');
    if (svg) {
      svg.style.width = '100%';
      svg.style.height = '100%';
    }
  } catch (_) {
    showFallbackQR(container);
  }
}

/**
 * Cleans up existing MFA factors
 * Unenrolls all TOTP factors and refreshes the MFA status
 */
async function cleanupExistingFactors() {
  try {
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const totpFactors = factors?.totp || [];
    
    // No factors to clean up
    if (totpFactors.length === 0) {
      return;
    }
    
    // Unenroll each factor
    for (const factor of totpFactors) {
      await supabase.auth.mfa.unenroll({
        factorId: factor.id
      });
    }
    
    // Refresh MFA status after cleanup
    await checkMFAStatus();
    
  } catch (_) {
    throw new Error('Failed to clean up MFA factors');
  }
}

function showMfaEnrollModal(factorId, qrCodeSvg, secret) {
  // Minimal inline prompt — full modal markup can be added to settings.html
  // if a richer enrollment UI is wanted later.
  const code = window.prompt(
    `Scan this secret in your authenticator app, then enter the 6-digit code:\n\n${secret}`
  )
  if (!code) return
  confirmMfaEnrollment(factorId, code)
}

async function confirmMfaEnrollment(factorId, code) {
  try {
    const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ factorId })
    if (challengeError) throw challengeError

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId,
      challengeId: challenge.id,
      code,
    })
    if (verifyError) throw verifyError

    const { error: updateError } = await supabase
      .from('users')
      .update({ mfa_enabled: true })
      .eq('id', currentUser.id)
    if (updateError) throw updateError

    currentProfile.mfa_enabled = true
    await renderMfaStatus()
    showToast('2FA enabled')

  } catch (err) {
    showToast(err.message ?? 'Could not verify code')
  }
}


/* ── Danger zone ─────────────────────────────────────────────── */

function bindDangerZone() {
  document.getElementById('deactivate-btn').addEventListener('click', () => {
    openModal('modal-deactivate')
  })

  document.getElementById('confirm-deactivate-btn').addEventListener('click', async () => {
    try {
      const { error } = await supabase
        .from('users')
        .update({ is_active: false })
        .eq('id', currentUser.id)
      if (error) throw error

      await supabase.auth.signOut()
      window.location.href = 'login.html'

    } catch (err) {
      showToast(err.message ?? 'Something went wrong')
    }
  })

  document.getElementById('delete-account-btn').addEventListener('click', async () => {
    await checkDeleteEligibility()
    openModal('modal-delete')
  })

  const confirmInput = document.getElementById('delete-confirm-input')
  const confirmBtn    = document.getElementById('confirm-delete-btn')

  confirmInput.addEventListener('input', () => {
    confirmBtn.disabled = confirmInput.value.trim() !== 'DELETE'
  })

  confirmBtn.addEventListener('click', async () => {
    try {
      confirmBtn.disabled = true
      confirmBtn.textContent = 'Deleting…'

      // Soft-delete: anonymise PII, keep financial records for compliance.
      // Hard delete of auth.users requires a service-role server call —
      // wire via an Edge Function when ready to go further than this.
      const { error } = await supabase
        .from('users')
        .update({
          full_name: 'Deleted user',
          email:     `deleted-${currentUser.id}@rekko.com.au`,
          mobile:    null,
          is_active: false,
        })
        .eq('id', currentUser.id)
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

async function checkDeleteEligibility() {
  const blockedEl  = document.getElementById('delete-blocked')
  const confirmEl  = document.getElementById('delete-confirm')
  const reasonEl   = document.getElementById('delete-blocked-reason')

  const reasons = []

  // Live offers as master
  const { data: liveOffers } = await supabase
    .from('offers')
    .select('id')
    .eq('master_user_id', currentUser.id)
    .eq('status', 'live')
  if (liveOffers && liveOffers.length > 0) {
    reasons.push(`${liveOffers.length} live offer${liveOffers.length > 1 ? 's' : ''}`)
  }

  // Pending conversions as referrer
  const { data: pendingLeads } = await supabase
    .from('leads')
    .select('id, referral_links!inner(referrer_user_id)')
    .eq('status', 'pending_conversion')
    .eq('referral_links.referrer_user_id', currentUser.id)
  if (pendingLeads && pendingLeads.length > 0) {
    reasons.push(`${pendingLeads.length} pending conversion${pendingLeads.length > 1 ? 's' : ''}`)
  }

  // Wallet balance
  if ((currentProfile.wallet_balance_cents ?? 0) > 0) {
    reasons.push(`a wallet balance of ${fmt(currentProfile.wallet_balance_cents)}`)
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

/* ── Modals ──────────────────────────────────────────────────── */

function bindModals() {
  document.querySelectorAll('.modal-backdrop').forEach(b => {
    b.addEventListener('click', e => { 
      if (e.target === b) {
        // Close all modals
        closeAllModals();
      }
    });
  });
  
  document.querySelectorAll('[data-modal-close]').forEach(b => {
    b.addEventListener('click', (e) => {
      closeAllModals();
    });
  });
  
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeAllModals();
    }
  });
}

/**
 * Opens a modal by ID
 * - Closes any other open modals
 * - Resets 2FA modal to QR step if applicable
 * - Forces visibility with full viewport positioning
 * - Prevents body scroll
 */
function openModal(id) {
  // Close any other open modals first
  document.querySelectorAll('.modal-backdrop.is-open').forEach(m => {
    if (m.id !== id) {
      m.classList.remove('is-open');
      m.style.display = 'none';
      m.style.visibility = 'hidden';
      m.style.opacity = '0';
    }
  });
  
  const modal = document.getElementById(id);
  if (!modal) return;
  
  // If opening 2FA modal, reset to QR step
  if (id === 'modal-2fa') {
    const qrStep = document.getElementById('mfa-step-qr');
    const successStep = document.getElementById('mfa-step-success');
    const footer = document.getElementById('modal-2fa-footer');
    
    if (qrStep) qrStep.hidden = false;
    if (successStep) successStep.hidden = true;
    if (footer) footer.hidden = false;
  }
  
  // Force modal to be visible with full viewport positioning
  Object.assign(modal.style, {
    display: 'flex',
    visibility: 'visible',
    opacity: '1',
    position: 'fixed',
    top: '0',
    left: '0',
    right: '0',
    bottom: '0',
    width: '100vw',
    height: '100vh',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    zIndex: '9999',
    padding: '20px',
    boxSizing: 'border-box',
    overflow: 'auto'
  });
  
  // Ensure inner modal content is visible
  const content = modal.querySelector('.modal');
  if (content) {
    Object.assign(content.style, {
      display: 'block',
      visibility: 'visible',
      opacity: '1',
      backgroundColor: 'white',
      borderRadius: '12px',
      maxWidth: '480px',
      width: '100%',
      padding: '24px',
      margin: 'auto',
      boxShadow: '0 20px 60px rgba(0, 0, 0, 0.15)',
      position: 'relative'
    });
  }
  
  modal.classList.add('is-open');
  document.body.style.overflow = 'hidden';
}

/**
 * Closes all open modals
 * - Removes is-open class from all modals
 * - Hides them with display:none
 * - Restores body scroll
 * - Resets delete confirmation input
 */
function closeAllModals() {
  document.querySelectorAll('.modal-backdrop.is-open').forEach(m => {
    m.classList.remove('is-open');
    m.style.display = 'none';
    m.style.visibility = 'hidden';
    m.style.opacity = '0';
  });
  
  document.body.style.overflow = '';

  // Reset delete confirm input
  const input = document.getElementById('delete-confirm-input');
  if (input) input.value = '';
  
  const confirmBtn = document.getElementById('confirm-delete-btn');
  if (confirmBtn) confirmBtn.disabled = true;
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

function showToast(msg) {
  const t = document.getElementById('settings-toast')
  t.textContent = msg
  t.hidden = false
  setTimeout(() => t.hidden = true, 2500)
}

/* ── 2FA / MFA ────────────────────────────────────────────────── */

let mfaFactorId = null
let deviceTrustedForDisable = false
let mfaChallengeId = null
let mfaSecret = null

/**
 * Checks the current MFA status
 * - Gets the authenticator assurance level
 * - Lists all TOTP factors
 * - Updates the UI based on status
 * - Re-binds the button after UI update
 */
async function checkMFAStatus() {
  try {
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error) throw error;
    
    const { data: factors, error: factorsError } = await supabase.auth.mfa.listFactors();
    if (factorsError) throw factorsError;
    
    const totpFactors = factors.totp || [];
    const hasMFA = totpFactors.length > 0;
    
    updateMFAUI(hasMFA);
    await setupMFAButton();
    
    return hasMFA;
  } catch (_) {
    return false;
  }
}

function updateMFAUI(hasMFA) {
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

/**
 * Main 2FA enable flow
 * - Opens the 2FA setup modal
 * - Starts the enrollment process
 * - Shows error toast if enrollment fails
 */
async function enable2FA() {
  try {
    open2FAModal();
    await startMFAEnrollment();
  } catch (_) {
    showToast('Failed to set up 2FA. Please try again.');
    close2FAModal();
  }
}

// Open the 2FA modal
function open2FAModal() {
  // Reset 2FA-specific state
  const qrStep = document.getElementById('mfa-step-qr');
  const successStep = document.getElementById('mfa-step-success');
  const footer = document.getElementById('modal-2fa-footer');
  const verifyBtn = document.getElementById('mfa-verify-btn');
  const codeInput = document.getElementById('mfa-verify-code');
  const errorEl = document.getElementById('mfa-error');
  
  if (qrStep) qrStep.hidden = false;
  if (successStep) successStep.hidden = true;
  if (footer) footer.hidden = false;
  if (verifyBtn) verifyBtn.disabled = true;
  if (codeInput) codeInput.value = '';
  if (errorEl) errorEl.hidden = true;
  
  // Use centralized openModal
  openModal('modal-2fa');
  
  // Focus on code input after QR loads
  setTimeout(() => {
    const input = document.getElementById('mfa-verify-code');
    if (input) input.focus();
  }, 500);
}

// Close the 2FA modal
function close2FAModal() {
  // Reset 2FA state
  mfaFactorId = null;
  mfaChallengeId = null;
  mfaSecret = null;
  
  // Reset UI
  const qrStep = document.getElementById('mfa-step-qr');
  const successStep = document.getElementById('mfa-step-success');
  const footer = document.getElementById('modal-2fa-footer');
  const loading = document.getElementById('mfa-loading');
  const errorEl = document.getElementById('mfa-error');
  const codeInput = document.getElementById('mfa-verify-code');
  
  if (qrStep) qrStep.hidden = false;
  if (successStep) successStep.hidden = true;
  if (footer) footer.hidden = false;
  if (loading) loading.hidden = true;
  if (errorEl) errorEl.hidden = true;
  if (codeInput) codeInput.value = '';
  
  // Use centralized closeAllModals
  closeAllModals();
}


// Display QR code from SVG string
function displayQRCode(qrCodeSVG) {
  const container = document.getElementById('mfa-qr-code')
  
  if (!container) {
    return
  }
  
  if (!qrCodeSVG || qrCodeSVG.trim() === '') {
    showFallbackQR(container)
    return
  }
  
  let htmlContent = ''
  
   // ── NEW: raw (unencoded) SVG data URL — Supabase's default format ──
  if (qrCodeSVG.startsWith('data:image/svg+xml;utf-8,') || qrCodeSVG.startsWith('data:image/svg+xml;utf8,')) {
    htmlContent = qrCodeSVG.slice(qrCodeSVG.indexOf(',') + 1)
  }
  // Check if it's an SVG string
  else if (qrCodeSVG.includes('<svg')) {
    htmlContent = qrCodeSVG
  }
  // Check if it's a data URL with base64
  else if (qrCodeSVG.startsWith('data:image/svg+xml;base64,')) {
    htmlContent = `<img src="${qrCodeSVG}" alt="QR Code" style="width:100%;height:100%;max-width:200px;max-height:200px;object-fit:contain;" />`
  }
  // Check if it's a data URL with utf-8 (incorrect format) - FIX THIS CASE
  else if (qrCodeSVG.startsWith('data:image/svg+xml;utf-8;base64,')) {
    const fixedDataUrl = qrCodeSVG.replace('data:image/svg+xml;utf-8;base64,', 'data:image/svg+xml;base64,')
    htmlContent = `<img src="${fixedDataUrl}" alt="QR Code" style="width:100%;height:100%;max-width:200px;max-height:200px;object-fit:contain;" />`
  }
  // Check if it's a data URL with just utf-8 (missing base64)
  else if (qrCodeSVG.startsWith('data:image/svg+xml;utf-8,')) {
    const fixedDataUrl = qrCodeSVG.replace('data:image/svg+xml;utf-8,', 'data:image/svg+xml;base64,')
    htmlContent = `<img src="${fixedDataUrl}" alt="QR Code" style="width:100%;height:100%;max-width:200px;max-height:200px;object-fit:contain;" />`
  }
  // Check if it's base64 (no data: prefix)
  else if (qrCodeSVG.match(/^[A-Za-z0-9+/=]+$/)) {
    htmlContent = `<img src="data:image/svg+xml;base64,${qrCodeSVG}" alt="QR Code" style="width:100%;height:100%;max-width:200px;max-height:200px;object-fit:contain;" />`
  }
  // Check if it's a URL
  else if (qrCodeSVG.startsWith('http')) {
    htmlContent = `<img src="${qrCodeSVG}" alt="QR Code" style="width:100%;height:100%;max-width:200px;max-height:200px;object-fit:contain;" />`
  }
  // Unknown format - show fallback
  else {
    showFallbackQR(container)
    return
  }
  
  container.innerHTML = htmlContent
  
  const svg = container.querySelector('svg')
  if (svg) {
    svg.style.width = '100%'
    svg.style.height = '100%'
    svg.style.maxWidth = '200px'
    svg.style.maxHeight = '200px'
    if (!svg.getAttribute('viewBox')) {
      svg.setAttribute('viewBox', '0 0 200 200')
    }
  }
}


// Fallback when QR code is not available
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
async function verifyMFA() {
  const codeInput = document.getElementById('mfa-verify-code');
  const errorEl = document.getElementById('mfa-error');
  const errorText = document.getElementById('mfa-error-text');
  const verifyBtn = document.getElementById('mfa-verify-btn');
  const loading = document.getElementById('mfa-loading');
  const group = document.querySelector('#mfa-step-qr .mfa-code-group');
  const code = codeInput.value.replace(/\D/g, '');

  if (code.length !== 6) {
    errorText.textContent = 'Please enter a valid 6-digit code';
    errorEl.hidden = false;
    return;
  }

  try {
    loading.hidden = false;
    verifyBtn.disabled = true;

    const { data: challengeData, error: challengeError } = await supabase.auth.mfa.challenge({
      factorId: mfaFactorId
    });
    if (challengeError) throw challengeError;
    mfaChallengeId = challengeData.id;

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId: mfaFactorId,
      challengeId: mfaChallengeId,
      code: code
    });
    if (verifyError) throw verifyError;

    showSuccessState();

    const { error: enableError } = await supabase
      .from('users')
      .update({ mfa_enabled: true })
      .eq('id', currentUser.id);
    
    // Handle error silently or send to error tracking
    if (enableError) {
      // Log to error tracking service
      // Sentry.captureException(enableError);
    }

    currentProfile.mfa_enabled = true;

    await supabase.from('notifications').insert({
      user_id: currentUser.id,
      type: 'mfa_enabled',
      title: 'Two-factor authentication enabled',
      category: 'security',
    });

    await checkMFAStatus();

  } catch (err) {
    // Send to error tracking service instead of console
    // Sentry.captureException(err);
    
    loading.hidden = true;
    verifyBtn.disabled = false;

    errorText.textContent = 'Invalid verification code. Please check your authenticator app and try again.';
    errorEl.hidden = false;

    codeInput.value = '';
    const boxes = Array.from(document.querySelectorAll('#mfa-step-qr .mfa-code-box'));
    boxes.forEach(b => b.value = '');

    group?.classList.add('mfa-code-group--error');
    setTimeout(() => group?.classList.remove('mfa-code-group--error'), 400);

    boxes[0]?.focus();
  }
}

// Show success state
function showSuccessState() {
  const qrStep = document.getElementById('mfa-step-qr')
  const successStep = document.getElementById('mfa-step-success')
  const footer = document.getElementById('modal-2fa-footer')
  const loading = document.getElementById('mfa-loading')
  
  qrStep.hidden = true
  successStep.hidden = false
  footer.hidden = true
  loading.hidden = true
  
  // Close after 3 seconds
  setTimeout(() => {
    close2FAModal()
    showToast('Two-factor authentication enabled successfully!')
  }, 3000)
}

/**
 * Sets up the MFA (2FA) button click handler
 * The button toggles between "Enable 2FA" and "Disable 2FA" based on current state
 */
async function setupMFAButton() {
  const mfaBtn = document.getElementById('enable-mfa-btn');
  if (!mfaBtn) return;

  // Clone and replace to remove any existing event listeners
  const newBtn = mfaBtn.cloneNode(true);
  mfaBtn.parentNode.replaceChild(newBtn, mfaBtn);

  // Attach the click handler
  newBtn.addEventListener('click', async function(e) {
    e.preventDefault();

    // Check if user has an active 2FA factor
    const { data: factors } = await supabase.auth.mfa.listFactors();
    const hasLiveFactor = (factors?.totp?.length ?? 0) > 0;

    if (hasLiveFactor) {
      // 2FA is enabled → go to disable flow
      await requestDisableMfa();
    } else {
      // 2FA is disabled → go to enable flow
      await enable2FA();
    }
  });
}
/* ── Disable 2FA — wallet guard + step-up re-auth ─────────────── */

/**
 * Handles the "Disable 2FA" flow
 * 1. Checks if wallet balance is $0 (prevents disabling if funds exist)
 * 2. Checks if device is trusted
 * 3. Opens the disable modal with appropriate steps
 */
async function requestDisableMfa() {
  try {
    // Close the 2FA setup modal if it's open
    const twoFAModal = document.getElementById('modal-2fa');
    if (twoFAModal && twoFAModal.classList.contains('is-open')) {
      twoFAModal.classList.remove('is-open');
      twoFAModal.style.display = 'none';
      twoFAModal.style.visibility = 'hidden';
      twoFAModal.style.opacity = '0';
    }

    // Check wallet balance
    const { data: fresh } = await supabase
      .from('users')
      .select('wallet_balance_cents')
      .eq('id', currentUser.id)
      .single();

    const balance = fresh?.wallet_balance_cents ?? currentProfile.wallet_balance_cents ?? 0;

    // Prevent disabling if wallet has funds
    if (balance > 0) {
      showToast('Withdraw your balance to $0 before disabling 2FA');
      return;
    }

    // Check if this device is trusted
    deviceTrustedForDisable = await isDeviceTrusted(currentUser.id);

    // Prepare modal UI
    const stepCode = document.getElementById('disable-mfa-step-code');
    const stepPw = document.getElementById('disable-mfa-step-password');
    const lostWrap = document.getElementById('disable-mfa-lost-link-wrap');

    if (stepCode) stepCode.hidden = false;
    if (stepPw) stepPw.hidden = true;
    if (lostWrap) lostWrap.hidden = !deviceTrustedForDisable;

    // Reset code boxes
    const boxes = Array.from(document.querySelectorAll('#disable-mfa-code-group .mfa-code-box'));
    boxes.forEach(b => b.value = '');
    
    // Reset errors
    const errorEl = document.getElementById('disable-mfa-error');
    if (errorEl) errorEl.hidden = true;
    
    const pwErrorEl = document.getElementById('disable-mfa-password-error');
    if (pwErrorEl) pwErrorEl.hidden = true;
    
    const pwInput = document.getElementById('disable-mfa-password-input');
    if (pwInput) pwInput.value = '';
    
    const confirmBtn = document.getElementById('disable-mfa-confirm-btn');
    if (confirmBtn) confirmBtn.disabled = true;

    // Close all other modals
    document.querySelectorAll('.modal-backdrop.is-open').forEach(m => {
      if (m.id !== 'modal-disable-mfa') {
        m.classList.remove('is-open');
        m.style.display = 'none';
        m.style.visibility = 'hidden';
        m.style.opacity = '0';
      }
    });
    
    // Open the disable modal
    openModal('modal-disable-mfa');

    // Focus first code box
    setTimeout(() => boxes[0]?.focus(), 200);

  } catch (_) {
    showToast('Something went wrong opening the disable screen');
  }
}

/**
 * Binds event listeners for the disable 2FA modal
 * Handles:
 * - Code input with auto-advance
 * - Paste support for codes
 * - Lost device link → password fallback
 * - Back to code link
 * - Confirm button
 */
function bindDisableMfaModal() {
  const boxes = Array.from(document.querySelectorAll('#disable-mfa-code-group .mfa-code-box'));
  const confirmBtn = document.getElementById('disable-mfa-confirm-btn');
  const errorEl = document.getElementById('disable-mfa-error');
  const lostLink = document.getElementById('disable-mfa-lost-link');
  const backLink = document.getElementById('disable-mfa-back-to-code-link');
  const pwInput = document.getElementById('disable-mfa-password-input');

  // Guard: exit if required elements are missing
  if (!confirmBtn || !errorEl || !boxes.length) return;

  // --- Code box input handling ---
  boxes.forEach((box, i) => {
    // Auto-advance on input
    box.addEventListener('input', () => {
      box.value = box.value.replace(/\D/g, '').slice(0, 1);
      errorEl.hidden = true;
      
      if (box.value && i < boxes.length - 1) {
        boxes[i + 1].focus();
      }
      
      const code = boxes.map(b => b.value).join('');
      confirmBtn.disabled = code.length !== 6;
    });

    // Backspace to previous box
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Backspace' && !box.value && i > 0) {
        boxes[i - 1].focus();
      }
    });

    // Paste support
    box.addEventListener('paste', (e) => {
      e.preventDefault();
      const digits = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6);
      digits.split('').forEach((d, idx) => {
        if (boxes[idx]) boxes[idx].value = d;
      });
      const nextFocus = Math.min(digits.length, boxes.length - 1);
      boxes[nextFocus]?.focus();
      // Trigger input event to update confirm button state
      boxes[0]?.dispatchEvent(new Event('input'));
    });
  });

  // --- Lost device link (switches to password fallback) ---
  lostLink?.addEventListener('click', (e) => {
    e.preventDefault();
    const stepCode = document.getElementById('disable-mfa-step-code');
    const stepPw = document.getElementById('disable-mfa-step-password');
    
    if (stepCode) stepCode.hidden = true;
    if (stepPw) stepPw.hidden = false;
    
    confirmBtn.disabled = true;
    if (pwInput) {
      pwInput.value = '';
      pwInput.focus();
    }
  });

  // --- Back to code link ---
  backLink?.addEventListener('click', (e) => {
    e.preventDefault();
    const stepCode = document.getElementById('disable-mfa-step-code');
    const stepPw = document.getElementById('disable-mfa-step-password');
    
    if (stepCode) stepCode.hidden = false;
    if (stepPw) stepPw.hidden = true;
    
    const code = boxes.map(b => b.value).join('');
    confirmBtn.disabled = code.length !== 6;
  });

  // --- Password input validation ---
  pwInput?.addEventListener('input', () => {
    const pwError = document.getElementById('disable-mfa-password-error');
    if (pwError) pwError.hidden = true;
    confirmBtn.disabled = pwInput.value.length === 0;
  });

  // --- Confirm button ---
  confirmBtn.addEventListener('click', confirmDisableMfa);
}
async function confirmDisableMfa() {
  const passwordStepActive = !document.getElementById('disable-mfa-step-password').hidden;
  if (passwordStepActive) {
    await confirmDisableMfaViaPassword();
  } else {
    await confirmDisableMfaViaCode();
  }
}

/**
 * Disables 2FA using password verification (fallback for trusted devices)
 */
async function confirmDisableMfaViaPassword() {
  const input = document.getElementById('disable-mfa-password-input');
  const errorEl = document.getElementById('disable-mfa-password-error');
  const confirmBtn = document.getElementById('disable-mfa-confirm-btn');
  const password = input?.value || '';
  
  if (!password) return;

  confirmBtn.disabled = true;
  confirmBtn.textContent = 'Verifying…';

  try {
    // Re-authenticate with password
    const { error: reauthError } = await supabase.auth.signInWithPassword({
      email: currentProfile.email,
      password,
    });
    if (reauthError) throw reauthError;

    // Unenroll all TOTP factors
    const { data: factors } = await supabase.auth.mfa.listFactors();
    for (const f of factors?.totp ?? []) {
      await supabase.auth.mfa.unenroll({ factorId: f.id });
    }

    // Update user profile
    const { error: updateError } = await supabase
      .from('users')
      .update({ mfa_enabled: false })
      .eq('id', currentUser.id);
    if (updateError) throw updateError;

    // Clear trusted devices
    await supabase.from('trusted_devices').delete().eq('user_id', currentUser.id);
    localStorage.removeItem(`rekko:trusted_device:${currentUser.id}`);

    // Create notification
    await supabase.from('notifications').insert({
      user_id: currentUser.id,
      type: 'mfa_disabled_lost_device',
      title: 'Two-factor authentication disabled — recovered via trusted device',
      category: 'security',
    });

    // Update UI state
    currentProfile.mfa_enabled = false;
    await renderMfaStatus();
    await setupMFAButton();
    closeAllModals();
    showToast('Two-factor authentication disabled');

  } catch (_) {
    // Show user-friendly error
    if (errorEl) {
      errorEl.textContent = 'Incorrect password. Please try again.';
      errorEl.hidden = false;
    }
    if (input) {
      input.value = '';
      input.focus();
    }
  } finally {
    confirmBtn.disabled = false;
    confirmBtn.textContent = 'Confirm & disable';
  }
}
/**
 * Disables 2FA using TOTP code verification
 * - Verifies the current 6-digit code
 * - Unenrolls the TOTP factor
 * - Updates user profile and clears trusted devices
 */
async function confirmDisableMfaViaCode() {
  const boxes = Array.from(document.querySelectorAll('#disable-mfa-code-group .mfa-code-box'));
  const errorEl = document.getElementById('disable-mfa-error');
  const confirmBtn = document.getElementById('disable-mfa-confirm-btn');
  const code = boxes.map(b => b.value).join('');
  
  if (code.length !== 6) return;

  confirmBtn.disabled = true;
  confirmBtn.textContent = 'Verifying…';

  try {
    // Get the TOTP factor
    const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
    if (listError) throw listError;
    const totpFactor = factors?.totp?.[0];
    if (!totpFactor) throw new Error('No 2FA factor found');

    // Step-up proof: verify current code before removal
    const { data: challenge, error: challengeError } = await supabase.auth.mfa.challenge({ 
      factorId: totpFactor.id 
    });
    if (challengeError) throw challengeError;

    const { error: verifyError } = await supabase.auth.mfa.verify({
      factorId: totpFactor.id,
      challengeId: challenge.id,
      code,
    });
    if (verifyError) throw verifyError;

    // Unenroll the factor
    const { error: unenrollError } = await supabase.auth.mfa.unenroll({ 
      factorId: totpFactor.id 
    });
    if (unenrollError) throw unenrollError;

    // Update user profile
    const { error: updateError } = await supabase
      .from('users')
      .update({ mfa_enabled: false })
      .eq('id', currentUser.id);
    if (updateError) throw updateError;

    // Clear trusted devices
    await supabase.from('trusted_devices').delete().eq('user_id', currentUser.id);
    localStorage.removeItem(`rekko:trusted_device:${currentUser.id}`);

    // Create notification
    await supabase.from('notifications').insert({
      user_id: currentUser.id,
      type: 'mfa_disabled',
      title: 'Two-factor authentication disabled',
      category: 'security',
    });

    // Update UI state
    currentProfile.mfa_enabled = false;
    await renderMfaStatus();
    await setupMFAButton();
    closeAllModals();
    showToast('Two-factor authentication disabled');

  } catch (_) {
    // Show user-friendly error
    if (errorEl) {
      errorEl.textContent = 'Incorrect code. Please try again.';
      errorEl.hidden = false;
    }
    boxes.forEach(b => b.value = '');
    boxes[0]?.focus();
  } finally {
    confirmBtn.disabled = false;
    confirmBtn.textContent = 'Confirm & disable';
  }
}
// Add MFA status check to the init function
// Call this in your existing init() function

/* ── Run ─────────────────────────────────────────────────────── */

init()
