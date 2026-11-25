const CONSENT_KEY = 'auth_policy_agreed'

export function hasPrivacyConsent() {
  try {
    if (uni.getStorageSync(CONSENT_KEY) === true) return true
  } catch (e) {}

  try {
    if (typeof plus !== 'undefined' && plus.runtime && typeof plus.runtime.isAgreePrivacy === 'function') {
      const agreed = !!plus.runtime.isAgreePrivacy()
      if (agreed) uni.setStorageSync(CONSENT_KEY, true)
      return agreed
    }
  } catch (e) {}
  return false
}

export function syncPrivacyConsent() {
  return hasPrivacyConsent()
}

export function acceptPrivacyConsent() {
  try {
    if (typeof plus !== 'undefined' && plus.runtime && typeof plus.runtime.agreePrivacy === 'function') {
      plus.runtime.agreePrivacy()
    }
  } catch (e) {}
  try {
    uni.setStorageSync(CONSENT_KEY, true)
  } catch (e) {}
}
