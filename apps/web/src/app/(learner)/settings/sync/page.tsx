"use client";

import { SYNC_TEXT, syncProblem } from "@lingos/core";
import SyncScreen from "@/components/SyncScreen";
import { canSync } from "@/lib/sync";
import { SYNC_HERE } from "@/lib/sync-here";

export default function Sync() {
  return (
    <>
      <h1>{SYNC_TEXT.title}</h1>
      {!SYNC_HERE ? <p className="notice">{SYNC_TEXT.notHere}</p> : !canSync() ? <p className="notice">{syncProblem("no_crypto")}</p> : <SyncScreen />}
    </>
  );
}
