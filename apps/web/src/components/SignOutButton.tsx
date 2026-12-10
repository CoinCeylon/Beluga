'use client';
import { signOut } from '@/lib/fingerprint';

export function SignOutButton() {
  return (
    <button
      onClick={async () => {
        await signOut();
        location.href = '/signin';
      }}
      className="rounded-full border border-line px-2.5 py-1 hover:text-foreground"
    >
      Sign out
    </button>
  );
}
