"use client";
import { useAccount } from "./account";

export function SignInButton() {
  const { open } = useAccount();
  return <button type="button" className="btn" onClick={open}>Sign in</button>;
}
