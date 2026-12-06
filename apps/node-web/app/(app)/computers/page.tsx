"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ContentSkeleton } from "@/components/motion/skeletons";

/** Computers live in Settings. */
export default function ComputersPage() {
  const router = useRouter();
  useEffect(() => router.replace("/settings#computers"), [router]);
  return <ContentSkeleton />;
}
