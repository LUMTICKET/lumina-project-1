import { simulatePayment as apiSimulatePayment, type PaymentMethod } from "../lib/api";
import { getToken } from "./auth";

export type { PaymentMethod };

export async function simulatePayment(
  businessProfileId: number,
  amount: number,
  currency: string,
  method: PaymentMethod,
) {
  const token = await getToken();
  if (!token) throw new Error("Please log in again before making payment.");

  const payment = await apiSimulatePayment(token, businessProfileId, amount, currency, method);
  return payment as { id: number | string };
}
