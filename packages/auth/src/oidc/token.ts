import { ECDSAPublicKey, decodeIEEEP1363ECDSASignature, p256, verifyECDSASignature } from "@oslojs/crypto/ecdsa";
import { RSAPublicKey, verifyRSASSAPKCS1v15Signature } from "@oslojs/crypto/rsa";
import { decodeBase64urlIgnorePadding } from "@oslojs/encoding";
import { sha256 } from "@noble/hashes/sha2.js";
import { authFetch, jsonResponse } from "../adapter-session";

export interface OidcUser {
  /** Stable router and telemetry identity, mapped from the OIDC subject. */
  id: string;
  sub: string;
  [claim: string]: unknown;
}
const integer = (bytes: Uint8Array) =>
  BigInt(`0x${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`);
const parse = (part: string) =>
  JSON.parse(
    decodeURIComponent(
      Array.from(decodeBase64urlIgnorePadding(part), (b) => `%${b.toString(16).padStart(2, "0")}`).join(""),
    ),
  );

/** The provider's signing keys, by JWKS URI. */
const cachedKeys = new Map<string, any[]>();
const matches = (key: any, header: any) =>
  (header.alg === "RS256" ? key.kty === "RSA" : key.kty === "EC" && key.crv === "P-256") &&
  (header.kid === undefined || key.kid === header.kid) &&
  (key.use === undefined || key.use === "sig") &&
  (key.alg === undefined || key.alg === header.alg) &&
  (key.key_ops === undefined || key.key_ops.includes("verify"));

/** Verifies the provider signature and the OIDC claims using RSA or P-256. */
export async function verifyIdToken(
  token: string,
  options: { issuer: string; clientId: string; jwksUri: string; nonce?: string; allowMissingNonce?: boolean },
): Promise<OidcUser> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) throw new Error();
    const header = parse(parts[0]!);
    if (!["RS256", "ES256"].includes(header.alg) || header.crit !== undefined) throw new Error();
    let jwks = cachedKeys.get(options.jwksUri);
    if (jwks === undefined || !jwks.some((key: any) => matches(key, header))) {
      // Fetched once per URI, and again only for a key id it does not know, as after rotation.
      jwks = (await jsonResponse(await authFetch(options.jwksUri))).keys as any[];
      cachedKeys.set(options.jwksUri, jwks);
    }
    const candidates = jwks.filter((key: any) => matches(key, header));
    if (candidates.length !== 1) throw new Error();
    const key = candidates[0];
    const signature = decodeBase64urlIgnorePadding(parts[2]!);
    const signed = Uint8Array.from(`${parts[0]}.${parts[1]}`, (char) => char.charCodeAt(0));
    const hash = sha256(signed);
    if (header.alg === "RS256") {
      const modulus = decodeBase64urlIgnorePadding(key.n);
      const n = integer(modulus);
      const e = integer(decodeBase64urlIgnorePadding(key.e));
      if (
        n.toString(2).length < 2048 ||
        e < 3n ||
        e % 2n !== 1n ||
        signature.length !== modulus.length ||
        integer(signature) >= n
      )
        throw new Error();
      if (!verifyRSASSAPKCS1v15Signature(new RSAPublicKey(n, e), "2.16.840.1.101.3.4.2.1", hash, signature))
        throw new Error();
    } else {
      const x = decodeBase64urlIgnorePadding(key.x);
      const y = decodeBase64urlIgnorePadding(key.y);
      if (x.length !== 32 || y.length !== 32 || signature.length !== 64) throw new Error();
      const decoded = decodeIEEEP1363ECDSASignature(p256, signature);
      if (decoded.r <= 0n || decoded.r >= p256.n || decoded.s <= 0n || decoded.s >= p256.n) throw new Error();
      if (!verifyECDSASignature(new ECDSAPublicKey(p256, integer(x), integer(y)), hash, decoded)) throw new Error();
    }
    const claims = parse(parts[1]!);
    const now = Date.now() / 1000;
    const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (
      claims.iss !== options.issuer ||
      !audience.includes(options.clientId) ||
      (audience.length > 1 && claims.azp !== options.clientId) ||
      (claims.azp !== undefined && claims.azp !== options.clientId) ||
      typeof claims.exp !== "number" ||
      !Number.isFinite(claims.exp) ||
      claims.exp <= now ||
      typeof claims.iat !== "number" ||
      !Number.isFinite(claims.iat) ||
      claims.iat > now + 60 ||
      (claims.nbf !== undefined && (typeof claims.nbf !== "number" || claims.nbf > now + 60)) ||
      typeof claims.sub !== "string" ||
      !claims.sub ||
      (options.nonce !== undefined &&
        claims.nonce !== options.nonce &&
        !(options.allowMissingNonce && claims.nonce === undefined))
    )
      throw new Error();
    return { ...claims, id: claims.sub };
  } catch {
    throw new Error("Invalid OIDC ID token.");
  }
}
