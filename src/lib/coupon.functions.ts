import { createServerFn } from "@tanstack/react-start";

// Only a digest of the random demo code is stored. Never return it to the browser.
export const checkCoupon = createServerFn({ method: "POST" })
  .validator((input: string) =>
    typeof input === "string" && input.length <= 32 ? input.trim().toUpperCase() : "",
  )
  .handler(async ({ data }) => {
    if (!data) return false;
    const bytes = new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(data)),
    );
    const digest = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return digest === "16cddc0300eda0d88922dd555f8a9cdd3ec1f06d1a2d19cf68935fdd26023875";
  });
