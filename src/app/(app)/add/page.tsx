"use client";

import { FollowLink } from "@/components/shell/entry-link";
import { PageGate } from "@/components/shell/page-gate";

/** Where links that open the ticket point (entry-link.ts): it opens over the dashboard. */
export default function AddPage() {
  return (
    <PageGate>
      <FollowLink />
    </PageGate>
  );
}
