import type { StandardSchemaV1 } from "@standard-schema/spec";

/** Validates each declared public variable and returns the validators' output values. */
export async function validateEnv(
  spec: Record<string, StandardSchemaV1>,
  values: Record<string, string>,
  prefix?: string,
): Promise<Record<string, unknown>> {
  const output: Record<string, unknown> = {};
  for (const [name, validator] of Object.entries(spec)) {
    if (prefix !== undefined && !name.startsWith(prefix)) {
      throw new Error(`Env variable ${name} must start with ${prefix} to be public.`);
    }
    const result = await validator["~standard"].validate(values[name]);
    if (result.issues !== undefined) {
      const message = result.issues.map((issue) => issue.message).join("; ");
      throw new Error(`Invalid env variable ${name}: ${message}`);
    }
    output[name] = result.value;
  }
  return output;
}
