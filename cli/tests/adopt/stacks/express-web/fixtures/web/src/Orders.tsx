import { useEffect, useState } from "react";
import { closeOrder, listOrders, type Order } from "./api";

export function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  useEffect(() => {
    void listOrders().then(setOrders);
  }, []);
  return (
    <main>
      <h1>Your orders</h1>
      <ul>
        {orders.map((order) => (
          <li key={order.id}>
            {order.title}, {order.price}
            {order.status === "open" && <button onClick={() => void closeOrder(order.id)}>Close</button>}
          </li>
        ))}
      </ul>
    </main>
  );
}
