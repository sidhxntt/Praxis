export interface Order {
  id: number;
  title: string;
  price: string;
  status: string;
}

const base = import.meta.env.VITE_API_URL ?? "";
const headers = () => ({ "content-type": "application/json", authorization: `Bearer ${localStorage.getItem("token") ?? ""}` });

export async function logIn(email: string): Promise<void> {
  const response = await fetch(`${base}/api/login`, { method: "POST", headers: headers(), body: JSON.stringify({ email }) });
  if (!response.ok) throw new Error("unknown user");
  localStorage.setItem("token", ((await response.json()) as { token: string }).token);
}

export async function listOrders(): Promise<Order[]> {
  const response = await fetch(`${base}/api/orders`, { headers: headers() });
  return response.ok ? ((await response.json()) as { orders: Order[] }).orders : [];
}

export async function closeOrder(id: number): Promise<void> {
  await fetch(`${base}/api/orders/${id}/close`, { method: "POST", headers: headers() });
}
