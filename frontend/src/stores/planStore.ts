import { create } from "zustand";
import { persist } from "zustand/middleware";

interface PlanState {
  planId: number | null;
  setPlanId: (id: number | null) => void;
}

/** Remembers which plan is open, shared by the planner and the dashboard. */
export const usePlanStore = create<PlanState>()(
  persist((set) => ({ planId: null, setPlanId: (planId) => set({ planId }) }), { name: "plan-storage" })
);
