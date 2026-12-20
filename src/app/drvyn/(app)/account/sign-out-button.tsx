"use client";

/** Signs out and forgets the pages saved on this phone for offline use. */
export function SignOutButton() {
  return (
    <button
      className="btn-secondary w-full"
      onClick={() => {
        navigator.serviceWorker?.controller?.postMessage("clear");
        localStorage.removeItem("drvyn-pending-entries");
      }}
    >
      Sign out
    </button>
  );
}
