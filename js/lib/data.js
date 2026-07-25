/* ============================================================
   REKKO — Shared Data Module
   js/lib/data.js
   All pages use this to fetch industries and states
   ============================================================ */

import { supabase } from './supabase.js'

const CACHE_KEY_INDUSTRIES = 'rekko:industries'
const CACHE_KEY_STATES = 'rekko:states'
const CACHE_KEY_TIERS = 'rekko:subscription_tiers'

/**
 * Fetch industries from cache or Supabase
 * Returns array of industry objects with { id, code, name, sort_order }
 */
export async function fetchIndustries() {
  // Check cache first
  const cached = localStorage.getItem(CACHE_KEY_INDUSTRIES)
  if (cached) {
    try {
      return JSON.parse(cached)
    } catch (_) {}
  }

  // Fetch from Supabase
  try {
    const { data, error } = await supabase
      .from('industries')
      .select('*')
      .order('sort_order')
    
    if (!error && data && data.length > 0) {
      localStorage.setItem(CACHE_KEY_INDUSTRIES, JSON.stringify(data))
      return data
    }
  } catch (_) {}

  return []
}

/**
 * Fetch states from cache or Supabase
 * Returns array of state objects with { id, code, name, sort_order }
 */
export async function fetchStates() {
  // Check cache first
  const cached = localStorage.getItem(CACHE_KEY_STATES)
  if (cached) {
    try {
      return JSON.parse(cached)
    } catch (_) {}
  }

  // Fetch from Supabase
  try {
    const { data, error } = await supabase
      .from('states')
      .select('*')
      .order('sort_order')
    
    if (!error && data && data.length > 0) {
      localStorage.setItem(CACHE_KEY_STATES, JSON.stringify(data))
      return data
    }
  } catch (_) {}

  return []
}

/**
 * Fetch both industries and states in parallel
 * Returns { industries, states }
 */
export async function fetchLookupData() {
  const [industries, states] = await Promise.all([
    fetchIndustries(),
    fetchStates()
  ])
  return { industries, states }
}

/**
 * Get industry name from code
 * Uses cache or falls back to code if not found
 */
export function getIndustryName(code, industriesData) {
  if (!code) return '—'
  const list = industriesData || []
  const found = list.find(i => i.code === code)
  return found ? found.name : code
}

/**
 * Get state name from code
 * Uses cache or falls back to code if not found
 */
export function getStateName(code, statesData) {
  if (!code) return '—'
  const list = statesData || []
  const found = list.find(s => s.code === code)
  return found ? found.name : code
}

/**
 * Populate a select element with industry options
 */
export function populateIndustrySelect(selectElement, selectedValue) {
  if (!selectElement) return
  
  const industries = JSON.parse(localStorage.getItem(CACHE_KEY_INDUSTRIES) || '[]')
  selectElement.innerHTML = '<option value="">Select your industry</option>'
  industries.forEach(item => {
    const option = document.createElement('option')
    option.value = item.code
    option.textContent = item.name
    if (item.code === selectedValue) {
      option.selected = true
    }
    selectElement.appendChild(option)
  })
}

/**
 * Populate a select element with state options
 */
export function populateStateSelect(selectElement, selectedValue) {
  if (!selectElement) return
  
  const states = JSON.parse(localStorage.getItem(CACHE_KEY_STATES) || '[]')
  selectElement.innerHTML = '<option value="">Select your state</option>'
  states.forEach(item => {
    const option = document.createElement('option')
    option.value = item.code
    option.textContent = item.name
    if (item.code === selectedValue) {
      option.selected = true
    }
    selectElement.appendChild(option)
  })
}


// ── Subscription tiers ──────────────────────────────────────────

export async function fetchSubscriptionTiers() {
  // Check cache first
  const cached = localStorage.getItem(CACHE_KEY_TIERS)
  if (cached) {
    try {
      const parsed = JSON.parse(cached)
      if (parsed && parsed.length > 0) {
        return parsed
      }
    } catch (_) {}
  }

  // Fetch from Supabase
  try {
    const { data, error } = await supabase
      .from('subscription_tiers')
      .select('*')
      .order('sort_order')
    
    if (error) return []
    
    if (data && data.length > 0) {
      localStorage.setItem(CACHE_KEY_TIERS, JSON.stringify(data))
      return data
    }
    
    return []
  } catch (_) {
    return []
  }
}

export function getCachedSubscriptionTiers() {
  try {
    const cached = localStorage.getItem(CACHE_KEY_TIERS)
    return cached ? JSON.parse(cached) : null
  } catch (_) {
    return null
  }
}