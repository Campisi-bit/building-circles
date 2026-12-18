/** Public base URL for links in texts, e.g. https://buildingcircles.app */
export function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function twilioConfig() {
  const accountSid = process.env.TWILIO_ACCOUNT_SID;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const from = process.env.TWILIO_FROM_NUMBER;
  const messagingServiceSid = process.env.TWILIO_MESSAGING_SERVICE_SID;
  if (!accountSid || !authToken || (!from && !messagingServiceSid)) return null;
  return { accountSid, authToken, from, messagingServiceSid };
}

/** Phone number (E.164) of the person who gets safety alerts, usually the founder. */
export function safetyContactPhone(): string | null {
  return process.env.SAFETY_ALERT_PHONE || null;
}
