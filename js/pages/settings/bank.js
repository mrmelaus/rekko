/* ============================================================
   REKKO — Bank Section
   js/pages/settings/bank.js
   ============================================================ */

import { supabase } from '../../lib/supabase.js'
import { showToast } from './shared.js'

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

let currentFinancial = null
let currentTotalEscrow = 0

/**
 * Renders the bank section
 */
export async function renderBank(profile) {
  if (!profile) return

  const role = profile.role_type || 'both'

  // Fetch financial data
  const { data: financial, error: financialError } = await supabase
    .from('user_financials')
    .select('*')
    .eq('user_id', profile.id)
    .maybeSingle()

  if (financialError) {
    console.error('Error fetching financial data:', financialError)
    return
  }

  currentFinancial = financial || {}

  // Fetch total escrow from offers (only if master or both)
  let totalEscrow = 0
  if (role === 'master' || role === 'both') {
    const { data: offers, error: offersError } = await supabase
      .from('offers')
      .select('escrow_balance')
      .eq('master_user_id', profile.id)

    if (!offersError) {
      totalEscrow = (offers || []).reduce((sum, o) => sum + (o.escrow_balance || 0), 0)
    }
  }
  currentTotalEscrow = totalEscrow

  // Render all sections
  renderBankAccount(currentFinancial, role)
  renderPaymentMethod(currentFinancial, role)
  renderWalletEscrow(currentFinancial, role)
  setSectionVisibility(role)
}

/**
 * Render Bank Account section
 */
function renderBankAccount(financial, role) {
  const bsbDisplay = document.getElementById('bank-bsb-display')
  const accountDisplay = document.getElementById('bank-account-display-value')
  const bankAccountSection = document.getElementById('bank-account-section')
  const editBankBtn = document.getElementById('edit-bank-account-btn')

  if (!bsbDisplay || !accountDisplay) return

  // Show/hide section based on role
  if (bankAccountSection) {
    bankAccountSection.hidden = (role === 'master')
  }

  const hasBankAccount = financial?.bank_bsb && financial?.bank_account_number_last4

  if (hasBankAccount) {
    bsbDisplay.textContent = financial.bank_bsb
    bsbDisplay.classList.remove('bank-empty')
    accountDisplay.textContent = `****${financial.bank_account_number_last4}`
    accountDisplay.classList.remove('bank-empty')
    if (editBankBtn) {
      editBankBtn.textContent = 'Edit'
      editBankBtn.hidden = false
    }
  } else {
    bsbDisplay.textContent = 'No bank account on file'
    bsbDisplay.classList.add('bank-empty')
    accountDisplay.textContent = 'Add your BSB and account number'
    accountDisplay.classList.add('bank-empty')
    if (editBankBtn) {
      editBankBtn.textContent = '+ Add bank account'
      editBankBtn.hidden = false
    }
  }
}

/**
 * Render Payment Method section
 */
function renderPaymentMethod(financial, role) {
  const cardBrandDisplay = document.getElementById('card-brand-display')
  const cardNumberDisplay = document.getElementById('card-number-display')
  const cardExpiryDisplay = document.getElementById('card-expiry-display')
  const paymentMethodSection = document.getElementById('payment-method-section')
  const editPaymentBtn = document.getElementById('edit-payment-method-btn')

  if (!cardBrandDisplay || !cardNumberDisplay || !cardExpiryDisplay) return

  // Show/hide section based on role
  if (paymentMethodSection) {
    paymentMethodSection.hidden = (role === 'referrer')
  }

  const hasCard = financial?.card_last4 && financial?.card_brand

  if (hasCard) {
    const brand = financial.card_brand.charAt(0).toUpperCase() + financial.card_brand.slice(1)
    cardBrandDisplay.textContent = brand
    cardNumberDisplay.textContent = `•••• •••• •••• ${financial.card_last4}`
    cardExpiryDisplay.textContent = `${financial.card_expiry_month || 'MM'}/${financial.card_expiry_year || 'YY'}`
    cardBrandDisplay.classList.remove('bank-empty')
    cardNumberDisplay.classList.remove('bank-empty')
    cardExpiryDisplay.classList.remove('bank-empty')
    if (editPaymentBtn) {
      editPaymentBtn.textContent = 'Edit'
      editPaymentBtn.hidden = false
    }
  } else {
    cardBrandDisplay.textContent = '—'
    cardBrandDisplay.classList.add('bank-empty')
    cardNumberDisplay.textContent = 'No card on file'
    cardNumberDisplay.classList.add('bank-empty')
    cardExpiryDisplay.textContent = '—'
    cardExpiryDisplay.classList.add('bank-empty')
    if (editPaymentBtn) {
      editPaymentBtn.textContent = '+ Add payment method'
      editPaymentBtn.hidden = false
    }
  }
}

/**
 * Render Wallet & Escrow section
 */
function renderWalletEscrow(financial, role) {
  const walletDisplay = document.getElementById('wallet-balance-display')
  const escrowDisplay = document.getElementById('escrow-balance-display')
  const walletSection = document.getElementById('wallet-section')
  const escrowSection = document.getElementById('escrow-section')

  // Wallet balance
  if (walletDisplay) {
    const balance = financial?.wallet_balance_cents || 0
    walletDisplay.textContent = `$${(balance / 100).toFixed(2)}`
  }

  // Escrow balance
  if (escrowDisplay) {
    escrowDisplay.textContent = `$${(currentTotalEscrow / 100).toFixed(2)}`
  }

  // Show/hide based on role
  if (walletSection) {
    walletSection.hidden = (role === 'master')
  }
  if (escrowSection) {
    escrowSection.hidden = (role === 'referrer')
  }
}

/**
 * Set visibility for all sections based on role
 */
function setSectionVisibility(role) {
  const bankAccountSection = document.getElementById('bank-account-section')
  const paymentMethodSection = document.getElementById('payment-method-section')
  const walletSection = document.getElementById('wallet-section')
  const escrowSection = document.getElementById('escrow-section')

  if (bankAccountSection) bankAccountSection.hidden = (role === 'master')
  if (paymentMethodSection) paymentMethodSection.hidden = (role === 'referrer')
  if (walletSection) walletSection.hidden = (role === 'master')
  if (escrowSection) escrowSection.hidden = (role === 'referrer')
}

/**
 * Binds bank section events
 */
export function bindBank(user, profile) {
  if (!user || !profile) return

  // ── Bank Account Edit ──
  const editBankBtn = document.getElementById('edit-bank-account-btn')
  const cancelBankBtn = document.getElementById('cancel-bank-account-btn')
  const saveBankBtn = document.getElementById('save-bank-account-btn')
  const bankDisplay = document.getElementById('bank-account-display')
  const bankEdit = document.getElementById('bank-account-edit')

  if (editBankBtn) {
    editBankBtn.addEventListener('click', () => {
      enterBankEditMode(profile)
    })
  }

  if (cancelBankBtn) {
    cancelBankBtn.addEventListener('click', () => {
      exitBankEditMode()
      showToast('Changes discarded')
    })
  }

  if (saveBankBtn) {
    saveBankBtn.addEventListener('click', async () => {
      await saveBankAccount(user, profile)
    })
  }

  // ── Payment Method Edit ──
  const editPaymentBtn = document.getElementById('edit-payment-method-btn')
  const cancelPaymentBtn = document.getElementById('cancel-payment-method-btn')
  const savePaymentBtn = document.getElementById('save-payment-method-btn')
  const paymentDisplay = document.getElementById('payment-method-display')
  const paymentEdit = document.getElementById('payment-method-edit')

  if (editPaymentBtn) {
    editPaymentBtn.addEventListener('click', () => {
      enterPaymentEditMode()
    })
  }

  if (cancelPaymentBtn) {
    cancelPaymentBtn.addEventListener('click', () => {
      exitPaymentEditMode()
      showToast('Changes discarded')
    })
  }

  if (savePaymentBtn) {
    savePaymentBtn.addEventListener('click', async () => {
      await savePaymentMethod(user, profile)
    })
  }

  // ── BSB Input Lookup ──
  const bsbInput = document.getElementById('edit-bank-bsb')
  if (bsbInput) {
    bsbInput.addEventListener('input', async (e) => {
      const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 6)
      e.target.value = digitsOnly.length > 3
        ? `${digitsOnly.slice(0, 3)}-${digitsOnly.slice(3)}`
        : digitsOnly
      await lookupBsb(e.target.value)
    })
  }

  // ── Withdraw & Top Up buttons ──
  const withdrawBtn = document.getElementById('withdraw-btn')
  if (withdrawBtn) {
    withdrawBtn.addEventListener('click', () => {
      // Check if user has bank account
      if (!currentFinancial?.bank_bsb) {
        showToast('Please add a bank account first')
        return
      }
      // Check if 2FA is enabled
      if (!profile.mfa_enabled) {
        showToast('Please enable 2FA before withdrawing')
        return
      }
      showToast('Withdraw feature coming soon')
    })
  }

  const topupBtn = document.getElementById('topup-escrow-btn')
  if (topupBtn) {
    topupBtn.addEventListener('click', () => {
      // Check if user has credit card
      if (!currentFinancial?.card_last4) {
        showToast('Please add a payment method first')
        return
      }
      showToast('Top up escrow feature coming soon')
    })
  }
}

/**
 * Enter Bank Account edit mode
 */
function enterBankEditMode(profile) {
  const bankDisplay = document.getElementById('bank-account-display')
  const bankEdit = document.getElementById('bank-account-edit')
  const editBankBtn = document.getElementById('edit-bank-account-btn')
  const cancelBankBtn = document.getElementById('cancel-bank-account-btn')
  const saveBankBtn = document.getElementById('save-bank-account-btn')

  if (bankDisplay) bankDisplay.hidden = true
  if (bankEdit) bankEdit.hidden = false
  if (editBankBtn) editBankBtn.hidden = true
  if (cancelBankBtn) cancelBankBtn.hidden = false
  if (saveBankBtn) saveBankBtn.hidden = false

  // Pre-fill existing values
  const bsbInput = document.getElementById('edit-bank-bsb')
  const accountInput = document.getElementById('edit-bank-account')
  if (bsbInput) bsbInput.value = currentFinancial?.bank_bsb || ''
  if (accountInput) accountInput.value = ''

  // Show legal name hint
  const legalNameSpan = document.getElementById('bank-edit-legal-name')
  if (legalNameSpan) {
    legalNameSpan.textContent = profile.legal_name || profile.full_name || 'Not verified'
  }
}

/**
 * Exit Bank Account edit mode
 */
function exitBankEditMode() {
  const bankDisplay = document.getElementById('bank-account-display')
  const bankEdit = document.getElementById('bank-account-edit')
  const editBankBtn = document.getElementById('edit-bank-account-btn')
  const cancelBankBtn = document.getElementById('cancel-bank-account-btn')
  const saveBankBtn = document.getElementById('save-bank-account-btn')

  if (bankDisplay) bankDisplay.hidden = false
  if (bankEdit) bankEdit.hidden = true
  if (editBankBtn) editBankBtn.hidden = false
  if (cancelBankBtn) cancelBankBtn.hidden = true
  if (saveBankBtn) saveBankBtn.hidden = true
}

/**
 * Enter Payment Method edit mode
 */
function enterPaymentEditMode() {
  const paymentDisplay = document.getElementById('payment-method-display')
  const paymentEdit = document.getElementById('payment-method-edit')
  const editPaymentBtn = document.getElementById('edit-payment-method-btn')
  const cancelPaymentBtn = document.getElementById('cancel-payment-method-btn')
  const savePaymentBtn = document.getElementById('save-payment-method-btn')

  if (paymentDisplay) paymentDisplay.hidden = true
  if (paymentEdit) paymentEdit.hidden = false
  if (editPaymentBtn) editPaymentBtn.hidden = true
  if (cancelPaymentBtn) cancelPaymentBtn.hidden = false
  if (savePaymentBtn) savePaymentBtn.hidden = false
}

/**
 * Exit Payment Method edit mode
 */
function exitPaymentEditMode() {
  const paymentDisplay = document.getElementById('payment-method-display')
  const paymentEdit = document.getElementById('payment-method-edit')
  const editPaymentBtn = document.getElementById('edit-payment-method-btn')
  const cancelPaymentBtn = document.getElementById('cancel-payment-method-btn')
  const savePaymentBtn = document.getElementById('save-payment-method-btn')

  if (paymentDisplay) paymentDisplay.hidden = false
  if (paymentEdit) paymentEdit.hidden = true
  if (editPaymentBtn) editPaymentBtn.hidden = false
  if (cancelPaymentBtn) cancelPaymentBtn.hidden = true
  if (savePaymentBtn) savePaymentBtn.hidden = true
}

/**
 * Looks up BSB in the directory
 */
async function lookupBsb(formattedBsb) {
  const hintEl = document.getElementById('edit-bsb-bank-hint')
  const textEl = document.getElementById('edit-bsb-hint-text')
  const iconEl = document.getElementById('edit-bsb-hint-icon')

  if (!hintEl || !textEl) return

  const digitsOnly = formattedBsb.replace(/\D/g, '')
  if (digitsOnly.length < 6) {
    hintEl.hidden = true
    return
  }

  setBsbHintState(hintEl, textEl, iconEl, 'loading', 'Checking…')
  hintEl.hidden = false

  try {
    const { data, error } = await supabase
      .from('bsb_directory')
      .select('bank_code, branch_name, suburb')
      .eq('bsb', formattedBsb)
      .single()

    if (data) {
      const bankName = BANK_NAMES[data.bank_code] ?? data.bank_code
      setBsbHintState(hintEl, textEl, iconEl, 'found', `${bankName} — ${data.suburb}`)
    } else {
      setBsbHintState(hintEl, textEl, iconEl, 'notfound', 'BSB not recognised — please double check')
    }
  } catch (err) {
    hintEl.hidden = true
  }

  function setBsbHintState(hintEl, textEl, iconEl, state, message) {
    textEl.textContent = message
    hintEl.classList.remove('settings-bsb-hint--loading', 'settings-bsb-hint--found', 'settings-bsb-hint--notfound')
    hintEl.classList.add(`settings-bsb-hint--${state}`)

    const icons = {
      loading: '',
      found: '<polyline points="20 6 9 17 4 12"/>',
      notfound: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>',
    }
    if (iconEl) {
      iconEl.innerHTML = icons[state] || ''
      iconEl.style.display = state === 'loading' ? 'none' : 'block'
    }
  }
}

/**
 * Saves the bank account
 */
async function saveBankAccount(user, profile) {
  const bsbInput = document.getElementById('edit-bank-bsb')
  const accountInput = document.getElementById('edit-bank-account')

  const bsb = bsbInput?.value?.trim() || ''
  const account = accountInput?.value?.trim() || ''

  if (!bsb || !account) {
    showToast('Enter your BSB and account number')
    return
  }

  const btn = document.getElementById('save-bank-account-btn')
  if (btn) {
    btn.disabled = true
    btn.textContent = 'Saving…'
  }

  try {
    // Check if user_financials record exists
    const { data: existing, error: checkError } = await supabase
      .from('user_financials')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle()

    let error

    if (existing) {
      // Update existing
      const { error: updateError } = await supabase
        .from('user_financials')
        .update({
          bank_account_name: profile.legal_name || profile.full_name,
          bank_bsb: bsb,
          bank_account_number_last4: account.slice(-4),
          has_bank_account: true,
        })
        .eq('user_id', user.id)
      error = updateError
    } else {
      // Insert new
      const { error: insertError } = await supabase
        .from('user_financials')
        .insert({
          user_id: user.id,
          bank_account_name: profile.legal_name || profile.full_name,
          bank_bsb: bsb,
          bank_account_number_last4: account.slice(-4),
          has_bank_account: true,
          wallet_balance_cents: 0,
        })
      error = insertError
    }

    if (error) throw error

    // Update local financial cache
    currentFinancial.bank_account_name = profile.legal_name || profile.full_name
    currentFinancial.bank_bsb = bsb
    currentFinancial.bank_account_number_last4 = account.slice(-4)
    currentFinancial.has_bank_account = true

    await supabase.from('notifications').insert({
      user_id: user.id,
      type: 'bank_added',
      title: 'Bank account added',
      category: 'account',
    })

    exitBankEditMode()
    await renderBank(profile)
    showToast('Bank account saved')

  } catch (err) {
    showToast(err.message ?? 'Something went wrong')
  } finally {
    if (btn) {
      btn.disabled = false
      btn.textContent = 'Save bank account'
    }
  }
}

/**
 * Saves the payment method (Stripe - placeholder)
 */
async function savePaymentMethod(user, profile) {
  // TODO: Implement Stripe integration
  showToast('Payment method feature coming soon')
}
