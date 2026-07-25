/* ============================================================
   REKKO — Shared State & Utilities
   js/pages/settings/shared.js
   ============================================================ */

import { getIndustryName as getIndustryNameFromData, getStateName as getStateNameFromData } from '../../lib/data.js'

// ── State ──────────────────────────────────────────────────────

export let currentUser = null
export let currentProfile = null
export let pendingIdFile = null
export let industries = []
export let states = []

// ── Cache keys ──────────────────────────────────────────────────

const CACHE_KEY_PROFILE = 'rekko:profile'
const CACHE_KEY_USER = 'rekko:user'
const CACHE_KEY_INDUSTRIES = 'rekko:industries'
const CACHE_KEY_STATES = 'rekko:states'

// ── Setters ────────────────────────────────────────────────────

export function setCurrentUser(user) {
  currentUser = user
  if (user) {
    try {
      localStorage.setItem(CACHE_KEY_USER, JSON.stringify(user))
    } catch (_) {}
  }
}

export function setCurrentProfile(profile) {
  currentProfile = profile
  if (profile) {
    try {
      localStorage.setItem(CACHE_KEY_PROFILE, JSON.stringify(profile))
    } catch (_) {}
  }
}

export function setPendingIdFile(file) {
  pendingIdFile = file
}

export function setIndustries(data) {
  industries = data
  if (data && data.length > 0) {
    try {
      localStorage.setItem(CACHE_KEY_INDUSTRIES, JSON.stringify(data))
    } catch (_) {}
  }
}

export function setStates(data) {
  states = data
  if (data && data.length > 0) {
    try {
      localStorage.setItem(CACHE_KEY_STATES, JSON.stringify(data))
    } catch (_) {}
  }
}

// ── Getters ────────────────────────────────────────────────────

export function getCachedProfile() {
  try {
    const cached = localStorage.getItem(CACHE_KEY_PROFILE)
    return cached ? JSON.parse(cached) : null
  } catch (_) {
    return null
  }
}

export function getCachedUser() {
  try {
    const cached = localStorage.getItem(CACHE_KEY_USER)
    return cached ? JSON.parse(cached) : null
  } catch (_) {
    return null
  }
}

export function getCachedIndustries() {
  try {
    const cached = localStorage.getItem(CACHE_KEY_INDUSTRIES)
    return cached ? JSON.parse(cached) : null
  } catch (_) {
    return null
  }
}

export function getCachedStates() {
  try {
    const cached = localStorage.getItem(CACHE_KEY_STATES)
    return cached ? JSON.parse(cached) : null
  } catch (_) {
    return null
  }
}

export function clearCache() {
  try {
    localStorage.removeItem(CACHE_KEY_PROFILE)
    localStorage.removeItem(CACHE_KEY_USER)
    localStorage.removeItem(CACHE_KEY_INDUSTRIES)
    localStorage.removeItem(CACHE_KEY_STATES)
  } catch (_) {}
}

// ── Helpers ────────────────────────────────────────────────────

export function initialsOf(name) {
  if (!name) return '—'
  return name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
}

export function setEl(id, value) {
  const el = document.getElementById(id)
  if (el) el.textContent = value
}

export function showToast(msg) {
  const t = document.getElementById('settings-toast')
  t.textContent = msg
  t.hidden = false
  setTimeout(() => t.hidden = true, 2500)
}

export function renderTopbar() {
  const profile = currentProfile || getCachedProfile()
  if (!profile) return
  
  const initials = initialsOf(profile.full_name)
  setEl('user-avatar', initials)
  setEl('profile-avatar', initials)
  setEl('wallet-balance', profile.wallet_balance_cents ? `$${(profile.wallet_balance_cents / 100).toFixed(2)}` : '$0.00')
}

// ── Lookup helpers ──────────────────────────────────────────────

export function getIndustryName(code) {
  if (!code) return '—'
  return getIndustryNameFromData(code, industries)
}

export function getStateName(code) {
  if (!code) return '—'
  return getStateNameFromData(code, states)
}