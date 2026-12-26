"use client";

import { Assistant } from "@/components/profile/assistant";
import { YourData } from "@/components/profile/data";
import { Preferences } from "@/components/profile/preferences";
import { SignOutRow, You } from "@/components/profile/you";
import { PageGate } from "@/components/shell/page-gate";
import { Stagger } from "@/components/ui/card";
import { useDataset } from "@/lib/data/hooks";

export default function ProfilePage() {
  return (
    <PageGate>
      <Profile />
    </PageGate>
  );
}

function Profile() {
  // Reachable even when the data can't be loaded (see useGate) — then only what works without it
  const { data } = useDataset();
  return (
    <Stagger>
      <You />
      {data && <Preferences />}
      <Assistant />
      <YourData />
      <SignOutRow />
    </Stagger>
  );
}
