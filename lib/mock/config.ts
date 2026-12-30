export const MOCK_SESSION_COOKIE = "wedding_dash_mock_user";

export function isMockMode(): boolean {
  const value = (process.env.NEXT_PUBLIC_MOCK_MODE ?? "").trim().toLowerCase();
  return value === "true" || value === "1" || value === "yes";
}

export const MOCK_USER_IDS = {
  superadmin: "00000000-0000-4000-8000-000000000001",
  clientAnesu: "00000000-0000-4000-8000-000000000002",
  clientTariro: "00000000-0000-4000-8000-000000000003",
  clientUnassigned: "00000000-0000-4000-8000-000000000004",
} as const;

export const MOCK_DEMO_ACCOUNTS = [
  {
    id: MOCK_USER_IDS.superadmin,
    email: "admin@sophiaweddings.test",
    fullName: "Sophia Admin",
    role: "superadmin" as const,
    description: "Full access to all connected sites, health checks, and clients",
  },
  {
    id: MOCK_USER_IDS.clientAnesu,
    email: "anesu@couple.test",
    fullName: "Anesu & Ntando",
    role: "client" as const,
    description: "Client workspace for Anesu & Ntando (12 guests, 2 unmatched RSVPs)",
  },
  {
    id: MOCK_USER_IDS.clientTariro,
    email: "tariro@couple.test",
    fullName: "Tariro & Kuda",
    role: "client" as const,
    description: "Client workspace for Tariro & Kuda (5 guests, degraded health)",
  },
  {
    id: MOCK_USER_IDS.clientUnassigned,
    email: "newclient@couple.test",
    fullName: "New Client",
    role: "client" as const,
    description: "Active account with no wedding site assigned yet",
  },
] as const;
