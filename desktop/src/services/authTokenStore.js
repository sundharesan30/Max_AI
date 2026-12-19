let accessToken = ''

function desktopApi() {
  return globalThis.window?.mymateDesktop
}

export async function restoreAccessToken() {
  accessToken = await desktopApi()?.getAccessToken?.() || sessionStorage.getItem('mymate_access_token') || ''
  return accessToken
}

export function getAccessToken() {
  return accessToken
}

export async function saveAccessToken(token) {
  accessToken = token
  if (desktopApi()?.setAccessToken) await desktopApi().setAccessToken(token)
  else sessionStorage.setItem('mymate_access_token', token)
}

export async function clearAccessToken() {
  accessToken = ''
  sessionStorage.removeItem('mymate_access_token')
  await desktopApi()?.clearAccessToken?.()
}
