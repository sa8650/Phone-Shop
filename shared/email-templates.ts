/**
 * Every email this site sends. Staff can change the subject, heading and closing line of the
 * unlocked ones in Site Settings, Email. The sign-in and order emails themselves always go out:
 * an account cannot be created or an order confirmed without them.
 */
export const EMAIL_TEMPLATES = {
  verifyEmail: { label: "Verification code", when: "When an account is created or an email is confirmed.", locked: true },
  resetPassword: { label: "Password reset code", when: "When someone asks for a new password.", locked: true },
  passwordChanged: { label: "Password changed", when: "After a password is changed.", locked: true },
  test: { label: "Test email", when: "Sent from Site Settings to check the connection.", locked: true },
  welcome: { label: "Welcome", when: "After an email address is confirmed.", locked: false },
  orderPlaced: { label: "Order received (customer)", when: "When a customer places an order.", locked: false },
  orderUpdate: { label: "Order update (customer)", when: "When the status of an order changes.", locked: false },
  paymentVerified: { label: "Payment confirmed (customer)", when: "When our team verifies an advance payment.", locked: false },
  paymentRejected: { label: "Payment needs attention (customer)", when: "When an advance payment cannot be matched.", locked: false },
  orderCancelled: { label: "Order cancelled (customer)", when: "When an order is cancelled.", locked: false },
  newOrder: { label: "New order (shop)", when: "When an order arrives, so staff can act on it.", locked: false },
  returnUpdate: { label: "Return update (customer)", when: "When a return request is approved, rejected or refunded.", locked: false },
  contactReceived: { label: "Message received (customer)", when: "When the contact form is used.", locked: false },
  contactReply: { label: "Reply from the shop (customer)", when: "When staff answer a message.", locked: false },
  lowStock: { label: "Low stock alert (shop)", when: "When a variant falls to its low-stock threshold.", locked: false },
} as const;

export type EmailTemplateKey = keyof typeof EMAIL_TEMPLATES;
export const EMAIL_TEMPLATE_KEYS = Object.keys(EMAIL_TEMPLATES) as EmailTemplateKey[];
export const LOCKED_TEMPLATES: EmailTemplateKey[] = EMAIL_TEMPLATE_KEYS.filter((k) => EMAIL_TEMPLATES[k].locked);

/** The only placeholder allowed in edited text. It is replaced with the shop name when the email is sent. */
export const EMAIL_PLACEHOLDER = "{{siteName}}";
