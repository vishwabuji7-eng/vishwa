// Shared input rules, used by the auth, address and order controllers.
// The website (Frontend/script.js) checks the same rules before sending a form.

module.exports = {
    EMAIL_PATTERN: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    PHONE_PATTERN: /^[6-9]\d{9}$/,       // 10-digit Indian mobile number
    PINCODE_PATTERN: /^[1-9]\d{5}$/,     // 6-digit Indian PIN code
    UPI_REF_PATTERN: /^\d{12}$/          // UPI transaction ID (UTR) shown in GPay, PhonePe, Paytm
};
