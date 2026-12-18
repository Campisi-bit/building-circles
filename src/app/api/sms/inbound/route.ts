import { getDb } from "@/db";
import { appUrl, twilioConfig } from "@/lib/env";
import { handleInbound, validTwilioSignature } from "@/lib/inbound";

const escapeXml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

function twiml(reply: string | null) {
  const body = reply ? `<Response><Message>${escapeXml(reply)}</Message></Response>` : "<Response/>";
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>${body}`, {
    headers: { "Content-Type": "text/xml" },
  });
}

/** Twilio calls this for every text a resident sends to our number. */
export async function POST(request: Request) {
  const form = await request.formData();
  const params: Record<string, string> = {};
  form.forEach((v, k) => {
    params[k] = String(v);
  });

  const cfg = twilioConfig();
  if (cfg) {
    // Only Twilio can call this endpoint once Twilio is configured.
    const url = `${appUrl()}/api/sms/inbound`;
    const sig = request.headers.get("x-twilio-signature") ?? "";
    if (!validTwilioSignature(cfg.authToken, url, params, sig)) {
      return new Response("Invalid signature", { status: 403 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return new Response("SMS is not configured", { status: 503 });
  }

  const from = params.From;
  if (!from) return new Response("Missing From", { status: 400 });
  const reply = await handleInbound(await getDb(), from, params.Body ?? "");
  return twiml(reply);
}
