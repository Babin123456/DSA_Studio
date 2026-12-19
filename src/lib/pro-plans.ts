export const proPlanIds = ["monthly", "yearly"] as const;
export type ProPlanId = (typeof proPlanIds)[number];

export const proPlans = {
  monthly: {
    name: "Pro Monthly",
    amountPaise: 4_900,
    markedPaise: 9_900,
    unit: "month",
    cycles: 12,
  },
  yearly: { name: "Pro Yearly", amountPaise: 39_900, markedPaise: 99_900, unit: "year", cycles: 5 },
} as const;
