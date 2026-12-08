"use client";
import { useEffect, useRef } from "react";
import { subscribeAccountDeletion, type AccountDeletion } from "@/lib/accountDataChanges";

export function useAccountDataRefresh(refresh: (change: AccountDeletion) => unknown) {
  const ref = useRef(refresh);
  ref.current = refresh;
  useEffect(() => {
    let stopped = false;
    let version = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: AccountDeletion | undefined;
    const run = async (change: AccountDeletion, current: number) => {
      let refreshed = false;
      try { refreshed = await ref.current(change) !== false; } catch { /* Retry below. */ }
      if (stopped || current !== version) return;
      if (refreshed) { pending = undefined; return; }
      timer = setTimeout(() => void run(change, current), 5000);
    };
    const refresh = (change: AccountDeletion) => {
      clearTimeout(timer);
      pending = change;
      void run(change, ++version);
    };
    const onFocus = () => { if (pending) refresh(pending); };
    const unsubscribe = subscribeAccountDeletion(refresh);
    window.addEventListener("focus", onFocus);
    return () => {
      stopped = true;
      clearTimeout(timer);
      unsubscribe();
      window.removeEventListener("focus", onFocus);
    };
  }, []);
}
