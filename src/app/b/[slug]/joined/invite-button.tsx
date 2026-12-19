"use client";

import { useState } from "react";

/** Share the invite link with the phone's share sheet, or copy it. */
export function InviteButton({ url, text }: { url: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (navigator.share) {
          try {
            await navigator.share({ text, url });
            return;
          } catch {
            // Closed the share sheet: fall through to copying.
          }
        }
        await navigator.clipboard.writeText(`${text} ${url}`);
        setCopied(true);
      }}
      className="w-full rounded-xl bg-accent px-6 py-4 text-lg font-semibold text-white"
    >
      {copied ? "Link copied" : "Invite a neighbor"}
    </button>
  );
}
