export type SignupFields = { fullName: string; tallyTag: string; phoneNumber: string; email: string; password: string; confirmPassword: string };
export type SignupField = keyof SignupFields;
export const SIGNUP_HINTS: Record<SignupField, string> = {
  fullName: "Enter your full name.",
  tallyTag: "6–30 characters: letters, numbers, periods or underscores.",
  phoneNumber: "Use your local number or include the country code, for example +234.",
  email: "Use a complete email address, such as you@example.com.",
  password: "Use at least 6 characters.",
  confirmPassword: "Enter the same password again.",
};

// Local format checks use the existing signup limits. Availability and any
// additional server policy remain authoritative at registration; no probe or
// early account creation is performed while the person types.
export function signupFieldErrors(fields: SignupFields): Partial<Record<SignupField, string>> {
  const errors: Partial<Record<SignupField, string>> = {};
  if (!fields.fullName.trim()) errors.fullName = "Enter your full name.";
  const tag = fields.tallyTag.trim().replace(/^@+/, "").toLowerCase();
  if (tag.length < 6 || tag.length > 30 || !/^[a-z0-9_.]+$/.test(tag)) errors.tallyTag = SIGNUP_HINTS.tallyTag;
  const phone = fields.phoneNumber.trim();
  const digits = phone.replace(/[\s()-]/g, "");
  if (!/^\+?\d{7,15}$/.test(digits)) errors.phoneNumber = "Enter a valid phone number with 7–15 digits; + is allowed only at the start.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.trim())) errors.email = SIGNUP_HINTS.email;
  if (fields.password.length < 6) errors.password = SIGNUP_HINTS.password;
  if (!fields.confirmPassword || fields.confirmPassword !== fields.password) errors.confirmPassword = "Passwords must match.";
  return errors;
}
