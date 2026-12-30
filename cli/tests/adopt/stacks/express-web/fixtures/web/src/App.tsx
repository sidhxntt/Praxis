import { Route, Routes } from "react-router";
import { Login } from "./Login";
import { Orders } from "./Orders";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Orders />} />
      <Route path="/login" element={<Login />} />
    </Routes>
  );
}
