/** Código recibido en un enlace. Se recuerda hasta usarlo: por medio puede haber que crear la cuenta. */

const KEY = 'bibis-invitacion'
const PREFIX = '#invitacion='

// Va detrás de # para que no llegue a ningún registro del servidor.
if (window.location.hash.startsWith(PREFIX)) {
  sessionStorage.setItem(KEY, decodeURIComponent(window.location.hash.slice(PREFIX.length)))
  window.history.replaceState(null, '', window.location.pathname + window.location.search)
}

export const pendingInvitation = () => sessionStorage.getItem(KEY) ?? ''
export const forgetInvitation = () => sessionStorage.removeItem(KEY)
export const invitationLink = (code: string) => `${window.location.origin}${window.location.pathname}${PREFIX}${code}`
