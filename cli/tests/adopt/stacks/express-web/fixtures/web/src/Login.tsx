import { useState } from "react";
import { useNavigate } from "react-router";
import { logIn } from "./api";

export function Login() {
  const [email, setEmail] = useState("");
  const go = useNavigate();
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void logIn(email).then(() => go("/"));
      }}
    >
      <h1>Sign in</h1>
      <input value={email} onChange={(event) => setEmail(event.target.value)} aria-label="Email" />
      <button>Continue</button>
    </form>
  );
}
