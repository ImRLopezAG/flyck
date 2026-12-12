import type { ReactNode } from "react";
import { WIDGET_FAMILIES, type WidgetFamily } from "./layout";

/** A Standard Schema (Zod, Valibot, ArkType and others), the shape `validateSearch` also takes. */
export interface StandardSchemaV1<TInput = unknown, TOutput = TInput> {
  readonly "~standard": {
    readonly version: 1;
    readonly vendor: string;
    readonly validate: (
      value: unknown,
    ) =>
      | { readonly value: TOutput; readonly issues?: undefined }
      | { readonly issues: ReadonlyArray<{ readonly message: string }> }
      | Promise<unknown>;
    readonly types?: { readonly input: TInput; readonly output: TOutput } | undefined;
  };
}

/** What `validateData` takes: a function that checks and returns the data, or a Standard Schema. */
export type DataValidator = ((input: any) => unknown) | StandardSchemaV1<any, any>;

/** The data `setData` takes. */
export type DataInputOf<TValidator> =
  TValidator extends StandardSchemaV1<infer TInput, any>
    ? TInput
    : TValidator extends (input: infer TInput) => unknown
      ? TInput
      : never;

/** The data the component draws and `useWidget` returns. */
export type DataOf<TValidator> =
  TValidator extends StandardSchemaV1<any, infer TOutput>
    ? TOutput
    : TValidator extends (input: any) => infer TOutput
      ? TOutput
      : never;

/** What a widget's component receives. */
export interface WidgetProps<TData, TFamily extends WidgetFamily = WidgetFamily> {
  data: TData;
  /** The family being drawn; `setData` renders each family the widget offers. */
  family: TFamily;
}

export interface WidgetOptions<
  TFamilies extends readonly [WidgetFamily, ...WidgetFamily[]],
  TValidator extends DataValidator,
> {
  /** The sizes the widget gallery offers. */
  families: TFamilies;
  /** The gallery's name for the widget. Defaults to the id in words, such as `Next Order`. */
  title?: string;
  /** The gallery's description. */
  description?: string;
  /** Checks the data `setData` gets: a function returning it, or a Standard Schema. */
  validateData: TValidator;
  /** Draws the widget from its data with the primitives of `@flyck/activity/widget`. */
  component: (props: WidgetProps<DataOf<TValidator>, TFamilies[number]>) => ReactNode;
}

/** A widget declared with `createWidget`, exported as `Widget` from its `*.widget.tsx` file. */
export interface Widget<
  TId extends string = string,
  TInput = any,
  TData = any,
  TFamily extends WidgetFamily = WidgetFamily,
> {
  readonly id: TId;
  readonly families: readonly TFamily[];
  readonly title: string;
  readonly description: string | undefined;
  /** Validates `setData`'s input; throws with the schema's issues. */
  validate(input: TInput): TData;
  readonly component: (props: WidgetProps<TData, TFamily>) => ReactNode;
  /** Types only. */
  readonly "~types"?: { input: TInput; data: TData };
}

export type AnyWidget = Widget<string, any, any, any>;

const titleOf = (id: string) =>
  id
    .split("-")
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");

function validator<TInput, TData>(id: string, validateData: DataValidator): (input: TInput) => TData {
  if (typeof validateData === "function") return validateData as (input: TInput) => TData;
  const standard = validateData["~standard"];
  return (input) => {
    const result = standard.validate(input);
    if (result instanceof Promise) {
      throw new Error(`flyck: widget "${id}" has an async schema; validateData must validate synchronously.`);
    }
    const checked = result as { value?: unknown; issues?: ReadonlyArray<{ message: string }> };
    if (checked.issues !== undefined) {
      throw new Error(
        `flyck: widget "${id}" got invalid data: ${checked.issues.map((issue) => issue.message).join("; ")}`,
      );
    }
    return checked.value as TData;
  };
}

/**
 * Declares a home-screen widget, in the `createFileRoute` style. Export it as `Widget` from a
 * `*.widget.tsx` file under the routes folder; `id` is the file name without `.widget.tsx`, and the
 * plugin checks they match. Use the widget anywhere by id with `useWidget` or `getWidget`; never
 * import its file.
 *
 * ```tsx
 * export const Widget = createWidget("next-order")({
 *   families: ["small", "medium"],
 *   validateData: (data: { id: string; eta: number }) => data,
 *   component: ({ data }) => <Text font="title">{data.eta} min</Text>,
 * });
 * ```
 */
export function createWidget<const TId extends string>(id: TId) {
  return <const TFamilies extends readonly [WidgetFamily, ...WidgetFamily[]], TValidator extends DataValidator>(
    options: WidgetOptions<TFamilies, TValidator>,
  ): Widget<TId, DataInputOf<TValidator>, DataOf<TValidator>, TFamilies[number]> => {
    if (options.families.length === 0) throw new Error(`flyck: widget "${id}" needs at least one family.`);
    for (const family of options.families) {
      if (!WIDGET_FAMILIES.includes(family)) {
        throw new Error(`flyck: widget "${id}" has unknown family "${family}"; use small, medium or large.`);
      }
    }
    return {
      id,
      families: [...new Set(options.families)],
      title: options.title ?? titleOf(id),
      description: options.description,
      validate: validator(id, options.validateData),
      component: options.component as Widget<
        TId,
        DataInputOf<TValidator>,
        DataOf<TValidator>,
        TFamilies[number]
      >["component"],
    };
  };
}
