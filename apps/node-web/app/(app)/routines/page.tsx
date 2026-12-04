"use client";

import { RoutinesView } from "@/components/routines";
import { Suspense } from "react";

export default function RoutinesPage() {
  return <Suspense fallback={null}><RoutinesView /></Suspense>;
}
