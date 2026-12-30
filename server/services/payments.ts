import type { Db } from "../lib/db";

/** What a customer must supply for a manual transfer. Never asks for secrets or key material. */
export type PaymentRequirement = "reference" | "senderNumber" | "proof";
export const PAYMENT_REQUIREMENTS: PaymentRequirement[] = ["reference", "senderNumber", "proof"];
export type PaymentKind = "mfs" | "crypto" | "bank" | "custom";
export const PAYMENT_KINDS: PaymentKind[] = ["mfs", "crypto", "bank", "custom"];
export const PAYMENT_KIND_LABEL: Record<PaymentKind, string> = {
  mfs: "Mobile wallet", crypto: "Cryptocurrency", bank: "Bank transfer", custom: "Other",
};

export interface PaymentMethodRow {
  id: string; code: string; label: string; kind: PaymentKind; instructions: string;
  account_number: string; account_name: string; bank_name: string; network: string;
  requirements: string; position: number; is_active: number; created_at: number; updated_at: number;
}

export interface PublicPaymentMethod {
  id: string; label: string; kind: PaymentKind; instructions: string;
  accountNumber: string; accountName: string; bankName: string; network: string;
  requirements: PaymentRequirement[];
}

export const parseRequirements = (value: string): PaymentRequirement[] => {
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.filter((item): item is PaymentRequirement => PAYMENT_REQUIREMENTS.includes(item as PaymentRequirement)) : [];
  } catch {
    return [];
  }
};

/** Active methods in the order the shop put them, COD excluded because it is configured separately. */
export async function listPaymentMethods(db: Db, options: { activeOnly?: boolean } = {}): Promise<PaymentMethodRow[]> {
  const where = options.activeOnly === false ? "" : "WHERE is_active = 1";
  return db.all<PaymentMethodRow>(
    `SELECT id, code, label, kind, instructions, account_number, account_name, bank_name, network, requirements, position, is_active, created_at, updated_at
     FROM payment_methods ${where} ORDER BY position, label`);
}

export async function findPaymentMethod(db: Db, code: string): Promise<PaymentMethodRow | null> {
  return db.one<PaymentMethodRow>(
    `SELECT id, code, label, kind, instructions, account_number, account_name, bank_name, network, requirements, position, is_active, created_at, updated_at
     FROM payment_methods WHERE code = ?`, code.toLowerCase());
}

/** The public view: no ids that could be used to edit, no secrets, and proof only when allowed. */
export function toPublicMethod(row: PaymentMethodRow, allowProof: boolean): PublicPaymentMethod {
  const requirements = parseRequirements(row.requirements).filter((item) => item !== "proof" || allowProof);
  return {
    id: row.code, label: row.label, kind: row.kind, instructions: row.instructions,
    accountNumber: row.account_number, accountName: row.account_name, bankName: row.bank_name, network: row.network,
    requirements,
  };
}
