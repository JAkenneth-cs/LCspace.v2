// Shared registration-in-progress signal so Navigation stays on the Auth stack
// while a new student account is being created, checked, and signed out.
let registering = false
const listeners = new Set()

export function setRegistrationInProgress(active) {
  registering = !!active
  listeners.forEach(fn => fn(registering))
}

export function isRegistrationInProgress() {
  return registering
}

export function subscribeRegistrationInProgress(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
