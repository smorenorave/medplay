"use client";
import { useEffect, useState } from "react";
import { todayYMDBogota } from "@/lib/bogotaDate";

/** Refresh memoized calendar filters even when a tab stays open overnight. */
export function useBusinessDate() {
  const [day, setDay] = useState(() => todayYMDBogota());
  useEffect(() => {
    const check = () => setDay(todayYMDBogota());
    const timer = window.setInterval(check, 1000);
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return day;
}
