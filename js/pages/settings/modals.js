/* ============================================================
   REKKO — Modal Management
   js/pages/settings/modals.js
   ============================================================ */

/**
 * Opens a modal by ID
 * - Closes any other open modals
 * - Resets 2FA modal to QR step if applicable
 * - Forces visibility with full viewport positioning
 * - Prevents body scroll
 */
export function openModal(id) {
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
export function closeAllModals() {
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

/**
 * Binds modal event listeners
 * - Click backdrop to close
 * - Click close button to close
 * - Escape key to close
 */
export function bindModals() {
  document.querySelectorAll('.modal-backdrop').forEach(b => {
    b.addEventListener('click', e => { 
      if (e.target === b) {
        closeAllModals();
      }
    });
  });
  
  document.querySelectorAll('[data-modal-close]').forEach(b => {
    b.addEventListener('click', () => {
      closeAllModals();
    });
  });
  
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      closeAllModals();
    }
  });
}