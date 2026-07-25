/* ============================================================
   REKKO — Billing Section
   js/pages/settings/billing.js
   ============================================================ */

import { supabase } from '../../lib/supabase.js'
import { openModal, closeAllModals } from './modals.js'
import { fetchSubscriptionTiers, getCachedSubscriptionTiers } from '../../lib/data.js'
import { showToast } from './shared.js'

// ── State ──────────────────────────────────────────────────────

let subscriptionTiers = []

// ── Fetch Tiers ──────────────────────────────────────────────────

export async function loadSubscriptionTiers() {
  try {
    const tiers = await fetchSubscriptionTiers()
    if (tiers && tiers.length > 0) {
      subscriptionTiers = tiers
    } else {
      const cached = getCachedSubscriptionTiers()
      if (cached && cached.length > 0) {
        subscriptionTiers = cached
      }
    }
  } catch (_) {
    subscriptionTiers = []
  }
  return subscriptionTiers
}

// ── Get Tier Config ─────────────────────────────────────────────

function getTierConfig(tierCode) {
  // Try from memory first
  let tiers = subscriptionTiers
  
  // If memory is empty, try localStorage
  if (!tiers || tiers.length === 0) {
    const cached = localStorage.getItem('rekko:subscription_tiers')
    if (cached) {
      try {
        tiers = JSON.parse(cached)
      } catch (_) {}
    }
  }
  
  const tier = tiers?.find(t => t.tier_code === tierCode)
  if (!tier) {
    // Try to find free tier as fallback
    const freeTier = tiers?.find(t => t.tier_code === 'free')
    return freeTier || {}
  }
  return tier
}

function getTierFeatures(tierCode) {
  const tier = getTierConfig(tierCode)
  return tier.features || []
}

function getMaxOffers(tierCode) {
  const tier = getTierConfig(tierCode)
  return tier.max_offers || 1
}

function getTierPrice(tierCode) {
  // Try from memory first
  let tiers = subscriptionTiers
  
  // If memory is empty, try localStorage
  if (!tiers || tiers.length === 0) {
    const cached = localStorage.getItem('rekko:subscription_tiers')
    if (cached) {
      try {
        tiers = JSON.parse(cached)
      } catch (_) {}
    }
  }
  
  const tier = tiers?.find(t => t.tier_code === tierCode)
  if (!tier) {
    return '$0/month'
  }
  
  const cents = tier.monthly_price_cents
  // Check if cents is a number and greater than 0
  if (cents && cents > 0) {
    return `$${(cents / 100).toFixed(2)}/month`
  }
  return '$0/month'
}

function getTierLabel(tierCode) {
  const tier = getTierConfig(tierCode)
  return tier.tier_name || tierCode.charAt(0).toUpperCase() + tierCode.slice(1)
}

// ── Main Render Function ────────────────────────────────────────

/**
 * Renders the billing section
 */
export function renderBilling(profile) {
  if (!profile) {
    console.warn('No profile provided to renderBilling')
    return
  }

  const tier = profile.subscription_tier || 'free'
  const maxOffers = getMaxOffers(tier)
  const price = getTierPrice(tier)
  const label = getTierLabel(tier)
  const features = getTierFeatures(tier)

  // ── Plan card ──
  const tierBadge = document.getElementById('billing-tier-badge')
  const priceDisplay = document.getElementById('billing-price')
  const statusDisplay = document.getElementById('billing-status')

  if (tierBadge) {
    tierBadge.textContent = label || tier
    tierBadge.className = `billing-plan-card__tier ${tier}`
  }
  if (priceDisplay) priceDisplay.textContent = price
  if (statusDisplay) statusDisplay.textContent = 'Current plan'

  // ── Features ──
  if (features && features.length > 0) {
    renderFeatures(features)
  } else {
    const container = document.getElementById('billing-features')
    if (container) {
      container.innerHTML = `<div class="billing-feature billing-feature--disabled">
        <span>No features loaded</span>
      </div>`
    }
  }

  // ── Payment method ──
  renderPaymentMethod(profile)

  // ── Next billing date ──
  renderNextBilling(profile)

  // ── Usage ──
  renderUsage(profile, maxOffers)

  // ── Top buttons ──
  const topBtn = document.getElementById('billing-top-btn')
  const compareBtn = document.getElementById('compare-plans-btn')

  // Compare plans button - always visible
  if (compareBtn) {
    compareBtn.hidden = false
  }

  // Top button - changes based on tier
  if (topBtn) {
    if (tier === 'free') {
      topBtn.textContent = 'Upgrade'
      topBtn.className = 'btn btn-primary btn-sm'
      topBtn.hidden = false
    } else {
      topBtn.textContent = 'Manage'
      topBtn.className = 'btn btn-ghost btn-sm'
      topBtn.hidden = false
    }
  }
}

// ── Render Features ─────────────────────────────────────────────

function renderFeatures(features) {
  const container = document.getElementById('billing-features')
  if (!container) return

  container.innerHTML = features.map(feature => `
    <div class="billing-feature ${feature.enabled ? 'billing-feature--enabled' : 'billing-feature--disabled'}">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        ${feature.enabled 
          ? '<polyline points="20 6 9 17 4 12"/>'
          : '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>'
        }
      </svg>
      <span>${feature.label}</span>
    </div>
  `).join('')
}

// ── Render Payment Method ──────────────────────────────────────

function renderPaymentMethod(profile) {
  const container = document.getElementById('billing-payment-method')
  const cardDisplay = document.getElementById('billing-card-display')
  if (!container || !cardDisplay) return

  if (profile.card_last4 && profile.card_brand) {
    const brand = profile.card_brand.charAt(0).toUpperCase() + profile.card_brand.slice(1)
    cardDisplay.textContent = `${brand} •••• ${profile.card_last4}`
    container.hidden = false
  } else {
    container.hidden = true
  }
}

// ── Render Next Billing Date ──────────────────────────────────

function renderNextBilling(profile) {
  const container = document.getElementById('billing-next-billing')
  const dateDisplay = document.getElementById('billing-next-date')
  if (!container || !dateDisplay) return

  const tier = profile.subscription_tier || 'free'
  if (tier === 'free') {
    container.hidden = true
    return
  }

  dateDisplay.textContent = '15 July 2026'
  container.hidden = false
}

// ── Render Usage ────────────────────────────────────────────────

function renderUsage(profile, maxOffers) {
  const countDisplay = document.getElementById('billing-usage-count')
  const barFill = document.getElementById('billing-usage-bar')
  const hintDisplay = document.getElementById('billing-usage-hint')
  if (!countDisplay || !barFill) return

  // Count active offers
  const activeOffers = 1 // Placeholder
  const total = maxOffers === Infinity ? 1 : maxOffers
  const percentage = maxOffers === Infinity ? 100 : Math.min((activeOffers / total) * 100, 100)

  countDisplay.textContent = `${activeOffers} / ${maxOffers === Infinity ? '∞' : total} offers used`

  barFill.style.width = `${percentage}%`
  barFill.className = 'billing-usage__bar-fill'

  if (percentage >= 90) {
    barFill.classList.add('billing-usage__bar-fill--critical')
  } else if (percentage >= 70) {
    barFill.classList.add('billing-usage__bar-fill--warning')
  } else {
    barFill.classList.add('billing-usage__bar-fill--good')
  }

  // Update hint
  if (hintDisplay) {
    const tier = profile.subscription_tier || 'free'
    let hintHTML = ''

    if (tier === 'free' && activeOffers >= 1) {
      hintHTML = `
        <span class="hint-icon">⚠️</span>
        <span class="hint-text">You've used your free offer. Upgrade to create more offers.</span>
      `
      hintDisplay.className = 'billing-usage__hint'
    } else if (tier === 'free') {
      hintHTML = `
        <span class="hint-icon">💡</span>
        <span class="hint-text">You have 1 free offer available. Upgrade for unlimited offers.</span>
      `
      hintDisplay.className = 'billing-usage__hint billing-usage__hint--info'
    } else if (percentage >= 90) {
      hintHTML = `
        <span class="hint-icon">⚠️</span>
        <span class="hint-text">You're approaching your offer limit. Consider upgrading.</span>
      `
      hintDisplay.className = 'billing-usage__hint'
    } else {
      hintHTML = `
        <span class="hint-icon">✅</span>
        <span class="hint-text">You have offers available. Create more to grow your network.</span>
      `
      hintDisplay.className = 'billing-usage__hint billing-usage__hint--info'
    }

    hintDisplay.innerHTML = hintHTML
  }
}

// ── Bind Events ──────────────────────────────────────────────────

/**
 * Binds billing section events
 */
export function bindBilling(user, profile) {
  if (!user || !profile) return

  // ── Compare plans button ──
  const compareBtn = document.getElementById('compare-plans-btn')
  if (compareBtn) {
    compareBtn.addEventListener('click', () => {
      openComparePlans(profile)
    })
  }

  // ── Top button (Upgrade/Manage) ──
  const topBtn = document.getElementById('billing-top-btn')
  if (topBtn) {
    topBtn.addEventListener('click', () => {
      const tier = profile.subscription_tier || 'free'
      if (tier === 'free') {
        openComparePlans(profile)
      } else {
        manageSubscription(user, profile)
      }
    })
  }
}
// ── Compare Plans Modal ─────────────────────────────────────────

export function openComparePlans(profile) {
  const currentTier = profile.subscription_tier || 'free'
  const currentTierName = subscriptionTiers.find(t => t.tier_code === currentTier)?.tier_name || 'Free'

  if (subscriptionTiers.length === 0) {
    showToast('Unable to load plan information. Please try again.')
    return
  }

  // Define feature keys and their display labels
  const FEATURE_KEYS = [
    'offers',
    'qr',
    'analytics',
    'csv_export',
    'sub_referrers',
    'pinning',
    'custom_window',
    'pro_badge',
    'priority_support'
  ]

  const FEATURE_LABELS = {
    'offers': 'Active offers',
    'qr': 'QR code',
    'analytics': 'Analytics',
    'csv_export': 'CSV export',
    'sub_referrers': 'Sub-referrer network',
    'pinning': 'Pinned in state search',
    'custom_window': 'Custom conversion window',
    'pro_badge': 'Pro badge',
    'priority_support': 'Priority support'
  }

  // Build comparison table
  let tableHTML = `
    <p style="font-size: var(--text-base); font-weight: var(--font-normal); color: var(--color-teal-600); margin-bottom: var(--space-4); padding: var(--space-2) var(--space-3); background: var(--color-teal-50); border-radius: var(--radius-md); border: 0.3px solid var(--color-teal-200);">
  Your current plan: <strong>${currentTierName}</strong>
    </p>
    <table>
      <thead>
        <tr>
          <th></th>
          ${subscriptionTiers.map(t => {
            const isCurrent = t.tier_code === currentTier
            return `
              <th class="${isCurrent ? 'compare-current-col' : ''}">
                <div class="compare-plan-name ${t.tier_code}">${t.tier_name}</div>
                ${t.tier_code === 'pro' && !isCurrent ? '<div class="compare-plan-badge popular">⭐ Popular</div>' : ''}
                <div class="compare-price">${t.monthly_price_cents === 0 ? '$0/mo' : `$${(t.monthly_price_cents / 100).toFixed(2)}/mo`}</div>
                
              </th>
            `
          }).join('')}
        </tr>
      </thead>
      <tbody>
        ${FEATURE_KEYS.map(key => {
          const label = FEATURE_LABELS[key] || key
          return `
            <tr>
              <td>${label}</td>
              ${subscriptionTiers.map(t => {
                const features = t.features || []
                const feature = features.find(f => f.key === key)
                const enabled = feature?.enabled || false
                const isCurrent = t.tier_code === currentTier
                let displayValue = enabled ? '●' : '○'
                if (key === 'offers') {
                  displayValue = t.max_offers === null ? 'Unlimited' : String(t.max_offers)
                }
                return `
                  <td class="${enabled ? 'compare-feature--enabled' : 'compare-feature--disabled'} ${isCurrent ? 'compare-current-cell' : ''}">
                    ${displayValue}
                  </td>
                `
              }).join('')}
            </tr>
          `
        }).join('')}
        <tr>
          <td></td>
          ${subscriptionTiers.map(t => {
            const isCurrent = t.tier_code === currentTier
            return `
              <td class="compare-action ${isCurrent ? 'compare-current-cell' : ''}">
                ${isCurrent
                  ? '<span class="btn-current">Current</span>'
                  : `<button class="btn btn-${t.tier_code === 'free' ? 'ghost' : 'primary'} btn-sm" data-upgrade="${t.tier_code}">${t.tier_code === 'free' ? 'Downgrade' : 'Upgrade'}</button>`
                }
              </td>
            `
          }).join('')}
        </tr>
      </tbody>
    </table>
  `

  const container = document.getElementById('compare-table')
  if (container) {
    container.innerHTML = tableHTML
  }

  // Bind upgrade/downgrade buttons
  container?.querySelectorAll('[data-upgrade]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetTier = btn.dataset.upgrade
      handleUpgrade(profile, targetTier)
    })
  })

  openModal('modal-compare-plans')
}
// ── Helper: Get all unique feature labels ──────────────────────

function getAllFeatureLabels() {
  const allFeatures = new Set()
  subscriptionTiers.forEach(tier => {
    const features = tier.features || []
    features.forEach(f => allFeatures.add(f.label))
  })
  return Array.from(allFeatures)
}

// ── Subscription Actions ────────────────────────────────────────

/**
 * Handle upgrade/downgrade
 */
async function handleUpgrade(profile, targetTier) {
  const currentTier = profile.subscription_tier || 'free'

  if (targetTier === currentTier) {
    closeAllModals()
    return
  }

  // If upgrading to paid tier, redirect to Stripe Checkout
  if (targetTier === 'lite' || targetTier === 'pro') {
    closeAllModals()
    showToast('💳 Redirecting to checkout...')
    // TODO: Integrate Stripe Checkout
    // window.location.href = await createCheckoutSession(targetTier)
    return
  }

  // If downgrading to free, confirm
  if (targetTier === 'free') {
    const confirmed = confirm('Are you sure you want to downgrade to Free tier? You will lose access to premium features at the end of your billing period.')
    if (confirmed) {
      closeAllModals()
      showToast('Downgrade processed. You will be on Free tier at the end of your billing period.')
      // TODO: Call Stripe to cancel subscription
    }
    return
  }

  closeAllModals()
}

/**
 * Manage subscription (Stripe Customer Portal)
 */
async function manageSubscription(user, profile) {
  const tier = profile.subscription_tier || 'free'

  if (tier === 'free') {
    showToast('You are on the Free plan. Upgrade to manage subscription.')
    return
  }

  try {
    // Get Stripe portal URL from your edge function
    const { data, error } = await supabase.functions.invoke('stripe-create-portal-session', {
      body: { userId: user.id }
    })
    
    if (error) throw error
    if (data?.url) {
      window.location.href = data.url
    } else {
      showToast('Unable to open billing portal. Please try again.')
    }
  } catch (error) {
    console.error('Stripe portal error:', error)
    showToast('Unable to open billing portal. Please try again.')
  }
}

