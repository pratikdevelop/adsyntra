/**
 * Test helper: builds the `req.auth` function Clerk's getAuth() expects, so
 * route and middleware tests can simulate a signed-in (or anonymous) request
 * without a real Clerk session. Never import from production code.
 */
const clerkAuthBrand = Symbol.for("@clerk/express.auth");

export function fakeClerkAuth(userId: string | null) {
  return Object.assign(
    () => ({ userId, tokenType: "session_token" }),
    { [clerkAuthBrand]: true },
  );
}
